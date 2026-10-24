<h1>
  <img src="./icons/icon128.png" alt="Palette Pilot logo" width="48" height="48" align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/palette-pilot-wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/palette-pilot-wordmark-light.svg">
    <img src="./assets/palette-pilot-wordmark-light.svg" alt="Palette Pilot" height="48" align="center">
  </picture>
</h1>

Palette Pilot is a local-first browser color workspace. Version 2 keeps the fast screen picker and adds saved palettes, creation tools, extraction, accessibility analysis, semantic tokens, side-panel mode, and production-ready exports.

## Free

- Unlimited color picking
- HEX, RGB, HSL, and OKLCH values
- Twelve recent colors
- Quick copy
- Persistent dark and light appearance
- One saved palette
- Basic contrast checking
- TXT and CSS export

## Pro trial — 14 days

In Settings → Palette Pilot Pro, choose **Start my 14-day trial** to unlock every Pro tool. The trial starts only when requested, requires no card and never charges automatically. The remaining time and end date are shown in Settings; **End trial now** ends access permanently for that installation.

Expiry or cancellation restores Free limits without deleting palettes, folders or history. Paid lifetime access always takes priority. A signed trial works offline until its original deadline and also unlocks the side panel and browser-wide shortcuts.

Trials use the shared Cloudflare licensing API (`palette_pilot_pro`) and are limited per installation. Reinstalling or clearing extension storage can create a new installation; this is not an account-based trial limit.

## Pro — $9.99 lifetime

- Unlimited named palettes and folders
- Page extraction plus image choose, paste, and drag-and-drop
- Shade, tint, harmony, multi-stop linear/radial/angular gradient, and light/dark theme generation
- Pro Edge/Chrome-wide keyboard shortcuts with platform-aware defaults and remapping through browser extension settings
- Complete accessibility studio and color-blindness simulation
- Semantic color tokens
- Side-panel workspace
- CSV, CSS, SCSS, Tailwind, JSON, SVG, PNG, ASE, and PDF exports
- Local backup and import
- Up to three active installations
- All future Pro updates

Palette data stays in local extension storage. Image analysis happens locally. Page extraction runs only after the user invokes Palette Pilot on the active page.

## Development checks

- `node --test tests/*.test.cjs` checks signatures, expiry, opt-in, cancellation, offline access, concurrent responses and paid precedence.
- `node tests/trial-browser.cjs` runs an isolated unpacked Chromium extension against a mocked API with disposable signing keys. Requires Playwright and its Chromium browser. Set `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` if using an existing installation. Production files, browser profiles and licenses are untouched.
- Load this directory as an unpacked extension to try the production integration. Include `licensing.js` when packaging the extension.

## License

Copyright (c) 2023-2026 Stefan Mihajlovic. Palette Pilot is proprietary software and all rights are reserved. No permission is granted to use, copy, modify, or distribute its source code. See the [LICENSE](./LICENSE) file for the full terms.
