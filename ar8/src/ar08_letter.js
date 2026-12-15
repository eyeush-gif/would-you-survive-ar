// AR8 CALL · the letter from home (code, approved plan 2026-12-09): an A5 sheet (148 x 210 mm) folded in three like a letter.
// Outside: handwriting-like pen strokes with NO readable words. Inside (once unfolded): a postcard face drawn on a canvas:
// GREETINGS FROM ORBIT 10, blank message lines, address lines, stamp box POSTAGE: 400 km, airmail border in CALL green.
// Ink on the postcard is dark green #1d5530 on cream #f4eedc (about 8:1); CALL green #8fe6a0 is used only for decoration.
// Units: metres, real size. The sheet lies in the XY plane facing +Z (toward the reader), centred on the origin.
// createLetter() -> { group, setUnfold(v 0..1), info }. v = 0 folded (outside strokes showing), v = 1 flat postcard.
import * as THREE from 'three';

const PW = 0.148, PH = 0.210, P3 = PH / 3;
const CREAM = '#f4eedc', INK = '#1d5530', GREEN = '#8fe6a0', PEN = '#1c2a4a';

let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function paperBase(g, W, H) {
  g.fillStyle = CREAM; g.fillRect(0, 0, W, H);
  // faint fibre speckle so it reads as paper
  for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(120,100,60,${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1); }
}
// inside face: the postcard (full sheet, 1024 x 1453 px)
function postcardCanvas() {
  const W = 1024, H = Math.round(W * PH / PW), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  paperBase(g, W, H);
  // airmail border: green and dark-green diagonal dashes
  const b = 26; g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(b, b, W - 2 * b, H - 2 * b); g.clip('evenodd');
  for (let n = 0, i = -H; i < W + H; i += 44, n++) { g.fillStyle = n % 2 ? GREEN : INK; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 22, 0); g.lineTo(i + 22 + H, H); g.lineTo(i + H, H); g.fill(); }
  g.restore();
  // headline
  g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = '900 64px "Archivo Black", "Arial Black", Impact, sans-serif'; g.fillText('GREETINGS', 70, 150);
  g.font = '900 64px "Archivo Black", "Arial Black", Impact, sans-serif'; g.fillText('FROM ORBIT 10', 70, 222);
  g.fillStyle = GREEN; g.fillRect(70, 244, 420, 10);
  // stamp box, top right: perforated edge, a tiny Earth + orbit, POSTAGE: 400 km
  const sx = W - 70 - 230, sy = 80, sw = 230, sh = 270;
  g.fillStyle = '#ffffff'; g.fillRect(sx, sy, sw, sh);
  g.fillStyle = CREAM; for (let x = sx; x <= sx + sw; x += 18) { g.beginPath(); g.arc(x, sy, 6, 0, 7); g.arc(x, sy + sh, 6, 0, 7); g.fill(); }
  for (let y = sy; y <= sy + sh; y += 18) { g.beginPath(); g.arc(sx, y, 6, 0, 7); g.arc(sx + sw, y, 6, 0, 7); g.fill(); }
  g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(sx + 16, sy + 16, sw - 32, sh - 32);
  g.fillStyle = INK; g.beginPath(); g.arc(sx + sw / 2, sy + 118, 52, 0, 7); g.fill();
  g.fillStyle = GREEN; g.beginPath(); g.ellipse(sx + sw / 2 - 10, sy + 104, 22, 14, -0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(sx + sw / 2 + 18, sy + 135, 14, 9, 0.4, 0, 7); g.fill();
  g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.ellipse(sx + sw / 2, sy + 118, 86, 26, -0.35, 0, 7); g.stroke();
  g.fillStyle = INK; g.beginPath(); g.arc(sx + sw / 2 + 78, sy + 92, 7, 0, 7); g.fill();
  g.textAlign = 'center'; g.font = '700 26px "Space Mono", Consolas, monospace'; g.fillText('POSTAGE:', sx + sw / 2, sy + 214); g.fillText('400 km', sx + sw / 2, sy + 244);
  // divider and lines: message lines on the left, address lines on the right (all left empty)
  const midX = W * 0.56; g.strokeStyle = INK; g.lineWidth = 3;
  g.beginPath(); g.moveTo(midX, 420); g.lineTo(midX, H - 90); g.stroke();
  g.lineWidth = 2; g.globalAlpha = 0.55;
  for (let y = 470; y < H - 100; y += 74) { g.beginPath(); g.moveTo(70, y); g.lineTo(midX - 34, y); g.stroke(); }
  g.globalAlpha = 0.8; g.lineWidth = 3;
  for (let i = 0; i < 4; i++) { const y = H * 0.62 + i * 86; g.beginPath(); g.moveTo(midX + 36, y); g.lineTo(W - 70, y); g.stroke(); }
  g.globalAlpha = 1; g.textAlign = 'left'; g.font = '700 22px "Space Mono", Consolas, monospace'; g.fillText('TO: HOME', midX + 36, H * 0.62 - 40);
  return c;
}
// outside face: illegible handwriting (pen strokes that wander like cursive, no letters)
function strokesCanvas() {
  const W = 1024, H = Math.round(W * PH / PW), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  paperBase(g, W, H);
  g.strokeStyle = PEN; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let y = 120; y < H - 80; y += 62) {
    let x = 80 + rnd() * 40; const end = W - 80 - rnd() * 160;
    while (x < end) {
      const wordLen = 50 + rnd() * 120; g.lineWidth = 2.2 + rnd() * 1.2; g.beginPath(); g.moveTo(x, y);
      for (let t = 0; t < wordLen; t += 4) { const yy = y - Math.abs(Math.sin(t * 0.21 + rnd())) * (8 + rnd() * 14) + (rnd() < 0.06 ? 14 : 0); g.lineTo(x + t, yy); }
      g.stroke(); x += wordLen + 18 + rnd() * 14;
    }
  }
  return c;
}

export function createLetter() {
  const group = new THREE.Group(); group.name = 'letter';
  const tIn = new THREE.CanvasTexture(postcardCanvas()), tOut = new THREE.CanvasTexture(strokesCanvas());
  for (const t of [tIn, tOut]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
  const matIn = new THREE.MeshStandardMaterial({ map: tIn, roughness: 0.92, side: THREE.FrontSide });
  const matOut = new THREE.MeshStandardMaterial({ map: tOut, roughness: 0.92, side: THREE.BackSide });
  // panel k (0 = top, 1 = middle, 2 = bottom) shows its third of each canvas; the back side is mirrored left-right for the outside
  function panel(k) {
    const geo = new THREE.PlaneGeometry(PW, P3, 8, 3); const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, (2 - k + uv.getY(i)) / 3);
    const p = new THREE.Group(); p.add(new THREE.Mesh(geo, matIn), new THREE.Mesh(geo, matOut)); return p;
  }
  // middle panel fixed; top hinged on its upper edge, bottom on its lower edge (letter fold: bottom folds up first, top folds down over it)
  const mid = panel(1); group.add(mid);
  const hingeTop = new THREE.Group(); hingeTop.position.y = P3 / 2; group.add(hingeTop);
  const top = panel(0); top.position.y = P3 / 2; hingeTop.add(top);
  const hingeBot = new THREE.Group(); hingeBot.position.y = -P3 / 2; group.add(hingeBot);
  const bot = panel(2); bot.position.y = -P3 / 2; hingeBot.add(bot);
  const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, k = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  function setUnfold(v) {
    // folded like a real letter: the bottom panel folds up IN FRONT of the middle (inner faces together), then the top panel folds
    // down over it and is outermost, so the reader sees the top panel's outside (pen strokes). Unfolding: top opens first, then bottom.
    // The small angle offsets keep the paper layers 1-3 mm apart (no z-fighting).
    const a = ease(k(v, 0.0, 0.55)), b = ease(k(v, 0.35, 1.0));
    hingeTop.rotation.x = (Math.PI - 0.045) * (1 - a);
    hingeBot.rotation.x = -(Math.PI - 0.022) * (1 - b);
    group.userData.v = v;
  }
  setUnfold(0);
  const tris = 3 * 2 * 8 * 3 * 2;
  return { group, setUnfold, info: { size_mm: [148, 210], folded_mm: [148, 70], tris, textures: [tIn.image.width + 'x' + tIn.image.height] } };
}
