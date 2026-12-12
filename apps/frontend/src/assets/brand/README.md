# Sapiovian brand assets

Identity: the **Folded compass** mark — four folded leaves pointing to every
direction of learning, meeting at one guiding star — with the handwritten Sapiovian
wordmark (Dancing Script Bold, SIL OFL) underlined by a brush stroke in the leaf
colours (teal → coral → amber), and **Your curiosity. Their calling.**

- `sapiovian-mark.svg`: the symbol for light surfaces (vector, no lettering).
- `sapiovian-mark-dark.svg`: the symbol for dark surfaces (brighter teal leaves).
- `sapiovian-mark.png`: 512 px raster of the light symbol.
- `sapiovian-lockup.png` / `sapiovian-lockup-dark.png`: symbol, wordmark and tagline
  (1736 × 468; the symbol sits in the left 324 px so it can be cropped for compact use).
- `sapiovian-logo.png`: same as the light lockup.
- `sapiovian-wordmark.png`: wordmark only, for places that cannot load web fonts.
- `favicon.ico`, `favicon-32.png`: browser icons (bare symbol).
- `apple-touch-icon.png`: home-screen icon (symbol on the dark ink tile).
- `sapiovian-artwork.json`: name, tagline, tile and accent colours used by the export.

In the apps, `BrandMark` shows the light or dark SVG for the active theme, and
`BrandLogo` pairs it with the live handwritten wordmark and stroke, so no colour filters are applied.
The admin portal shows `sapiovian-lockup-dark.png` in dark mode.

Run `npm run icons -w @native-sfu/desktop` from the repository root to re-export the
web assets, the admin portal copies in `apps/admin-portal/public/brand/`, and
`apps/desktop/resources/icon.{png,svg,ico,icns}`. The mark is defined as vector
paths in `apps/desktop/scripts/generate-icons.cjs`; export uses headless Chromium
and never opens the app.
