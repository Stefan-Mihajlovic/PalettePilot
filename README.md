<h1>
  <img src="./icons/icon128.png" alt="Palette Pilot logo" width="48" height="48" align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/palette-pilot-wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/palette-pilot-wordmark-light.svg">
    <img src="./assets/palette-pilot-wordmark-light.svg" alt="Palette Pilot" height="48" align="center">
  </picture>
</h1>

Palette Pilot is a local-first browser color workspace. Version 3 brings a live color editor, a bottom navigation bar, keyboard-accessible menus, and light and dark themes to the popup and side panel. Existing local palettes, history, preferences, and license data use the same storage keys as version 2.

## Picking colors

Use the saturation and brightness field, hue slider, or HEX input to make a color. Select a recent color for its details, or use the format menu and copy button for the current value.

Select a swatch in Color details, Create, Contrast, or Export’s semantic tokens, or click + in the Library palette editor to open the shared color editor. Enter HEX, RGB, or HSL values, or adjust the spectrum. The split preview compares the original and new colors. Click it to reset, choose Apply to confirm, or press Esc to discard the draft.

Hover over a palette strip in Library or Export to see a color’s HEX value. Click a color to copy its HEX value, or focus it with Tab and press Enter.

The toolbar popup closes before picking from a supported web page. On restricted pages, a temporary tab displays a local capture of the visible page. Click a pixel to sample it, press Space to use the system eyedropper when available, or press Esc to cancel. The temporary view closes when finished. If tab capture and injection are both unavailable, the popup shrinks for native selection.

In Extract, use the sample artwork or open, drop, or paste an image. Drag the markers or use arrow keys to adjust samples. Choose up to ten colors. The page button extracts CSS colors and tokens from the active tab.

## Smart color names and random palettes

The picker shows a local name for each color based on its hue, saturation and lightness. Click the name in Color details to copy it. Similar shades can share a name. Use HEX for the exact color.

Open **Create → Random** to generate five colors. Click a lock to keep that color in place, then press **Space** or choose **Generate palette**. The back button restores the previous palette. Click a name to edit the color or its HEX code to copy it. The extension keeps the latest draft and locks on this device. **Save palette** opens the Library editor where you can rename it and choose a folder.

## Free

- Unlimited color picking
- Smart color names and random palettes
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
- `node tests/popup-browser.cjs` checks a real toolbar popup, restricted-page selection, and saved history in a temporary Chromium or Edge profile. It requires a browser with the CDP extension action command.
- Load this directory as an unpacked extension. Include `assets/`, `icons/`, and the runtime scripts, HTML, CSS, license and manifest in release archives. The standalone `redesign/` prototype is excluded.

## License

DM Sans and Lucide icons are distributed under their respective licenses in `assets/`.

Copyright (c) 2023-2026 Stefan Mihajlovic. Palette Pilot is proprietary software and all rights are reserved. No permission is granted to use, copy, modify, or distribute its source code. See the [LICENSE](./LICENSE) file for the full terms.
