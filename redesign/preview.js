const $ = (root, selector) => root.querySelector(selector);
const icon = (name) => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const action = (name, title, glyph) =>
  `<button class="icon" data-action="${name}" title="${title}" aria-label="${title}">${icon(glyph)}</button>`;
const pages = {
  Picker: 'Pipette',
  Library: 'SwatchBook',
  Create: 'Sparkles',
  Extract: 'ScanLine',
  Contrast: 'Contrast',
  Export: 'Download',
};
const params = new URLSearchParams(location.search);
const demo = sunset();
const palettes = [
  { name: 'Wild berries', colors: ['#39174C', '#84368E', '#E73782', '#FF8893', '#FFD0A2'] },
  { name: 'Pacific coast', colors: ['#16304C', '#20669D', '#4AABD4', '#61DAC0', '#E2F5C5'] },
  { name: 'Daybreak', colors: ['#54439C', '#A27AFE', '#F78DA9', '#FFB485', '#FFF0B1'] },
];
const historyColors = [
  '#E73782',
  '#FF746B',
  '#FFB547',
  '#FFDD75',
  '#5ED7A7',
  '#36C8DB',
  '#5399FF',
  '#7864FB',
  '#B386F5',
  '#F594CE',
  '#F5ECE6',
  '#737786',
];
function formatColor(color, format) {
  if (format === 'RGB') return hexToRgb(color);
  if (format === 'HSL') return hexToHsl(color);
  return color;
}
function mount(page, dark) {
  const panel = document.createElement('section');
  panel.className = 'panel' + (dark ? ' dark' : '');
  document.querySelector('main').append(panel);
  bindColorEditors(panel);
  const find = (selector) => $(panel, selector);
  let current = historyColors[0],
    format = 'HEX',
    quick = false,
    previous = page,
    timer;
  let foreground = '#FFFFFF',
    background = '#783DE0',
    source = demo;
  let points = [
    [0.615, 0.436],
    [0.47, 0.315],
    [0.185, 0.145],
    [0.31, 0.57],
    [0.858, 0.825],
  ];
  let liveExport = 0;
  panel.innerHTML = `<header>
    <div class="brand"><img src="../icons/icon128.png" alt=""><h1>Palette Pilot</h1><span class="badge">Pro</span></div>
    <div class="tools">${action('theme', 'Change theme', 'Sun')}${action('settings', 'Settings', 'Settings')}</div>
    </header><div class="content"></div>
    <nav aria-label="Workspace">${Object.entries(pages)
      .map(([name, glyph]) => `<button data-page="${name}">${icon(glyph)}${name}</button>`)
      .join('')}</nav>
    <div class="notice" role="status"></div>`;
  const root = find('.content');
  const theme = find('[data-action=theme]'),
    settings = find('[data-action=settings]');
  function applyTheme() {
    theme.innerHTML = icon(panel.classList.contains('dark') ? 'Sun' : 'Moon');
  }
  applyTheme();
  theme.onclick = () => {
    const dark = panel.classList.toggle('dark');
    if (page === 'Settings') find('input').checked = dark;
    applyTheme();
  };
  settings.onclick = () => open(page === 'Settings' ? previous : 'Settings');
  for (const item of panel.querySelectorAll('nav button')) item.onclick = () => open(item.dataset.page);
  function open(name) {
    find('.notice').textContent = '';
    panel.onresizeArt = null;
    if (page !== 'Settings') previous = page;
    page = name;
    root.scrollTop = 0;
    panel.setAttribute('aria-label', 'Palette Pilot · ' + page);
    for (const item of panel.querySelectorAll('nav button')) {
      const active = item.dataset.page === page;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    settings.classList.toggle('active', page === 'Settings');
    ({
      Picker: picker,
      Library: library,
      Create: create,
      Extract: extract,
      Contrast: contrast,
      Export: exportView,
      Settings: preferences,
    })[page]();
  }
  function toast(message) {
    clearTimeout(timer);
    find('.notice').textContent = message;
    timer = setTimeout(() => (find('.notice').textContent = ''), 1900);
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      toast('Copied to clipboard');
    } catch {
      toast('Clipboard unavailable in this browser');
    }
  }
  function remember(color) {
    const old = historyColors.indexOf(color);
    if (old >= 0) historyColors.splice(old, 1);
    historyColors.unshift(color);
    historyColors.length = Math.min(12, historyColors.length);
  }
  function save(colors, title) {
    const id = palettes.findIndex((p) => p.colors.join() === colors.join());
    if (id < 0) palettes.unshift({ name: title, colors: colors.slice() });
    liveExport = id < 0 ? 0 : id;
    open('Library');
    toast(id < 0 ? 'Saved to library' : 'Already in library');
  }
  const swatch = (c) =>
    `<button class="swatch" style="--color:${c}" title="${c}" aria-label="Select ${c}" data-color="${c}"></button>`;
  const formats = () =>
    ['HEX', 'RGB', 'HSL'].map((f) => `<option ${format === f ? 'selected' : ''}>${f}</option>`).join('');
  function picker() {
    root.innerHTML = `<div class="full">
      <div class="sv" role="group" tabindex="0" aria-label="Use arrow keys to adjust saturation and brightness"><div class="thumb"></div></div>
      <div class="hue"><input type="range" min="0" max="360" aria-label="Hue"><div class="thumb"></div></div>
      <div class="value-row">
        <div class="field"><span class="chip"></span><input aria-label="Color value" spellcheck="false">
        <label class="format"><select aria-label="Color format">${formats()}</select>${icon('ChevronDown')}</label></div>
        <button class="copy" aria-label="Copy color" title="Copy color">${icon('Copy')}</button>
      </div>
      <button class="primary pick">${icon('Pipette')}Pick a color of your screen</button>
      <div class="row history"><h3>Recent colors</h3><button class="quiet">${icon('BookmarkPlus')}Save palette</button></div>
      <div class="chips">${historyColors.map(swatch).join('')}</div></div>`;
    const value = find('.field input');
    const spectrum = setupSpectrum(root, (color) => {
      current = color;
      update();
    });
    function update() {
      find('.chip').style.background = current;
      value.value = formatColor(current, format);
      value.style.fontSize = format === 'HEX' ? '' : '12px';
      value.readOnly = format !== 'HEX';

    }
    function capture(color) {
      current = color.toUpperCase();
      remember(current);
      if (quick) copy(formatColor(current, format));
      if (page === 'Picker') picker();
    }
    find('.format select').onchange = (e) => {
      format = e.target.value;
      update();
    };
    value.onchange = () => {
      const raw = value.value.trim().replace(/^#/, '');
      if (/^[\da-f]{6}$/i.test(raw)) capture('#' + raw);
      else {
        toast('Enter a six-digit HEX color');
        update();
      }
    };
    value.onkeydown = (e) => {
      if (e.key === 'Enter') value.blur();
    };
    find('.copy').onclick = () => {
      remember(current);
      copy(value.value);
      picker();
    };
    find('.pick').onclick = async () => {
      if (!window.EyeDropper) {
        openColorEditor(panel, 'Pick a color', current, capture);
        return;
      }
      try {
        capture((await new EyeDropper().open()).sRGBHex);
      } catch (error) {
        if (error.name !== 'AbortError') toast('Screen picker unavailable');
      }
    };
    for (const chip of root.querySelectorAll('[data-color]'))
      chip.onclick = () => {
        spectrum.select(chip.dataset.color);
      };
    find('.quiet').onclick = () =>
      save([current, ...historyColors.filter((c) => c !== current)].slice(0, 12), 'Recent colors');
    dropdowns.init(root);
    spectrum.select(current);
  }
  function extract() {
    root.innerHTML = `<div class="full">
      <div class="row"><h2>Extract palette</h2><button class="file">${icon('ImagePlus')}Open image</button>
      <input type="file" hidden accept="image/*"></div>
      <div class="art"><canvas width="1080" height="615"></canvas></div>
      <p class="hint muted">Drag the markers to sample different colors.</p><div class="row"><h3>Extracted colors</h3><div class="step">
      <button aria-label="Fewer colors">${icon('Minus')}</button><span></span><button aria-label="More colors">${icon('Plus')}</button></div></div>
      <div class="samples"></div>
      <div class="split"><button class="primary">${icon('Bookmark')}Save palette</button>
      <button class="copy" title="Copy palette" aria-label="Copy palette">${icon('Copy')}</button></div>
    </div>`;
    const file = find('input[type=file]'),
      art = find('.art'),
      canvas = find('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const colors = [];
    function paint() {
      const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
      const w = source.width * scale,
        h = source.height * scale;
      canvas.width = Math.max(1, Math.round(w));
      canvas.height = Math.max(1, Math.round(h));
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      if (source !== demo) {
        const fit = Math.min(art.clientWidth / canvas.width, art.clientHeight / canvas.height);
        Object.assign(canvas.style, {
          width: canvas.width * fit + 'px',
          height: canvas.height * fit + 'px',
          margin: 'auto',
        });
        art.style.display = 'flex';
      }
    }
    function pixel([x, y]) {
      const data = ctx.getImageData(
        Math.round(x * (canvas.width - 1)),
        Math.round(y * (canvas.height - 1)),
        1,
        1,
      ).data;
      return [data[0], data[1], data[2]];
    }
    // Prefer frequently occurring colors far from the ones already represented.
    function candidate() {
      const bins = new Map(),
        used = points.map(pixel);
      for (let i = 1; i < 36; i++)
        for (let j = 1; j < 24; j++) {
          const pos = [i / 36, j / 24],
            color = pixel(pos),
            key = color.map((n) => n >> 5).join();
          if (!bins.has(key)) bins.set(key, { color, positions: [] });
          bins.get(key).positions.push(pos);
        }
      let best = -1,
        winner;
      for (const { color, positions } of bins.values()) {
        const distance = used.length
          ? Math.min(...used.map((c) => Math.hypot(...c.map((v, i) => v - color[i]))))
          : 1;
        const score = (distance + 1) * Math.sqrt(positions.length);
        if (score > best) {
          best = score;
          const free = positions.filter(([x, y]) =>
            points.every(([u, v]) => Math.hypot(u - x, v - y) > 0.1),
          );
          const pool = free.length ? free : positions;
          winner = pool[Math.floor(pool.length / 2)];
        }
      }
      return winner;
    }
    function refresh() {
      const box = canvas.getBoundingClientRect(),
        outer = art.getBoundingClientRect();
      colors.length = points.length;
      points.forEach(([x, y], i) => {
        const color = (colors[i] = rgbHex(...pixel([x, y])));
        const pin = art.querySelectorAll('.pin')[i];
        pin.style.left = box.left - outer.left + x * box.width + 'px';
        pin.style.top = box.top - outer.top + y * box.height + 'px';
        pin.style.setProperty('--color', color);
        pin.title = 'Drag to sample · ' + color;
      });
      find('.samples').innerHTML = colors
        .map(
          (c) =>
            `<button title="Copy ${c}"><span class="swatch" style="--color:${c}"></span>${c}</button>`,
        )
        .join('');
      root.querySelectorAll('.samples button').forEach((b, i) => (b.onclick = () => copy(colors[i])));
    }
    function render() {
      art.querySelectorAll('.pin').forEach((pin) => pin.remove());
      find('.step span').textContent = points.length;
      find('.step button:first-child').disabled = points.length <= 2;
      find('.step button:last-child').disabled = points.length >= 6;
      for (let i = 0; i < points.length; i++) {
        const pin = document.createElement('button');
        pin.className = 'pin';
        pin.setAttribute('aria-label', 'Sample ' + (i + 1) + ', move with arrow keys');
        art.append(pin);
        drag(pin, (e) => {
          points[i] = position(e, canvas);
          refresh();
        });
        pin.onkeydown = (e) => {
          if (!e.key.startsWith('Arrow')) return;
          e.preventDefault();
          const [x, y] = points[i];
          points[i] = [
            clamp(x + ({ ArrowRight: 0.01, ArrowLeft: -0.01 }[e.key] || 0)),
            clamp(y + ({ ArrowUp: -0.01, ArrowDown: 0.01 }[e.key] || 0)),
          ];
          refresh();
        };
      }
      refresh();
    }
    canvas.onclick = (e) => {
      const [x, y] = position(e, canvas);
      const distances = points.map(([u, v]) => Math.hypot(x - u, y - v));
      points[distances.indexOf(Math.min(...distances))] = [x, y];
      refresh();
    };
    find('.file').onclick = () => file.click();
    file.onchange = async () => {
      if (!file.files.length) return;
      try {
        const next = await createImageBitmap(file.files[0]);
        if (page !== 'Extract' || !art.isConnected) {
          next.close();
          return;
        }
        if (source !== demo) source.close();
        source = next;
        paint();
        const n = points.length;
        points = [];
        while (points.length < n) points.push(candidate());
        points.sort((a, b) => a[0] - b[0]);
        render();
      } catch {
        toast('Choose a supported image');
      }
    };
    find('.step button:first-child').onclick = () => {
      points.pop();
      render();
    };
    find('.step button:last-child').onclick = () => {
      points.push(candidate());
      render();
    };
    find('.primary').onclick = () => save(colors, source === demo ? 'Alpine sunset' : 'Image palette');
    find('.copy').onclick = () => copy(colors.join(', '));
    paint();
    render();
    panel.onresizeArt = () => {
      if (art.clientWidth) {
        paint();
        refresh();
      }
    };
  }
  function bindColors() {
    root.querySelectorAll('.strip').forEach(strip => {
      strip.style.setProperty('--swatch-count', strip.childElementCount);
      strip.querySelectorAll('[data-color]').forEach(button => {
        button.classList.add('strip-color');
        button.removeAttribute('title');
        button.style.color = bestText(button.dataset.color);
        if (page === 'Library') {
          button.setAttribute('aria-label', 'Copy ' + button.dataset.color);
          button.onclick = () => copy(button.dataset.color);
          return;
        }
        button.onclick = () => {
          current = button.dataset.color;
          open('Picker');
        };
      });
    });
  }
  function library() {
    root.innerHTML = `<div class="row"><h2>Palette library</h2><button class="secondary">${icon('Plus')}Create</button></div>
      <div class="stack">${palettes
        .map(
          (p) => `<section>
       <div class="row"><h3>${p.name}</h3><div class="tools">${action('copy', 'Copy palette', 'Copy')}${action('export', 'Export palette', 'Download')}</div></div>
       <div class="strip">${p.colors.map(swatch).join('')}</div></section>`,
        )
        .join('')}</div>`;
    find('.secondary').onclick = () => open('Create');
    root.querySelectorAll('section').forEach((el, i) => {
      $(el, '[data-action=copy]').onclick = () => copy(palettes[i].colors.join(', '));
      $(el, '[data-action=export]').onclick = () => {
        liveExport = i;
        open('Export');
      };
    });
    bindColors();
  }
  function create() {
    const [h, s, v] = hsv(current);
    const variations = {
      'Shades & tints': [0.2, 0.45, 0.7, 1]
        .map((k) => fromHSV([h, s * k, 1 - (1 - v) * k]))
        .concat([0.72, 0.45].map((k) => fromHSV([h, s, v * k]))),
      Analogous: [-60, -30, 0, 30, 60].map((a) => fromHSV([(360 + h + a) % 360, s, v])),
      Triadic: [0, 120, 240].map((a) => fromHSV([(h + a) % 360, s, v])),
    };
    root.innerHTML = `<div class="row"><h2>Create palette</h2><label class="flex">${current}<button type="button" class="color-well" aria-haspopup="dialog" data-color-editor="Base color" aria-label="Base color" value="${current}" style="background-color:${current}"></button></label></div>
      <div class="stack">${Object.entries(variations)
        .map(
          ([
            title,
            colors,
          ]) => `<div><div class="row"><h3>${title}</h3><button class="quiet">${icon('BookmarkPlus')}Save</button></div>
      <div class="strip">${colors.map(swatch).join('')}</div></div>`,
        )
        .join('')}</div>`;
    find('.color-well').onchange = (e) => {
      current = e.target.value.toUpperCase();
      create();
    };
    root
      .querySelectorAll('.quiet')
      .forEach(
        (b, i) => (b.onclick = () => save(Object.values(variations)[i], Object.keys(variations)[i])),
      );
    bindColors();
  }
  function contrast() {
    const luminance = (c) =>
      hexRgb(c).reduce((sum, x, i) => {
        const v = x / 255;
        return (
          sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        );
      }, 0.05);
    const ratio = luminance(foreground) / luminance(background),
      score = Math.max(ratio, 1 / ratio);
    root.innerHTML = `<h2>Contrast checker</h2><div class="stack"><div class="row">
      <label class="flex"><button type="button" class="color-well" aria-haspopup="dialog" data-color-editor="Text color" aria-label="Text color" value="${foreground}" style="background-color:${foreground}"></button>Text</label>
      ${action('swap', 'Swap colors', 'ArrowLeftRight')}
      <label class="flex">Background<button type="button" class="color-well" aria-haspopup="dialog" data-color-editor="Background color" aria-label="Background color" value="${background}" style="background-color:${background}"></button></label></div>
      <div class="large" style="color:${foreground};background:${background}">Palette Pilot</div>
      <h2>${score.toFixed(2)}:1</h2></div>
      ${[
        ['AA · Normal text', 4.5],
        ['AAA · Normal text', 7],
        ['AA · Large text', 3],
        ['AAA · Large text', 4.5],
      ]
        .map(([t, n]) => `<div class="line">${t}<strong>${score >= n ? 'Pass' : 'Fail'}</strong></div>`)
        .join('')}`;
    root.querySelectorAll('.color-well').forEach(
      (el, i) =>
        (el.onchange = () => {
          if (i) background = el.value;
          else foreground = el.value;
          contrast();
        }),
    );
    find('[data-action=swap]').onclick = () => {
      [foreground, background] = [background, foreground];
      contrast();
    };
  }
  function exportView() {
    const palette = palettes[liveExport],
      { colors } = palette;
    root.innerHTML = `<h2>Export palette</h2><div class="stack export">
      <select aria-label="Palette">${palettes.map((p, i) => `<option value="${i}" ${i === liveExport ? 'selected' : ''}>${p.name}</option>`).join('')}</select>
      <div class="strip">${colors.map(swatch).join('')}</div>
      <label class="row">Format<select class="type"><option>CSS</option><option>JSON</option><option>TXT</option></select></label>
      <pre></pre><div class="split"><button class="primary">${icon('Download')}Download</button>
      <button class="copy" aria-label="Copy code">${icon('Copy')}</button></div></div>`;
    const type = find('.type'),
      out = find('pre');
    find('select').onchange = (e) => {
      liveExport = +e.target.value;
      exportView();
    };
    type.onchange = () => {
      out.textContent =
        type.value === 'CSS'
          ? ':root {\n' + colors.map((c, i) => `  --color-${i + 1}: ${c};`).join('\n') + '\n}'
          : type.value === 'TXT'
            ? colors.join('\n')
            : JSON.stringify(palette, null, 2);
    };
    dropdowns.init(root);
    type.onchange();
    find('.copy').onclick = () => copy(out.textContent);
    find('.primary').onclick = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([out.textContent], { type: 'text/plain' }));
      link.download = 'palette.' + type.value.toLowerCase();
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1500);
    };
    bindColors();
  }
  function preferences() {
    root.innerHTML = `<h2>Settings</h2>
      <label class="line">Dark mode<input type="checkbox" ${panel.classList.contains('dark') ? 'checked' : ''}></label>
      <label class="line">Copy after picking<input type="checkbox" ${quick ? 'checked' : ''}></label>
      <label class="line">Color format<select>${formats()}</select></label>
      <label class="line">Side panel preview<input type="checkbox" ${panel.classList.contains('side') ? 'checked' : ''}></label>
      <div class="stack"><p class="muted">Design preview. Palettes and preferences reset when you reload.</p><button class="primary">Done</button></div>`;
    dropdowns.init(root);
    const [mode, pick, side] = root.querySelectorAll('input');
    mode.onchange = () => theme.click();
    pick.onchange = () => {
      quick = pick.checked;
    };
    side.onchange = () => panel.classList.toggle('side', side.checked);
    find('select').onchange = (e) => {
      format = e.target.value;
    };
    find('.primary').onclick = () => open(previous);
  }
  new ResizeObserver(() => panel.onresizeArt?.()).observe(panel);
  open(page);
}
const initial = Object.keys(pages).find((p) => p.toLowerCase() === params.get('view'));
mount(initial || 'Picker', params.get('theme') !== 'light');
if (!initial) mount('Extract', false);
