# Dubi Nanda Dhakal - portfolio website

A single-page academic portfolio for **Prof. Dr. Dubi Nanda Dhakal**, professor of
linguistics at the Central Department of Linguistics, Tribhuvan University.

No framework and no build step. The content editor at `/admin.html` uses small
serverless functions in `api/` and a private Vercel Blob store, so the site must be
hosted on **Vercel**.

```
├── index.html            # page structure
├── admin.html            # content editor with live preview
├── api
│   ├── session.js         # sign in / sign out
│   ├── content.js         # read and publish content (editor only)
│   ├── site.js            # published content for the public page
│   ├── photo.js           # uploaded portraits
│   └── _lib.js, _store.js # shared helpers, storage
├── assets
│   ├── css/               # styles.css (site), admin.css (editor)
│   ├── js/data.js         # starting content, used until the first publish
│   ├── js/main.js         # rendering + interactions
│   ├── js/admin.js        # editor
│   └── img/
└── README.md
```

## Editing the website (no coding)

1. Open `https://<the website address>/admin.html` and enter the password.
2. Change anything. The preview shows the result; nobody else can see it yet.
3. Press **Publish to website**. Within seconds the editor says "Your changes are on the website".

**Undo** steps back, **Cancel all changes** returns to the published website, and
**Colours and settings > Save or load a copy** saves
the content as a file.

## Hosting setup (already done for the live site)

- Vercel project `portfolio-1`, with the private Blob store `website-content` connected.
- Environment variable `ADMIN_PASSWORD` (Production, at least 12 characters). Changing
  it and redeploying signs everyone out.
- Deploy code changes with `npx vercel deploy --prod` from this folder. Published
  content lives in the Blob store, so deploying code does not overwrite it.

Never put the password in this repository; it is public.

To bring back an older version, download a copy from `history/` in the Blob store
(Vercel > Storage > website-content), then use **Colours and settings > Save or load a copy** and publish.

## Content format

Published content has the same format as `assets/js/data.js`. Once something has been
published, change content in the editor: edits to `data.js` no longer show on the site.
Each publication is one object:

```json
{ "year": 2024, "type": "article",
  "title": "A phylogenetic study of South-Western Tibetic",
  "authors": "D. N. Dhakal, J.-M. List and S. Roberts",
  "venue": "Journal of Language Evolution 9(1-2), 14-28",
  "cites": 6, "featured": true,
  "url": "https://academic.oup.com/jole/article/9/1-2/14/7850294" }
```

- `type`: `"book"`, `"article"`, `"report"` or `"conference"` (drives the filter tabs)
- `featured: true`: the item shows in the default view before "Show all publications"
- `cites`: optional Google Scholar citation count
- `url`: optional link (DOI or publisher page). Omit it and the entry is plain text.

Writing the author string as `D. N. Dhakal` makes that name bold automatically.

## Things to confirm before publishing

1. **Email address** - currently `dubinanda.dhakal@fohss.tu.edu.np`. Verify the
   current institutional address.
2. **Devanagari name** - currently `दुबिनन्द ढकाल` in the hero. Adjust the spelling
   if a different form is preferred, or set `nameDevanagari: ""` to hide it.
3. Skim the publications list against Google Scholar and add DOIs where wanted.

## Optional: self-host the fonts

The page loads **Newsreader** and **IBM Plex Sans** from Google Fonts. For a fully
self-contained site, download the WOFF2 files, drop them in `assets/fonts/`, add
`@font-face` rules at the top of `styles.css`, and remove the two `fonts.googleapis.com`
`<link>` tags from `index.html`.

## Accessibility & behaviour

- Works without JavaScript (shows a short bio and a Google Scholar link).
- Light / dark themes follow the system setting; the sun/moon button overrides and
  remembers the choice.
- Respects `prefers-reduced-motion` (all scroll reveals and smooth scrolling turn off).
- Keyboard navigable, skip link, semantic landmarks, visible focus rings.
- `Ctrl/Cmd + P` prints a clean version with the full publication list expanded.
