const PICKER_SCREENSHOT_KEY = 'palettePilotPickerScreenshot';
const screenshot = document.querySelector('#screenshot'),
  canvas = document.querySelector('#sample-canvas'),
  context = canvas.getContext('2d', { willReadFrequently: true }),
  stage = document.querySelector('#stage'),
  loupe = document.querySelector('#loupe'),
  zoom = loupe.querySelector('canvas'),
  zoomContext = zoom.getContext('2d'),
  swatch = loupe.querySelector('i'),
  code = loupe.querySelector('code'),
  loading = document.querySelector('#loading'),
  status = document.querySelector('#picker-status');
let quickPick = false;
function sample(clientX, clientY) {
  const rect = screenshot.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom)
    return null;
  const x = Math.max(
      0,
      Math.min(canvas.width - 1, Math.floor(((clientX - rect.left) * canvas.width) / rect.width)),
    ),
    y = Math.max(
      0,
      Math.min(canvas.height - 1, Math.floor(((clientY - rect.top) * canvas.height) / rect.height)),
    ),
    pixel = context.getImageData(x, y, 1, 1).data;
  return {
    hex: `#${[pixel[0], pixel[1], pixel[2]]
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()}`,
    x,
    y,
  };
}
function move(event) {
  const picked = sample(event.clientX, event.clientY);
  if (!picked) {
    loupe.style.opacity = '0';
    return;
  }
  const sourceX = Math.max(0, Math.min(canvas.width - 17, picked.x - 8)),
    sourceY = Math.max(0, Math.min(canvas.height - 13, picked.y - 6));
  zoomContext.imageSmoothingEnabled = false;
  zoomContext.clearRect(0, 0, 17, 13);
  zoomContext.drawImage(canvas, sourceX, sourceY, 17, 13, 0, 0, 17, 13);
  code.textContent = picked.hex;
  swatch.style.background = picked.hex;
  const left = event.clientX + 130 > innerWidth ? event.clientX - 122 : event.clientX + 17,
    top = event.clientY + 130 > innerHeight ? event.clientY - 122 : event.clientY + 17;
  loupe.style.left = `${Math.max(8, left)}px`;
  loupe.style.top = `${Math.max(8, top)}px`;
  loupe.style.opacity = '1';
}

const capture = new URLSearchParams(location.search).get('capture');
const mirror = capture?.startsWith(PICKER_SCREENSHOT_KEY + '-');
const key = mirror ? capture : PICKER_SCREENSHOT_KEY;
let finished = false;
const header = document.querySelector('header');
if (mirror) {
  document.body.classList.add('mirror');
  header.querySelector('p').textContent = 'Click to pick · Space for the whole screen · Esc to cancel';
}
async function finish(color) {
  if (finished) return;
  finished = true;
  if (quickPick && color) await navigator.clipboard.writeText(color).catch(() => {});
  const type = !color
    ? 'palettePilotPickCancelled'
    : mirror
      ? 'palettePilotPopupPicked'
      : 'palettePilotShortcutColorPicked';
  await chrome.runtime.sendMessage({ type, color }).catch(() => {});
  if (mirror) {
    window.close();
    return;
  }
  status.textContent = 'Saved ' + color + (quickPick ? ' · Copied' : '');
  status.classList.add('show');
  loupe.style.opacity = '0';
  setTimeout(() => window.close(), 700);
}
stage.addEventListener(
  'pointermove',
  (e) => {
    if (mirror) header.classList.toggle('away', e.clientY < 80);
    move(e);
  },
  { passive: true },
);
stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !loading.hidden) return;
  const picked = sample(e.clientX, e.clientY);
  if (picked) void finish(picked.hex);
});
window.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') {
    if (mirror) void finish();
    else window.close();
  }
  if (mirror && e.code === 'Space' && window.EyeDropper && !e.repeat) {
    e.preventDefault();
    loupe.style.opacity = '0';
    header.classList.add('away');
    try {
      await finish((await new EyeDropper().open()).sRGBHex.toUpperCase());
    } catch {
      header.classList.remove('away');
    }
  }
});
chrome.storage.session.get(key).then(async (stored) => {
  const data = stored[key];
  await chrome.storage.session.remove(key);
  if (!data?.screenshotUrl || Date.now() - data.createdAt > 30000) {
    loading.textContent = 'Capture expired. Press Esc and try again.';
    return;
  }
  quickPick = !!data.quickPick;
  screenshot.onload = () => {
    canvas.width = screenshot.naturalWidth;
    canvas.height = screenshot.naturalHeight;
    context.drawImage(screenshot, 0, 0);
    loading.hidden = true;
  };
  screenshot.onerror = () => {
    loading.textContent = 'Could not open the captured page.';
  };
  screenshot.src = data.screenshotUrl;
});
