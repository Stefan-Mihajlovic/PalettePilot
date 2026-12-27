# Palette Pilot store artwork

Use the five numbered PNGs in `screenshots/` in order for both stores. Each is 1280 × 800. The two files in `promos/` are the 440 × 280 small tile and 1400 × 560 marquee or large tile. Upload the matching logo from `icons/` for each store. Both store icons fill the canvas with no extra padding. The installed toolbar icons are unchanged.

See the [Chrome Web Store image guide](https://developer.chrome.com/docs/webstore/images) and [Microsoft Edge listing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension).

## Rebuild

Run `node store/source/render.cjs` from the repository root with Playwright and Chromium installed. To choose another Chromium executable, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. The script uses a disposable browser context and serves the local extension files through Playwright. It loads example data, captures the live interface, then renders the store images and `preview.png`.

Run `node store/source/render.cjs --icons-only` to export just the store icons from the SVG and check for gaps in the artwork.

The English headlines and artwork are in `source/layout.html`. The Extract example uses an original AI-generated illustration, `source/Golden-Cove.png`. The example colors are sampled by the extension. Keep the source and preview out of the store upload.

To refresh the artwork archive, run the following from the repository root.

```sh
(cd store && zip -X -q ../releases/PalettePilot-3.0.0-store.zip screenshots/*.png promos/*.png icons/*.png)
```
