// Procedural canvas textures for the Strike Zone 3D arena + bots.
// Everything is generated at runtime so the game ships with zero image assets.
import * as THREE from 'three';

function makeCanvas(w = 256, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finish(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function speckle(ctx, size, count, colors, minR = 0.5, maxR = 2.2, alpha = 0.22) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = Math.random() * alpha;
    ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
    const r = minR + Math.random() * (maxR - minR);
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------
//  Ground textures
// ------------------------------------------------------------
export function groundTexture({
  base = '#c2a173',
  specks = ['#b08d5f', '#d4b687', '#a9865a', '#dcc198'],
  ripple = '#8e6f48',
  repeat = 10,
  speckCount = 1600,
  sparkle = null,
} = {}) {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, speckCount, specks, 0.6, 2.4, 0.35);
  if (ripple) {
    ctx.globalAlpha = 0.07;
    ctx.strokeStyle = ripple;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = Math.random() * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 16) {
        ctx.lineTo(x, y + Math.sin(x * 0.08 + i) * 4);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (sparkle) {
    ctx.fillStyle = sparkle;
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = Math.random() * 0.75;
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  }
  return finish(c, repeat, repeat);
}

export function snowTexture() {
  return groundTexture({
    base: '#dfe8f0',
    specks: ['#c9d7e4', '#f4f8fc', '#b9cadb', '#e9f1f8'],
    ripple: '#b3c6d8',
    sparkle: '#ffffff',
    repeat: 9,
    speckCount: 1200,
  });
}

export function grassTexture() {
  return groundTexture({
    base: '#3f5a34',
    specks: ['#2f4527', '#57793f', '#4a6a38', '#6b5b3a', '#34492b'],
    ripple: '#24361e',
    repeat: 9,
    speckCount: 2200,
  });
}

export function asphaltTexture() {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2b2e36';
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 2200, ['#3a3d46', '#1f2127', '#454955', '#25272e'], 0.5, 2.0, 0.4);
  // cracks + patch seams
  ctx.strokeStyle = 'rgba(12,13,16,0.6)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (Math.random() - 0.5) * 38;
      y += (Math.random() - 0.5) * 38;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // faded lane paint
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#d9c37a';
  for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 64 + 30, size, 7);
  ctx.globalAlpha = 1;
  return finish(c, 9, 9);
}

export function concreteFloorTexture() {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#60646a';
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 1400, ['#53575c', '#6f747b', '#4a4d52', '#7c8188'], 0.6, 3.5, 0.3);
  // expansion joints
  ctx.strokeStyle = 'rgba(25,27,30,0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.strokeStyle = 'rgba(20,22,25,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2);
  ctx.stroke();
  // oil stains
  for (let i = 0; i < 3; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 14 + Math.random() * 26;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(15,14,12,0.28)');
    g.addColorStop(1, 'rgba(15,14,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finish(c, 9, 9);
}

// ------------------------------------------------------------
//  Walls / boxes
// ------------------------------------------------------------
export function plasterTexture(base = '#c9b089', dark = '#8f7a58', repeatX = 2, repeatY = 1) {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 900, [dark, '#e2d3b6', '#b39c78', '#a38c69'], 1, 5, 0.16);
  for (let i = 0; i < 8; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 18 + Math.random() * 42;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(60,50,38,0.20)');
    g.addColorStop(1, 'rgba(60,50,38,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.strokeStyle = 'rgba(60,48,32,0.28)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 5; row++) {
    const y = (row + 0.5) * (size / 5);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    const offset = row % 2 ? size / 6 : 0;
    for (let col = 0; col < 3; col++) {
      const x = offset + col * (size / 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + size / 5);
      ctx.stroke();
    }
  }
  return finish(c, repeatX, repeatY);
}

// Stacked timber logs (cabin / outpost walls)
export function logTexture(base = '#6e5138', dark = '#4a3624', rx = 2, ry = 1) {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8; i++) {
    const y = i * (size / 8);
    const h = size / 8;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(0,0,0,0.35)');
    g.addColorStop(0.25, 'rgba(255,235,200,0.10)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.02)');
    g.addColorStop(0.88, 'rgba(255,235,200,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, h);
    ctx.strokeStyle = dark;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      const gy = y + 4 + Math.random() * (h - 8);
      ctx.beginPath();
      ctx.moveTo(Math.random() * size * 0.3, gy);
      ctx.lineTo(Math.random() * size * 0.4 + size * 0.6, gy + (Math.random() - 0.5) * 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  return finish(c, rx, ry);
}

// Corrugated metal wall
export function panelTexture(base = '#6d7681', dark = '#3f4750', rx = 3, ry = 1) {
  const size = 128;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  for (let x = 0; x < size; x++) {
    const t = Math.sin((x / size) * Math.PI * 2 * 8);
    const shade = Math.round(t * 26);
    ctx.fillStyle = shadeColor(base, shade);
    ctx.fillRect(x, 0, 1, size);
  }
  speckle(ctx, size, 120, [dark, '#ffffff', '#1e2228'], 1, 4, 0.14);
  // rust streaks
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * size, y = Math.random() * size * 0.5, h = 20 + Math.random() * 50;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(120,70,35,0.28)');
    g.addColorStop(1, 'rgba(120,70,35,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 3 + Math.random() * 4, h);
  }
  return finish(c, rx, ry);
}

// Red brick wall
export function brickTexture(base = '#6e3b30', mortar = '#3c3a3d', rx = 2, ry = 2) {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, size, size);
  const rows = 10;
  const bh = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (size / 8);
    for (let col = -1; col < 4; col++) {
      const x = col * (size / 4) + off;
      const shade = (Math.random() - 0.5) * 26;
      ctx.fillStyle = shadeColor(base, shade);
      ctx.fillRect(x + 3, r * bh + 2.5, size / 4 - 6, bh - 5);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x + 3, r * bh + bh - 6, size / 4 - 6, 3);
    }
  }
  speckle(ctx, size, 420, ['#000000', '#ffffff'], 0.5, 2, 0.1);
  return finish(c, rx, ry);
}

// Building facade with lit windows (used as map + emissiveMap for night map)
export function facadeTexture({
  base = '#23262e', frame = '#15171c',
  cols = 4, rows = 5, litProb = 0.42,
  litColors = ['#ffd27a', '#ffe7b0', '#9fd8ff', '#ffb45e', '#ff9e6b'],
} = {}) {
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 500, ['#000000', '#ffffff', '#3a3f4a'], 1, 4, 0.1);
  // concrete floor bands
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let r = 0; r <= rows; r++) ctx.fillRect(0, (r * size) / rows - 2, size, 5);
  const cw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const lit = Math.random() < litProb;
      const wx = k * cw + cw * 0.2;
      const wy = r * rh + rh * 0.24;
      const ww = cw * 0.6;
      const wh = rh * 0.54;
      ctx.fillStyle = frame;
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      if (lit) {
        const col = litColors[Math.floor(Math.random() * litColors.length)];
        const g = ctx.createLinearGradient(0, wy, 0, wy + wh);
        g.addColorStop(0, col);
        g.addColorStop(1, shadeColor(col, -40));
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
        // silhouettes / blinds
        if (Math.random() < 0.5) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(wx, wy, ww, wh * (0.25 + Math.random() * 0.3));
        }
      } else {
        const g = ctx.createLinearGradient(0, wy, 0, wy + wh);
        g.addColorStop(0, '#1b2534');
        g.addColorStop(0.5, '#2b3a50');
        g.addColorStop(1, '#141c28');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
      }
      // mullion
      ctx.fillStyle = frame;
      ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
    }
  }
  return finish(c, 1, 1);
}

// Glowing neon sign (transparent background)
export function neonTexture(text, color = '#ff4fa3', sub = '') {
  const w = 512, h = 192;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  // border tube
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  const r = 26;
  ctx.beginPath();
  ctx.moveTo(20 + r, 16); ctx.lineTo(w - 20 - r, 16);
  ctx.quadraticCurveTo(w - 20, 16, w - 20, 16 + r);
  ctx.lineTo(w - 20, h - 16 - r);
  ctx.quadraticCurveTo(w - 20, h - 16, w - 20 - r, h - 16);
  ctx.lineTo(20 + r, h - 16);
  ctx.quadraticCurveTo(20, h - 16, 20, h - 16 - r);
  ctx.lineTo(20, 16 + r);
  ctx.quadraticCurveTo(20, 16, 20 + r, 16);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.shadowBlur = 16;
  ctx.font = `900 ${sub ? 76 : 92}px Impact, Arial Black, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, sub ? h * 0.43 : h * 0.52);
  ctx.fillStyle = color;
  ctx.shadowBlur = 34;
  ctx.fillText(text, w / 2, sub ? h * 0.43 : h * 0.52);
  if (sub) {
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = 12;
    ctx.font = '700 30px Arial, sans-serif';
    ctx.fillText(sub, w / 2, h * 0.78);
    ctx.fillStyle = color;
    ctx.shadowBlur = 26;
    ctx.fillText(sub, w / 2, h * 0.78);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function crateTexture(palette) {
  const p = palette || {};
  const base = p.base || '#8a5a2e';
  const plankA = p.plankA || '#9a6938';
  const plankB = p.plankB || '#7e5027';
  const grain = p.grain || '#4a2c12';
  const frame = p.frame || '#5b3a1c';
  const brace = p.brace || '#6b4521';
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5; i++) {
    const x = i * (size / 5);
    ctx.fillStyle = i % 2 === 0 ? plankA : plankB;
    ctx.fillRect(x + 2, 0, size / 5 - 4, size);
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = grain;
    ctx.fillRect(x, 0, 2, size);
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 0.15;
  ctx.strokeStyle = grain;
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, Math.random() * size);
    ctx.lineTo(x + (Math.random() - 0.5) * 6, Math.random() * size);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = frame;
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.strokeStyle = brace;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(14, 14);
  ctx.lineTo(size - 14, size - 14);
  ctx.stroke();
  ctx.fillStyle = '#2f2a2a';
  const nail = (x, y) => { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); };
  nail(20, 20); nail(size - 20, 20); nail(20, size - 20); nail(size - 20, size - 20);
  return finish(c, 1, 1);
}

export function concreteTexture(base = '#6f6a62') {
  const size = 128;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 500, [shadeColor(base, -18), shadeColor(base, 18), shadeColor(base, -34), shadeColor(base, 28)], 0.6, 2.4, 0.35);
  return finish(c, 1, 1);
}

export function metalTexture(base = '#2b2d31') {
  const size = 64;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 180, [shadeColor(base, 14), shadeColor(base, -16), shadeColor(base, 24)], 0.5, 1.5, 0.35);
  return finish(c, 1, 1);
}

// Fabric noise for bot uniforms
export function clothTexture(base = '#4c5238') {
  const size = 32;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, 260, [shadeColor(base, -22), shadeColor(base, 18), shadeColor(base, -10)], 0.4, 1.1, 0.35);
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#000';
  for (let i = 0; i < size; i += 3) ctx.fillRect(0, i, size, 1);
  for (let i = 0; i < size; i += 3) ctx.fillRect(i, 0, 1, size);
  ctx.globalAlpha = 1;
  return finish(c, 1, 1);
}

// Human face painted onto the sphere UV map (face at u = 0.25 → +Z).
export function faceTexture({ skin = '#b98a63', hair = '#2a1c12', beard = false, paint = null, eye = '#3b2a1a' } = {}) {
  const W = 256, H = 128;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const dark = shadeColor(skin, -34);
  const light = shadeColor(skin, 26);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, W, H);

  // Hair band around the top (the hair cap mesh adds volume on top of this)
  const hg = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  hg.addColorStop(0, hair);
  hg.addColorStop(0.75, hair);
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, W, H * 0.3);

  // Ears at the sides (u = 0 and u = 0.5 → x = 0 / 128 / 256)
  const drawEar = (cx) => {
    ctx.fillStyle = shadeColor(skin, -12);
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.56, 5.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.56, 2.2, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEar(2); drawEar(W - 2); drawEar(126); drawEar(130);

  // Face center is x = 64 (u = 0.25)
  const fx = 64;
  // Subtle face shading: forehead highlight + jaw shadow
  let fg = ctx.createRadialGradient(fx, H * 0.42, 2, fx, H * 0.55, 36);
  fg.addColorStop(0, light);
  fg.addColorStop(0.55, skin);
  fg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = fg;
  ctx.fillRect(fx - 40, 10, 80, 110);
  ctx.globalAlpha = 1;

  // Eye sockets shade
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.beginPath(); ctx.ellipse(fx - 9, H * 0.45, 9, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(fx + 9, H * 0.45, 9, 5.5, 0, 0, Math.PI * 2); ctx.fill();

  // Eyes
  const eyeY = H * 0.45;
  for (const s of [-1, 1]) {
    const ex = fx + s * 9;
    // sclera
    ctx.fillStyle = '#f3ede2';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 5.2, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // iris
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(ex, eyeY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    // pupil
    ctx.fillStyle = '#0c0a08';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 1.2, 0, Math.PI * 2);
    ctx.fill();
    // gleam
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(ex - 0.9, eyeY - 0.9, 0.6, 0, Math.PI * 2);
    ctx.fill();
    // upper lid / lash line
    ctx.strokeStyle = 'rgba(20,12,8,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - 0.4, 5.4, 3.2, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    // eyebrow
    ctx.strokeStyle = hair;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - s * 5.6, eyeY - 7.2 + (s < 0 ? 0.5 : 0));
    ctx.quadraticCurveTo(ex, eyeY - 9.6, ex + s * 5.8, eyeY - 7);
    ctx.stroke();
  }

  // Nose: bridge highlight + nostril shadow
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(fx + 2.6, H * 0.47);
  ctx.quadraticCurveTo(fx + 4.4, H * 0.57, fx + 2.6, H * 0.605);
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(fx - 2.4, H * 0.615, 1.6, 1.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(fx + 2.6, H * 0.615, 1.6, 1.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(fx - 0.8, H * 0.46, 1.8, H * 0.13);

  // Mouth
  const mouthY = H * 0.72;
  ctx.strokeStyle = 'rgba(70,30,24,0.9)';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(fx - 8, mouthY);
  ctx.quadraticCurveTo(fx, mouthY + 2.6, fx + 8, mouthY);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,120,110,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(fx - 6, mouthY + 2.4);
  ctx.quadraticCurveTo(fx, mouthY + 4.2, fx + 6, mouthY + 2.4);
  ctx.stroke();

  // Jaw stubble / beard
  if (beard) {
    ctx.fillStyle = hair;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(fx - 19, H * 0.64);
    ctx.quadraticCurveTo(fx - 16, H * 0.9, fx, H * 0.86);
    ctx.quadraticCurveTo(fx + 16, H * 0.9, fx + 19, H * 0.64);
    ctx.quadraticCurveTo(fx + 12, H * 0.73, fx + 7, H * 0.7);
    ctx.quadraticCurveTo(fx, H * 0.74, fx - 7, H * 0.7);
    ctx.quadraticCurveTo(fx - 12, H * 0.73, fx - 19, H * 0.64);
    ctx.fill();
    // Moustache
    ctx.beginPath();
    ctx.ellipse(fx, mouthY - 3.6, 9, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Camo face paint stripes
  if (paint) {
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = paint;
    ctx.beginPath(); ctx.ellipse(fx - 12, H * 0.56, 10, 3.2, -0.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(fx + 12, H * 0.56, 10, 3.2, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(fx - 5, H * 0.66, 8, 2.4, 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------
//  Sky / effects / UI-in-world
// ------------------------------------------------------------
export function skyTexture(stops, stars = 0) {
  const c = makeCanvas(64, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  const list = stops || [
    [0, '#3f6ea8'], [0.42, '#8fb3d4'], [0.62, '#e6cda4'], [0.78, '#d9a76e'], [1, '#b98757'],
  ];
  for (const [p, col] of list) g.addColorStop(p, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  if (stars > 0) {
    for (let i = 0; i < stars; i++) {
      const y = Math.random() * 130;
      ctx.globalAlpha = 0.35 + Math.random() * 0.65;
      ctx.fillStyle = Math.random() < 0.25 ? '#bcd4ff' : '#ffffff';
      const s = Math.random() < 0.14 ? 1.6 : 1;
      ctx.fillRect(Math.random() * 64, y, s, s);
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function muzzleTexture() {
  const size = 64;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,250,220,1)');
  g.addColorStop(0.25, 'rgba(255,210,110,0.95)');
  g.addColorStop(0.55, 'rgba(255,140,30,0.45)');
  g.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(255,230,150,0.8)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.random() * 0.4;
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    ctx.lineTo(size / 2 + Math.cos(a) * size * 0.46, size / 2 + Math.sin(a) * size * 0.46);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function decalTexture() {
  const size = 64;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(10,8,6,0.95)');
  g.addColorStop(0.35, 'rgba(20,16,12,0.8)');
  g.addColorStop(0.7, 'rgba(30,24,18,0.3)');
  g.addColorStop(1, 'rgba(30,24,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft smoke puff used for smoke grenade clouds + explosion residue.
export function smokeTexture() {
  const size = 128;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  // several overlapping soft blobs for an uneven, billowy silhouette
  const blobs = [
    [64, 64, 56], [44, 58, 34], [86, 60, 34], [58, 86, 32], [78, 40, 28], [40, 78, 26], [92, 84, 24],
  ];
  for (const [bx, by, r] of blobs) {
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
    g.addColorStop(0, 'rgba(255,255,255,0.62)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.78, 'rgba(255,255,255,0.10)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // subtle darker wisps so the cloud has depth
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 14; i++) {
    const x = 20 + Math.random() * 88, y = 20 + Math.random() * 88, r = 10 + Math.random() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(70,76,84,0.20)');
    g.addColorStop(1, 'rgba(70,76,84,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function bannerTexture(text, sub, opts = {}) {
  const bg = opts.bg || '#2a1f14';
  const accent = opts.accent || '#c9a15b';
  const ink = opts.ink || '#f1ddb4';
  const c = makeCanvas(512, 160);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = ink;
  ctx.font = 'bold 68px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64);
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(sub, 256, 122);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------
//  Color helpers
// ------------------------------------------------------------
export function shadeColor(hex, percent) {
  let n;
  if (typeof hex === 'string' && hex.startsWith('#')) {
    const h = hex.length === 4
      ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3]
      : hex;
    n = parseInt(h.slice(1), 16);
  } else {
    n = hex | 0;
  }
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const p = Math.max(-100, Math.min(100, percent));
  r = Math.max(0, Math.min(255, Math.round(r + (255 * p) / 100)));
  g = Math.max(0, Math.min(255, Math.round(g + (255 * p) / 100)));
  b = Math.max(0, Math.min(255, Math.round(b + (255 * p) / 100)));
  return `rgb(${r},${g},${b})`;
}
