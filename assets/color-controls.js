function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbHex(r, g, b) {
  return `#${[r, g, b]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`.toUpperCase();
}
function hexToRgb(hex) {
  const [r, g, b] = hexRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}
function rgbToHslValues(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return [(h + 360) % 360, s * 100, l * 100];
}
function hexToHsl(hex) {
  const [h, s, l] = rgbToHslValues(...hexRgb(hex));
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}
function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  let p = [0, 0, 0];
  if (h < 60) p = [c, x, 0];
  else if (h < 120) p = [x, c, 0];
  else if (h < 180) p = [0, c, x];
  else if (h < 240) p = [0, x, c];
  else if (h < 300) p = [x, 0, c];
  else p = [c, 0, x];
  return rgbHex(...p.map((v) => (v + m) * 255));
}
function luminance(hex) {
  return hexRgb(hex)
    .map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function bestText(hex) {
  return contrast(hex, '#FFFFFF') >= contrast(hex, '#000000') ? '#FFFFFF' : '#000000';
}

const clamp = (n) => Math.max(0, Math.min(1, n));
function hsv(color) {
  const [r, g, b] = hexRgb(color).map((n) => n / 255);
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b);
  const hue = !d ? 0 : v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return [(hue * 60 + 360) % 360, v ? d / v : 0, v];
}
function fromHSV([h, s, v]) {
  return rgbHex(
    ...[5, 3, 1].map((k) => {
      const t = (k + h / 60) % 6;
      return 255 * v * (1 - s * Math.max(0, Math.min(t, 4 - t, 1)));
    }),
  );
}
function position(event, element) {
  const box = element.getBoundingClientRect();
  return [clamp((event.clientX - box.left) / box.width), clamp((event.clientY - box.top) / box.height)];
}
function drag(element, move, done = () => {}) {
  element.onpointerdown = (e) => {
    if (e.button !== 0) return;
    element.setPointerCapture(e.pointerId);
    move(e);
    element.onpointermove = move;
    element.onlostpointercapture = () => {
      element.onpointermove = null;
      done();
    };
  };
}

// Both the home tab and modal editors use the same pointer and keyboard controls.
function setupSpectrum(root, onInput, commit = () => {}) {
  const sv = root.querySelector('.sv'),
    hue = root.querySelector('.hue input');
  let h, s, v;
  function update() {
    const pure = 'hsl(' + h + ' 100% 50%)';
    sv.style.setProperty('--base', pure);
    Object.assign(sv.querySelector('.thumb').style, {
      left: `clamp(10px, ${s * 100}%, 100% - 10px)`,
      top: `clamp(10px, ${(1 - v) * 100}%, 100% - 10px)`,
    });
    Object.assign(root.querySelector('.hue .thumb').style, { left: h / 3.6 + '%', background: pure });
    hue.value = h;

    onInput(fromHSV([h, s, v]));
  }
  function select(color) {
    [h, s, v] = hsv(color);
    update();
  }
  drag(
    sv,
    (e) => {
      const [x, y] = position(e, sv);
      s = x;
      v = 1 - y;
      update();
    },
    commit,
  );
  sv.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    s = clamp(s + ({ ArrowRight: 0.01, ArrowLeft: -0.01 }[e.key] || 0));
    v = clamp(v + ({ ArrowUp: 0.01, ArrowDown: -0.01 }[e.key] || 0));
    update();
  };
  sv.onkeyup = (e) => {
    if (e.key.startsWith('Arrow')) commit();
  };
  hue.oninput = () => {
    h = +hue.value;
    update();
  };
  hue.onchange = commit;

  return { select };
}

function setColorWell(button, color) {
  button.value = color.toUpperCase();
  button.style.backgroundColor = button.value;
}

function bindColorEditors(root) {
  root.querySelectorAll('.color-well').forEach((button) => setColorWell(button, button.value));
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-color-editor]');
    if (!button || event.defaultPrevented) return;
    openColorEditor(
      root === document ? document.body : root,
      button.dataset.colorEditor,
      button.value,
      (color) => {
        // A refresh can rebuild the token grid while the editor is open.
        const target = button.dataset.token
          ? root.querySelector('[data-token="' + button.dataset.token + '"]')
          : button;
        if (!target?.isConnected) return;
        if (target.classList.contains('color-well')) setColorWell(target, color);
        else target.value = color;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
      },
    );
  });
}

function openColorEditor(host, title, initial, apply) {
  const dialog = document.createElement('dialog');
  dialog.className = 'color-editor';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `
    <form novalidate>
      <div class="editor-heading">
        <h2></h2>
        <button type="button" class="quiet editor-sample" title="Pick a color from the screen">
          <svg aria-hidden="true"><use href="#Pipette"></use></svg>Sample
        </button>
      </div>
      <div class="sv" tabindex="0" autofocus role="group" aria-label="Use arrow keys to adjust saturation and brightness"><div class="thumb"></div></div>
      <div class="hue"><input aria-label="Hue" type="range" min="0" max="360"><div class="thumb"></div></div>
      <div class="editor-formats" role="group" aria-label="Color format">
        <button type="button">HEX</button><button type="button">RGB</button><button type="button">HSL</button>
      </div>
      <div class="editor-row">
        <button type="button" class="editor-preview"><span></span></button>
        <div class="editor-fields"></div>
      </div>
      <p class="editor-error" role="alert"></p>
      <div class="editor-actions">
        <button type="button" class="editor-cancel">Cancel</button>
        <button type="submit" class="primary">Apply</button>
      </div>
    </form>`;
  const find = (selector) => dialog.querySelector(selector);
  const fields = find('.editor-fields'),
    preview = find('.editor-preview'),
    error = find('.editor-error');
  const formats = dialog.querySelectorAll('.editor-formats button');
  const submit = find('[type=submit]');
  find('h2').textContent = title;
  preview.style.backgroundColor = initial;
  preview.title = 'Restore ' + initial.toUpperCase();
  preview.setAttribute('aria-label', preview.title);

  let draft, format, inputs;
  function showError(message = '') {
    error.textContent = message;
    submit.disabled = !!message;
  }
  function fillFields() {
    const rgb = hexRgb(draft);
    const values =
      format === 'HEX' ? [draft] : format === 'RGB' ? rgb : rgbToHslValues(...rgb).map(Math.round);
    inputs.forEach((input, i) => (input.value = values[i]));
    showError();
  }

  // Keep partially typed values and the caret intact during manual entry.
  let typing = false;
  const spectrum = setupSpectrum(dialog, (color) => {
    draft = color;
    preview.firstElementChild.style.backgroundColor = color;
    if (!typing) fillFields();
  });
  function setFormat(mode) {
    format = mode;
    formats.forEach((button) => button.setAttribute('aria-pressed', button.textContent === format));
    const labels = format === 'HEX' ? ['HEX'] : format.split('');
    inputs = labels.map((label, i) => {
      const input = document.createElement('input');
      input.setAttribute('aria-label', label);
      input.autocomplete = 'off';
      input.spellcheck = false;
      if (format === 'HEX') {
        input.type = 'text';
      } else {
        input.type = 'number';
        input.min = 0;
        input.max = format === 'RGB' ? 255 : i === 0 ? 360 : 100;
      }
      return input;
    });
    fields.replaceChildren(
      ...inputs.map((input) => {
        const label = document.createElement('label');
        if (format !== 'HEX') label.textContent = input.getAttribute('aria-label');
        label.append(input);
        return label;
      }),
    );
    fillFields();
  }
  fields.oninput = () => {
    let color;
    if (format === 'HEX') {
      const digits = inputs[0].value.trim().replace(/^#/, '');
      if (!/^[a-f\d]{6}$/i.test(digits)) return showError('Enter six HEX digits.');
      color = '#' + digits;
    } else {
      if (inputs.some((input) => !input.value || !input.validity.valid))
        return showError(
          format === 'RGB' ? 'Use whole numbers from 0 to 255.' : 'Use 0–360 for H and 0–100 for S and L.',
        );
      const values = inputs.map((input) => input.valueAsNumber);
      color = format === 'RGB' ? rgbHex(...values) : hslToHex(...values);
    }
    showError();
    typing = true;
    spectrum.select(color);
    typing = false;
  };
  formats.forEach((button) => (button.onclick = () => setFormat(button.textContent)));
  preview.onclick = () => spectrum.select(initial);

  const sample = find('.editor-sample');
  sample.hidden = !window.EyeDropper;
  sample.onclick = async () => {
    // Keep this draft alive while the screen pipette owns the pointer.
    try {
      if (
        globalThis.chrome?.tabs &&
        !document.documentElement.classList.contains('side-panel') &&
        !(await chrome.tabs.getCurrent())
      ) {
        document.documentElement.classList.add('compact-pick');
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      const { sRGBHex } = await new EyeDropper().open();
      spectrum.select(sRGBHex);
    } catch (err) {
      if (err.name !== 'AbortError') error.textContent = 'Screen sampling is unavailable.';
    } finally {
      document.documentElement.classList.remove('compact-pick');
    }
  };

  function close() {
    dialog.close();
    dialog.remove();
  }
  find('.editor-cancel').onclick = close;
  dialog.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  dialog.onkeydown = (event) => {
    // Escape belongs to this editor, even when opened from Color details.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && event.target.closest('.editor-fields')) {
      event.preventDefault();
      if (!submit.disabled) submit.click();
    }
  };
  dialog.onclick = (event) => {
    if (event.target === dialog) close();
  };
  find('form').onsubmit = (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    close();
    apply(draft);
  };
  draft = initial.toUpperCase();
  setFormat('HEX');
  spectrum.select(draft);
  host.append(dialog);
  dialog.showModal();
}
