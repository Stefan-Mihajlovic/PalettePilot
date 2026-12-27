const assert = require('node:assert/strict');

// Run before the trial starts to check the Free experience.
module.exports = async function randomChecks(page) {
  const palette = () => page.locator('.random-hex').allTextContents();
  const locks = page.locator('.random-lock');
  async function openRandom() {
    await page.click('[data-view-target=create]');
    await page.click('[data-generator=random]');
  }
  await openRandom();
  const first = await palette();
  assert.equal(first.length, 5);
  await locks.nth(2).click();
  await page.keyboard.press('Space');
  const second = await palette();
  second.forEach((color, i) => assert.equal(color === first[i], i === 2));
  await page.click('#random-back');
  assert.deepEqual(await palette(), first);
  await page.click('#random-generate');
  const third = await palette();
  assert.equal(third[2], first[2]);
  for (const i of [0, 1, 3, 4]) await locks.nth(i).click();
  assert.ok(await page.isDisabled('#random-generate'));
  await page.keyboard.press('Space');
  assert.deepEqual(await palette(), third);
  await locks.nth(0).click();
  await page.locator('.random-name').first().click();
  await page.click('.popup-swatch');
  await page.fill('.editor-fields input', '#ff006a');
  await page.press('.editor-fields input', 'Enter');
  assert.equal(await page.textContent('.popup-name span'), 'Electric Rose');
  await page.evaluate(() => {
    window.writes = [];
    navigator.clipboard.writeText = async (value) => {
      window.writes.push(value);
    };
  });
  await page.click('.popup-name');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.color-popup-backdrop', { state: 'detached' });
  await page.locator('.random-hex').first().click();
  assert.deepEqual(await page.evaluate(() => window.writes), ['Electric Rose', '#FF006A']);
  const edited = await palette();
  assert.equal(edited[0], '#FF006A');
  assert.deepEqual(edited.slice(1), third.slice(1));
  await page.reload();
  await page.waitForFunction(() => trialState?.status === 'eligible');
  await openRandom();
  assert.deepEqual(await palette(), edited);
  assert.equal(await page.locator('.random-lock[aria-pressed=true]').count(), 4);
  await page.click('#random-save');
  await page.fill('#palette-name', 'My colors');
  await page.press('#palette-name', 'Space');
  assert.equal(await page.inputValue('#palette-name'), 'My colors ');
  await page.click('#palette-editor button[type=submit]');
  assert.deepEqual(await page.evaluate(() => state.palettes[0].colors), edited);
  await openRandom();
  await page.click('#random-save');
  assert.equal(await page.locator('.workspace-view.active').getAttribute('data-view'), 'settings');
  assert.equal(await page.evaluate(() => state.palettes.length), 1);
  await page.click('[data-view-target=create]');
  await page.click('[data-generator=shades]');
  assert.ok(await page.isVisible('.result-card.locked'));
  await page.click('[data-view-target=home]');
  console.log('PASS: smart names, copying, editing, Space, locks, previous, reload and Free save limits.');
};
