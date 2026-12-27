// Test a real toolbar invocation (and its temporary activeTab grant), not index.html in a tab.
// The CDP extension action is available in recent Chromium builds with a disposable profile.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');
(async () => {
  const dir = path.resolve(__dirname, '..');
  const browser = await chromium.launchPersistentContext('', {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    channel: 'chromium',
    headless: true,
    args: [
      '--enable-unsafe-extension-debugging',
      `--disable-extensions-except=${dir}`,
      `--load-extension=${dir}`,
    ],
    viewport: { width: 1050, height: 720 },
  });
  try {
    browser.setDefaultTimeout(6500);
    await browser.route('https://tvm-licensing-api-prod.optiflowzoffice.workers.dev/**', (r) => r.abort());
    const worker = browser.serviceWorkers()[0] || (await browser.waitForEvent('serviceworker'));
    const first = browser.pages()[0];
    await first.goto('chrome://extensions/');
    const original = first.url();
    const id = worker.url().split('/')[2];
    const cdp = await browser.browser().newBrowserCDPSession();
    const targets = async (type) =>
      (await cdp.send('Target.getTargets', { filter: [{ type }] })).targetInfos;
    const tab = (await targets('tab')).find((t) => t.url === original);
    await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
    let popup;
    for (let i = 0; i < 50 && !popup; i++) {
      await pause(60);
      popup = (await targets('page')).find((t) => t.url === `chrome-extension://${id}/index.html`);
    }
    assert.ok(popup, 'Toolbar popup opened');
    const { sessionId } = await cdp.send('Target.attachToTarget', {
      targetId: popup.targetId,
      flatten: false,
    });
    await pause(350);
    const next = browser.waitForEvent('page');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await cdp.send('Target.sendMessageToTarget', {
        sessionId,
        message: JSON.stringify({
          id: type === 'mousePressed' ? 1 : 2,
          method: 'Input.dispatchMouseEvent',
          params: { type, x: 190, y: 416, button: 'left', clickCount: 1 },
        }),
      });
    }
    const capture = await next;
    await capture.waitForSelector('#screenshot', { state: 'visible' });
    await capture.waitForFunction(() => document.getElementById('loading').hidden);
    const popups = () => worker.evaluate(() => chrome.runtime.getContexts({ contextTypes: ['POPUP'] }));
    assert.equal((await popups()).length, 0, 'No action popup covering the selection');
    const expected = await capture.evaluate(() => sample(810, 183).hex);
    // Re-pick a color older than the 12 visible Free swatches, with two more
    // shortcut picks waiting while no workspace is open.
    await capture.evaluate(async (color) => {
      const older = Array.from({ length: 12 }, (_, i) => '#4521' + String(i).padStart(2, '0'));
      localStorage.setItem('colors-list', JSON.stringify([color, ...older]));
      for (const hex of ['#ab39ef', '#1272DC']) {
        await chrome.runtime.sendMessage({ type: 'palettePilotShortcutColorPicked', color: hex });
      }
    }, expected);
    const closed = capture.waitForEvent('close');
    // The viewer closes on pointerdown, sometimes before mouseup reaches Edge.
    await capture.mouse.move(810, 183);
    await capture.mouse.down();

    await closed;
    await first.mouse.up();
    assert.equal(first.url(), original);
    for (let i = 0; i < 50 && !(await popups()).length; i++) await pause(60);
    assert.equal((await popups()).length, 1, 'Popup reopened after selecting a color');
    await pause(400);
    const history = await browser.newPage();
    await history.goto(`chrome-extension://${id}/index.html`);
    const saved = await history.evaluate(() => JSON.parse(localStorage.getItem('colors-list')));
    assert.equal(saved.at(-1), expected, 'A repeated screen pick goes to the front');
    assert.equal(saved.filter((c) => c === expected).length, 1);
    assert.deepEqual(saved.slice(-3), ['#AB39EF', '#1272DC', expected]);
    assert.equal(
      await history.locator('#recent-colors button').first().getAttribute('data-color'),
      expected,
    );
    assert.equal(await history.locator('#recent-colors button').count(), 12);
    assert.equal(
      await worker.evaluate(
        async () =>
          Object.keys(await chrome.storage.local.get(null)).filter((key) =>
            key.startsWith('palettePilotShortcutColor'),
          ).length,
      ),
      0,
    );
    assert.ok(
      await worker.evaluate(
        async () =>
          !Object.keys(await chrome.storage.session.get(null)).some((k) =>
            k.startsWith('palettePilotPickerScreenshot'),
          ),
      ),
    );
    console.log(
      'PASS: picked',
      expected,
      'from behind the popup on',
      original,
      'and preserved it in history.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
