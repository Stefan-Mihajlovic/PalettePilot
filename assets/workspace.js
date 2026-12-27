function setupWorkspace() {
  for (const view of $$('.workspace-view')) {
    view.addEventListener('scroll', () => view.classList.toggle('scrolled', view.scrollTop > 0));
  }

  const banner = $('#whats-new');
  const notes = $('#release-notes');
  const settings = $('[data-view="settings"]');
  const seenKey = 'palettePilotLastViewedRelease';
  const version = globalThis.chrome?.runtime?.getManifest?.().version ?? '3.0.0';
  for (const label of $$('.release-version')) label.textContent = 'v' + version;
  if (localStorage.getItem(seenKey) === version) settings.append(banner);
  window.addEventListener('storage', (event) => {
    if (event.key === seenKey && event.newValue === version) settings.append(banner);
  });
  banner.onclick = (event) => {
    notes.showModal();
    notes.scrollTop = 0;
    if (banner.parentElement !== settings) {
      settings.append(banner);
      localStorage.setItem(seenKey, version);
      // The original trigger is now hidden, so give keyboard users a visible next stop.
      if (event.detail === 0) {
        notes.addEventListener('close', () => $('.picker .sv').focus({ preventScroll: true }), {
          once: true,
        });
      }
    }
  };
  notes.onkeydown = (event) => event.stopPropagation();
  notes.onclick = (event) => {
    if (event.target === notes) notes.close();
  };
}

function setupColorPicker(initial) {
  const value = $('#color-value'),
    format = $('#color-format');
  const converters = { HEX: normalizeHex, RGB: hexToRgb, HSL: hexToHsl, OKLCH: hexToOklch };
  let current;
  function update(color) {
    current = color;
    $('#color-details').style.background = current;
    $('#color-name').textContent = smartColorName(current);
    value.value = converters[format.value](current);
    value.readOnly = format.value !== 'HEX';
    value.title = value.value;
  }
  function commit() {
    rememberColors([current]);
    renderHistory();
  }
  const { select } = setupSpectrum($('.picker'), update, commit);
  format.onchange = () => update(current);
  value.onchange = () => {
    const color = '#' + value.value.trim().replace(/^#/, '');
    if (validHex(color)) {
      select(color);
      commit();
    } else {
      showToast('Enter a six-digit HEX color.');
      update(current);
    }
  };
  value.onkeydown = (e) => {
    if (e.key === 'Enter') value.blur();
  };
  $('#color-details').onclick = (e) => colorPopup(current, e.currentTarget);
  $('#copy-color').onclick = () => {
    commit();
    copy(value.value);
  };
  $('#recent-colors').onclick = (e) => {
    const chip = e.target.closest('button');
    if (!chip) return;
    select(chip.dataset.color);
    colorPopup(current, chip);
  };
  $('#theme-button').onclick = () => $('#theme-input').click();
  select(initial);
  return { select };
}

// Keep one bounded canvas and a small set of representative points, never the original file.
function setupSampler() {
  const canvas = $('#image-preview'),
    stage = $('.image-stage');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const samples = $('#extracted-colors'),
    more = $('#more-colors'),
    less = $('#fewer-colors');
  let points = [],
    candidates = [],
    hasResult = false,
    revision = 0;
  function pixel([x, y]) {
    const data = ctx.getImageData(
      Math.round(x * (canvas.width - 1)),
      Math.round(y * (canvas.height - 1)),
      1,
      1,
    ).data;
    return rgbHex(data[0], data[1], data[2]);
  }
  function dominantPoints() {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      bins = new Map();
    const stride = Math.max(1, Math.floor(Math.max(canvas.width, canvas.height) / 160));
    for (let y = 0; y < canvas.height; y += stride)
      for (let x = 0; x < canvas.width; x += stride) {
        const i = (y * canvas.width + x) * 4;
        if (pixels[i + 3] < 160) continue;
        const key = [pixels[i], pixels[i + 1], pixels[i + 2]].map((v) => Math.round(v / 32)).join();
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push([x / Math.max(1, canvas.width - 1), y / Math.max(1, canvas.height - 1)]);
      }
    const result = [];
    for (const group of [...bins.values()].sort((a, b) => b.length - a.length)) {
      const pos = group[Math.floor(group.length / 2)],
        color = hexRgb(pixel(pos));
      if (result.every((p) => Math.hypot(...p.color.map((n, i) => n - color[i])) > 42))
        result.push({ pos, color });
      if (result.length === 10) break;
    }
    return result.map((p) => p.pos);
  }
  function drawColors() {
    samples.style.setProperty('--count', Math.min(5, extractedColors.length));
    samples.replaceChildren();
    for (const color of extractedColors) {
      const b = document.createElement('button');
      b.title = 'Copy ' + color;
      b.innerHTML = `<span class="swatch" style="--color:${color}"></span>${color}`;
      b.onclick = () => copy(color);
      samples.append(b);
    }
    $('#sample-count').textContent = points.length;
    more.disabled = points.length >= 10;
    less.disabled = points.length <= 1;
    $('#save-extraction').disabled = $('#copy-extraction').disabled = !extractedColors.length;
    if (!extractedColors.length) samples.textContent = 'No colors found.';
  }
  function setPoint(i, pos, redraw = true) {
    points[i] = pos;
    const pin = $$('.pin', stage)[i];
    extractedColors[i] = pixel(pos);
    pin.style.left = pos[0] * 100 + '%';
    pin.style.top = pos[1] * 100 + '%';
    pin.style.setProperty('--color', extractedColors[i]);
    pin.title = 'Drag to sample · ' + extractedColors[i];
    if (redraw) drawColors();
  }
  function renderPins() {
    $$('.pin', stage).forEach((p) => p.remove());
    extractedColors = [];
    points.forEach((pos, i) => {
      const pin = document.createElement('button');
      pin.className = 'pin';
      pin.setAttribute('aria-label', 'Sample ' + (i + 1) + ', move with arrow keys');
      stage.append(pin);
      drag(pin, (e) => setPoint(i, position(e, canvas)));
      pin.onkeydown = (e) => {
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        const [x, y] = points[i];
        setPoint(i, [
          clamp(x + ({ ArrowRight: 0.01, ArrowLeft: -0.01 }[e.key] || 0)),
          clamp(y + ({ ArrowUp: -0.01, ArrowDown: 0.01 }[e.key] || 0)),
        ]);
      };
      setPoint(i, pos, false);
    });
    drawColors();
  }
  function render(source, image) {
    hasResult = true;
    $('#extraction-results-card').classList.remove('hide');
    $('#extraction-source').textContent = source;
    $('#image-preview-wrap').classList.toggle('hide', !image);
    $('.step').classList.toggle('hide', !image);
    if (image) renderPins();
    else drawColors();
    $('#extracted-tokens').innerHTML = extractedTokens
      .map(
        (t) =>
          `<div class="token-row"><i class="token-dot" style="background:${t.value}"></i><code>${escapeHtml(t.name)}</code><span>${t.value}</span></div>`,
      )
      .join('');
  }
  function paint(image, name, example = false) {
    const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    stage.style.setProperty('--ratio', canvas.width / canvas.height);
    stage.classList.toggle('example', example);
    candidates = dominantPoints();
    points = example
      ? [
          [0.615, 0.436],
          [0.47, 0.315],
          [0.185, 0.145],
          [0.31, 0.57],
          [0.858, 0.825],
        ]
      : candidates.slice(0, 5);
    if (!points.length) points.push([0.5, 0.5]);
    extractedTokens = [];
    render(name, true);
  }
  async function extractImage(file) {
    if (!requirePro('Image palette extraction')) return;
    if (!file?.type.startsWith('image/')) return showToast('Drop, paste or choose an image file.');
    const request = ++revision;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (request === revision && isProActive) paint(image, file.name || 'Pasted image');
    } catch {
      showToast('That image could not be decoded.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function display() {
    if (!$('#image-drop-zone').classList.contains('active')) return;
    $('.extraction-empty').classList.toggle('hide', isProActive);
    $('#extraction-results-card').classList.toggle('hide', !isProActive);
    if (isProActive && !hasResult) paint(sunset(), 'Example · Alpine sunset', true);
  }
  canvas.onclick = (e) => {
    const [x, y] = position(e, canvas);
    const distances = points.map(([a, b]) => Math.hypot(a - x, b - y));
    setPoint(distances.indexOf(Math.min(...distances)), [x, y]);
  };
  less.onclick = () => {
    points.pop();
    renderPins();
  };
  more.onclick = () => {
    const unused = candidates.find((pos) => !extractedColors.includes(pixel(pos)));
    points.push(unused || [(points.length + 1) / 12, 0.5]);
    renderPins();
  };
  $('#choose-image').onclick = () => {
    if (requirePro('Image palette extraction')) $('#image-input').click();
  };
  $('#copy-extraction').onclick = () => copy(extractedColors.join(', '));
  $('#page-link').onclick = () => $('#extract-page').click();
  return {
    display,
    extractImage,
    beginRequest: () => ++revision,
    isCurrent: (id) => id === revision,
    showPage(title) {
      render(title, false);
    },
  };
}

// Executed in the tab's isolated extension world. The popup must finish closing
// before the OS magnifier takes its first snapshot of the screen.
function startTabEyeDropper(quickCopy) {
  if (!window.EyeDropper || !navigator.userActivation.isActive) return false;
  setTimeout(async () => {
    let color;
    try {
      color = (await new EyeDropper().open()).sRGBHex.toUpperCase();
    } catch (error) {
      const type = error.name === 'AbortError' ? 'palettePilotPickCancelled' : 'palettePilotPickFallback';
      await chrome.runtime.sendMessage({ type });
      return;
    }
    if (quickCopy) navigator.clipboard?.writeText(color).catch(() => {});
    await chrome.runtime.sendMessage({ type: 'palettePilotPopupPicked', color });
  }, 140);
  return true;
}

async function pickScreenColor() {
  const button = $('#picker-btn');
  if (button.disabled) return;
  button.disabled = true;
  try {
    // A side panel occupies its own space next to the page. Only an action
    // popup covers the tab. Never close the tab or panel that hosts the UI.
    if (!IS_SIDE_PANEL && globalThis.chrome?.tabs && !(await chrome.tabs.getCurrent())) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        let started = false;
        try {
          const [frame] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: startTabEyeDropper,
            args: [quickPick],
          });
          started = frame.result;
        } catch {
          /* Browser settings pages do not allow script injection. */
        }
        if (!started) {
          const response = await chrome.runtime.sendMessage({
            type: 'palettePilotPickFallback',
            tabId: tab.id,
            windowId: tab.windowId,
          });
          started = response?.started;
        }
        if (started) {
          window.close();
          return;
        }
      }
      // If capture is disabled, keep the native picker usable with the smallest popup.
      document.documentElement.classList.add('compact-pick');
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    if (!window.EyeDropper) throw new Error('EyeDropper is not available in this browser.');
    const { sRGBHex } = await new EyeDropper().open();
    const color = normalizeHex(sRGBHex);
    acceptScreenColors([color]);
    if (quickPick) copy(color);
  } catch (error) {
    if (error.name !== 'AbortError' && !/cancel/i.test(error.message)) showToast(error.message);
  } finally {
    document.documentElement.classList.remove('compact-pick');
    button.disabled = false;
  }
}

// The selected color travels between the source chip and the dialog preview.
// Keep the moving layer separate so the text never stretches with the swatch.
async function animateColorPopup(backdrop, source, closing = false) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !source) return;
  const card = $('.color-popup', backdrop);
  const swatch = $('.popup-swatch', card);
  const start = source.getBoundingClientRect();
  const from = $('.color-flight', backdrop)?.getBoundingClientRect() || swatch.getBoundingClientRect();
  const cardStyle = getComputedStyle(card);
  const initialCard = { opacity: cardStyle.opacity, transform: cardStyle.transform };
  const initialOpacity = getComputedStyle(backdrop).opacity;
  if (closing) {
    backdrop.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    $('.color-flight', backdrop)?.remove();
  }
  const moving = document.createElement('div');
  moving.className = 'color-flight';
  Object.assign(moving.style, {
    position: 'absolute',
    pointerEvents: 'none',
    background: swatch.style.background,
    width: from.width + 'px',
    height: from.height + 'px',
    left: from.left + 'px',
    top: from.top + 'px',
    borderRadius: '12px',
    transformOrigin: 'top left',
  });
  backdrop.append(moving);
  const chipTransform = `translate(${start.left - from.left}px,${start.top - from.top}px) scale(${start.width / from.width},${start.height / from.height})`;
  const duration = closing ? 205 : 355;
  const ease = 'cubic-bezier(.2,.75,.2,1)';
  const play = (target, frames, options = {}) =>
    target.animate(frames, { duration, fill: 'both', ...options });
  if (closing) {
    swatch.style.visibility = 'hidden';
    play(card, [initialCard, { opacity: 0, transform: 'translateY(9px) scale(.95)' }], {
      duration: 145,
      easing: 'ease-out',
    });
    play(moving, [{ transform: 'none' }, { transform: chipTransform }], {
      easing: 'cubic-bezier(.45,0,.35,1)',
    });
    const exit = play(backdrop, [
      { opacity: initialOpacity },
      { opacity: initialOpacity, offset: 0.54 },
      { opacity: 0 },
    ]);
    await exit.finished.catch(() => {});
    return;
  }
  play(backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 115 });
  play(
    card,
    [
      { opacity: 0, transform: 'translateY(20px) scale(.90)' },
      { opacity: 1, transform: 'translateY(-2px) scale(1.008)', offset: 0.76 },
      { opacity: 1, transform: 'none' },
    ],
    { delay: 40, easing: ease },
  );
  play(swatch, [{ opacity: 0 }, { opacity: 1 }], { delay: 195, duration: 135 });
  $$('.popup-values button', card).forEach((button, i) => {
    play(
      button,
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 140 + i * 32, duration: 185, easing: ease, fill: 'backwards' },
    );
  });
  const flight = play(moving, [
    { transform: chipTransform, opacity: 1, easing: 'cubic-bezier(.24,.65,.2,1)' },
    { transform: 'none', opacity: 1, offset: 0.67 },
    { transform: 'none', opacity: 0 },
  ]);
  try {
    await flight.finished;
  } catch {
    /* A quick dismissal reverses the motion mid-flight. */
  }
  moving.remove();
}
