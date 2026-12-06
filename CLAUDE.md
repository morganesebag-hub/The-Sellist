# The Sellist: prototype brief

## Current state (Morgane's repo, test phase)
- Repo github.com/morganesebag-hub/The-Sellist, live at https://morganesebag-hub.github.io/The-Sellist/. Remote `lucie` = Lucie's original repo (pull only, never push). Morgane runs `git push` herself (pushes from Claude are blocked).
- `index.html` is now the simplified test page: one article at a time, photos → AI fills the fiche → one button fills Vinted + Leboncoin + Vestiaire through `extension-sellist/`. No eBay. Desktop Chrome only for the filling.
- Guided flow (Nov 2026): a 3-step checklist (code, extension, accounts) shows before the first article; it ticks itself and is skipped once `ts-setup` is set. Phones/tablets and non-Chrome browsers only see a message. The AI starts 4 s after the last photo; a photo added later re-runs it for free (same `article` id, the server counts it once) and never overwrites a field the seller changed. The article in progress (photos + fiche) is kept in IndexedDB (`sellist` / `kv` / `draft`) until « Article suivant ».
- AI goes through Morgane's small server (`API_URL` in index.html, empty until set up), with a tester code and a limit of 10 articles per tester. The server contract is in the comment at the top of the script. `?demo` simulates the AI.
- `version-complete.html` is the full Claude version (bulk mode, stock, stats, account), kept for later. Everything below describes that full version.
- `extension-sellist/`: Morgane's extension. Vinted is filled completely (`vinted.js`, hooks in `FORMS.md`); Leboncoin and Vestiaire get title, description, price and photos. Rebuild the zip with `./build-extension-sellist.sh`. When bumping the extension version in `manifest.json`, set `EXT_VERSION` in index.html to the same value: older installs then see an update banner (bridge.js announces its version since 0.5.6). `extension/` is Lucie's and stays untouched.
- Tabs « Mes articles » and « Statistiques » (index.html): list kept in IndexedDB `sellist/kv/articles`, one entry per article id (thumb, titre, marque, prix, sites.{id}.rempli/publie/url, vendu {site, at, prix}). Added after the AI fills the fiche and on fill; « en ligne » comes from the extension (0.5.12+) or the seller; sold is manual and logs « article vendu » to the Sheet. Average days to sell = sale date − publish date on that site (else fill date, else creation). Each listed article also keeps a full draft copy under `art:<id>` (photos + fiche, `a.full`), so « Publier » in Mes articles reopens it in Nouvel article with the sites not yet online ticked, without counting it again; removed with the article.
- Security (2026-12-02): index.html has a CSP meta (needs 'unsafe-eval' and blob: for heic-to, which is fetched, checked against `HEIC_SHA384` and run from a blob URL; update the hash if the version changes). The worker caps Claude calls at `MAX_IA_JOUR` per code per day (KV keys `j:<code>:<date>`, 2-day TTL, answers `{erreur:"trop"}`) and prefixes Sheet cells starting with = + - @ with ' (formula injection).

"Poste une fois. Vends partout." French-language assistant that helps resellers publish one item to Vinted, Vestiaire Collective, Leboncoin and eBay, then reminds them to remove the listing elsewhere once it sells. No commission, and it never asks for marketplace passwords.

## Where this came from
`index.html` is a single-file prototype exported from a Claude artifact ("The Sellist (Copy)"), about 1,770 lines of vanilla HTML/CSS/JS with no build step. It was designed to run inside the artifact runtime, so a few things need replacing for a standalone app (see below). UI copy is in French, keep it that way.

## Views (hash-routed: #accueil, #connexion, #publier, #stock, #stats, #compte)
- **Accueil**: landing page with pricing (Free up to 10 items, Pro 12.99 EUR/month or 119 EUR/year, Pack Tri 4.99 EUR one-off for 30 more items over 60 days, Stats avancees add-on 3.99 EUR/month).
- **Connexion**: fake login/signup (demo only, nothing is sent). SSO buttons are placeholders.
- **Publier**: 4 steps. 1) photos (up to 20, compressed client-side, first is the cover), optional "Remplir avec l'IA" to fill the form from photos. 2) item form (titre, marque, categorie, taille, couleur, matiere, etat, mesures, poids, notes, prix, prix d'achat, remise). 3) routing: tier detection (courante / premium / luxe / objets) from brand and price, recommended sites with reasons, per-site price markups, "piece de valeur" mode (price floor, proofs of authenticity). 4) generated per-site listings (title, description, category path, price, spec fields), copy buttons, deep links to each site's "new listing" page, mark published/sold.
- **Mes articles**: stock list with per-site status pills, mark sold on X (prompts to remove the other listings), dormant-item alerts.
- **Statistiques**: free KPIs, Pro-gated charts (by site, time to sell, margin, dormant items), filters, "Donnees d'exemple" toggle.
- **Compte**: profile, plan, shop handles per site, default sales preferences, theme (auto/light/dark), notification toggles, CSV export, wipe data, logout.

## Key code landmarks in index.html
- `PLATFORMS`, `BRANDS` (data tables near line 700)
- `detect()`, `rule()`, `catRule()`, `refreshRouting()`, `renderRouting()`: routing logic
- `priceFor()`, `comparables()`, `renderAdvice()`: pricing and advice
- `aiListing()` (~line 1159): LLM prompt that returns JSON `{siteId:{titre,description,categorie}}`; `templateListing()` is the non-AI fallback
- `localStore()` / `saveItem()` (~line 1277): item persistence
- `renderStats()` (~line 1443), `renderAccount()` (~line 1608)
- Boot block at the end (~line 1735)

## Runtime dependencies to replace for a standalone prototype
The boot block uses `window.claude.use(...)` capabilities. Outside the artifact runtime they are absent and the app silently degrades to localStorage plus template listings, so it still runs. To make it real:
1. `sample` (LLM text and image calls): used by `aiListing()` and the photo "Remplir avec l'IA" flow. Replace with a small backend route that calls the Anthropic API (keep the API key server-side). Keep the same JSON contract.
2. `db` + `user` (per-user cloud storage, `data/users/{uid}` with a `settings` doc plus one doc per item): replace with real auth and a database (for example SQLite/Postgres, or Supabase). The `store` object has `put(item)`, `del(id)`, `load()`, so swap that interface.
3. `assets` (photo upload) and `downloads` (CSV export): use plain file upload storage and an `<a download>` Blob.
4. Fake auth (`ts-session` in localStorage): replace with a real provider.

localStorage keys in use: `ts-items`, `ts-settings`, `ts-markups`, `ts-session`, `ts-pro-preview`.

## Suggested next steps
1. Run it as is: `npx serve .` (or open index.html) and click through every view to confirm baseline behavior.
2. Split the single file into `index.html`, `styles.css`, `app.js` (or move to Vite) without changing behavior.
3. Add a minimal Node/Express (or Hono) backend with `/api/listing` (LLM) and `/api/items` (CRUD), and wire the `store` interface to it.
4. Real sign-in, then Stripe for the plans.
5. Marketplaces have no open posting APIs for most of these sites, so keep the "copy, paste, publish" flow and the reminder-to-remove logic as the core value; test any automation idea separately.

## Chrome extension (extension/)
MV3 extension that autofills Vinted and Vestiaire listing forms from step 4 ("Remplir Vinted + Vestiaire" bar, `renderXpost()` in index.html). The page talks to `extension/bridge.js` through `window.postMessage` (`source: "sellist-page"` / `"sellist-ext"`). No backend, no storage outside the browser, and the extension never clicks Publish. Field matchers live in `extension/sites.js`. They are unverified against the live forms because vinted.fr and vestiairecollective.com are blocked in Claude's browser pane, so test in real Chrome. A mock form lives at `test/items/new/`. See `extension/README.md`.

## Hosting and sharing
- Live site: https://lucieraoult.github.io/the-sellist/ (GitHub Pages from `main`, repo github.com/lucieraoult/the-sellist, public). Pushing to `main` redeploys in about a minute. Push over HTTPS (SSH push isn't set up on this machine).
- Friends install the extension from `the-sellist-extension.zip` (linked in the install guide at the top of Publier, shown only while the extension isn't detected). Run `./build-extension.sh` after any change in `extension/`, then commit the zip.
- Prototype switches in index.html: `LOGIN_ENABLED`, `PSEUDO_REQUIRED`, `PROTOTYPE_SITES`, `SIMPLE_MODE`. The original code is kept behind each one.

## Extension branding
Name and description: `extension/manifest.json` (`name`, `description`, max 132 chars). Popup text: `extension/popup.html`; its button URL: `extension/popup.js`. Logo: `extension/icons/icon.svg`. The PNGs were rendered from it in a browser canvas because ImageMagick drops the strokes, so re-render them the same way after changing the SVG.

## Conventions
- Keep UI copy in French, informal "tu".
- Design tokens are CSS variables on `:root` (lin, encre, galet, vert) with a dark theme; keep both themes working and keep mobile layouts at 16px gutters.
- Keep the wordmark SVG and the "Instrument Serif" italic accent on key words.
- Brand palette (Prune, decided Nov 2026 in the Claude design canvas): backgrounds #F5F5F3 and white, ink #141414, plum #5B2149 only for actions and the dot, powder pink #EDBACD for the T and dot on dark backgrounds, mist #E3E3DF for borders.

## Phone capture (2026-12-06)
- On a phone or tablet (`phone()` = `!desktop()`), the page skips the extension setup: code only, then "Prendre une photo" (`#camIn`, `capture="environment"`) or "Choisir dans mes photos", max 12 photos, and the AI runs only when she taps "Créer la fiche" (no 4 s timer). Step 3 is `#stepPhone` instead of `#stepPub`; no Stats tab.
- Once the fiche is filled, the phone saves the article on the worker (`/brouillon/garder`, KV key `b:<code>:<article>`, metadata for the list, 30-day TTL; photos only resent when they change). The computer pulls `/brouillons` on load, on focus (20 s throttle) and on "Mes articles", stores the snapshot as `art:<id>` with `tel:true`, and deletes the server copy after the first fill or when the article is removed.
- Test locally without the real server: scratchpad `mock/server.py` pattern (serves index.html with API_URL pointed at localhost:3001/api).

## Time tracking (2026-12-06)
- "remplissage lancé" sends `secondes` = active time on the article (`workMs`): each gesture (pointerdown, keydown, input, photo added) adds the gap since the previous one if under 2 min (`IDLE_MS`). Pauses, a closed page and the wait between phone and computer don't count; the phone's time travels in the synced snapshot. Sent on the first fill only (`timed`); a relaunch logs detail "relance (temps déjà compté)" with no seconds. The Sheet's Résumé!H averages only rows with seconds > 0 (IFERROR → empty).
