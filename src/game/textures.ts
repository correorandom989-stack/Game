import * as THREE from 'three';
import { GOAL_HALF_W, PITCH_HALF_L, PITCH_HALF_W } from './constants';
import type { PitchSurface } from './types';

export function createPitchTexture(
  maxAnisotropy: number,
  surface: PitchSurface = 'GRASS',
): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Total apron covers slightly beyond playable pitch
  const marginX = 140; // ~6.8% margin each side
  const marginZ = 100;
  const playW = width - marginX * 2;
  const playH = height - marginZ * 2;

  if (surface === 'STREET') {
    // Urban concrete & asphalt street futsal court
    ctx.fillStyle = '#181e26';
    ctx.fillRect(0, 0, width, height);

    // Painted street perimeter apron
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(marginX - 38, marginZ - 30, playW + 76, playH + 60);

    // Dark asphalt playing court with subtle concrete grid panels
    ctx.fillStyle = '#2b3340';
    ctx.fillRect(marginX, marginZ, playW, playH);

    const cols = 12;
    const rows = 6;
    const panelW = playW / cols;
    const panelH = playH / rows;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0.032)';
        ctx.fillRect(marginX + c * panelW, marginZ + r * panelH, panelW, panelH);
      }
    }

    // Asphalt aggregate micro-grain
    ctx.fillStyle = 'rgba(255, 255, 255, 0.042)';
    for (let i = 0; i < 10500; i++) {
      ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.055)';
    for (let i = 0; i < 10500; i++) {
      ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
    }
  } else if (surface === 'TURF') {
    // Artificial 4G synthetic stadium turf
    ctx.fillStyle = '#0e3c28';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#124c34';
    ctx.fillRect(marginX - 36, marginZ - 28, playW + 72, playH + 56);

    const stripes = 16;
    const stripeW = playW / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#146240' : '#19734b';
      ctx.fillRect(marginX + i * stripeW, marginZ - 22, stripeW + 1, playH + 44);
    }

    // Fine rubber-crumb infill speckles
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let i = 0; i < 7500; i++) {
      ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
    }
    ctx.fillStyle = 'rgba(10, 14, 18, 0.055)';
    for (let i = 0; i < 9500; i++) {
      ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
    }
  } else {
    // Base apron grass (dark stadium perimeter turf)
    ctx.fillStyle = '#134421';
    ctx.fillRect(0, 0, width, height);

    // Subtle artificial track/apron border around pitch
    ctx.fillStyle = '#18542a';
    ctx.fillRect(marginX - 36, marginZ - 28, playW + 72, playH + 56);

    // Mowed alternating grass stripes (16 vertical bands across pitch length)
    const stripes = 16;
    const stripeW = playW / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1c6b34' : '#237c3d';
      ctx.fillRect(marginX + i * stripeW, marginZ - 22, stripeW + 1, playH + 44);
    }

    // Subtle horizontal cross-cut stadium sheen bands
    const hBands = 10;
    const bandH = playH / hBands;
    for (let r = 0; r < hBands; r++) {
      ctx.fillStyle = r % 2 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0.024)';
      ctx.fillRect(marginX, marginZ + r * bandH, playW, bandH);
    }

    // Realistic organic turf micro-grain
    ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
    for (let i = 0; i < 8500; i++) {
      const gx = Math.random() * width;
      const gy = Math.random() * height;
      ctx.fillRect(gx, gy, 2, 2);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.036)';
    for (let i = 0; i < 8500; i++) {
      const gx = Math.random() * width;
      const gy = Math.random() * height;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Helper to convert pitch meters to canvas pixels
  const toPxX = (mx: number) => marginX + ((mx + PITCH_HALF_L) / (PITCH_HALF_L * 2)) * playW;
  const toPxZ = (mz: number) => marginZ + ((mz + PITCH_HALF_W) / (PITCH_HALF_W * 2)) * playH;
  const scaleX = playW / (PITCH_HALF_L * 2);
  const scaleZ = playH / (PITCH_HALF_W * 2);

  if (surface === 'GRASS') {
    // Realistic worn turf texture inside both 6-yard goalmouths
    [-PITCH_HALF_L + 2.2, PITCH_HALF_L - 2.2].forEach((gx) => {
      const grad = ctx.createRadialGradient(toPxX(gx), toPxZ(0), 6, toPxX(gx), toPxZ(0), 68);
      grad.addColorStop(0, 'rgba(118, 98, 56, 0.28)');
      grad.addColorStop(0.55, 'rgba(92, 98, 48, 0.12)');
      grad.addColorStop(1, 'rgba(30, 100, 50, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(toPxX(gx) - 80, toPxZ(0) - 80, 160, 160);
    });
  }

  const lineColor =
    surface === 'STREET' ? 'rgba(250, 204, 21, 0.92)' : 'rgba(246, 250, 248, 0.93)';
  ctx.strokeStyle = lineColor;
  ctx.fillStyle = lineColor;
  ctx.lineWidth = surface === 'STREET' ? 7 : 6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Outer touchline & goal lines
  ctx.strokeRect(marginX, marginZ, playW, playH);

  // Halfway line
  const midX = toPxX(0);
  ctx.beginPath();
  ctx.moveTo(midX, marginZ);
  ctx.lineTo(midX, marginZ + playH);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.ellipse(midX, toPxZ(0), 7.5 * scaleX, 7.5 * scaleZ, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, toPxZ(0), 6, 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas & 6-yard boxes (both sides)
  const penDepth = 13.5;
  const penHalfW = 14.5;
  const sixDepth = 5.2;
  const sixHalfW = GOAL_HALF_W + 2.4;
  const penSpotDist = 9.5;

  // Left goal area
  ctx.strokeRect(toPxX(-PITCH_HALF_L), toPxZ(-penHalfW), penDepth * scaleX, penHalfW * 2 * scaleZ);
  ctx.strokeRect(toPxX(-PITCH_HALF_L), toPxZ(-sixHalfW), sixDepth * scaleX, sixHalfW * 2 * scaleZ);
  ctx.beginPath();
  ctx.arc(toPxX(-PITCH_HALF_L + penSpotDist), toPxZ(0), 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(toPxX(-PITCH_HALF_L + penSpotDist), toPxZ(0), 6.8 * scaleX, 6.8 * scaleZ, 0, -0.64, 0.64);
  ctx.stroke();

  // Right goal area
  ctx.strokeRect(toPxX(PITCH_HALF_L - penDepth), toPxZ(-penHalfW), penDepth * scaleX, penHalfW * 2 * scaleZ);
  ctx.strokeRect(toPxX(PITCH_HALF_L - sixDepth), toPxZ(-sixHalfW), sixDepth * scaleX, sixHalfW * 2 * scaleZ);
  ctx.beginPath();
  ctx.arc(toPxX(PITCH_HALF_L - penSpotDist), toPxZ(0), 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(
    toPxX(PITCH_HALF_L - penSpotDist),
    toPxZ(0),
    6.8 * scaleX,
    6.8 * scaleZ,
    0,
    Math.PI - 0.64,
    Math.PI + 0.64,
  );
  ctx.stroke();

  // Corner arcs
  const cornerR = 1.8;
  [
    [-PITCH_HALF_L, -PITCH_HALF_W, 0, Math.PI * 0.5],
    [PITCH_HALF_L, -PITCH_HALF_W, Math.PI * 0.5, Math.PI],
    [PITCH_HALF_L, PITCH_HALF_W, Math.PI, Math.PI * 1.5],
    [-PITCH_HALF_L, PITCH_HALF_W, Math.PI * 1.5, Math.PI * 2],
  ].forEach(([cx, cz, a0, a1]) => {
    ctx.beginPath();
    ctx.ellipse(toPxX(cx), toPxZ(cz), cornerR * scaleX, cornerR * scaleZ, 0, a0, a1);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Crisp ivory-white leather panels with subtle warmth
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  // Subtle micro-pebble grain on leather
  ctx.fillStyle = 'rgba(15, 23, 42, 0.025)';
  for (let i = 0; i < 1800; i++) {
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  // Subtle panel seam shading
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  for (let y = 0; y <= size; y += size / 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Modern tournament pentagons with cyan/gold match accents for spin readability
  const drawPentagon = (cx: number, cy: number, r: number, color: string, innerColor?: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    if (innerColor) {
      ctx.strokeStyle = innerColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  };

  for (let row = 0; row < 4; row++) {
    const cy = (row + 0.5) * (size / 4);
    const cols = row === 0 || row === 3 ? 4 : 6;
    const offset = row % 2 === 0 ? 0 : size / (cols * 2);
    for (let col = 0; col <= cols; col++) {
      const cx = (col * size) / cols + offset;
      const accent = (row + col) % 2 === 0 ? '#38bdf8' : '#f59e0b';
      drawPentagon(cx, cy, 25, '#0f172a', accent);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 25, cy + Math.sin(a) * 25);
        ctx.lineTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createNetTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 4;

  const step = 24;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(5, 16, 10, 0.58)');
  grad.addColorStop(0.55, 'rgba(5, 16, 10, 0.25)');
  grad.addColorStop(1, 'rgba(5, 16, 10, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createAdBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  const panels = [
    { bg: '#1d4ed8', fg: '#ffffff', text: 'ESTADIO PRO 3D' },
    { bg: '#0f172a', fg: '#38bdf8', text: 'COPA ESTELAR' },
    { bg: '#be123c', fg: '#ffffff', text: 'FÚTBOL TOTAL' },
    { bg: '#047857', fg: '#ecfdf5', text: 'LIGA CAMPEONES' },
  ];

  const panelW = width / panels.length;
  panels.forEach((p, idx) => {
    const x = idx * panelW;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x + 4, 8, panelW - 8, height - 16);
    ctx.fillStyle = p.fg;
    ctx.font = '800 30px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + panelW / 2, height / 2 + 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.needsUpdate = true;
  return tex;
}

export function createJerseyNumberTexture(
  number: number,
  bgHex: number | string,
  textHex = '#ffffff',
  stripeHex?: number | string,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const color = new THREE.Color(bgHex);
  ctx.fillStyle = `#${color.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical jersey stripe tinted by secondary kit color when supplied
  if (stripeHex !== undefined) {
    const stripe = new THREE.Color(stripeHex);
    ctx.fillStyle = `rgba(${Math.round(stripe.r * 255)}, ${Math.round(stripe.g * 255)}, ${Math.round(stripe.b * 255)}, 0.24)`;
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  }
  ctx.fillRect(size * 0.36, 0, size * 0.28, size);

  ctx.fillStyle = textHex;
  ctx.font = '800 68px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), size / 2, size / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPlayerNameTexture(
  number: number,
  name: string,
  team: 'HOME' | 'AWAY',
): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  const label = `#${number} ${name.trim().slice(0, 11) || 'Jugador'}`;
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  const textW = Math.min(220, Math.max(96, ctx.measureText(label).width + 26));
  const boxX = (width - textW) / 2;
  const boxY = 10;
  const boxH = 44;

  ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
  ctx.fillRect(boxX, boxY, textW, boxH);

  ctx.fillStyle = team === 'HOME' ? '#38bdf8' : '#fb7185';
  ctx.fillRect(boxX, boxY, 6, boxH);

  ctx.strokeStyle = team === 'HOME' ? 'rgba(56, 189, 248, 0.55)' : 'rgba(251, 113, 133, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, textW, boxH);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2 + 2, boxY + boxH / 2 + 1, textW - 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

