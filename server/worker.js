// The Sellist · serveur IA (Cloudflare Worker)
// Rôle : recevoir les photos d'un article, demander à Claude de remplir la fiche et
// d'écrire les 3 annonces, compter le quota de chaque testeuse.
// La clé Anthropic reste ici, côté serveur : le site ne la voit jamais.
//
// Réglages dans Cloudflare (Worker > Settings > Variables and Secrets) :
//   ANTHROPIC_API_KEY  (secret)  la clé sk-ant-…
//   MODEL              (texte)   ex. claude-sonnet-5-5, claude-haiku-5-5 ou claude-opus-5-5
//   CODES              (secret)  les codes testeuses, séparés par des virgules
//   LIMIT              (texte)   articles par testeuse (10 par défaut)
//   SHEET_URL          (texte, facultatif) adresse du script du Google Sheet de suivi
//   SHEET_TOKEN        (secret, facultatif) mot de passe partagé avec ce script
// Stockage (Worker > Settings > Bindings) : un espace KV nommé QUOTAS.
//
// Le site envoie : POST /demande (sans code : « Je veux tester »), /statut /analyse /annonces /interet /evenement /contact  (voir index.html)
// et, pour les articles pris sur téléphone : /brouillons /brouillon/garder /brouillon/lire /brouillon/effacer
// Les photos envoyées à l'analyse ne sont pas stockées : elles passent à Claude puis sont oubliées.
// Seuls les articles pris sur téléphone gardent leurs photos ici (KV), 30 jours au plus.

const ALLOWED_ORIGINS = [
  "https://morganesebag-hub.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
];
const API = "https://api.anthropic.com/v1/messages";
const MAX_IMAGES = 6;
const MAX_BODY = 8 * 1024 * 1024; // 8 Mo
const MAX_IA_JOUR = 60; // appels à Claude par code et par jour (analyses, nouvelles analyses et textes)
const MAX_MESSAGES_JOUR = 10; // messages de contact par code et par jour
const MAX_DEMANDES_IP = 3;      // demandes de test par connexion et par jour
const MAX_DEMANDES_JOUR = 100;  // demandes de test par jour en tout
// Articles pris sur téléphone, gardés ici pour que l'ordinateur les retrouve (clé b:<code>:<article>)
const MAX_BROUILLONS = 40;            // articles gardés par code
const MAX_PHOTOS_BROUILLON = 12;
const BROUILLON_JOURS = 30;           // effacés 30 jours après la dernière modification
const MAX_ENVOIS_JOUR = 150;          // enregistrements par code et par jour

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    const reply = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", ...cors } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return reply({ erreur: "methode" }, 405);
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    // the extension only reports "annonce publiée" (from its own origin)
    const fromExtension = origin.startsWith("chrome-extension://") && path === "/evenement";
    if (!ALLOWED_ORIGINS.includes(origin) && !fromExtension) return reply({ erreur: "origine" }, 403);
    if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY) return reply({ erreur: "trop_gros" }, 413);

    let body;
    try { body = await request.json(); } catch (e) { return reply({ erreur: "format" }, 400); }

    // « Je veux tester » : demande de code depuis le premier message (pas encore de code)
    if (path === "/demande") {
      const ip = request.headers.get("CF-Connecting-IP") || "?";
      const empreinte = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip)))]
        .slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
      const prenom = String(body.prenom || "").trim().slice(0, 60);
      const email = String(body.email || "").trim().slice(0, 120);
      const insta = String(body.instagram || "").trim().replace(/^@+/, "").replace(/[^\w.]/g, "").slice(0, 40);
      if (!prenom || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply({ erreur: "format" }, 400);
      if (!(await compteJour(env, `d:${empreinte}`, MAX_DEMANDES_IP)) || !(await compteJour(env, "d:toutes", MAX_DEMANDES_JOUR)))
        return reply({ erreur: "trop" }, 429);
      ctx.waitUntil(sendToSheet(env, {
        code: "", action: "demande de test", detail: `${prenom} · ${email}${insta ? " · @" + insta : ""}`,
        email, notifier: true, sujet: `The Sellist · nouvelle demande de test : ${prenom}`,
        message: `${prenom} veut tester The Sellist.\n\nE-mail : ${email}${insta ? "\nInstagram : https://instagram.com/" + insta : ""}\n\nPour lui donner accès : envoie-lui un code testeuse par e-mail.`
      }));
      return reply({ ok: true });
    }

    const code = String(body.code || "").trim().toUpperCase();
    const codes = String(env.CODES || "").split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
    if (!code || !codes.includes(code)) return reply({ erreur: "code" }, 403);

    const quota = await readQuota(env, code);
    const log = (action, detail, extra = {}) => ctx.waitUntil(sendToSheet(env, { code, action, detail, ...extra }));

    try {
      if (path === "/statut") {
        return reply({ restants: quota.restants, limite: quota.limite });
      }

      if ((path === "/analyse" || path === "/annonces") && !(await iaDuJour(env, code))) {
        log("limite du jour", path.slice(1));
        return reply({ erreur: "trop" }, 429);
      }

      if (path === "/analyse") {
        const article = String(body.article || "").slice(0, 40);
        const already = quota.articles.includes(article);
        if (!already && quota.restants <= 0) { log("limite atteinte", ""); return reply({ erreur: "limite" }, 403); }
        const images = (Array.isArray(body.images) ? body.images : []).slice(0, MAX_IMAGES).filter((s) => typeof s === "string" && s.length < 3_000_000);
        if (!images.length) return reply({ erreur: "photos" }, 400);

        const out = await analyse(env, images);
        if (!already) { quota.articles.push(article); await saveQuota(env, code, quota); }
        const restants = Math.max(0, quota.limite - quota.articles.length);
        log("article analysé", `${restants} restants`);
        return reply({ fiche: out.fiche, annonces: out.annonces, restants, limite: quota.limite });
      }

      if (path === "/annonces") {
        const out = await rewrite(env, body.fiche || {});
        return reply({ annonces: out.annonces });
      }

      if (path === "/interet") {
        const r = body.reponse === "oui" ? "oui" : "non";
        log("intérêt 30 articles", r);
        return reply({ ok: true });
      }

      if (path === "/contact") {
        // message du formulaire de contact : ligne dans le Sheet + e-mail à contact@thesellist.com (envoyé par le script du Sheet)
        const message = String(body.message || "").trim().slice(0, 1000);
        if (!message) return reply({ erreur: "vide" }, 400);
        const cle = `m:${code}:${new Date().toISOString().slice(0, 10)}`;
        const n = Number(await env.QUOTAS.get(cle)) || 0;
        if (n >= MAX_MESSAGES_JOUR) return reply({ erreur: "trop" }, 429);
        await env.QUOTAS.put(cle, String(n + 1), { expirationTtl: 172800 });
        const email = String(body.email || "").trim().slice(0, 120);
        log("message", message.slice(0, 200), { message, email });
        return reply({ ok: true });
      }

      // ---------- articles pris sur téléphone ----------
      if (path === "/brouillons") {
        const pre = `b:${code}:`;
        const r = await env.QUOTAS.list({ prefix: pre });
        return reply({ articles: r.keys.map((k) => ({ id: k.name.slice(pre.length), ...(k.metadata || {}) })) });
      }
      if (path.startsWith("/brouillon/")) {
        const id = String(body.id || "");
        if (!/^[a-z0-9]{4,40}$/.test(id)) return reply({ erreur: "format" }, 400);
        const key = `b:${code}:${id}`;

        if (path === "/brouillon/lire") {
          const v = await env.QUOTAS.get(key, "json");
          if (!v) return reply({ erreur: "absent" }, 404);
          return reply(v);
        }
        if (path === "/brouillon/effacer") {
          await env.QUOTAS.delete(key);
          return reply({ ok: true });
        }
        if (path === "/brouillon/garder") {
          if (!(await compteJour(env, `s:${code}`, MAX_ENVOIS_JOUR))) return reply({ erreur: "trop" }, 429);
          const snap = body.snap && typeof body.snap === "object" ? body.snap : null;
          if (!snap || JSON.stringify(snap).length > 100_000) return reply({ erreur: "format" }, 400);
          let photos = Array.isArray(body.photos)
            ? body.photos.filter((x) => typeof x === "string" && x.length < 1_500_000).slice(0, MAX_PHOTOS_BROUILLON) : null;
          let nouveau = false;
          if (photos) {
            if (!photos.length) return reply({ erreur: "photos" }, 400);
            const r = await env.QUOTAS.list({ prefix: `b:${code}:` });
            nouveau = !r.keys.some((k) => k.name === key);
            if (nouveau && r.keys.length >= MAX_BROUILLONS) return reply({ erreur: "plein" }, 403);
          } else {
            const old = await env.QUOTAS.get(key, "json");
            if (!old) return reply({ erreur: "absent" }, 404);
            photos = old.photos;
          }
          const f = snap.fiche || {};
          const maj = Date.now();
          const metadata = {
            maj, at: Number(snap.startedAt) || maj, n: photos.length,
            titre: String(f.titre || "").slice(0, 80), marque: String(f.marque || "").slice(0, 40),
            prix: Math.round(Number(String(f.prix || "").replace(",", "."))) || 0
          };
          await env.QUOTAS.put(key, JSON.stringify({ maj, snap, photos }), { metadata, expirationTtl: BROUILLON_JOURS * 86400 });
          if (nouveau) log("article pris sur téléphone", `${photos.length} photos`);
          return reply({ ok: true, maj });
        }
        return reply({ erreur: "chemin" }, 404);
      }

      if (path === "/evenement") {
        // remplissage lancé, etc. : uniquement pour le suivi
        const action = String(body.action || "").slice(0, 60);
        const detail = String(body.detail || "").slice(0, 200);
        const site = String(body.site || "").slice(0, 40);
        const secondes = Number(body.secondes) > 0 ? Math.round(Number(body.secondes)) : "";
        if (action) log(action, detail, { site, secondes });
        return reply({ ok: true });
      }

      return reply({ erreur: "chemin" }, 404);
    } catch (e) {
      log("erreur", String(e && e.message || e).slice(0, 200));
      return reply({ erreur: "serveur" }, 502);
    }
  }
};

// ---------- quota ----------
async function readQuota(env, code) {
  const limite = Number(env.LIMIT || 10);
  let saved = null;
  try { saved = await env.QUOTAS.get("q:" + code, "json"); } catch (e) {}
  const articles = (saved && Array.isArray(saved.articles)) ? saved.articles : [];
  const perso = saved && Number(saved.limite) > 0 ? Number(saved.limite) : limite; // limite personnalisée possible
  return { articles, limite: perso, restants: Math.max(0, perso - articles.length), perso: saved && saved.limite };
}
async function saveQuota(env, code, q) {
  const data = { articles: q.articles.slice(-200) };
  if (q.perso) data.limite = q.perso;
  await env.QUOTAS.put("q:" + code, JSON.stringify(data));
}

// Les nouvelles analyses d'un même article et les textes réécrits sont gratuits : on les plafonne
// par jour, pour qu'un code ne puisse pas faire tourner l'IA sans fin.
async function iaDuJour(env, code) {
  const k = "j:" + code + ":" + new Date().toISOString().slice(0, 10);
  let n = 0;
  try { n = Number(await env.QUOTAS.get(k)) || 0; } catch (e) {}
  if (n >= MAX_IA_JOUR) return false;
  try { await env.QUOTAS.put(k, String(n + 1), { expirationTtl: 2 * 86400 }); } catch (e) {}
  return true;
}

// ---------- suivi Google Sheet (facultatif) ----------
// Un texte qui commence par = + - @ serait lu comme une formule par le Sheet : on le neutralise.
const cellule = (v) => typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
// compteur du jour (clé <prefixe>:<AAAA-MM-JJ>) : false une fois max atteint
async function compteJour(env, prefixe, max) {
  const cle = `${prefixe}:${new Date().toISOString().slice(0, 10)}`;
  const n = Number(await env.QUOTAS.get(cle)) || 0;
  if (n >= max) return false;
  await env.QUOTAS.put(cle, String(n + 1), { expirationTtl: 172800 });
  return true;
}

async function sendToSheet(env, row) {
  if (!env.SHEET_URL) return;
  row = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cellule(v)]));
  try {
    await fetch(env.SHEET_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: env.SHEET_TOKEN || "", date: new Date().toISOString(), ...row })
    });
  } catch (e) {}
}

// ---------- Claude ----------
const ETATS = ["Neuf avec étiquette", "Neuf sans étiquette", "Très bon état", "Bon état", "Satisfaisant"];
const ANNONCE = {
  type: "object", additionalProperties: false, required: ["titre", "description"],
  properties: { titre: { type: "string" }, description: { type: "string" } }
};
const ANNONCES = {
  type: "object", additionalProperties: false, required: ["vinted", "leboncoin", "vestiaire"],
  properties: { vinted: ANNONCE, leboncoin: ANNONCE, vestiaire: ANNONCE }
};
const FICHE = {
  type: "object", additionalProperties: false,
  required: ["titre", "marque", "categorie", "taille", "couleur", "matiere", "etat", "notes", "prix"],
  properties: {
    prix: { type: "integer" },
    titre: { type: "string" }, marque: { type: "string" }, categorie: { type: "string" },
    taille: { type: "string" }, couleur: { type: "string" }, matiere: { type: "string" },
    etat: { type: "string", enum: [...ETATS, ""] }, notes: { type: "string" }
  }
};
const STYLE = `Consignes par site (les annonces s'adressent aux acheteurs, en français, sans emoji, sans tutoiement ni vouvoiement appuyé) :
- vinted : marque, taille, état, couleur et matière ont leurs propres champs, la description ne les répète pas en liste. Elle est courte et directe (ce qui rend l'article désirable, détails, défauts), sans mots-clés en fin. Titre court : type d'article et marque.
- leboncoin : titre clair avec le type d'article et l'élément clé (marque, taille). Description informative et complète (état, taille, défauts, envoi ou remise en main propre), car les acheteurs y lisent tout.
- vestiaire : description soignée et sans superlatifs creux, qui décrit la coupe ou le modèle, les détails et l'état précis.
Jamais de caractère # ni de hashtag, dans aucune annonce.
N'invente aucune information absente de la fiche : ni mesure, ni matière, ni coupe, ni défaut, ni précision sur un défaut (où il se voit, sa taille, s'il part au lavage…), ni promesse de photos supplémentaires. Reprends les défauts connus tels qu'ils sont écrits, sans les minimiser ni les détailler davantage.`;

async function callClaude(env, content, schema) {
  if (!env.ANTHROPIC_API_KEY || !env.MODEL) throw new Error("réglages manquants (clé ou modèle)");
  const res = await fetch(API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2026-10-21"
    },
    body: JSON.stringify({
      model: env.MODEL,
      max_tokens: 6000,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      messages: [{ role: "user", content }]
    })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error("API " + res.status + " " + (data && data.error && data.error.message || ""));
  if (data.stop_reason === "refusal") throw new Error("refus");
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

// "#" never reaches a listing: drop hashtag-only lines, then any remaining "#"
const noHash = (t) => String(t || "").split("\n").filter((l) => !/^\s*(#\S+\s*)+$/.test(l)).join("\n").replace(/#/g, "").replace(/\n{3,}/g, "\n\n").trim();
function clean(out) {
  for (const id of Object.keys((out && out.annonces) || {})) {
    const a = out.annonces[id];
    if (a) { a.titre = noHash(a.titre); a.description = noHash(a.description); }
  }
  return out;
}

async function analyse(env, images) {
  const content = [
    ...images.map((b64) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64.replace(/^data:image\/\w+;base64,/, "") } })),
    { type: "text", text:
`Voici ${images.length} photo(s) d'un article de seconde main que quelqu'un veut revendre en France.
1) Remplis la fiche à partir de ce que tu VOIS. N'invente rien : si une information n'est pas visible ou lisible (taille ou matière sur l'étiquette, par exemple), laisse une chaîne vide.
- titre : le type d'article en quelques mots, sans la marque (ex. "Veste en jean").
- categorie : le type d'article et pour qui (ex. "Vestes en jean femme").
- taille : telle qu'écrite sur l'étiquette (ex. "38" ou "M").
- couleur : la couleur principale en un ou deux mots (ex. "Bleu").
- matiere : la matière principale en un mot si l'étiquette la montre (ex. "Coton").
- etat : une valeur parmi ${ETATS.join(", ")}, ou vide si impossible à juger.
- prix : un prix de vente conseillé en euros (nombre entier), réaliste pour cet article d'occasion en France sur Vinted ou Leboncoin, selon le type, la marque et l'état. La vendeuse pourra le changer. 0 seulement si tu ne peux vraiment pas l'estimer.
- notes : défauts ou détails visibles SUR L'ARTICLE en une ou deux phrases, ou vide. Jamais de remarque sur les photos elles-mêmes (ce qui est visible ou pas, leur qualité) : ce texte va dans l'annonce.
2) Rédige ensuite une annonce pour chacun des 3 sites, à partir de la fiche uniquement.
${STYLE}` }
  ];
  const schema = { type: "object", additionalProperties: false, required: ["fiche", "annonces"], properties: { fiche: FICHE, annonces: ANNONCES } };
  return clean(await callClaude(env, content, schema));
}

async function rewrite(env, fiche) {
  const lignes = ["titre", "marque", "categorie", "taille", "couleur", "matiere", "etat", "notes"]
    .map((k) => `- ${k} : ${String(fiche[k] || "(non précisé)").slice(0, 400)}`).join("\n");
  const content = [{ type: "text", text: `Rédige une annonce pour chacun des 3 sites à partir de cette fiche d'article de seconde main :\n${lignes}\n\n${STYLE}` }];
  const schema = { type: "object", additionalProperties: false, required: ["annonces"], properties: { annonces: ANNONCES } };
  return clean(await callClaude(env, content, schema));
}
