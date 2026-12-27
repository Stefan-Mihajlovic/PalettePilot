// Hue ranges with curated names for shadows, midtones, vivid colors, tints and pastels.
// Names describe a color in the UI. HEX values remain the source of truth for storage and export.
const colorFamilies = [
  [9, 'Black Cherry', 'Oxblood', 'Brick Red', 'Scarlet', 'Watermelon', 'Rosewater'],
  [20, 'Mahogany', 'Burnt Sienna', 'Terracotta', 'Vermilion', 'Coral', 'Peach Cream'],
  [34, 'Dark Roast', 'Chestnut', 'Copper', 'Tangerine', 'Apricot', 'Vanilla Peach'],
  [45, 'Espresso', 'Umber', 'Caramel', 'Amber', 'Honey Gold', 'Buttercream'],
  [55, 'Dark Olive', 'Ochre', 'Mustard', 'Golden Sun', 'Sunflower', 'Champagne'],
  [68, 'Olive Ink', 'Olive', 'Citron', 'Lemon', 'Lemon Drop', 'Lemon Ice'],
  [86, 'Dark Moss', 'Moss', 'Pear', 'Key Lime', 'Honeydew', 'Lime Mist'],
  [106, 'Pine Shadow', 'Fern', 'Meadow', 'Spring Leaf', 'Pistachio', 'Pear Blossom'],
  [135, 'Deep Forest', 'Forest Green', 'Clover', 'Electric Green', 'Fresh Mint', 'Mint Ice'],
  [157, 'Black Pine', 'Pine Green', 'Jade', 'Emerald', 'Spearmint', 'Mint Frost'],
  [172, 'Deep Lagoon', 'Rainforest', 'Sea Green', 'Turquoise', 'Seafoam', 'Mint Cloud'],
  [188, 'Abyss', 'Deep Teal', 'Lagoon', 'Aqua', 'Glacier', 'Frosted Aqua'],
  [202, 'Deep Ocean', 'Ocean Blue', 'Cerulean', 'Sky Blue', 'Summer Sky', 'Ice Blue'],
  [214, 'Midnight Blue', 'Prussian Blue', 'Denim', 'Azure', 'Cornflower', 'Powder Blue'],
  [229, 'Ink Blue', 'Navy Blue', 'Cobalt', 'Electric Blue', 'Blue Iris', 'Blue Mist'],
  [247, 'Night Sky', 'Indigo', 'Iris', 'Ultramarine', 'Periwinkle', 'Moonlight'],
  [267, 'Midnight Violet', 'Deep Violet', 'Amethyst', 'Electric Violet', 'Lavender', 'Lilac Mist'],
  [285, 'Aubergine', 'Royal Purple', 'Grape', 'Violet', 'Lilac', 'Lavender Ice'],
  [309, 'Black Plum', 'Plum', 'Orchid', 'Magenta', 'Pink Orchid', 'Orchid Mist'],
  [325, 'Mulberry Ink', 'Mulberry', 'Berry', 'Fuchsia', 'Bubblegum', 'Cotton Candy'],
  [342, 'Blackberry', 'Raspberry', 'Rose', 'Electric Rose', 'Flamingo', 'Blush'],
  [353, 'Dark Cherry', 'Burgundy', 'Ruby', 'Crimson', 'Strawberry', 'Cherry Blossom'],
  [360, 'Black Cherry', 'Oxblood', 'Brick Red', 'Scarlet', 'Watermelon', 'Rosewater'],
];

function smartColorName(hex) {
  const [h, s, l] = rgbToHslValues(...hexRgb(hex));
  if (l === 0) return 'Black';
  if (l === 100) return 'White';
  if (s < 9 || l < 2 || l > 98) {
    const grays = [
      'Onyx',
      'Charcoal',
      'Graphite',
      'Smoke',
      'Stone',
      'Gray',
      'Silver',
      'Dove Gray',
      'Pearl',
      'Snow',
    ];
    return grays[Math.floor(l / 10)];
  }
  const family = colorFamilies.find(([end]) => h < end);
  if (l < 19) return family[1];
  if (l < 35) return family[2];
  if (l > 82) return family[6];
  if (l > 65) return family[5];
  if (s < 36) return 'Dusty ' + family[3];
  return family[s >= 72 ? 4 : 3];
}

// Five coordinated roles. Keep a locked hue as the starting point when changing harmony.
function generatePalette(previous = [], locks = []) {
  const pick = (choices) => choices[Math.floor(Math.random() * choices.length)];
  const offsets = pick([
    [-42, -20, 0, 20, 36],
    [-18, 0, 16, 165, 180],
    [0, 26, 154, 182, 201],
    [0, 120, 140, 217, 242],
    [15, 0, 168, 26, 0],
  ]);
  const levels = pick([
    [16, 34, 54, 70, 88],
    [87, 66, 49, 33, 14],
    [17, 46, 85, 63, 42],
    [25, 57, 76, 49, 90],
  ]);
  const anchor = previous.findIndex((color, i) => locks[i] && hsv(color)[1] > 0.15);
  const base = anchor < 0 ? Math.random() * 360 : hsv(previous[anchor])[0] - offsets[anchor];
  const used = previous.filter((_, i) => locks[i]);
  const names = new Set(used.map(smartColorName));
  const vivid = 54 + Math.random() * 34;
  return levels.map((level, i) => {
    if (locks[i]) return previous[i];
    // Favor distinct neighbors even when several colors have been locked or edited.
    let best,
      score = -Infinity;
    for (let attempt = 0; attempt < 12; attempt++) {
      const hue = (base + offsets[i] + 720 + (Math.random() - 0.5) * (12 + attempt * 5)) % 360;
      const saturation = Math.min(98, vivid + Math.random() * 18 - (level < 36 ? 24 : 5));
      const color = hslToHex(hue, saturation, level + Math.random() * 8 - 4);
      if (used.includes(color) || previous[i] === color) continue;
      const rgb = hexRgb(color);
      const distance = Math.min(
        255,
        ...used.map((other) => Math.hypot(...hexRgb(other).map((v, j) => v - rgb[j]))),
      );
      const value = names.has(smartColorName(color)) ? distance - 100 : distance;
      if (value > score) {
        score = value;
        best = color;
      }
      if (score > 78) break;
    }
    if (!best) {
      let hue = 0;
      do {
        best = hslToHex(hue++, vivid, level);
      } while (used.includes(best) || best === previous[i]);
    }
    used.push(best);
    names.add(smartColorName(best));
    return best;
  });
}

function setupRandomPalette() {
  const storageKey = 'palettePilotRandomDraft';
  const panel = $('#random-panel'),
    list = $('#random-colors'),
    generate = $('#random-generate'),
    back = $('#random-back');
  const history = [];
  let colors,
    locks = Array(5).fill(false);
  function readDraft() {
    try {
      const draft = JSON.parse(localStorage.getItem(storageKey));
      if (
        Array.isArray(draft?.colors) &&
        draft.colors.length === 5 &&
        draft.colors.every(validHex) &&
        Array.isArray(draft.locks) &&
        draft.locks.length === 5 &&
        draft.locks.every((flag) => typeof flag === 'boolean')
      ) {
        return draft;
      }
    } catch {
      /* Ignore an incomplete draft. */
    }
  }
  const rows = locks.map((_, index) => {
    const row = document.createElement('div');
    row.className = 'random-row';
    row.innerHTML = `<button type="button" class="random-name"></button>
      <button type="button" class="random-hex"></button>
      <button type="button" class="random-lock"><svg aria-hidden="true" viewBox="0 0 24 24">
        <rect x="5" y="10" width="14" height="11" rx="2.5"/>
        <path d="M8 10V7a4 4 0 0 1 8 0v3"/>
      </svg></button>`;
    const name = $('.random-name', row),
      hex = $('.random-hex', row),
      lock = $('.random-lock', row);
    name.onclick = () =>
      colorPopup(colors[index], name, (color) => {
        if (colors[index] === color) return;
        remember();
        colors[index] = color;
        render();
      });
    hex.onclick = () => copy(colors[index]);
    lock.onclick = () => {
      locks[index] = !locks[index];
      render();
    };
    list.append(row);
    return { row, name, hex, lock };
  });

  function remember() {
    history.push({ colors: colors.slice(), locks: locks.slice() });
    if (history.length > 20) history.shift();
  }
  function render(save = true) {
    rows.forEach(({ row, name, hex, lock }, i) => {
      const color = colors[i],
        label = smartColorName(color);
      row.style.backgroundColor = color;
      row.style.color = bestText(color);
      name.textContent = label;
      name.title = 'View and edit ' + label;
      hex.textContent = color;
      hex.title = 'Copy ' + color;
      lock.title = (locks[i] ? 'Unlock ' : 'Lock ') + label;
      lock.setAttribute('aria-label', 'Lock ' + label);
      lock.setAttribute('aria-pressed', String(locks[i]));
    });
    generate.disabled = locks.every(Boolean);
    $('span', generate).textContent = generate.disabled ? 'All colors locked' : 'Generate palette';
    back.disabled = !history.length;
    if (save) localStorage.setItem(storageKey, JSON.stringify({ colors, locks }));
  }
  function shuffle() {
    if (generate.disabled) return;
    remember();
    colors = generatePalette(colors, locks);
    render();
  }
  generate.onclick = shuffle;
  back.onclick = () => {
    if (!history.length) return;
    ({ colors, locks } = history.pop());
    render();
  };
  $('#random-save').onclick = () => {
    openPaletteEditor(null, { name: smartColorName(colors[2]), colors });
  };
  // Pointer clicks leave Space available for shuffling. Keyboard users can still
  // activate a focused lock, swatch, or navigation button with Space as usual.
  panel.addEventListener('click', (event) => {
    if (event.detail && event.target.closest('button') === document.activeElement)
      document.activeElement.blur();
  });
  document.addEventListener('keydown', (event) => {
    if (
      event.code !== 'Space' ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      panel.hidden ||
      !panel.closest('.workspace-view.active') ||
      document.querySelector('[role=dialog]:not(.hide),dialog[open],:popover-open') ||
      event.target.closest(
        'input,select,textarea,[contenteditable=true],button:not([data-generator=random],#random-generate)',
      )
    )
      return;
    event.preventDefault();
    if (!event.repeat) shuffle();
  });
  return function showRandom(active) {
    panel.hidden = !active;
    $('#random-save').hidden = !active;
    $('.color-control').hidden = active;
    $('.result-card').classList.toggle('hide', active);
    if (active) {
      // The other surface may have saved a draft while this tab was hidden.
      const draft = readDraft();
      if (draft) {
        ({ colors, locks } = draft);
        render(false);
      } else {
        colors = generatePalette();
        render();
      }
    }
  };
}
