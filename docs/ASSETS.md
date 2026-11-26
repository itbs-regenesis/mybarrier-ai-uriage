# Assets and provenance

Brand assets (logo, product photography, hero background) remain the property of URIAGE (Laboratoires Dermatologiques d'Uriage). They are used only for this internal Guardian consultation tool, pending Brand approval (`OPEN_ITEMS.md` O06).

## Extracted from the prototype

Source: `../URIAGE_Skin_Barrier_Check_Standalone.html` (embedded base64 `data:` URIs, all declared as `image/png`). Extracted 2026-11-26 with a script that decodes each URI and de-duplicates by SHA-256. 13 URIs gave 10 unique files: the three hero product images are the same bytes as `product-thermal`, `product-serum`, and `product-gel`. Two files declared as PNG are in fact JPEG and were saved with a `.jpg` extension.

| File (`public/assets/`) | Used in prototype as | Format, size | SHA-256 (first 16) |
|---|---|---|---|
| `hero-background.png` | Welcome hero background (CSS) | PNG 1920x1080, 3,445,554 B (not committed, D049) | `66a7587f1567c178` |
| `logo-uriage.png` | Top bar logo, alt "URIAGE Eau Thermale" | PNG 595x223, 12,244 B | `c4f4f850ab322146` |
| `product-thermal.png` | `products.thermal` and hero image | PNG 153x550, 80,473 B | `eeacebc41e302055` |
| `product-serum.png` | `products.serum` and hero image | PNG 200x393, 47,043 B | `14117d33946fb569` |
| `product-gel.png` | `products.gel` and hero image | PNG 176x550, 58,216 B | `1834b374e2c01462` |
| `product-bariederm.png` | `products.bariederm` | PNG 190x550, 95,514 B | `28817f9f6200bab6` |
| `product-hyseac-clean.png` | `products.hyseacClean` | PNG 294x550, 138,967 B | `6177be215556747e` |
| `product-hyseac3.jpg` | `products.hyseac3` | JPEG 378x529, 13,391 B | `4b9db302787ee653` |
| `product-depiderm.jpg` | `products.depiderm` | JPEG 365x547, 21,526 B | `de3859e405b7a831` |
| `product-xemose.png` | `products.xemose` | PNG 251x550, 84,719 B | `331a70b2fd77eb47` |

Planned in Phase 1 (D049): an optimised WebP of the hero background; the original stays reproducible from the prototype.

## Authored for this project (Phase 2)

Question illustrations and profile visuals in `public/illustrations/`: original SVG authored in code, no stock, no traced artwork, no real faces, no third-party characters.

## Third-party runtime files (Phase 4)

MediaPipe Tasks Vision WASM and the Face Landmarker model, self-hosted under `public/vendor/mediapipe/`. Package `@mediapipe/tasks-vision` (npm, license Apache-2.0, checked 2026-11-26, version 1.2.3). Model source URL, version, and license are recorded here when downloaded.
