// A small, deterministic print for the image sampler. Coordinates use a 720 × 410 artboard.
function sunset() {
  const art = document.createElement('canvas');
  art.width = 1440;
  art.height = 820;
  const g = art.getContext('2d');
  g.scale(2, 2);
  let seed = 294;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const gradient = (y, end, colors) => {
    const fill = g.createLinearGradient(0, y, 0, end);
    colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
    return fill;
  };
  function shape(coords, color) {
    g.fillStyle = color;
    g.beginPath();
    for (const point of coords) g.lineTo(...point);
    g.closePath();
    g.fill();
  }
  g.fillStyle = gradient(0, 260, ['#53499b', '#a06ac2', '#f47fa0', '#ffac76', '#ffdb86']);
  g.fillRect(0, 0, 720, 410);
  const light = g.createRadialGradient(440, 196, 5, 440, 196, 265);
  light.addColorStop(0, '#ffdf8b');
  light.addColorStop(0.37, '#ff917692');
  light.addColorStop(1, '#fe857000');
  g.fillStyle = light;
  g.fillRect(0, 0, 720, 260);
  // Wind-swept high clouds
  for (let i = 0; i < 32; i++) {
    const x = random() * 870 - 100,
      y = random() * 165 + 18,
      len = 25 + random() * 173;
    const pts = [[x - len * 0.4, y + 5]];
    for (let j = 0; j < 17; j++)
      pts.push([x + (j * len) / 18, y - (1 + random() * 10) * Math.sin((j / 17) * Math.PI)]);
    shape([...pts, [x + len * 1.6, y - 1], [x + len * 0.38, y + 3]], i % 3 ? '#ffbd943d' : '#ff929455');
  }
  g.fillStyle = '#fff2bd';
  g.beginPath();
  g.arc(440, 181, 45, 0, 2 * Math.PI);
  g.fill();

  function ridge(points, color, rough = 1) {
    const profile = [];
    function segment(x, y, u, v) {
      if (u - x < 2) {
        profile.push([x, y]);
        return;
      }
      const a = (x + u) / 2,
        b = (y + v) / 2 + (random() - 0.5) * Math.pow(u - x, 0.73) * rough;
      segment(x, y, a, b);
      segment(a, b, u, v);
    }
    for (let i = 1; i < points.length; i++) segment(...points[i - 1], ...points[i]);
    shape([...profile, points.at(-1), [points.at(-1)[0], 420], [points[0][0], 420]], color);
    return profile;
  }
  ridge(
    [
      [0, 170],
      [195, 162],
      [253, 190],
      [311, 161],
      [341, 182],
      [360, 176],
      [412, 210],
      [450, 214],
      [531, 178],
      [602, 148],
      [720, 166],
    ],
    '#e87987',
    0.72,
  );
  ridge(
    [
      [0, 145],
      [79, 93],
      [132, 137],
      [153, 128],
      [230, 181],
      [266, 193],
      [301, 186],
      [397, 236],
      [483, 212],
      [578, 143],
      [604, 150],
      [650, 115],
      [720, 139],
    ],
    gradient(110, 250, ['#93509a', '#d5678a']),
    0.88,
  );
  ridge(
    [
      [0, 149],
      [77, 159],
      [136, 188],
      [186, 185],
      [224, 214],
      [269, 212],
      [341, 239],
      [400, 246],
      [505, 216],
      [553, 192],
      [598, 197],
      [667, 155],
      [720, 125],
    ],
    gradient(129, 251, ['#563d90', '#a45499']),
  );
  ridge(
    [
      [0, 172],
      [100, 185],
      [137, 211],
      [212, 220],
      [265, 241],
      [342, 253],
      [485, 247],
      [602, 210],
      [720, 185],
    ],
    '#65438e',
    0.8,
  );
  g.fillStyle = gradient(252, 410, ['#ffb883', '#e4749a', '#9256a0', '#453984']);
  g.fillRect(0, 252, 720, 158);
  for (let i = 0; i < 1600; i++) {
    const y = 252 + random() * 156;
    const x = random() * 720;
    g.fillStyle = random() > 0.5 ? '#451e7626' : '#fff3b727';
    g.fillRect(x, y, 2 + random() * 65, 0.3 + random() * 1.2);
    if (i % 3 === 0) {
      g.fillStyle = y > 340 ? '#ffae7980' : '#fff499a3';
      g.fillRect(440 + (random() - 0.5) * (y - 204) * 0.9, y, 2 + random() * 22, random() * 1.9);
    }
  }
  function pine(x, y, h, color) {
    g.fillStyle = color;
    g.fillRect(x - h * 0.014, y - h, h * 0.028, h);
    for (let side of [-1, 1]) {
      const branch = [[x, y - h]];
      for (let j = 1; j < 19; j++) {
        const reach = (0.026 + (0.106 * j) / 18) * h;
        const top = y - h + h * 0.046 * j;
        branch.push(
          [x + side * reach * (0.6 + random() * 0.75), top],
          [x + side * reach * 0.32, top - h * 0.014],
        );
      }
      branch.push([x, y - h * 0.1]);
      shape(branch, color);
    }
  }
  function shore(points, base, color, size) {
    g.save();
    g.beginPath();
    g.rect(0, 0, 720, base);
    g.clip();
    const path = ridge(points, color, 0.54);
    for (const [x, y] of path) pine(x, y + 3, 3 + (random() * size * (base - y)) / 90, color);
    g.restore();
    for (let i = 0; i < 90; i++) {
      const [x, y] = path[Math.floor(random() * path.length)];
      g.fillStyle = color + '88';
      g.fillRect(x - 18, base + random() * (base - y) * 0.35, random() * 36, 1.5);
    }
  }
  shore(
    [
      [0, 174],
      [60, 211],
      [113, 226],
      [179, 232],
      [235, 252],
      [318, 268],
    ],
    268,
    '#45347c',
    21,
  );
  shore(
    [
      [477, 279],
      [563, 255],
      [606, 240],
      [720, 187],
    ],
    279,
    '#3d306f',
    24,
  );
  shore(
    [
      [0, 221],
      [86, 242],
      [141, 271],
      [184, 278],
      [244, 298],
    ],
    298,
    '#282558',
    48,
  );
  shore(
    [
      [411, 320],
      [512, 303],
      [552, 291],
      [621, 265],
      [720, 244],
    ],
    320,
    '#222154',
    55,
  );
  const ink = '#151938';
  ridge(
    [
      [0, 287],
      [60, 325],
      [97, 345],
      [176, 365],
      [240, 374],
      [319, 410],
      [397, 420],
      [460, 383],
      [561, 359],
      [631, 325],
      [720, 315],
    ],
    ink,
    0.68,
  );
  for (let i = 0; i < 125; i++) {
    const x = random() * 720;
    pine(
      x,
      432 - Math.abs(x - 361) * 0.26,
      15 + Math.pow(Math.abs(x - 361) / 360, 3) * random() * 134,
      ink,
    );
  }
  for (const p of [
    [26, 343, 181],
    [79, 367, 145],
    [150, 387, 94],
    [571, 377, 101],
    [629, 369, 172],
    [705, 355, 224],
  ])
    pine(...p, ink);
  g.strokeStyle = '#432d62';
  g.lineWidth = 2.1;
  for (const [x, y, w] of [
    [202, 100, 9],
    [225, 88, 13],
    [257, 94, 7],
    [280, 77, 6],
    [257, 66, 4],
  ]) {
    g.beginPath();
    g.moveTo(x - w, y - w * 0.25);
    g.quadraticCurveTo(x - w * 0.2, y - w * 0.07, x, y + w * 0.35);
    g.quadraticCurveTo(x + w * 0.12, y - w * 0.13, x + w, y - w * 0.45);
    g.stroke();
  }
  const data = g.getImageData(0, 0, art.width, art.height);
  for (let i = 0; i < data.data.length; i += 4) {
    const grain = (random() - 0.5) * 16;
    for (let j = 0; j < 3; j++) data.data[i + j] += grain;
  }
  g.putImageData(data, 0, 0);
  return art;
}
