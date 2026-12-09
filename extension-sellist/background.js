// Opens the marketplace in a new tab and keeps the listing for that tab until
// the page there asks for it. Listings stay in this browser only and are
// deleted once the tab is closed, the panel is closed, or after 30 minutes.
const SITES = {
  vinted: "https://www.vinted.fr/items/new",
  // Belgium has its own Vinted (accounts are per country); Leboncoin is France only
  vinted_be: "https://www.vinted.be/items/new",
  leboncoin: "https://www.leboncoin.fr/deposer-une-annonce",
  vestiaire: "https://fr.vestiairecollective.com/sell-clothes-online/"
};
const MAX_AGE = 30 * 60 * 1000;

async function cleanOld() {
  const all = await chrome.storage.local.get(null);
  const old = Object.keys(all).filter((k) => k.startsWith("job:") && Date.now() - (all[k].at || 0) > MAX_AGE);
  if (old.length) await chrome.storage.local.remove(old);
}

// Vestiaire Collective only takes some brands. Its own sell form loads this public list,
// where refused brands (Zara, H&M, Shein…) are marked "banned". Kept here for a day.
const VC_BRANDS = "https://apiv2.vestiairecollective.com/deposit/brands?isoCountry=FR&x-siteid=1&x-language=fr&x-currency=EUR";
const brandKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "");
async function vestiaireBrands() {
  const { vcBrands } = await chrome.storage.local.get("vcBrands");
  if (vcBrands && Date.now() - vcBrands.at < 24 * 3600 * 1000) return vcBrands;
  const r = await fetch(VC_BRANDS);
  if (!r.ok) throw new Error("HTTP " + r.status);
  const list = (await r.json()).data || [];
  if (list.length < 1000) throw new Error("liste incomplète");
  const out = { at: Date.now(), ok: [], banned: [], names: {} };
  for (const b of list) {
    const k = brandKey(b.name);
    if (!k) continue;
    (b.banned ? out.banned : out.ok).push(k);
    out.names[k] = b.name;
  }
  await chrome.storage.local.set({ vcBrands: out });
  return out;
}
// "ok" | "refusee" | "inconnue" (not in Vestiaire's list) | "?" (couldn't check: let it through)
async function checkVestiaireBrand(marque) {
  const k = brandKey(marque);
  if (!k) return { statut: "ok" };
  try {
    const l = await vestiaireBrands();
    // a few names exist twice, one refused and one accepted: Vestiaire lets the seller pick the accepted one
    if (l.ok.includes(k)) return { statut: "ok", nom: l.names[k] };
    if (l.banned.includes(k)) return { statut: "refusee", nom: l.names[k] };
    return { statut: "inconnue" };
  } catch (e) { return { statut: "?" }; }
}

// Only The Sellist's own page may ask for a listing (the bridge runs there and nowhere else),
// and only the real server receives "annonce publiée".
const APP_PAGE = /^(https:\/\/morganesebag-hub\.github\.io\/The-Sellist\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/;
const SERVER = "https://the-sellist-ia.morgane-sebag.workers.dev";

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "CHECK_BRAND") {
    checkVestiaireBrand(msg.marque).then(reply);
    return true;
  }
  if (msg.type === "OPEN_EXTENSIONS") {
    // a web page cannot open chrome://extensions itself: the update banner asks us
    if (sender.id !== chrome.runtime.id || !APP_PAGE.test(sender.url || "")) { reply({ ok: false }); return; }
    chrome.tabs.create({ url: "chrome://extensions/?id=" + chrome.runtime.id }, () => reply({ ok: !chrome.runtime.lastError }));
    return true;
  }
  if (msg.type === "FILL") {
    if (sender.id !== chrome.runtime.id || !APP_PAGE.test(sender.url || "")) { reply({ ok: false, error: "Page non reconnue." }); return; }
    const j = msg.job || {};
    const url = SITES[j.site === "vinted" && j.pays === "be" ? "vinted_be" : j.site];
    if (!url) { reply({ ok: false, error: "Site non pris en charge." }); return; }
    // the tab may be sent back to this address after login: never take it from the page
    const job = { ...msg.job, url, api: msg.job.api ? SERVER : "", code: String(msg.job.code || "").slice(0, 20), article: String(msg.job.article || "").slice(0, 40) };
    chrome.tabs.create({ url }, async (tab) => {
      try {
        await cleanOld();
        await chrome.storage.local.set({ ["job:" + tab.id]: { ...job, at: Date.now() } });
        reply({ ok: true });
      } catch (e) {
        reply({ ok: false, error: "Impossible de préparer l’annonce. Essaie avec moins de photos." });
      }
    });
    return true; // async reply
  }
  if (msg.type === "GET_JOB") {
    const key = "job:" + (sender.tab && sender.tab.id);
    chrome.storage.local.get(key).then((r) => {
      const job = r[key];
      reply(job && Date.now() - job.at < MAX_AGE ? job : null);
    });
    return true;
  }
  if (msg.type === "PUBLISHED") {
    const key = "job:" + (sender.tab && sender.tab.id);
    chrome.storage.local.get([key, "pubLog"]).then(async (r) => {
      const job = r[key];
      if (!job || (job.publies || []).includes(msg.site)) return;
      job.publies = [...(job.publies || []), msg.site];
      await chrome.storage.local.set({ [key]: job });
      // for the seller's "Mes articles" list on The Sellist (this browser only; bridge.js passes it on)
      if (job.article) {
        const url = /^https:\/\/[a-z0-9.-]*(vinted\.fr|vinted\.be|leboncoin\.fr|vestiairecollective\.com)\//.test(msg.url || "") ? msg.url : "";
        const log = (r.pubLog || []).filter((p) => !(p.article === job.article && p.site === msg.site));
        log.push({ article: job.article, site: msg.site, at: Date.now(), url });
        await chrome.storage.local.set({ pubLog: log.slice(-300) });
      }
      if (!job.api || !job.code) return;
      try {
        await fetch(job.api.replace(/\/$/, "") + "/evenement", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: job.code, action: "annonce publiée", site: msg.site, detail: "" })
        });
      } catch (e) {}
    });
    return;
  }
  if (msg.type === "SUBMIT_CLICK") {
    // the seller clicked the site's own publish button: remember it, so the next page in
    // this tab (some sites reload after publishing) can report the listing as online
    const key = "job:" + (sender.tab && sender.tab.id);
    chrome.storage.local.get(key).then((r) => {
      if (r[key]) chrome.storage.local.set({ [key]: { ...r[key], submitAt: Date.now() } });
    });
    return;
  }
  if (msg.type === "FORM_SEEN" || msg.type === "BACK_TO_FORM") {
    // FORM_SEEN: the listing form showed in this tab. BACK_TO_FORM: the seller had to log in
    // first and landed elsewhere, so the tab is sent back to the form (twice at most).
    const key = "job:" + (sender.tab && sender.tab.id);
    chrome.storage.local.get(key).then((r) => {
      const job = r[key];
      if (!job) return;
      if (msg.type === "FORM_SEEN") { if (!job.formAt) chrome.storage.local.set({ [key]: { ...job, formAt: Date.now() } }); }
      else chrome.storage.local.set({ [key]: { ...job, back: (job.back || 0) + 1 } });
    });
    return;
  }
  if (msg.type === "DONE_JOB") {
    chrome.storage.local.remove("job:" + (sender.tab && sender.tab.id));
  }
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.local.remove("job:" + tabId));

// Installed or updated while The Sellist is open: Chrome doesn't add the bridge to pages
// already open, so add it now. The page then sees the extension without being reloaded.
const APP_URLS = ["https://morganesebag-hub.github.io/The-Sellist/*", "http://localhost/*", "http://127.0.0.1/*"];
chrome.runtime.onInstalled.addListener(async () => {
  try {
    for (const t of await chrome.tabs.query({ url: APP_URLS }))
      chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["bridge.js"] }).catch(() => {});
  } catch (e) {}
});
