# Photo Ring — Google Drive Photo Ring

A zero-backend static site (Vite + Vanilla JS) ported from `ui-collections/photo-ring`
in [create-photo-flipbook-ui](https://github.com/HaichaoLihc/create-photo-flipbook-ui).
Visitors paste a public Google Drive **folder** link and browse its photos in the
animated ring — no uploads, accounts, or server. Ported: Flat / Tilt / Ring / Gallery
layouts (`src/layout.js`), wheel/drag/touch + keyboard physics, photo-stack ghosts,
and browsing-position preservation when switching layouts.

## Run locally
```bash
cp .env.example .env   # then fill in VITE_GOOGLE_API_KEY
npm install
npm run dev            # http://localhost:5173
npm run build          # production build into dist/
npm run preview
```

## Get a free Google Drive API key
1. Google Cloud Console → create/select a project → **APIs & Services → Library →
   Google Drive API → Enable**.
2. **APIs & Services → Credentials → Create credentials → API key.**
3. Restrict it: **API restrictions → Google Drive API**; **Application restrictions →
   HTTP referrers** and add your domains, e.g. `localhost/*`, `your-site.netlify.app/*`,
   `yourusername.github.io/*`.
4. Put it in `.env` as `VITE_GOOGLE_API_KEY=...` locally, or as a hosting secret in production.
   (Browser keys are visible to visitors by design — the referrer restriction is what protects yours.)

Sharing folders: in Drive, set the folder to **General access → Anyone with the link → Viewer**.

## How it works
- Paste any Drive folder link (`/drive/folders/…`, `/drive/u/0/folders/…`, `/open?id=…`, or a raw ID) → **Preview**.
- On load, `?folder=<ID>` wins, then `VITE_DEFAULT_DRIVE_FOLDER_ID`, then built-in sample cards.
- **Copy Link** copies a shareable `?folder=` deep link. Click any photo for the full-screen lightbox
  (←/→, swipe, Esc; "Open original in Drive" included).

## Deploy
**Netlify:** import the repo (build command `npm run build`, publish `dist` — see `netlify.toml`),
add env var `VITE_GOOGLE_API_KEY` in Site settings → Environment variables. Or:
```bash
npm install -g netlify-cli && npm run build && netlify deploy --prod --dir dist
```
**GitHub Pages:** Settings → Pages → Source: **GitHub Actions**, add secret
`VITE_GOOGLE_API_KEY` (Settings → Secrets and variables → Actions), then push to `main` —
`.github/workflows/deploy.yml` builds and deploys. Vite uses a relative base (`./`) so it works
on project subpaths like `username.github.io/repo/`.

## Files
`src/main.js` ring engine + lightbox · `src/layout.js` layout geometry ·
`src/utils/parseDriveLink.js` URL parser · `src/services/googleDrivePhotos.js` Drive API v3 fetcher (paginated, `sz=w1000`/`w2000` thumbnails with `lh3.googleusercontent.com` fallback) · `public/placeholders/` sample SVGs.
