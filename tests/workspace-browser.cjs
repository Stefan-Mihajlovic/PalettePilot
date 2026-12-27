const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Used by the isolated extension harness in trial-browser.cjs.
module.exports = async function workspaceChecks(page, side) {
  page.setDefaultTimeout(4500);
  const choose = async (id, label) => {
    const trigger = page.locator('#' + id + ' + .dropdown');
    await trigger.click();
    const menu = page.locator('.dropdown-list:popover-open');
    await menu.getByRole('option', { name: label, exact: true }).click();
    assert.equal(await trigger.textContent(), label);
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  };
  const go = (name) => page.click(`[data-view-target="${name}"]`);
  const count = (selector) => page.locator(selector).count();
  const editHex = async (selector, hex) => {
    await page.click(selector);
    await page.fill('.editor-fields input', hex);
    await page.click('.editor-actions .primary');
    assert.equal(await count('.color-editor'), 0);
  };
  const download = async (selector, extension) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
    assert.equal(path.extname(file.suggestedFilename()), '.' + extension);
    const data = fs.readFileSync(await file.path());
    assert.ok(data.length > 0);
    return data;
  };
  await page.setViewportSize({ width: 400, height: 600 });
  await side.setViewportSize({ width: 320, height: 720 });
  // Exercise the welcome illustration in the popup and the narrow side panel.
  for (const surface of [page, side]) {
    await surface.emulateMedia({ reducedMotion: surface === side ? 'reduce' : 'no-preference' });
    const welcome = await surface.evaluate(() => {
      showProWelcome();
      const card = document.querySelector('.pro-welcome-content');
      const names = card.getAnimations({ subtree: true }).map((a) => a.animationName);
      return {
        fits: card.scrollWidth <= card.clientWidth && card.scrollHeight <= card.clientHeight,
        swatches: names.filter((name) => name === 'open-swatches').length,
        sparkles: names.includes('welcome-spark'),
      };
    });
    assert.deepEqual(welcome, {
      fits: true,
      swatches: surface === side ? 0 : 6,
      sparkles: surface === page,
    });
    await surface.keyboard.press('Escape');
    await surface.locator('#pro-welcome').waitFor({ state: 'hidden' });
  }
  await side.emulateMedia({ reducedMotion: 'no-preference' });
  for (const name of ['home', 'library', 'create', 'extract', 'accessibility', 'export']) {
    await side.click(`[data-view-target="${name}"]`);
    assert.ok(
      await side.locator('.workspace-view.active').evaluate((el) => el.scrollWidth <= el.clientWidth),
      name,
    );
  }
  assert.equal(await count('input[type=color]'), 0);
  await side.click('[data-view-target=create]');
  await side.click('[data-generator=random]');
  assert.ok(
    await side.locator('.workspace-view.active').evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await side.click('[data-generator=shades]');
  await side.click('#lab-color');
  await side.click('.editor-formats button:text("HSL")');
  assert.ok(
    await side
      .locator('.color-editor')
      .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
  );
  await side.click('.editor-cancel');
  await go('home');
  await side.click('[data-view-target=home]');
  const measurePicker = (surface) =>
    surface.evaluate(() => {
      const previous = pickedColors;
      try {
        const view = document.querySelector('[data-view=home]');
        const list = document.querySelector('#recent-colors');
        const spectrum = view.querySelector('.sv');
        return [0, 1, 6, 7, 12, 13].map((length) => {
          pickedColors = Array.from({ length }, (_, i) => '#' + (0x100000 + i).toString(16));
          renderHistory();
          return {
            height: list.offsetHeight,
            spectrumHeight: spectrum.offsetHeight,
            fits: view.scrollHeight <= view.clientHeight,
          };
        });
      } finally {
        pickedColors = previous;
        renderHistory();
      }
    });
  const withBanner = new Map();
  for (const surface of [page, side]) {
    const layout = await measurePicker(surface);
    withBanner.set(
      surface,
      layout.map((item) => item.spectrumHeight),
    );
    const [empty, one, six, seven, twelve, thirteen] = layout;
    assert.equal(empty.height, 0);
    assert.ok(one.height > 0 && one.height === six.height);
    assert.ok(seven.height > six.height && seven.height === twelve.height);
    assert.ok(thirteen.height > twelve.height);
    assert.ok(layout.slice(0, 5).every((item) => item.fits));
    assert.ok(await surface.locator('.picker > #whats-new:first-child').isVisible());
  }
  // One read moves the banner on both surfaces, including after a fresh launch.
  await page.focus('#whats-new');
  await page.keyboard.press('Enter');
  await page.locator('#release-notes[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.picker .sv:focus').waitFor();
  const archived = '[data-view=settings] > #whats-new:last-child';
  await side.locator(archived).waitFor({ state: 'attached' });
  await side.reload();
  await side.waitForFunction(() => isProActive);
  for (const surface of [page, side]) {
    assert.equal(await surface.locator('.picker #whats-new').count(), 0);
    const layout = await measurePicker(surface);
    assert.deepEqual(
      layout.map((item) => item.spectrumHeight),
      withBanner.get(surface),
    );
    await surface.click('#settings-button');
    await surface.locator(archived).waitFor();
    const version = await surface.evaluate(() => chrome.runtime.getManifest().version);
    for (const close of ['Escape', '.icon', '.primary', 'backdrop']) {
      await surface.click('#whats-new');
      const notes = surface.locator('#release-notes[open]');
      assert.equal(await notes.locator('.release-version').textContent(), 'v' + version);
      assert.ok(
        await notes.evaluate(
          (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
        ),
      );
      if (close === 'Escape') await surface.keyboard.press(close);
      else if (close === 'backdrop') await surface.mouse.click(2, 2);
      else await notes.locator(close).click();
      await notes.waitFor({ state: 'hidden' });
      assert.ok(await surface.locator('#whats-new:focus').count());
    }
    await surface.click('[data-view-target=home]');
  }
  // A scrolled tab keeps its divider when revisited, without affecting other tabs.
  await page.click('#settings-button');
  const settings = page.locator('[data-view=settings]');
  const divider = (visible) =>
    page.waitForFunction((expected) => {
      const line = getComputedStyle(document.querySelector('nav')).borderTopColor;
      return getComputedStyle(document.querySelector('.app-header')).boxShadow.includes(line) === expected;
    }, visible);
  await settings.evaluate((el) => (el.scrollTop = 4));
  await divider(true);
  await go('home');
  await divider(false);
  await page.click('#settings-button');
  await divider(true);
  await settings.evaluate((el) => (el.scrollTop = 0));
  await divider(false);
  await go('home');
  await page.click('#theme-button');
  await side.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  // Simulate only the native OS dialog, keeping the real extension handler and storage.
  await page.evaluate(() => {
    window.EyeDropper = class {
      async open() {
        return { sRGBHex: '#3773db' };
      }
    };
  });
  await page.click('#picker-btn');
  assert.equal(await page.inputValue('#color-value'), '#3773DB');
  await page.fill('#color-value', '#28567b');
  await page.press('#color-value', 'Enter');
  // Quick Pick must promote an existing color on both surfaces, even if it
  // was previously picked from the other one.
  const waitRecent = (surface, hex) =>
    surface.waitForFunction(
      (color) => document.querySelector('#recent-colors button')?.dataset.color === color,
      hex,
    );
  await waitRecent(side, '#28567B');
  await page.evaluate(() => {
    document.querySelector('#quickpick-input').click();
    navigator.clipboard.writeText = async (color) => {
      window.screenCopy = color;
    };
  });
  await page.click('#picker-btn');
  assert.equal(await page.evaluate(() => window.screenCopy), '#3773DB');
  await waitRecent(side, '#3773DB');
  await waitRecent(page, '#3773DB');
  assert.equal(await count('#recent-colors button'), 2);
  await page.evaluate(() => {
    document.querySelector('#quickpick-input').click();
    delete navigator.clipboard.writeText;
    delete window.screenCopy;
  });
  await side.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'palettePilotShortcutColorPicked', color: '#28567b' }),
  );
  await waitRecent(page, '#28567B');
  await waitRecent(side, '#28567B');
  assert.equal(await count('#recent-colors button'), 2);
  assert.equal(await count('select:visible'), 0);
  await choose('color-format', 'RGB');
  const format = page.locator('#color-format + .dropdown');
  await format.press('ArrowDown');
  await format.press('Escape');
  assert.equal(await format.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.inputValue('#color-value'), 'rgb(40, 86, 123)');
  await format.press('ArrowDown');
  await format.press('Enter');
  assert.equal(await page.inputValue('#color-format'), 'HSL');
  await page.click('.sv', { position: { x: 80, y: 60 } });
  await page.waitForFunction(() => pickedColors.length === 3);
  await page.locator('#recent-colors button').first().click();
  assert.equal(await count('.popup-values button'), 4);
  const before = await page.textContent('.popup-color-code');
  await page.click('.popup-swatch');
  assert.equal(await count('input[type=color]'), 0);
  assert.equal(await page.inputValue('.editor-fields input'), before);
  await page.click('.color-editor .sv', { position: { x: 52, y: 28 } });
  await page.press('.color-editor .hue input', 'ArrowRight');
  assert.notEqual(await page.inputValue('.editor-fields input'), before);
  await page.click('.editor-preview');
  assert.equal(await page.inputValue('.editor-fields input'), before);
  await page.click('.editor-sample');
  assert.equal(await page.inputValue('.editor-fields input'), '#3773DB');
  await page.keyboard.press('Escape');
  assert.equal(await count('.color-editor'), 0);
  assert.equal(await page.textContent('.popup-color-code'), before);
  assert.ok(await page.locator('.popup-swatch').evaluate((el) => el === document.activeElement));
  await page.click('.popup-swatch');
  await page.fill('.editor-fields input', 'ff');
  assert.ok(await page.isDisabled('.editor-actions .primary'));
  await page.fill('.editor-fields input', 'ff0000');
  await page.click('.editor-formats button:text("HSL")');
  await page.fill('.editor-fields [aria-label=H]', '120');
  await page.click('.editor-formats button:text("RGB")');
  assert.equal(await page.inputValue('.editor-fields [aria-label=G]'), '255');
  await page.fill('.editor-fields [aria-label=B]', '256');
  assert.ok(await page.isDisabled('.editor-actions .primary'));
  await page.fill('.editor-fields [aria-label=B]', '30');
  await page.press('.editor-fields [aria-label=B]', 'Enter');
  assert.equal(await page.textContent('.popup-color-code'), '#00FF1E');
  assert.equal(await page.textContent('#color-name'), 'Electric Green');
  assert.equal(await page.textContent('.popup-name span'), 'Electric Green');
  assert.equal(await page.textContent('.popup-values button:nth-child(2) strong'), 'rgb(0, 255, 30)');
  assert.equal(
    await page.inputValue('#color-value'),
    await page.textContent('.popup-values button:nth-child(3) strong'),
  );
  await page.keyboard.press('Escape');
  await page.waitForSelector('.color-popup-backdrop', { state: 'detached' });
  assert.equal(await page.locator('.app-shell').evaluate((el) => el.inert), false);
  assert.ok(
    await page
      .locator('#recent-colors button')
      .first()
      .evaluate((el) => el === document.activeElement),
  );
  await page.click('#save-history-palette');
  assert.equal(await count('[data-view="home"] .palette-strip'), 0);
  assert.equal(await count('#recent-colors button'), 3);
  await go('library');
  assert.equal(await count('.palette-mini-strip button'), 4);
  // Capture writes without touching the user's clipboard.
  await page.evaluate(() => {
    window.copiedColors = [];
    navigator.clipboard.writeText = async (text) => {
      window.copiedColors.push(text);
    };
  });
  const libraryColors = page.locator('.palette-mini-strip button');
  const firstHex = await libraryColors.first().getAttribute('data-color');
  const lastHex = await libraryColors.last().getAttribute('data-color');
  await libraryColors.last().click();
  await libraryColors.first().press('Enter');
  assert.deepEqual(await page.evaluate(() => window.copiedColors), [lastHex, firstHex]);
  assert.equal(await page.textContent('#toast'), 'Copied to clipboard.');
  assert.equal(await page.locator('.workspace-view.active').getAttribute('data-view'), 'library');
  await page.click('#undo-palette');
  assert.equal(await count('.palette-mini-strip button'), 1);
  await page.click('#redo-palette');
  await page.click('#new-folder');
  await page.fill('.folder-editor input', 'Project');
  await page.click('.folder-editor button[type=submit]');
  await page.click('#new-palette');
  await page.fill('#palette-name', 'Test colors');
  await editHex('#palette-color-picker', '5432ab');
  assert.match(await page.inputValue('#palette-colors'), /#5432AB/);
  await choose('palette-folder', 'Project');
  await page.click('#palette-editor button[type=submit]');
  await choose('folder-filter', 'Project');
  assert.equal(await count('.palette-card'), 1);
  await page.getByRole('button', { name: 'Copy #5432AB', exact: true }).click();
  assert.equal(await page.evaluate(() => window.copiedColors.at(-1)), '#5432AB');
  await page.evaluate(() => {
    delete navigator.clipboard.writeText;
    delete window.copiedColors;
  });
  await page.click('.favorite-button');
  await choose('folder-filter', '★ Favorites');
  assert.equal(await count('.palette-card'), 1);
  await go('create');
  await editHex('#lab-color', '#22aa99');
  assert.equal(await page.textContent('#lab-color-value'), '#22AA99');
  for (const mode of ['shades', 'harmony', 'theme', 'gradient']) {
    await page.click('[data-generator=' + mode + ']');
    assert.ok(await page.evaluate(() => generatedColors.length > 0));
  }
  const stop = await page.textContent('#gradient-stop-value');
  const undoDepth = await page.evaluate(() => gradientUndoStack.length);
  await page.click('#gradient-stop-color');
  await page.fill('.editor-fields input', '#FA3456');
  await page.click('.editor-cancel');
  assert.equal(await page.evaluate(() => gradientUndoStack.length), undoDepth);
  assert.equal(await page.textContent('#gradient-stop-value'), stop);
  await editHex('#gradient-stop-color', '#FA3456');
  assert.equal(await page.textContent('#gradient-stop-value'), '#FA3456');
  await page.evaluate(() => undoGradientChange());
  assert.equal(await page.textContent('#gradient-stop-value'), stop);
  await page.evaluate(() => redoGradientChange());
  assert.equal(await page.textContent('#gradient-stop-value'), '#FA3456');
  await choose('gradient-type', 'Radial');
  await page.click('[data-generator=harmony]');
  await choose('harmony-type', 'Triadic');
  await page.click('[data-generator=gradient]');
  await page.click('#gradient-track', { position: { x: 80, y: 25 } });
  assert.equal(await count('.gradient-stop-handle'), 4);
  await page.click('#remove-gradient-stop');
  assert.equal(await count('.gradient-stop-handle'), 3);
  await go('extract');
  assert.equal(await count('.pin'), 5);
  const sample = await page.locator('#extracted-colors button').first().textContent();
  await page.click('#image-preview', { position: { x: 240, y: 60 } });
  assert.notEqual(await page.locator('#extracted-colors button').first().textContent(), sample);
  await page.click('#more-colors');
  assert.equal(await count('.pin'), 6);
  await page.click('#fewer-colors');
  await page.click('#save-extraction');
  const saved = await page.evaluate(() => state.palettes.at(-1).colors);
  await page.click('#image-preview', { position: { x: 200, y: 40 } });
  assert.deepEqual(await page.evaluate(() => state.palettes.at(-1).colors), saved);
  await page.setInputFiles('#image-input', path.join(__dirname, '../icons/icon128.png'));
  await page.waitForFunction(
    () => document.querySelector('#extraction-source').textContent === 'icon128.png',
  );
  assert.ok((await count('.pin')) >= 2);
  const preview = await page.locator('#image-preview').boundingBox();
  assert.ok(preview.width > 0 && preview.width === preview.height, 'Square upload fits the preview');
  await go('accessibility');
  await editHex('#foreground-color', '#1abcde');
  await editHex('#background-color', '#fafafa');
  assert.equal(await page.inputValue('#foreground-hex'), '#1ABCDE');
  assert.equal(await page.inputValue('#background-hex'), '#FAFAFA');
  await page.click('#swap-contrast');
  await page.click('#foreground-color');
  assert.equal(await page.inputValue('.editor-fields input'), '#FAFAFA');
  await page.mouse.click(5, 5);
  assert.equal(await count('.color-editor'), 0);
  await page.fill('#foreground-hex', '#000000');
  await page.fill('#background-hex', '#FFFFFF');
  assert.equal(await page.textContent('.score-ratio strong'), '21.00:1');
  await choose('vision-mode', 'Tritanopia');
  assert.equal(await count('.vision-strip'), 2);
  await go('export');
  await choose('export-palette', 'Test colors');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const swatch = page.locator('#export-preview .strip-color').first();
  const width = await swatch.evaluate((el) => el.offsetWidth);
  await swatch.hover();
  await swatch.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  assert.ok(
    await swatch.evaluate((el) => {
      const label = getComputedStyle(el, '::after');
      return (
        label.content === JSON.stringify(el.dataset.color) &&
        Number(label.opacity) > 0 &&
        !el.title &&
        getComputedStyle(el).transitionProperty.includes('flex-basis')
      );
    }),
  );
  assert.ok((await swatch.evaluate((el) => el.offsetWidth)) > width);
  await page.mouse.move(2, 2);
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('#export-preview .strip-color'), '::after').opacity === '0',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#auto-tokens');
  assert.equal(await count('.color-well[data-token]'), 9);
  await editHex('[data-token=primary]', '#445566');
  assert.equal(await page.evaluate(() => state.semanticTokens.primary), '#445566');
  for (const fmt of ['css', 'txt', 'json', 'scss', 'csv', 'tailwind', 'svg', 'png', 'pdf', 'ase']) {
    await download('[data-format=' + fmt + ']', fmt === 'tailwind' ? 'js' : fmt);
  }
  // Reopen the workspace to test persisted data before the backup round trip.
  await page.reload();
  await page.waitForFunction(() => proPlan === 'lifetime');
  assert.equal(await page.evaluate(() => state.semanticTokens.primary), '#445566');
  console.log(
    'PASS: custom color editors, keyboard, formats, cancel, palette, gradient undo, contrast and token persistence.',
  );
  await page.click('#settings-button');
  await choose('quick-export-format', 'JSON · Pro');
  const backup = await download('#backup-data', 'json');
  await page.click('#settings-button');
  await go('home');
  await page.click('#clear-history');
  assert.equal(await count('#recent-colors button'), 0);
  await page.click('#settings-button');
  await page.setInputFiles('#import-data', {
    name: 'restore.json',
    mimeType: 'application/json',
    buffer: backup,
  });
  await page.waitForFunction(() => pickedColors.length === 3);
  await page.reload();
  await page.waitForFunction(() => proPlan === 'lifetime');
  assert.equal(await count('#recent-colors button'), 3);
  assert.equal(await count('.palette-card'), 3);
  assert.equal(await page.inputValue('#quick-export-format'), 'json');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const motion = await page.evaluate(() => {
    const effects = (scope) =>
      Array.from(
        document.querySelector(scope).getAnimations({ subtree: true }),
        (a) => a.animationName || a.transitionProperty,
      );
    const result = { entrances: [] };
    document.querySelector('#theme-button').click();
    result.theme = effects('#theme-button svg');
    document.querySelector('#settings-button').click();
    result.gear = effects('#settings-button svg');
    result.settings = document.querySelector('.workspace-view.active').dataset.enter;
    document.querySelector('#settings-button').click();
    for (const view of ['library', 'create', 'extract', 'accessibility', 'export', 'home']) {
      switchView(view);
      result[view] = effects('.nav-item.active svg');
      const current = document.querySelector('.workspace-view.active');
      const transitions = document.getAnimations().filter((a) => a.animationName === 'view-enter');
      result.entrances.push([
        current.dataset.enter,
        transitions.length,
        transitions[0]?.effect.target === current,
      ]);
    }
    document.querySelector('#color-format + button').click();
    result.menu = effects('.format .dropdown-list');
    dropdowns.close();
    document.querySelector('#color-details').click();
    result.card = effects('.color-popup-backdrop').length;
    return result;
  });
  assert.ok(motion.theme.includes('transform') && motion.gear.includes('transform'));
  assert.equal(motion.settings, 'vertical');
  assert.deepEqual(
    motion.entrances,
    ['right', 'right', 'right', 'right', 'right', 'left'].map((direction) => [direction, 1, true]),
  );
  assert.equal(motion.library.filter((a) => a === 'book-land').length, 3);
  assert.ok(motion.create.includes('star-turn') && motion.create.includes('twinkle'));
  for (const name of ['home', 'extract', 'accessibility', 'export']) assert.ok(motion[name].length, name);
  assert.ok(motion.card > 0 && motion.menu.includes('transform'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('.color-popup-backdrop', { state: 'detached' });
  await page.hover('#open-side-panel');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.panel-pane')).opacity > 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await go('library');
  await page.click('#theme-button');
  await page.click('#settings-button');
  assert.equal(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => a.animationName === 'view-enter' || a.effect.target.closest('header,nav')).length,
    ),
    0,
  );
  await go('home');
  await page.click('#color-details');
  assert.equal(await page.locator('.color-popup-backdrop').evaluate((el) => el.getAnimations().length), 0);
  await page.keyboard.press('Escape');
  console.log(
    'PASS: transitions, header icons, motion for all six tabs, color dialog, dropdowns, keyboard focus and reduced motion.',
  );
  console.log(
    'PASS: popup, side panel, picker, library, generation, extraction, contrast, ten export formats and backup restore.',
  );
};
