# Dubi Nanda Dhakal - portfolio website

A single-page academic portfolio for **Prof. Dr. Dubi Nanda Dhakal**, professor of
linguistics at the Central Department of Linguistics, Tribhuvan University.

The public page is static: no framework, no build step, no dependencies. The
content editor at `/admin.html` uses two small serverless functions in `api/` to
sign in and publish, so the site must be hosted on **Vercel**.

```
├── index.html            # page structure
├── admin.html            # content editor with live preview
├── api
│   ├── session.js         # sign in / sign out
│   ├── content.js         # read and publish content (commits to GitHub)
│   └── _lib.js            # shared helpers
├── assets
│   ├── css/               # styles.css (site), admin.css (editor)
│   ├── js/data.js         # ALL CONTENT. Written by the editor.
│   ├── js/main.js         # rendering + interactions
│   ├── js/admin.js        # editor
│   └── img/
└── README.md
```

## Editing the website (no coding)

1. Open `https://<the website address>/admin.html` and enter the password.
2. Change anything. The preview shows the result; nobody else can see it yet.
3. Press **Publish**. After about a minute the editor says "Your changes are live".

**Undo** steps back, **Discard changes** returns to the published website, and
**Export backup** / **Import backup** save and load a copy of the content.

## One-time setup

1. **Vercel**: the project must be connected to this GitHub repository (Project >
   Settings > Git), with `main` as the production branch. Every publish is a commit,
   and Vercel redeploys on each commit.
2. **GitHub token**: while signed in as the repository owner, go to Settings >
   Developer settings > Fine-grained tokens > Generate new token. Choose *Only select
   repositories* > this repository, and *Contents: Read and write*. Note the expiry
   date: publishing stops when the token expires, until it is replaced.
3. **Vercel environment variables** (Project > Settings > Environment Variables,
   Production only):
   - `ADMIN_PASSWORD`: at least 12 characters, long and not used anywhere else
   - `GITHUB_TOKEN`: the token from step 2
   - `GITHUB_REPO` (`owner/name`) and `GITHUB_BRANCH`: only if they differ from
     `roshan080bct036-coder/website-short` and `main`
4. **Redeploy** once so the variables take effect.

Never put the password or the token in this repository; it is public.

To bring back an older version, revert the matching "Update website content from the
editor" commit on GitHub. Changing `ADMIN_PASSWORD` signs everyone out.

## Content format

Everything on the page comes from `assets/js/data.js`. It can be edited by hand, but
the part after `window.SITE =` must stay valid JSON (double quotes, no comments).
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
