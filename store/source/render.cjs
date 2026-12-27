// Render from the project sources with Playwright, without a browser profile or server.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const out = path.dirname(__dirname);
const version = require('../../manifest.json').version;
const recent = [
  '#F21A69',
  '#FF784E',
  '#FFCA4D',
  '#59DBC0',
  '#24B9F1',
  '#6361EF',
  '#231849',
  '#9C77FC',
  '#FFA7C7',
  '#FE9677',
  '#FFECB8',
  '#1E77EA',
];
const random = ['#342586', '#7961FF', '#FBA7DB', '#FF5056', '#FFAC40'];
const tones = ['#211356', '#BDACFF', '#FFF1BD'];
const tokens = ['#046951', '#2D354D', '#F45377', '#FFAA4B', '#FFE595', '#71DBBE'];
const shots = ['01-picker', '02-extract', '03-create', '04-contrast', '05-export'];
const origin = 'http://localhost/';
async function localPage(browser, width, height, scale = 1) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    reducedMotion: 'reduce',
  });
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin + '/' !== origin) return route.abort();
    const file = path.join(root, decodeURIComponent(url.pathname));
    return file.startsWith(root + path.sep) && fs.existsSync(file)
      ? route.fulfill({ path: file })
      : route.abort();
  });
  return page;
}
async function capture(browser) {
  const page = await localPage(browser, 400, 600, 2.3);
  await page.addInitScript(
    ({ version, random, recent }) => {
      localStorage.setItem('palettePilotLastViewedRelease', version);
      localStorage.setItem('colors-list', JSON.stringify(recent.slice().reverse()));
      localStorage.setItem(
        'palettePilotRandomDraft',
        JSON.stringify({ colors: random, locks: [false, true, false, true, false] }),
      );
    },
    { version, random, recent },
  );
  await page.goto(origin + 'index.html');
  const views = [];
  const take = async () => {
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    const png = await page.screenshot();
    views.push('data:image/png;base64,' + png.toString('base64'));
  };
  const view = async (name, theme, colors) => {
    await page.evaluate(
      ({ name, theme, colors }) => {
        applyTheme(theme);
        if (colors) {
          state.palettes = [
            {
              id: 'demo',
              name: name === 'export' ? 'Mint Sorbet' : 'After Hours',
              colors,
              folderId: 'default',
            },
          ];
          state.activePaletteId = 'demo';
        }
        switchView(name);
      },
      { name, theme, colors },
    );
  };
  // Show free features without the Pro badge, and mark Pro features throughout.
  await page.evaluate(() => applyProState(false));
  await take();
  await page.evaluate(() => applyProState(true));
  await view('extract', 'light');
  await page.setInputFiles('#image-input', path.join(__dirname, 'Golden-Cove.png'));
  await page.waitForFunction(
    () => document.querySelector('#extraction-source').textContent === 'Golden-Cove.png',
  );
  const box = await page.locator('#image-preview').boundingBox();
  const pins = [
    [0.33, 0.35],
    [0.535, 0.21],
    [0.178, 0.565],
    [0.65, 0.72],
    [0.071, 0.373],
  ];
  for (const [i, [x, y]] of pins.entries()) {
    const pin = page.locator('.image-stage .pin').nth(i);
    const b = await pin.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 5 });
    await page.mouse.up();
  }
  const samples = await page.locator('#extracted-colors button').allTextContents();
  console.log('Extracted colors', samples);
  await take();
  await page.evaluate(() => applyProState(false));
  await view('create', 'dark');
  await page.click('[data-generator=random]');
  await take();
  await page.evaluate(() => applyProState(true));
  await view('accessibility', 'light', tones);
  await page.fill('#foreground-hex', tones[2]);
  await page.fill('#background-hex', tones[0]);
  await page.locator('#background-hex').blur();
  const contrast = await page.locator('.score-ratio strong').textContent();
  await take();
  await view('export', 'dark', tokens);
  await page.click('#auto-tokens');
  await page.locator('#toast').waitFor({ state: 'hidden' });
  await take();
  await page.close();
  return { views, random, pins, samples, contrast, tones, tokens, recent };
}

async function renderIcons(browser) {
  // Export the vector directly, independent of viewport changes and screenshot tiling.
  const page = await localPage(browser, 400, 400);
  await page.goto(origin + 'store/source/layout.html');
  for (const [name, size] of [['chrome-128', 128], ['edge-300', 300]]) {
    const png = await page.evaluate(async (size) => {
      const logo = new Image();
      logo.src = '../../icons/palette-pilot.svg';
      await logo.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(logo, 0, 0, size, size);
      const pixels = ctx.getImageData(0, 0, size, size).data;
      const alpha = (x, y) => pixels[(y * size + x) * 4 + 3];
      for (let i = 0; i < size; i++) {
        if (alpha(size / 2, i) !== 255 || alpha(i, size / 2) !== 255) {
          throw new Error('Unexpected logo transparency on center line at ' + i);
        }
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, size);
    fs.writeFileSync(path.join(out, 'icons', name + '.png'), Buffer.from(png, 'base64'));
  }
  await page.close();
}

async function render(browser, data) {
  const page = await localPage(browser, 1280, 800, 2);
  await page.goto(origin + 'store/source/layout.html');
  async function shot(file, width, height, mode, index = 0) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      async (args) => {
        window.draw(args);
        await Promise.all(Array.from(document.images, (img) => img.decode()));
        await document.fonts.ready;
        const copy = document.querySelector('h1');
        if (copy && copy.scrollWidth > copy.clientWidth) throw new Error('Headline too wide');
      },
      { mode, index, ...data },
    );
    await page.screenshot({
      path: path.join(out, file + '.png'),
      scale: 'css',
    });
    console.log(file);
  }
  for (const [index, name] of shots.entries()) await shot('screenshots/' + name, 1280, 800, 'slide', index);
  await shot('promos/small-440x280', 440, 280, 'promo');
  await shot('promos/marquee-1400x560', 1400, 560, 'promo');
  await shot('preview', 1304, 1294, 'overview');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  try {
    await renderIcons(browser);
    if (process.argv.includes('--icons-only')) return;
    const data = await capture(browser);
    await render(browser, { ...data, shots });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
