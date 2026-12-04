// Runs on The Sellist web app. Tells the page the extension is here, and passes
// "fill this listing" requests to the background worker. Nothing else is read.
// Added twice to the same page (on install, see background.js): keep one live copy.
// A copy left over from an older version stops answering once its extension is replaced.
(() => {
const live = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };
if (window.__sellistLive && window.__sellistLive()) return;
window.__sellistLive = live;
document.documentElement.dataset.sellistApp = "1";
document.documentElement.dataset.sellistVersion = chrome.runtime.getManifest().version;

function announce() {
  window.postMessage({ source: "sellist-app-ext", type: "READY" }, "*");
}
announce();

// Listings published from this browser (see background.js), for the "Mes articles" list.
// Only article id, site, date and the listing's link: nothing else is shared.
function sendPublished(log) {
  if (Array.isArray(log) && log.length) window.postMessage({ source: "sellist-app-ext", type: "PUBLISHED_LIST", list: log }, "*");
}
try {
  chrome.storage.local.get("pubLog").then((r) => sendPublished(r.pubLog)).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => { if (live() && area === "local" && ch.pubLog) sendPublished(ch.pubLog.newValue); });
} catch (e) {}

window.addEventListener("message", (e) => {
  if (!live()) return;
  if (e.source !== window || !e.data || e.data.source !== "sellist-app") return;
  if (e.data.type === "PING") { announce(); return; }
  if (e.data.type === "GET_PUBLISHED") { chrome.storage.local.get("pubLog").then((r) => sendPublished(r.pubLog)).catch(() => {}); return; }
  if (e.data.type === "CHECK_BRAND") {
    const done = (r) => window.postMessage({ source: "sellist-app-ext", type: "BRAND_RESULT", id: e.data.id, ...(r || { statut: "?" }) }, "*");
    try { chrome.runtime.sendMessage({ type: "CHECK_BRAND", marque: e.data.marque }, (r) => done(chrome.runtime.lastError ? null : r)); }
    catch (err) { done(null); }
    return;
  }
  if (e.data.type === "OPEN_EXTENSIONS") {
    const done = (ok) => window.postMessage({ source: "sellist-app-ext", type: "EXTENSIONS_OPENED", ok }, "*");
    try { chrome.runtime.sendMessage({ type: "OPEN_EXTENSIONS" }, (r) => done(!chrome.runtime.lastError && !!(r && r.ok))); }
    catch (err) { done(false); }
    return;
  }
  if (e.data.type !== "FILL" || !e.data.job) return;
  const reqId = e.data.id;
  const answer = (ok, error) => window.postMessage({ source: "sellist-app-ext", type: "FILL_RESULT", id: reqId, ok, error }, "*");
  try {
    chrome.runtime.sendMessage({ type: "FILL", job: e.data.job }, (res) => {
      const err = chrome.runtime.lastError;
      answer(!err && !!(res && res.ok), err ? "L’extension n’a pas répondu. Recharge la page et réessaie." : (res && res.error) || "");
    });
  } catch (err) {
    // the extension was reloaded or updated while this page stayed open
    answer(false, "L’extension vient d’être mise à jour : recharge cette page (Cmd+R), puis réessaie.");
  }
});
})();
