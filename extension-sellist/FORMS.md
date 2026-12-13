# Marketplace listing forms (read on 2026-11-11, in Morgane's logged-in Chrome)

Read only: nothing was saved or published.

## Vinted: https://www.vinted.fr/items/new (single page, fields appear after the category)
- Photos: `input[type=file][data-testid="add-photos-input"]` (multiple, jpeg/gif/png/webp)
- Title: `[data-testid="title--input"]` (name `title`)
- Description: `[data-testid="description--input"]` (textarea, name `description`)
- Category: button `[data-testid="catalog-select-dropdown-input"]` opens a menu with a search box `#catalog-search-input`.
  Typing e.g. "veste en jean" lists results `#catalog-search-<id>-result` with a path
  ("Vestes en jean / Femmes > Vêtements > Manteaux et vestes > Vestes", id 1079; Hommes 1224).
- After a category is chosen:
  - Brand: `[data-testid="brand-select-dropdown-input"]`, search `#brand-search-input`, options `brand-radio-<id>`
  - Size: `[data-testid="category-size-single-grid_chips-input"]`, tabs S/M/L · EU · UK · FR · IT · US,
    options `[data-testid="size-group-<g>-grid-option-<id>"]` (role checkbox, text = size)
  - Condition: `[data-testid="category-condition-single-list-input"]`, radios `condition-radio-<id>`:
    6 Neuf avec étiquette · 1 Neuf sans étiquette · 2 Très bon état · 3 Bon état · 4 Satisfaisant
    (same wording as The Sellist's "état")
  - Colour: `[data-testid="color-select-dropdown-input"]` (2 max), Material: `[data-testid="category-material-multi-list-input"]`
  - Price: `[data-testid="price-input--input"]` (name `price`)
  - Parcel size: radios `[data-testid="package_type_selector_{1,2,3}--input"]`
- Buttons: `upload-form-save-draft-button`, `upload-form-save-button` ("Ajouter" = publish). Never click.
- Menus open on real clicks; a plain `element.click()` from script did not open them.

## Vestiaire Collective (filled by vestiaire.js, read 2026-11-13)
- Step 1 https://fr.vestiairecollective.com/sell-clothes-online/: universe radios `name="universe"`,
  `<select id="preductAddCategory">` (48 types), brand `#depositForm__form__brands-input` + result buttons
  `[class*=optionsList__item]`. "Continuer" (`#vc-preduct-add-submit`) creates a draft: left to the seller.
- Drafts: /sell-clothes-online/product-drafts, each opens submit-an-item.shtml?id=<draft>.
- After step 1, "Continuer" goes to /proposer-un-article.shtml?id=<draft> on fr (translated DEPOSIT_FORM.CONTINUE.URL, seen 2026-11-17). Same form as submit-an-item.shtml.
- `#/informations`: comboboxes `#subcategory` `#material` `#color` `#pattern` (type to filter, options
  `#<id>-listbox [role=option]`), condition `#condition` (role=button, `#condition-listbox`:
  Jamais porté avec étiquette / Jamais porté / Très bon état / Bon état / Correct),
  size norm `<select>` (FR/UK/US/IT/International…) then `<select id="size">`. Invoice upload `#product-form-bill-7` (never use).
- `#/photos`: `input#file_upload` (multiple, jpeg/png, min 900×900), plus slot inputs `#newPic0..2`.
- `#/description`: `textarea#description` (+ optional dimensions). `#/price`: `input#priceField`.

## Leboncoin (filled by leboncoin.js, read 2026-11-13)
- Step 1 https://www.leboncoin.fr/deposer-une-annonce: title `input[name="subject"]`; after typing, suggested
  categories are buttons with aria-label "Choix N : catégorie X dans la famille Y" (clothes: Mode > Vêtements).
  Choosing one moves straight to step 2.
- Step 2: photos `input[type=file]` (image/*, multiple, up to 20) + comboboxes `input[role=combobox]` with
  `#<id>-toggle-button` and `#<id>-menu li[role=option]`: Univers, Taille ("38 - M"), Type de vêtement,
  Marque ("Sezane"), Couleur ("Bleu / Ciel"), État (Neuf avec étiquette / Neuf sans étiquette / Très bon état /
  Bon état / État satisfaisant). Leboncoin pre-fills most of them from the title.
- Step 3 (recap, then publish): `textarea[name="body"]` (Leboncoin writes its own AI text, kept as is), `input[name="price_cents"]`
  (shows a recommended range), address combobox `location`. Not read beyond this page.
- 2026-11-17: category suggestions are now `div[role=button][aria-label^="Choix N : catégorie"]` (were buttons).
  Univers is pre-filled by Leboncoin from the title alone and is often wrong: we always set it from our fiche
  (categorie "… homme/femme/enfant") before the other menus, since sizes and types depend on it. Men's sizes are
  plain letters (S, M, L…), women's are "38 - M".

## eBay: https://www.ebay.fr/sl/prelist/suggest (multi-step)
- Step 1: keyword box "Dites-nous ce que vous vendez" + "Rechercher".
- Step 2: matching catalogue item / category. Step 3: full form (creates a draft). Not read.

## Notes 2026-11-17
- Vinted: once photos are added, the colour (and sometimes material) menu shows a "Suggestions" row that
  repeats options ("Noir" twice). Press each name only once, or the second press unticks it.
- Vestiaire `#pattern` options: Uni, Zèbre, Python, Léopard, Ecossais, Pied-de-poule, Fleuri, Pois,
  Prince de Galle, Vichy, Rayures, Crocodile, Autre. Default Uni; a pattern only when the fiche names it as a word.

## 2026-11-17 · shoes (Baskets)
- Vinted: the size menu for shoes is `category-size-single-grid` (clothes: `category-size-single-grid_chips`). `size()` now finds any `[data-testid^="category-size-"][data-testid$="-input"]`. Options are role=checkbox with plain labels ("37", "37.5"); "37,5" is turned into "37.5".
- Vestiaire step 2 for shoes has no `#subcategory` (only #condition, #material, #color, #pattern, the size norm select and #size). The norm select offers EU / UK / US / IT / KR (no FR); EU sizes are "34" … "43" with halves.
- Vestiaire colour and material: each word of the fiche is tried in turn ("Zèbre noir et beige" → Noir), and unmatched text is cleared from the field.

## 2026-11-17 · Vestiaire brands
- Vestiaire's sell form loads every brand from `https://apiv2.vestiairecollective.com/deposit/brands?isoCountry=FR&x-siteid=1&x-language=fr&x-currency=EUR` (public, no login, about 1.8 MB, 17 189 brands). Each has `banned: true|false` (3 491 refused: Zara, H&M, Shein, Kiabi, Mango, Uniqlo…). Choosing a banned brand shows « Nous n'acceptons désormais plus d'articles de cette marque à la vente. »
- The extension (background.js `CHECK_BRAND`) keeps the list for a day and answers ok / refusee / inconnue. A few names exist twice (one refused, one accepted): accepted wins. If the list can't be loaded, the check lets Vestiaire through.

## 2026-11-20
- Vinted price (`price-input--input`) is a masked field ("35,00 €"). A value set through the native setter shows, but Vinted keeps "NaN €" and says « Le champ prix doit être supérieur ou égal à 1.0 ». `document.execCommand("insertText")` after focus + select is kept.
- Vestiaire step 1: the category list (`#preductAddCategory`) fills from Vestiaire's catalog after the page shows. step1 now waits for the options, checks the choice held, and retries on the next ticks (up to 30).
- Vinted price, follow-up: on Morgane's real runs (0.5.9) the field still showed "25,00 €" with the « doit être supérieur ou égal à 1.0 » error, though typing works whenever the tab is in front. The Vinted tab fills while the Leboncoin and Vestiaire tabs open over it. 0.5.10 types the price again the first time the seller comes back to the Vinted tab (focus / visibilitychange), when the tab was in the background during filling or the error shows.

## 2026-11-29 · guided onboarding (0.5.11)
- On install or update, background.js adds bridge.js to The Sellist tabs already open (`chrome.scripting.executeScript`), so the page sees the extension without a reload. A copy of the bridge left from the previous version stops answering (`chrome.runtime.id` is gone); 0.5.10 copies still answer FILL with an error, so the page waits 1.5 s for a better answer before using an error.
- Not logged in: when the job tab is on a non-form page before the form was ever seen (`job.formAt`), filler.js shows a short message on login pages (path/host has login, signin, connexion, auth… or a password field), and otherwise sends the tab back to `job.url` (twice at most, `job.back`). Not tested on a logged-out session.


## 2026-12-02 · Mes articles (0.5.12)
- PUBLISHED now also lands in `chrome.storage.local.pubLog` ({article, site, at, url}, last 300), when the job carries the page's `article` id. The url is kept only for a marketplace link (Vinted `/items/123`; other sites don't show the listing page after publishing).
- bridge.js posts `PUBLISHED_LIST` to the page on load, on every pubLog change, and when the page sends `GET_PUBLISHED`. The page (index.html, "Mes articles") marks the matching site "en ligne". Sold is always set by hand on the page.

## 2026-12-02 · security (0.5.13)
- bridge.js now runs only on `https://morganesebag-hub.github.io/The-Sellist/*` (and localhost for previews), not on every github.io page.
- background.js takes FILL only from that page (`sender.url`), and never trusts the page for addresses: `job.url` is always the site's own form URL (the tab is sent back there after login), `job.api` is always the real server. filler.js also checks the address before redirecting.
- 0.5.12 never got the article id from the page, so `pubLog` stayed empty: the page now sends `article` in the job.

## 2026-12-04 · open the extensions page (0.5.14)
- The update banner's "Ouvrir la page des extensions" button sends OPEN_EXTENSIONS; background.js opens `chrome://extensions/?id=…` (a web page is not allowed to). Older versions don't answer, so the page copies the address instead. EXT_VERSION in index.html stays 0.5.13: no banner is shown for this small change.

## 2026-12-06 · Vinted price again (0.5.15)
- The price was still lost on real runs. The 0.5.10 retry removed its listeners before checking the focused element, so a focus left in a menu's box (brand, colour…) cancelled it for good. Now each return to the Vinted tab types the price again (3 times at most) until the field shows it with no « prix doit » error; it waits only while the seller is typing in another text box.

## 2026-12-06 · brands not in the list (0.5.16)
- Vinted: typing an unknown brand in `#brand-search-input` shows « Sans marque » and « Utiliser "<texte>" comme marque » (role=radio). `brand()` takes the exact name, else that « Utiliser » option: the brand is kept as typed.
- Leboncoin: the Marque combobox (aria-labelledby → "Marque") renders only about 11 names at a time, so the brand is now typed into the box to filter (native setter + input event works). A name not in the list is wiped on blur; there is no free text, only « Autre ». An unknown brand gets « Autre » (the brand stays in the title and description).
- Checked live on 2026-12-06 with « Zyxw Atelier » and « Sandro », without publishing.

## 2026-12-09 · Belgium (0.5.17)
- Vinted accounts are per country: vinted.be is its own site (seen 2026-12-09: a France-only session on vinted.be/items/new lands on /member/register/select_type, English by default, with a "Where do you live?" picker). The page sends `pays` ("fr" | "be") in the job; background.js opens https://www.vinted.be/items/new for `pays: "be"`. vinted.be is in the content-script matches and in the address checks of background.js and filler.js.
- The Vinted form on vinted.be was not seen logged in. The filler matches French labels (condition, colours, materials, « Utiliser … comme marque », « prix doit »), so a Belgian seller needs Vinted set to French.
- Leboncoin is France only: the page hides it for Belgium.

## 2026-12-13 · Photos, material and price on Vestiaire (0.5.18)
- Vestiaire photos need 900 × 900 at least. The site resized to 1280 on the long side, so a 16:9 or
  9:16 photo came down to 720 on the short side and Vestiaire dropped it (seen with a tester's phone photos).
  The site now keeps 1200 px on the short side when it can, and the photos sent for filling are
  enlarged to 1000 px on the short side when they are smaller.
- Vinted materials (read 2026-12-13): Acier, Acrylique, Alpaga, Argent, Bambou, Bois, Cachemire, Caoutchouc,
  Carton, Coton, Cuir, Cuir synthétique, Cuir verni, Céramique, Daim, Denim, Dentelle, Duvet, Fausse fourrure,
  Feutre, Flanelle, Jute, Laine, Latex, Lin, Maille, Mohair, Mousse, Mousseline, Mérinos, Métal, Nylon,
  Néoprène, Or, Paille, Papier, Peluche, Pierre, Plastique, Polaire, Polyester, Porcelaine, Rotin, Satin,
  Sequin, Silicone, Soie, Toile, Tulle, Tweed, Velours, Velours côtelé, Verre, Viscose, Élasthanne.
  "Cuir synthétique" used to tick "Cuir" too; an option inside a longer matched one is now dropped, and
  common words are rewritten (jean → Denim, simili → Cuir synthétique, polyamide → Nylon, lycra → Élasthanne…).
- Vestiaire materials on a clothing draft (read 2026-12-13): Cachemire, Caoutchouc, Coton, Coton - elasthane,
  Cuir, Cuir exotique - …, Cuir vegan, Cuir verni, Denim, Dentelle, Eponge, Fourrure - …, Fourrure synthétique,
  Laine, Lin, Polyamide, Polyester, Soie, Suede, Synthétique, Tweed, Veau façon poulain, Velours, Vinyle,
  Viscose, À paillettes. Shoes/bags: a shorter list without Coton, Laine, Lin, Synthétique, Viscose.
  The fiche's words are rewritten to these names (daim → Suede, simili → Cuir vegan, nylon → Polyamide,
  élasthanne/acrylique → Synthétique, coton + élasthanne → Coton - elasthane).
- Vestiaire price: the seller's own price is now typed over Vestiaire's suggestion (Morgane's choice after
  a tester's feedback), and typed again for 8 s if Vestiaire puts its suggestion back (4 tries at most).
