---
name: flux-os-release
description: >-
  Verify TypeScript, unit tests, Vite build, compiled GitHub Pages bundles, and Service Worker cache bumps before pushing FLUX-OS updates. Use whenever changes to src/ are ready to build or deploy to GitHub Pages.
---

# FLUX-OS Build & GitHub Pages Sync

## Steps
1. Run typecheck: `npx tsc --noEmit`
2. Run all unit tests: `npx tsx --test src/components/*.test.ts src/utils/*.test.ts`
3. Bump version (`vX.Y.Z` / `flux-vX.Y.Z`) in `index.html`, `sw.js`, and `public/sw.js` (and `README.md` if documentation changed).
4. Run production build: `npm run build`
5. Sync compiled static assets loaded by GitHub Pages (`./compiled/app.js` & `./compiled/app.css`):
   - Copy `dist/assets/index-*.js` to `compiled/app.js` and `public/compiled/app.js`.
   - Copy `dist/assets/index-*.css` to `compiled/app.css` and `public/compiled/app.css`.
   - Verify SHA-256 hashes match across `dist/assets/`, `compiled/`, and `public/compiled/`.
6. Start or confirm a live local preview server (`npx vite preview --port 4173 --host localhost` as a daemon if not already running) and include the exact `http://localhost:<port>/` link in the response so the user can inspect the build immediately.
7. Commit staged changes and push to `origin main` only when requested by the user.
