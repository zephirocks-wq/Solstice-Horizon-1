import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  dirtMap: THREE.CanvasTexture;
  dirtBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  particlePuff: THREE.CanvasTexture;
  skidMark: THREE.CanvasTexture;
  festivalBanner: THREE.CanvasTexture;
  licensePlate: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  brakeRotorMap: THREE.CanvasTexture;
  bonusBoardMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const all: THREE.Texture[] = [];
  const register = (tex: THREE.CanvasTexture, srgb: boolean, repeatX = 1, repeatY = 1) => {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
    all.push(tex);
    return tex;
  };

  // 1. High-detail Asphalt Highway texture (aggregate, tire polish tracks, crisp lane markings)
  const [ac, actx] = makeCanvas(512, 512);
  actx.fillStyle = '#292d34';
  actx.fillRect(0, 0, 512, 512);
  // Tire polished lane tracks
  const gradL = actx.createLinearGradient(0, 0, 512, 0);
  gradL.addColorStop(0.0, '#1f2228');
  gradL.addColorStop(0.16, '#272b32');
  gradL.addColorStop(0.28, '#1e2127');
  gradL.addColorStop(0.45, '#2b3038');
  gradL.addColorStop(0.55, '#2b3038');
  gradL.addColorStop(0.72, '#1e2127');
  gradL.addColorStop(0.84, '#272b32');
  gradL.addColorStop(1.0, '#1f2228');
  actx.fillStyle = gradL;
  actx.fillRect(0, 0, 512, 512);
  // Mineral aggregate speckle
  for (let i = 0; i < 22000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 26 + Math.floor(Math.random() * 44);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    actx.fillRect(x, y, Math.random() < 0.7 ? 1 : 2, Math.random() < 0.7 ? 1 : 2);
  }
  // Subtle tar seams
  actx.strokeStyle = 'rgba(12,13,16,0.45)';
  actx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const y0 = Math.random() * 512;
    actx.beginPath();
    actx.moveTo(0, y0);
    actx.bezierCurveTo(170, y0 + (Math.random() - 0.5) * 40, 340, y0 + (Math.random() - 0.5) * 40, 512, y0 + (Math.random() - 0.5) * 20);
    actx.stroke();
  }
  // Outer white shoulder lines
  actx.fillStyle = '#e5e7eb';
  actx.fillRect(22, 0, 9, 512);
  actx.fillRect(481, 0, 9, 512);
  // Red/white apex curb accents along extreme shoulder edges
  for (let y = 0; y < 512; y += 64) {
    actx.fillStyle = (y / 64) % 2 === 0 ? '#9c2c23' : '#cfd5dc';
    actx.fillRect(0, y, 10, 64);
    actx.fillRect(502, y, 10, 64);
  }
  // Dashed warm center divider (European/Coastal GT style)
  actx.fillStyle = '#e8b948';
  actx.fillRect(250, 20, 5, 196);
  actx.fillRect(257, 20, 5, 196);
  actx.fillRect(250, 276, 5, 196);
  actx.fillRect(257, 276, 5, 196);
  const asphaltMap = register(new THREE.CanvasTexture(ac), true, 1, 1);

  // Asphalt roughness (tires tracks smoother -> catches crisp golden-hour sheen!)
  const [arc, arctx] = makeCanvas(256, 256);
  const rGrad = arctx.createLinearGradient(0, 0, 256, 0);
  rGrad.addColorStop(0.0, '#dcdcdc');
  rGrad.addColorStop(0.2, '#b0b0b0');
  rGrad.addColorStop(0.28, '#888888');
  rGrad.addColorStop(0.5, '#c8c8c8');
  rGrad.addColorStop(0.72, '#888888');
  rGrad.addColorStop(0.8, '#b0b0b0');
  rGrad.addColorStop(1.0, '#dcdcdc');
  arctx.fillStyle = rGrad;
  arctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = 135 + Math.floor(Math.random() * 80);
    arctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    arctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphaltRoughness = register(new THREE.CanvasTexture(arc), false, 1, 1);

  // Asphalt bump
  const [abc, abctx] = makeCanvas(256, 256);
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16000; i++) {
    const v = 60 + Math.floor(Math.random() * 140);
    abctx.fillStyle = `rgb(${v},${v},${v})`;
    abctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphaltBump = register(new THREE.CanvasTexture(abc), false, 1, 1);

  // 2. Dirt / Gravel Rally Road
  const [dc, dctx] = makeCanvas(512, 512);
  dctx.fillStyle = '#8e6b4a';
  dctx.fillRect(0, 0, 512, 512);
  const dGrad = dctx.createLinearGradient(0, 0, 512, 0);
  dGrad.addColorStop(0, '#6c583c');
  dGrad.addColorStop(0.14, '#9a7551');
  dGrad.addColorStop(0.32, '#826041');
  dGrad.addColorStop(0.5, '#a8845c');
  dGrad.addColorStop(0.68, '#826041');
  dGrad.addColorStop(0.86, '#9a7551');
  dGrad.addColorStop(1, '#6c583c');
  dctx.fillStyle = dGrad;
  dctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const light = Math.random() > 0.5;
    dctx.fillStyle = light ? 'rgba(205,172,126,0.28)' : 'rgba(65,45,28,0.28)';
    dctx.fillRect(x, y, Math.random() * 3 + 1, Math.random() * 3 + 1);
  }
  const dirtMap = register(new THREE.CanvasTexture(dc), true, 1, 1);
  const dirtBump = asphaltBump;

  // 3. Soft radial contact shadow under vehicles
  const [sc, sctx] = makeCanvas(128, 256);
  const sg = sctx.createRadialGradient(64, 128, 12, 64, 128, 62);
  sg.addColorStop(0, 'rgba(0,0,0,0.82)');
  sg.addColorStop(0.55, 'rgba(0,0,0,0.52)');
  sg.addColorStop(1, 'rgba(0,0,0,0.0)');
  sctx.fillStyle = sg;
  sctx.save();
  sctx.scale(1, 2);
  sctx.beginPath();
  sctx.arc(64, 64, 62, 0, Math.PI * 2);
  sctx.fill();
  sctx.restore();
  const contactShadow = register(new THREE.CanvasTexture(sc), true, 1, 1);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 4. Particle puff (tire smoke, dust rooster-tails, water splash)
  const [pc, pctx] = makeCanvas(128, 128);
  const pg = pctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  pg.addColorStop(0, 'rgba(255,255,255,0.95)');
  pg.addColorStop(0.45, 'rgba(245,245,245,0.55)');
  pg.addColorStop(1, 'rgba(255,255,255,0.0)');
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 128, 128);
  const particlePuff = register(new THREE.CanvasTexture(pc), true, 1, 1);
  particlePuff.wrapS = THREE.ClampToEdgeWrapping;
  particlePuff.wrapT = THREE.ClampToEdgeWrapping;

  // 5. Skid mark decal
  const [skc, skctx] = makeCanvas(64, 64);
  skctx.fillStyle = 'rgba(18,18,20,0.0)';
  skctx.fillRect(0, 0, 64, 64);
  const skg = skctx.createLinearGradient(0, 0, 64, 0);
  skg.addColorStop(0, 'rgba(14,14,16,0.0)');
  skg.addColorStop(0.25, 'rgba(14,14,16,0.85)');
  skg.addColorStop(0.75, 'rgba(14,14,16,0.85)');
  skg.addColorStop(1, 'rgba(14,14,16,0.0)');
  skctx.fillStyle = skg;
  skctx.fillRect(0, 0, 64, 64);
  const skidMark = register(new THREE.CanvasTexture(skc), true, 1, 1);

  // 6. Festival Gantry Banner
  const [fc, fctx] = makeCanvas(1024, 192);
  const fg = fctx.createLinearGradient(0, 0, 1024, 0);
  fg.addColorStop(0, '#0f141e');
  fg.addColorStop(0.35, '#192232');
  fg.addColorStop(0.5, '#e0531f');
  fg.addColorStop(0.65, '#192232');
  fg.addColorStop(1, '#0f141e');
  fctx.fillStyle = fg;
  fctx.fillRect(0, 0, 1024, 192);
  // Subtle diagonal speed stripes
  fctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let x = -120; x < 1100; x += 64) {
    fctx.beginPath();
    fctx.moveTo(x, 192);
    fctx.lineTo(x + 26, 192);
    fctx.lineTo(x + 86, 0);
    fctx.lineTo(x + 60, 0);
    fctx.closePath();
    fctx.fill();
  }
  fctx.fillStyle = '#f8fafc';
  fctx.font = '800 italic 82px "Barlow Condensed", sans-serif';
  fctx.textAlign = 'center';
  fctx.textBaseline = 'middle';
  fctx.fillText('SOLSTICE HORIZON', 512, 98);
  fctx.fillStyle = '#fbbf24';
  fctx.fillRect(0, 174, 1024, 18);
  const festivalBanner = register(new THREE.CanvasTexture(fc), true, 1, 1);
  festivalBanner.wrapS = THREE.ClampToEdgeWrapping;
  festivalBanner.wrapT = THREE.ClampToEdgeWrapping;

  // 7. License plate decal
  const [lpc, lpctx] = makeCanvas(256, 64);
  lpctx.fillStyle = '#f1f5f9';
  lpctx.fillRect(0, 0, 256, 64);
  lpctx.fillStyle = '#1d4ed8';
  lpctx.fillRect(0, 0, 32, 64);
  lpctx.strokeStyle = '#0f172a';
  lpctx.lineWidth = 4;
  lpctx.strokeRect(2, 2, 252, 60);
  lpctx.fillStyle = '#0f172a';
  lpctx.font = '700 32px "JetBrains Mono", monospace';
  lpctx.textAlign = 'center';
  lpctx.textBaseline = 'middle';
  lpctx.fillText('SH · 26', 144, 34);
  const licensePlate = register(new THREE.CanvasTexture(lpc), true, 1, 1);
  licensePlate.wrapS = THREE.ClampToEdgeWrapping;
  licensePlate.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Woven Carbon Fiber texture
  const [cc, cctx] = makeCanvas(128, 128);
  cctx.fillStyle = '#14171d';
  cctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const parity = ((x + y) / 8) % 2;
      cctx.fillStyle = parity === 0 ? '#1f242e' : '#0f1217';
      cctx.fillRect(x, y, 8, 4);
      cctx.fillStyle = parity === 0 ? '#101318' : '#262d39';
      cctx.fillRect(x, y + 4, 8, 4);
    }
  }
  const carbonMap = register(new THREE.CanvasTexture(cc), true, 4, 4);

  // 9. Slotted Steel Brake Rotor
  const [brc, brctx] = makeCanvas(256, 256);
  brctx.fillStyle = '#5c6470';
  brctx.fillRect(0, 0, 256, 256);
  brctx.translate(128, 128);
  for (let r = 46; r < 118; r += 2) {
    brctx.strokeStyle = r % 4 === 0 ? '#9ca3af' : '#6b7280';
    brctx.lineWidth = 1.6;
    brctx.beginPath();
    brctx.arc(0, 0, r, 0, Math.PI * 2);
    brctx.stroke();
  }
  brctx.strokeStyle = '#1f2937';
  brctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    brctx.beginPath();
    brctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
    brctx.lineTo(Math.cos(a + 0.35) * 112, Math.sin(a + 0.35) * 112);
    brctx.stroke();
  }
  brctx.fillStyle = '#1e2228';
  brctx.beginPath();
  brctx.arc(0, 0, 42, 0, Math.PI * 2);
  brctx.fill();
  const brakeRotorMap = register(new THREE.CanvasTexture(brc), true, 1, 1);
  brakeRotorMap.wrapS = THREE.ClampToEdgeWrapping;
  brakeRotorMap.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Bonus Board graphic
  const [bbc, bbctx] = makeCanvas(512, 256);
  const bg = bbctx.createLinearGradient(0, 0, 512, 256);
  bg.addColorStop(0, '#d97706');
  bg.addColorStop(0.5, '#f59e0b');
  bg.addColorStop(1, '#b45309');
  bbctx.fillStyle = bg;
  bbctx.fillRect(0, 0, 512, 256);
  bbctx.strokeStyle = '#fffbeb';
  bbctx.lineWidth = 14;
  bbctx.strokeRect(14, 14, 484, 228);
  bbctx.fillStyle = '#0f172a';
  bbctx.font = '800 italic 74px "Barlow Condensed", sans-serif';
  bbctx.textAlign = 'center';
  bbctx.fillText('HORIZON', 256, 108);
  bbctx.fillStyle = '#fffbeb';
  bbctx.font = '800 54px "JetBrains Mono", monospace';
  bbctx.fillText('+BONUS', 256, 184);
  const bonusBoardMap = register(new THREE.CanvasTexture(bbc), true, 1, 1);
  bonusBoardMap.wrapS = THREE.ClampToEdgeWrapping;
  bonusBoardMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    asphaltMap,
    asphaltRoughness,
    asphaltBump,
    dirtMap,
    dirtBump,
    contactShadow,
    particlePuff,
    skidMark,
    festivalBanner,
    licensePlate,
    carbonMap,
    brakeRotorMap,
    bonusBoardMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
