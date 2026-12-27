const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tools = vm.createContext({});
for (const file of ['color-controls.js', 'palette-tools.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets', file), 'utf8'), tools);
}
const { smartColorName, generatePalette } = tools;

test('names distinguish neutrals, vivid hues and tints without relying on capitalization', () => {
  assert.equal(smartColorName('#000000'), 'Black');
  assert.equal(smartColorName('#FFFFFF'), 'White');
  assert.equal(smartColorName('#808080'), 'Gray');
  assert.equal(smartColorName('#ff006a'), 'Electric Rose');
  assert.equal(smartColorName('#FF006A'), smartColorName('#ff006a'));
  assert.equal(smartColorName('#221144'), 'Midnight Violet');
  assert.notEqual(smartColorName('#FF006A'), smartColorName('#FFDDEA'));
});
test('every lock combination preserves positions and rerolls all unlocked swatches', () => {
  let colors = generatePalette();
  for (let mask = 0; mask < 32; mask++) {
    const locks = colors.map((_, i) => Boolean(mask & (1 << i)));
    for (let k = 0; k < 20; k++) {
      const next = generatePalette(colors, locks);
      assert.equal(new Set(next).size, 5);
      next.forEach((color, i) => {
        assert.match(color, /^#[A-F0-9]{6}$/);
        assert.equal(color === colors[i], locks[i]);
        assert.ok(smartColorName(color));
      });
      colors = next;
    }
  }
});
