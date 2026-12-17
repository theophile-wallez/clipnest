// The mill at the end of the lake. All the marks, including the paper grain, are
// drawn here. The seed keeps the same trees and flowers when the light changes.
function createLandscape(stage, initialDark, applyTheme) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const coarse = matchMedia('(pointer: coarse)');
  const tau = Math.PI * 2;
  const clamp = (v) => Math.max(0, Math.min(v, 1));
  function smooth(value) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  }
  const mix = (a, b, t) => a + (b - a) * t;
  let seed;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const range = (a, b) => mix(a, b, random());
  const pick = (list) => list[Math.floor(random() * list.length)];
  seed = 2007;
  const values = Float32Array.from({ length: 256 * 256 }, () => random() * 2 - 1);
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = smooth(x - i),
      v = smooth(y - j);
    const a = (j & 255) << 8,
      b = ((j + 1) & 255) << 8;
    const l = i & 255,
      r = (i + 1) & 255;
    return mix(mix(values[a + l], values[a + r], u), mix(values[b + l], values[b + r], u), v);
  }
  function wash(x, y) {
    return noise(x, y) + 0.51 * noise(x * 2.17, y * 2.17) + 0.27 * noise(x * 4.6, y * 4.6) + 0.14 * noise(x * 9, y * 9);
  }
  function tint(a, b, t) {
    const r = mix(a >> 16, b >> 16, t),
      g = mix((a >> 8) & 255, (b >> 8) & 255, t),
      blue = mix(a & 255, b & 255, t);
    return (r << 16) | (g << 8) | blue;
  }
  const ink = (n) => '#' + n.toString(16).padStart(6, '0');
  const day = document.createElement('div');
  const dusk = document.createElement('div');
  day.className = 'day';
  dusk.className = 'night';
  stage.append(day, dusk);
  const layers = [];
  let ctx, W, scale, unit, night, portrait, mill;
  const H = 900;
  // Anchor the horizon to the lower third on phones, preserving the open sky.
  const yAt = (y) => H + (y - 900) * unit;
  const margin = 32;
  const pastureDepth = 8;
  // Work in landscape units; spend resolution on the foreground rather than empty air.
  function layer(name, top, depth, quality = 1, left = 0, width = W, height = H - top, pivot) {
    const canvas = document.createElement('canvas');
    canvas.className = name;
    const ratio = scale * quality;
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    canvas.style.cssText = `left:${(100 * left) / W}%;top:${(100 * top) / H}%;width:${(100 * width) / W}%;height:${(100 * height) / H}%`;
    ctx = canvas.getContext('2d');
    ctx.setTransform(
      canvas.width / width,
      0,
      0,
      canvas.height / height,
      (-left * canvas.width) / width,
      (-top * canvas.height) / height
    );
    layers.push({ canvas, name, depth, pivot });
    return canvas;
  }
  function stroke(x, y, x1, y1, width, color) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function shape(color, ...points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }
  function dab(x, y, rx, ry, color, angle = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function glow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function grade(color) {
    if (!night) return color;
    const r = color >> 16,
      g = (color >> 8) & 255,
      b = color & 255;
    return ((8 + r * 0.31 + b * 0.12) << 16) | ((19 + g * 0.4 + b * 0.08) << 8) | (38 + b * 0.43 + g * 0.15);
  }
  const paint = (n) => ink(grade(n));
  // Paint soft pigments directly, including fine grain. World-space sampling makes
  // the cloud contours and the snow line independent of the display density.
  function* raster(start, end, pixel) {
    const m = ctx.getTransform();
    const top = Math.max(0, Math.floor(start * m.d + m.f));
    const w = ctx.canvas.width,
      h = Math.min(ctx.canvas.height, Math.ceil(end * m.d + m.f)) - top;
    const image = ctx.createImageData(w, h),
      data = image.data;
    for (let j = 0, k = 0; j < h; j++) {
      const y = (j + top - m.f) / m.d;
      for (let i = 0; i < w; i++, k += 4) {
        const x = (i - m.e) / m.a;
        const n = pixel(x, y);
        if (n === -1) continue;
        const grain = values[(j & 255) * 256 + (i & 255)] * 3.1;
        data[k] = (n >> 16) + grain;
        data[k + 1] = ((n >> 8) & 255) + grain;
        data[k + 2] = (n & 255) + grain;
        data[k + 3] = 255;
      }
      // Give the idle painter a chance to return to input and animation.
      if (j % 24 === 23) yield;
    }
    ctx.putImageData(image, 0, top);
  }
  function* sky() {
    const bottom = yAt(696);
    layer('air', 0, 0, Math.min(0.74, 1 / scale), 0, W, bottom);
    const zenith = night ? 0x10284d : 0xa3cee7;
    const middle = night ? 0x455a91 : 0xdde6e4;
    const horizon = night ? 0xf0a69b : 0xffe1ad;
    yield* raster(0, bottom, (x, y) => {
      const t = y / (bottom * (night ? 1 : 0.87)) + 0.009 * wash(x / 98, y / 90);
      return t < 0.55
        ? tint(zenith, middle, smooth(t / 0.72))
        : tint(tint(zenith, middle, smooth(0.55 / 0.72)), horizon, smooth((t - 0.55) / 0.45));
    });
    if (night) {
      for (let i = 0; i < W * 0.19; i++) {
        const x = range(0, W),
          y = range(0, bottom * 0.65),
          size = range(0.4, 1.35);
        dab(x, y, size, size, pick(['#d8f6ff88', '#fffcebc0', '#c6dbff6b']));
        if (size > 1.23) glow(x, y, 5, '#c1deff55');
      }
      const x = W * 0.8,
        y = H * (portrait ? 0.125 : 0.17),
        r = portrait ? 14 : 22;
      glow(x, y, r * 4.2, '#fefbcc43');
      ctx.beginPath();
      ctx.arc(x, y, r, 0.35, 4.25);
      ctx.quadraticCurveTo(x - r * 0.26, y + r * 0.29, x + r * 0.94, y + r * 0.35);
      ctx.fillStyle = '#fff6cc';
      ctx.fill();
    }
    // Clouds are a continuous, wind-eroded volume. Shade the folds according to
    // distance from the sun-facing edge, rather than stamping white discs.
    layer('cloudbank', 0, 1, Math.min(0.84, 1.26 / scale), 0, W, bottom);
    const banks = [
      [
        [-6, 157, 103],
        [65, 224, 70],
        [114, 314, 60],
        [25, 363, 122],
        [185, 396, 48],
        [124, 417, 78],
        [258, 471, 45],
        [330, 502, 24],
      ],
      [
        [-20, 229, 106],
        [44, 281, 70],
        [11, 354, 113],
        [101, 380, 74],
        [180, 422, 48],
        [203, 448, 40],
        [255, 461, 30],
        [306, 490, 18],
      ],
    ];
    const d = Math.min(1.15, W / 1490);
    const light = night ? 0xd69caf : 0xfff2d4,
      shade = night ? 0x374c7f : 0xacb0d0;
    yield* raster(yAt(20), bottom, (x, y) => {
      const v = 492 + (y - yAt(492)) / Math.min(unit * 0.91, d * 1.38),
        side = x < W / 2 ? 0 : 1;
      const u = (side ? W - x : x) / d;
      if (v < 32 || u > 645 || (u > 365 && v < 455)) return -1;
      const rough = wash((u + 1400 * side) / 39, v / 38) * 9 + 1.9 * noise(u / 5, v / 5);
      let edge = -100,
        fold = 0;
      for (const [cx, cy, r] of banks[side]) {
        const dx = u - cx,
          dy = v - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const f = r - dist + rough;
        edge = Math.max(edge, f);
        if (f > -5) {
          const rim = smooth((dx - dy + r * 0.37) / (r * 1.48));
          fold = Math.max(fold, rim * (0.22 + 0.78 * smooth((r - f) / r)));
        }
      }
      const trail = (v - 474 - u * 0.084) / 58;
      const wisps = 1.2 - Math.abs(trail) + wash((u + 477 * side) / 69, v / 21) * 0.48 - u / 312;
      edge = Math.max(edge, wisps * 14);
      if (edge < -3) return -1;
      const mottling = wash(u / 17, (v + u * 0.27) / 12);
      const lit = clamp(0.21 + fold * 0.78 + 0.13 * mottling + 0.11 * smooth((v - 242) / 225));
      let color = tint(shade, night ? 0x8479a4 : 0xffdcbd, smooth(lit * 1.26));
      color = tint(color, light, smooth((lit - 0.57) * 2.4));
      if (edge < 6) color = tint(color, light, smooth(1 - edge / 6) * 0.38);
      return color;
    });
    // Distant swifts, curved wings and a forked tail.
    for (const [u, v, a, z] of [
      [0.755, 0.39, -0.35, 1],
      [0.785, 0.36, 0.15, 0.68],
      [0.74, 0.425, 0.3, 0.55],
    ]) {
      ctx.save();
      ctx.translate(W * (portrait ? u + 0.12 : u + 0.05), H * (portrait ? v - 0.06 : v));
      ctx.rotate(a);
      const s = z * (portrait ? 0.54 : 0.86);
      ctx.scale(s, s);
      ctx.fillStyle = night ? '#243557' : '#4d6378';
      ctx.beginPath();
      ctx.moveTo(-14, -4);
      ctx.quadraticCurveTo(-5, -4, 0, 0);
      ctx.quadraticCurveTo(7, -7, 15, -6);
      ctx.quadraticCurveTo(7, -4, 1, 3);
      ctx.lineTo(3, 6);
      ctx.lineTo(-2, 3);
      ctx.quadraticCurveTo(-6, -2, -14, -4);
      ctx.fill();
      ctx.restore();
    }
  }
  // Profile coordinates are in thousandths of the panorama width.
  function profile(points) {
    const out = new Float32Array(Math.ceil(W) + 2);
    for (let i = 0, k = 1; i < out.length; i++) {
      const u = (i / W) * 1000;
      while (k < points.length - 1 && u > points[k][0]) k++;
      const a = points[k - 1],
        b = points[k];
      out[i] = mix(a[1], b[1], (u - a[0]) / (b[0] - a[0]));
    }
    return out;
  }
  function* ranges() {
    const top = yAt(382);
    layer('alps', top, 2.3, Math.min(0.94, 1.38 / scale), 0, W, yAt(715) - top);
    const ridges = [
      profile([
        [0, 463],
        [124, 496],
        [190, 474],
        [242, 522],
        [290, 506],
        [317, 535],
        [359, 511],
        [439, 562],
        [470, 542],
        [506, 568],
        [562, 538],
        [602, 548],
        [690, 495],
        [762, 527],
        [825, 462],
        [1000, 472],
      ]),
      profile([
        [0, 491],
        [39, 468],
        [75, 435],
        [113, 484],
        [136, 465],
        [173, 504],
        [222, 516],
        [276, 553],
        [330, 540],
        [406, 585],
        [516, 604],
        [561, 575],
        [595, 582],
        [693, 522],
        [733, 529],
        [800, 462],
        [829, 475],
        [868, 418],
        [895, 446],
        [921, 440],
        [960, 479],
        [1000, 463],
      ]),
    ];
    function faceColor(x, v, h, facing) {
      const u = x - facing * v * 0.66 + 4 * wash(x / 23, v / 26);
      const facet = wash(u / 36, v / 74) + 0.22 * noise(u / 3.4, v / 13);
      const sun = smooth((facet - 0.06) * 3.4) * 0.74 + 0.26 * clamp(0.5 + facet);
      const ice = wash((x + facing * v * 0.77) / 18, v / 12) * 19 + facet * 15;
      const snow = smooth((488 - v + ice - h * 0.89 + 24 * sun) / 6);
      return tint(tint(0x527bb0, 0xb9b2b9, sun), tint(0x95b4d6, 0xfff3d8, sun), snow);
    }
    yield* raster(top, yAt(715), (x, y) => {
      const v = (y - H) / unit + 900;
      const crag = wash(x / 26, 0.8) * 9 + noise(x / 2.5, 9) * 2;
      const line = ridges[1][x | 0] + crag;
      const far = v < line;
      const summit = far ? ridges[0][x | 0] + wash(x / 19, 4) * 7 : line;
      if (v < summit) return -1;
      const h = v - summit;
      // Blend the two slopes' pigments, not their noise coordinates: interpolating
      // the coordinates would squeeze the rock texture into vertical streaks.
      const blend = smooth((x / W - 0.44) / 0.12);
      let color = faceColor(x, v, h, blend === 1 ? -1 : 1);
      if (blend > 0 && blend < 1) color = tint(color, faceColor(x, v, h, -1), blend);
      color = tint(color, 0x628eaa, 0.42 * smooth((v - 467) / 70));
      const haze = far ? 0.57 : 0.08 + 0.63 * smooth((v - 474) / 182);
      return grade(tint(color, 0xffe6c2, haze));
    });
  }
  function ridge(height, variation, colors, wood, size) {
    const edge = profile(height);
    const offset = range(3, 40);
    for (let i = 0; i < edge.length; i++) edge[i] = yAt(edge[i] + wash(i / 88, offset) * variation);
    const base = Math.min(...edge);
    const fill = ctx.createLinearGradient(0, base, 0, base + 115 * unit);
    fill.addColorStop(0, paint(colors[0]));
    fill.addColorStop(1, paint(colors[1]));
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < edge.length; i++) ctx.lineTo(i, edge[i]);
    ctx.lineTo(W, H);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < W * 0.95; i++) {
      const x = range(0, W),
        h = random() ** 2 * 77 * unit;
      const y = edge[x | 0] + h;
      const col = wash(x / 84, h / 18 + offset);
      ctx.globalAlpha = range(0.08, 0.27);
      dab(
        x,
        y,
        range(2, 13) * unit,
        range(0.55, 2.5) * unit,
        paint(col > 0.15 ? colors[2] : colors[0]),
        noise(x / 84, 2) * 0.24
      );
    }
    ctx.restore();
    if (!wood) return;
    for (let x = 0; x < W; x += range(1, 3.8)) {
      const h = Math.max(1, size * unit * (0.72 + 0.47 * wash(x / 49, offset)) * range(0.33, 1.24));
      const y = edge[x | 0] + 2;
      const color = paint(tint(colors[0], colors[1], random() * 0.48));
      if (random() < 0.57) shape(color, x - h * 0.27, y, x, y - h, x + h * 0.27, y);
      else dab(x, y - h * 0.32, h * 0.35, h * 0.43, color);
    }
  }
  function valley() {
    layer('lake', yAt(464), 3.8);
    ridge(
      [
        [0, 506],
        [103, 531],
        [200, 565],
        [333, 578],
        [432, 602],
        [538, 615],
        [704, 568],
        [822, 527],
        [943, 492],
        [1000, 516],
      ],
      6,
      [0x5e90b6, 0xc2d5c8, 0xe9dfb6],
      false
    );
    ridge(
      [
        [0, 527],
        [129, 573],
        [260, 586],
        [470, 637],
        [567, 651],
        [708, 614],
        [802, 567],
        [1000, 524],
      ],
      8,
      [0x548a9e, 0xa4bf8d, 0xe5d689],
      true,
      7
    );
    ridge(
      [
        [0, 580],
        [120, 593],
        [250, 636],
        [400, 653],
        [587, 664],
        [762, 619],
        [858, 592],
        [1000, 584],
      ],
      9,
      [0x448089, 0x9dba77, 0xeed780],
      true,
      13
    );
    const y = yAt(663);
    const lake = ctx.createLinearGradient(0, y, 0, yAt(773));
    lake.addColorStop(0, paint(0xd1e0cc));
    lake.addColorStop(0.36, paint(0x70b6c1));
    lake.addColorStop(1, paint(0x408d9f));
    ctx.fillStyle = lake;
    ctx.fillRect(0, y, W, H - y);
    // Inlets, tiny headlands and a few dark trees break the far shore.
    for (let i = 0; i < 20; i++) {
      const u = range(0.16, 0.9),
        shore = y + range(0, 12) * unit,
        len = range(9, 65) * unit;
      dab(u * W, shore, len, range(1, 5) * unit, paint(0x719868));
      for (let j = 0; j < 12; j++) {
        const h = range(3, 10) * unit,
          t = u * W + range(-len, len) * 0.9;
        dab(t, shore - h * 0.42, h * 0.38, h * 0.56, paint(pick([0x4b8170, 0x609278, 0x89a968])));
      }
    }
    for (let i = 0; i < W * 0.82; i++) {
      const x = range(0, W),
        v = yAt(range(676, 772));
      ctx.globalAlpha = range(0.12, 0.72);
      const light = Math.abs(x / W - 0.54) < range(0.004, 0.09);
      dab(x, v, range(1, 18) * unit, range(0.2, 0.92) * unit, paint(light ? 0xfff7c8 : pick([0xe1f4df, 0x529aa4, 0x9accc4])));
    }
    ctx.globalAlpha = 1;
    ridge(
      [
        [0, 596],
        [62, 619],
        [160, 658],
        [298, 672],
        [461, 704],
        [518, 729],
        [666, 744],
        [731, 710],
        [841, 641],
        [1000, 587],
      ],
      5,
      [0x397776, 0xb4bf63, 0xf1d570],
      true,
      18
    );
    ridge(
      [
        [0, 609],
        [140, 654],
        [287, 689],
        [379, 717],
        [491, 733],
        [622, 799],
        [805, 697],
        [1000, 626],
      ],
      6,
      [0x799e56, 0xd0c852, 0xffea90],
      false
    );
  }
  // Pine boughs slope down from the trunk. Broadleaf crowns are built from
  // clusters, with cool undersides and small dry-brushed marks on the lit edge.
  function pine(x, y, h, distant = false) {
    const dark = paint(distant ? 0x305f62 : 0x153f43),
      mid = paint(distant ? 0x417868 : 0x32634c);
    const sun = paint(distant ? 0x7c9c57 : 0x94a645),
      side = x < W / 2 ? 1 : -1;
    stroke(x, y, x, y - h, h * 0.024, paint(0x614c32));
    for (let i = 16; i > 0; i--) {
      const span = h * (0.012 + i * 0.013);
      const v = y - h + i * h * 0.048;
      for (const dir of [-1, 1]) {
        const tip = x + dir * span * range(0.57, 1.14);
        const base = v + span * 0.65;
        shape(dark, x, v - h * 0.1, tip, base, x, base - h * 0.012);
        for (let j = 0; j < 7; j++) {
          const t = j / 7,
            px = mix(x, tip, t),
            py = mix(v - h * 0.075, base, t);
          shape(
            dir === side && j > 4 && random() > 0.38 ? sun : mid,
            px,
            py,
            px + dir * h * range(0.015, 0.052),
            py + h * 0.027,
            px - dir * h * 0.01,
            py + h * 0.055
          );
        }
      }
    }
  }
  function oak(x, y, h, close) {
    const side = x < W / 2 ? 1 : -1;
    const pal = (
      close
        ? [0x164446, 0x285943, 0x477837, 0x76a136, 0xb7c83a, 0xffde5b]
        : [0x2d6357, 0x457952, 0x61914c, 0x93ac40, 0xc4ce57, 0xfbdf77]
    ).map(paint);
    const trunk = paint(0x573e2d);
    stroke(x, y, x - h * 0.025, y - h * 0.67, h * 0.07, trunk);
    stroke(x + side * h * 0.018, y, x - h * 0.01, y - h * 0.57, h * 0.017, paint(0xae7c3c));
    const clusters = [];
    for (let i = 0; i < 26; i++) {
      const dx = range(-0.48, 0.48),
        dy = Math.sqrt(0.25 - dx * dx) * range(0.03, 0.83);
      const cx = x + dx * h,
        cy = y - (0.47 + dy) * h,
        r = range(0.09, 0.195) * h;
      if (i % 3 === 0) stroke(x, y - h * 0.31, cx, cy, h * 0.022, trunk);
      clusters.push({ cx, cy, r });
    }
    for (const { cx, cy, r } of clusters) dab(cx, cy, r, r * 0.8, pal[0]);
    for (const { cx, cy, r } of clusters.sort((a, b) => b.cy - a.cy)) {
      const level = Math.min(3, Math.floor(0.8 + random() + 2.42 * ((y - cy) / h - 0.44)));
      for (let j = 0; j < (close ? 155 : 26); j++) {
        const a = random() * tau,
          d = Math.sqrt(random()),
          u = Math.cos(a) * d,
          v = Math.sin(a) * d;
        const lit = (side * u - v) * 0.65;
        const k = Math.min(5, Math.max(0, level + Math.floor(lit * 1.9 + random() * 1.6)));
        const px = cx + u * r,
          py = cy + v * r * 0.82,
          size = r * range(0.06, close ? 0.25 : 0.37);
        dab(px, py, size, size * 0.67, pal[k], u * 0.5);
        if (k > 1) dab(px + side * size, py - size * 0.31, size * 0.68, size * 0.27, pal[Math.min(5, k + 1)], -0.61 * side);
        if (close) dab(px + size, py + size * 0.58, size * 0.58, size * 0.18, pal[Math.max(0, k - 1)], -0.55);
      }
    }
  }
  function farmhouse(x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    const wall = paint(0xffedc0),
      shade = paint(0xc69c72),
      wood = paint(0x713f2d);
    // Small granary and a sun-facing whitewashed mill.
    shape(wall, 6, -34, 72, -34, 72, 0, 6, 0);
    shape(shade, 72, 0, 72, -35, 91, -50, 110, -29, 110, 0);
    shape(wood, -3, -31, 17, -57, 92, -57, 71, -30);
    shape(paint(0xca5832), -2, -35, 17, -58, 92, -58, 70, -33);
    shape(paint(0x903b25), 70, -33, 92, -58, 115, -26, 108, -28, 92, -50, 74, -28);
    for (let i = 0; i < 110; i++) {
      const d = random(),
        u = range(1, 70) + d * 19,
        v = -35 - d * 22;
      stroke(u, v, u + range(1, 5), v - 0.3, range(0.65, 1.95), paint(pick([0xfa9a49, 0xeb7236, 0x9e482f])));
    }
    shape(wall, 57, -51, 57, -69, 64, -69, 64, -51);
    shape(wood, 55, -70, 66, -70, 66, -66, 55, -66);
    function windowAt(px, py, w, h) {
      ctx.fillStyle = wood;
      ctx.fillRect(px - 1.5, py - 1.5, w + 3, h + 3);
      ctx.fillStyle = night ? '#ffda74' : '#395256';
      ctx.fillRect(px, py, w, h);
      stroke(px + w / 2, py, px + w / 2, py + h, 1, shade);
      if (night) glow(px + w * 0.5, py + h * 0.5, 15, '#ffac455e');
    }
    windowAt(44, -22, 8, 12);
    windowAt(60, -22, 7, 12);
    windowAt(88, -31, 6, 8);
    windowAt(85, -16, 11, 16);
    shape(shade, -29, 2, -18, -83, 18, -83, 30, 2);
    shape(wall, -8, 2, -5, -83, 18, -83, 29, 2);
    shape(wood, -23, -80, -14, -97, 0, -106, 17, -97, 24, -80);
    shape(paint(0xb74329), -20, -83, -14, -97, 0, -106, 16, -97, 23, -83);
    shape(paint(0xf27b35), -3, -84, 1, -104, 15, -96, 20, -84);
    for (let i = 0; i < 76; i++) {
      const t = random(),
        u = range(-17, 17) * (1 + t * 0.43),
        v = -78 + t * 75;
      stroke(u, v, u + range(1, 4), v, 0.95, paint(pick([0xd1a577, 0xfbda99, 0xe4bc8a])));
    }
    windowAt(5, -47, 6, 10);
    windowAt(3, -23, 12, 23);
    ctx.restore();
    mill = { x, y: y - 77 * s, r: 68 * s };
  }
  function rotor() {
    const { x, y, r } = mill;
    layer('sails', y - r, pastureDepth, 1, x - r, r * 2, r * 2);
    ctx.translate(x, y);
    ctx.scale(r / 68, r / 68);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      shape(night ? '#dbd5ba' : '#fff3cd', 0, -63, 11, -60, 8, -21, 0, -17);
      stroke(0, 0, 0, -65, 2.7, paint(0x643c2d));
      stroke(11, -60, 8, -21, 1, paint(0xae7c43));
      for (let j = 0; j < 6; j++) stroke(0, -62 + j * 8, 10 - j * 0.49, -60 + j * 8, 0.8, paint(0xb78554));
    }
    dab(0, 0, 5, 5, paint(0x653c27));
    dab(1, -1, 2, 2, paint(0xb16838));
  }
  function* meadow() {
    const pasture = layer('pasture', yAt(435), pastureDepth);
    const bounds = profile([
      [0, 645],
      [117, 695],
      [219, 719],
      [331, 738],
      [466, 781],
      [551, 784],
      [675, 760],
      [809, 727],
      [916, 700],
      [1000, 675],
    ]);
    const hill = (x) => yAt(bounds[Math.floor(x)] + 4 * wash(x / 115, 27));
    const turf = [0x3b7746, 0x81a73e, 0xb0bd36, 0xd8cc3e, 0xf8d864];
    const path = (v) => W * (0.222 + 0.275 * v + smooth(v / 0.54) * Math.sin(v * 8.4) * 0.083);
    const start = hill(W * 0.216) + 7;
    const ground = Float32Array.from(bounds, (_, i) => hill(i));
    yield* raster(yAt(634), H, (x, y) => {
      if (y < ground[x | 0]) return -1;
      const d = (y - ground[x | 0]) / unit,
        v = (y - start) / (H - start);
      const f = wash(x / 105, (y + x * 0.12) / 29) + 0.6 * noise(x / 22, y / 6) + 0.34 * noise(x / 5, y / 2);
      const trail = Math.abs(path(v) - x) - unit * (3 + 43 * v * v + f * 4);
      if (v > 0 && trail < 0) {
        const ruts = 0.075 * Math.sin(trail / 3) - 0.35 * smooth((trail + 8) / 7);
        return grade(tint(0xb87c47, 0xffdf94, clamp(0.77 + 0.2 * f + 0.16 * noise(x / 7, y / 3) + ruts)));
      }
      const light = 3.33 - 0.89 * smooth(d / 42) - 1.57 * smooth(d / 175) + 0.85 * f;
      const k = Math.max(0, Math.min(3, Math.floor(light)));
      return grade(tint(turf[k], turf[k + 1], clamp(light - k)));
    });
    const greens = [0x235e3a, 0x4c882e, 0x87a62a, 0xaac342, 0xe9d23d, 0xffe896].map(paint);
    const petals = [0xfff6ce, 0xfff9dd, 0xf7b42c, 0xff9120, 0xdd4a27, 0x8fccea].map(paint);
    for (let i = 0; i < W * 6; i++) {
      const x = range(0, W),
        y = range(ground[x | 0], H),
        v = (y - start) / (H - start);
      if (v > 0 && Math.abs(x - path(v)) < unit * (2 + 44 * v * v)) continue;
      const s = unit * range(0.5, 1.8) * (1 + 1.56 * clamp(v));
      const accent = noise(x / 64, (y + x * 0.17) / 23) > 0.26 && random() < 0.52;
      ctx.globalAlpha = accent ? 0.94 : range(0.28, 0.72);
      dab(x, y, s * (accent ? 0.64 : 1.8), s * 0.42, accent ? pick(petals) : pick(greens), range(-0.64, 0.16));
    }
    ctx.globalAlpha = 1;
    const s = Math.min(unit, W / 1070) * 1.02;
    // Distant hedges, broken by the road through the meadow.
    for (const p of [0.03, 0.09, 0.12, 0.15, 0.346, 0.41, 0.76, 0.8, 0.87, 0.91, 0.98]) {
      const x = W * p;
      if (p < 0.17 || p > 0.81) pine(x, hill(x) + 5, range(58, 150) * s, true);
      else oak(x, hill(x) + 5, range(18, 42) * s, false);
    }
    const mx = W * 0.216,
      my = hill(mx) + 7;
    function shadow(x, y, w, h) {
      ctx.globalAlpha = 0.34;
      for (let i = 0; i < 40; i++) {
        const u = range(-0.95, 0.95);
        dab(x + w * u, y + range(-0.58, 0.58) * h, w * range(0.1, 0.33), h * range(0.17, 0.65), paint(0x244d33), -0.03);
      }
      ctx.globalAlpha = 1;
    }
    shadow(mx + 31 * s, my, 100 * s, 8 * s);
    farmhouse(mx, my, s);
    for (let i = 0; i < 10; i++) {
      const x = mx + s * range(-43, 113);
      if (Math.abs(x - mx - 8 * s) > 12 * s) oak(x, my + 4 * s, range(6, 17) * s, false);
    }
    // Split-rail fence on the long bank.
    let last;
    for (let i = 0; i < 13; i++) {
      const x = W * (0.77 + 0.019 * i),
        y = hill(x) + 13 * unit;
      if (last) for (const a of [6, 13]) stroke(last.x, last.y - a * s, x, y - a * s, 2 * s, paint(0x9a6c39));
      stroke(x, y, x + range(-2, 2), y - 18 * s, 3.1 * s, paint(0x664d37));
      last = { x, y };
    }
    const treeX = W * 0.893;
    shadow(treeX, hill(treeX) + 15 * unit, 85 * s, 11 * s);
    oak(treeX, hill(treeX) + 14 * unit, s * 164, true);
    for (const p of [0.033, 0.054, 0.079, 0.116, 0.127, 0.29, 0.37, 0.766, 0.787, 0.839, 0.93, 0.958, 0.99]) {
      const x = W * p;
      oak(x, hill(x) + range(3, 16) * s, range(9, 41) * s, false);
    }
    pine(W * 0.99, hill(W * 0.99) + 35 * unit, 207 * s);
    pine(W * 0.017, hill(W * 0.017) + 36 * unit, 198 * s);
    pasture.style.transformOrigin = `${(100 * mill.x) / W}% ${(100 * (mill.y - yAt(435))) / (H - yAt(435))}%`;
    rotor();
  }
  // The foreground is open at the road. Each spray has its own root, so the
  // breeze bends stems rather than translating a flat strip of flowers.
  function flower(x, y, size, kind) {
    const [lit, shade, center, dust] = [
      [0xfffbe0, 0xf8cc94, 0xd26b1b, 0xffbe13],
      [0xffdc34, 0xfb9317, 0xb74912, 0xffed73],
      [0xff5d27, 0xbd2b25, 0x502934, 0x373634],
      [0x9edbf6, 0x528edf, 0xfff3bc, 0xffd24c],
    ][kind].map(paint);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(range(-0.57, 0.57));
    ctx.scale(size, size * range(0.48, 0.9));
    const count = [14, 9, 5, 5][kind];
    for (let i = 0; i < count; i++) {
      ctx.rotate(tau / count);
      const len = range(0.78, 1.18),
        w = 3.42 / count;
      ctx.fillStyle = i % 4 === 0 ? shade : lit;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-w, -0.36, -w * 1.25, -len, 0.01, -len);
      ctx.bezierCurveTo(w * 0.97, -len, w, -0.34, 0, 0);
      ctx.fill();
      stroke(0.02, -0.28, 0.025, -len * 0.73, 0.046, shade);
    }
    dab(0, 0, 0.32, 0.34, center);
    dab(-0.03, -0.08, 0.27, 0.23, dust);
    for (let i = 0; i < 9; i++) dab(range(-0.22, 0.22), range(-0.2, 0.09), 0.032, 0.042, center);
    ctx.restore();
  }
  function sprays() {
    const grass = [0x194c3a, 0x2a6634, 0x54852b, 0x9bb529, 0xdecc36, 0xffe17a].map(paint);
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1,
        row = Math.floor(i / 2);
      const s = Math.min(W / 930, 1.12) * (portrait ? 1.15 : 1);
      const width = W * (0.427 - row * 0.049),
        base = side > 0 ? W - width : 0;
      const top = yAt(625),
        height = H - top + margin;
      const patch = layer('wildflowers', top, 12 + row * 4, 1, base - margin, width + 2 * margin, height, side);
      patch.style.transformOrigin = '50% 100%';
      const blooms = [];
      for (let j = 0; j < width * 0.83; j++) {
        const f = Math.sqrt(random()),
          x = base + width * (side === 1 ? f : 1 - f);
        const y = H + (portrait ? 19 : 44) - f * (72 + 39 * f) * s * (1 - row * 0.22);
        const bloom = random() < (portrait ? 0.105 : 0.065);
        const h = range(0.18, 1) * (55 + f * 90) * s * (bloom ? 1 : 0.78);
        const bend = range(-0.27, 0.41) * h - side * h * 0.21;
        const tip = x + bend,
          v = y - h;
        const leaf = grass[Math.floor(random() * 4)];
        ctx.beginPath();
        ctx.moveTo(x, H + margin);
        ctx.quadraticCurveTo(x + bend * 0.24, y - h * 0.8, tip, v);
        ctx.quadraticCurveTo(x + 3 * s, y - h * 0.61, x + range(3, 14) * s, H + margin);
        ctx.fillStyle = leaf;
        ctx.fill();
        if (bloom) {
          const kind = pick([0, 0, 0, 1, 1, 1, 2, 3]);
          blooms.push([tip, v, range(4, 10) * s * (1 + row * 0.25) * (kind === 0 ? 1.68 : 1), kind]);
        } else if (random() < 0.24) {
          ctx.beginPath();
          ctx.moveTo(x, y + 16);
          ctx.quadraticCurveTo(x, y - h * 0.8, tip, v);
          ctx.strokeStyle = grass[3 + Math.floor(random() * 3)];
          ctx.lineWidth = 1.25 * s;
          ctx.stroke();
          if (random() < 0.28)
            for (let k = 0; k < 8; k++) dab(tip - k * 1.4 * s, v + k * 1.1 * s, 3.6 * s, 0.9 * s, grass[5], -0.56);
        }
      }
      for (let k = 0; k < width * 0.7; k++) {
        const f = Math.sqrt(random()),
          px = base + width * (side === 1 ? f : 1 - f);
        const py = H + 35 - f * f * range(25, 119) * s;
        const tilt = range(-0.8, 0.62) - side * 0.28;
        dab(px, py, range(6, 24) * s, range(0.75, 3.3) * s, pick(grass), tilt - 1.57);
      }
      for (const bloom of blooms) flower(...bloom);
    }
  }
  const target = { x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  let raf,
    last,
    time = 0,
    width,
    height;
  function atmosphere() {
    const motes = document.createElement('div');
    motes.className = 'motes';
    for (let i = 0; i < (portrait ? 31 : 62); i++) {
      const mote = document.createElement('i');
      const size = range(2.1, 4.8);
      const duration = range(7, 16);
      mote.className = night ? 'firefly' : i % 5 === 1 ? 'petal' : 'pollen';
      mote.style.cssText = `left:${range(-5, 100)}%;top:${range(night ? 65 : 46, 103)}%;font-size:${size}px;animation-duration:${duration}s;animation-delay:${-random() * duration}s`;
      motes.append(mote);
    }
    layers.push({ canvas: motes, depth: 16 });
  }
  function frame(now) {
    const dt = last ? Math.min(0.06, (now - last) / 1000) : 0;
    last = now;
    time += dt;
    const pan = 1 - Math.exp(-dt * 4);
    camera.x += (target.x - camera.x) * pan;
    camera.y += (target.y - camera.y) * pan;
    // A small change of viewpoint, not a stack following the cursor. Movement
    // is almost imperceptible at the horizon, strongest in the nearest stems.
    const dx = motion.matches ? -camera.x * Math.min(1, width / 1050) : 0;
    const dy = motion.matches ? -camera.y * 0.35 : 0;
    const wind = Math.sin(time * 1.45) + Math.sin(time * 0.91) * 0.4;
    const brush = smooth((camera.y - 0.51) * 2.2);
    const roll = dx * Math.min(0.003, 8 / width);
    // The paintings can be created at different times. Use one clock for both
    // so clouds, sails and stems stay aligned throughout the dissolve.
    const breeze = motion.matches ? -9 * Math.cos((Math.PI * time) / 90) : 0;
    for (const layer of layers) {
      const { canvas, name, depth, pivot } = layer;
      if (!depth) continue;
      const x = dx * depth + (name === 'cloudbank' ? breeze : 0);
      let transform = `translate3d(${x.toFixed(2)}px,${(dy * depth).toFixed(2)}px,0)`;
      if (name === 'sails') transform += ` rotate(${time * 0.23 + 0.44 + roll}rad)`;
      else if (depth === pastureDepth) transform += ` rotate(${roll.toFixed(5)}rad)`;
      if (pivot) {
        const sway = wind * 0.013 + Math.sin(time * 1.85 + depth + pivot) * 0.009;
        // Stems close to the pointer bend away, with the near ones yielding most.
        const push = motion.matches ? brush * smooth((pivot * camera.x - 0.12) * 1.6) : 0;
        const bend = sway + dx * 0.028 + pivot * push * depth * 0.005;
        transform += ` skewX(${(-bend).toFixed(4)}rad)`;
      }
      if (layer.transform !== transform) {
        canvas.style.transform = transform;
        layer.transform = transform;
      }
    }
    if (motion.matches && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function run() {
    cancelAnimationFrame(raf);
    last = 0;
    if (!motion.matches) {
      time = 0;
      target.x = target.y = camera.x = camera.y = 0;
    }
    frame(performance.now());
  }
  function* paintScene(dark) {
    night = dark;
    const start = layers.length;
    seed = 24712;
    yield* sky();
    seed = 506;
    yield* ranges();
    valley();
    yield;
    yield* meadow();
    yield;
    sprays();
    atmosphere();
    const painting = dark ? dusk : day;
    painting.replaceChildren(...layers.slice(start).map((l) => l.canvas));
  }

  // Show the current palette until the other painting is complete. An early
  // click prioritizes that work without draining the generator on the click path.
  let activeDark = initialDark, requestedDark = initialDark;
  let pending, idle, timer;
  function cancelSlice() {
    window.cancelIdleCallback?.(idle);
    clearTimeout(timer);
  }
  function scheduleSlice() {
    if (requestedDark === activeDark && window.requestIdleCallback) {
      idle = requestIdleCallback(paintSlice);
    } else {
      timer = setTimeout(paintSlice, requestedDark === activeDark ? 16 : 0);
    }
  }
  function paintSlice(deadline) {
    const end = performance.now() + 8;
    while (!pending.next().done) {
      if (performance.now() >= end || deadline?.timeRemaining() < 5) {
        scheduleSlice();
        return;
      }
    }
    pending = null;
    run();
    if (requestedDark !== activeDark) switchTheme(requestedDark);
  }
  function switchTheme(dark) {
    requestedDark = dark;
    if (pending) {
      cancelSlice();
      scheduleSlice();
    } else {
      activeDark = dark;
      applyTheme(dark);
    }
  }
  function draw() {
    cancelSlice();
    width = stage.clientWidth;
    height = stage.clientHeight;
    W = Math.max(520, Math.min(2160, Math.round((width * H) / height)));
    portrait = width <= height;
    unit = portrait ? 0.74 : 1;
    // Bound both memory and first paint on large or high-DPI screens.
    scale = Math.min(2, Math.sqrt(3600000 / (W * H)), Math.max(1, (height / H) * devicePixelRatio));
    layers.length = 0;
    day.replaceChildren();
    dusk.replaceChildren();
    // A resize during a fade needs both paintings in the same frame.
    const fading = dusk.getAnimations().length > 0;
    for (const dark of [activeDark, !activeDark]) {
      pending = paintScene(dark);
      if (dark !== activeDark && !fading) {
        scheduleSlice();
        break;
      }
      while (!pending.next().done) { /* Paint the visible layers now. */ }
      pending = null;
    }
    run();
  }
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !motion.matches) return;
    target.x = 2 * clamp(e.clientX / innerWidth) - 1;
    target.y = 2 * clamp(e.clientY / innerHeight) - 1;
  });
  document.documentElement.addEventListener('pointerleave', () => {
    target.x = target.y = 0;
  });
  // Tilt is optional. Never ask for sensor access or subscribe in an embedded page.
  if (coarse.matches && window === window.top && !window.DeviceOrientationEvent?.requestPermission) {
    addEventListener('deviceorientation', (e) => {
      if (!motion.matches || e.gamma == null || e.beta == null) return;
      target.x = clamp(0.5 + e.gamma / 60) * 2 - 1;
      target.y = clamp(0.5 + (e.beta - 45) / 60) * 2 - 1;
    });
  }
  motion.addEventListener('change', run);
  document.addEventListener('visibilitychange', run);
  let resize;
  new ResizeObserver(() => {
    clearTimeout(resize);
    if (stage.clientWidth !== width || stage.clientHeight !== height) resize = setTimeout(draw, 150);
  }).observe(stage);
  draw();
  return switchTheme;
}
