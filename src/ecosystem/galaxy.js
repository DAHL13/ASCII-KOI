import { CELL_H, CELL_W } from '../core/constants.js';
import { clamp, dampFactor, lerp, randRange } from '../core/math.js';
import { ObjectPool } from '../core/object-pool.js';

const BG_STAR_COUNT = 240;
const HALO_STAR_COUNT = 190;
const BURST_POOL_SIZE = 110;
const COMET_POOL_SIZE = 14;
const GRID_RES = 1.48;
const CAM_DIST = 4.6;

const FILL_LEVELS = [
  ['.', '·', ',', ':', ';', '-', '~', "'", '.', '·', ',', ':'],
  ['r', 't', 'v', 'c', 'x', 'z', '^', '~', '+', '*', 'r', 'c'],
  ['e', 'a', 's', 'n', 'u', 'o', '0', 'O', '=', '+', '*', '%'],
  ['Q', 'S', '8', 'B', 'R', 'K', 'N', 'M', 'W', '#', '@', '$']
];
const TANGENT_CHARS = ['-', '=', '/', '|', '\\', '~'];
const STAR_CHARS = ['·', '.', '*', '+'];
const STAR_COLORS = ['starCool', 'starCool', 'starBlue', 'starWarm', 'galaxyStarBlue'];

function seededRand(seed) {
  const x = Math.sin(seed * 91.3458 + 17.13) * 47453.5453;
  return x - Math.floor(x);
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getTangentCharIndex(tx, ty) {
  const ang = Math.atan2(ty, tx);
  const absX = Math.abs(Math.cos(ang));
  const absY = Math.abs(Math.sin(ang));
  if (absX > 0.86) return 0; // '-'
  if (absY > 0.86) return 3; // '|'
  return Math.cos(ang) * Math.sin(ang) >= 0 ? 4 : 2; // '\' or '/'
}

export class GalaxyLayer {
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.centerX = this.width * 0.5;
    this.centerY = this.height * 0.49;
    this.radius = Math.min(this.width * 0.56, this.height * 0.68);
    this.glyphScale = 0.68;

    this.bgStars = [];
    this.heroStars = [];
    this.haloStars = [];
    this.nebulaKnots = [];

    // Flat typed-array grid buffers for zero-allocation continuous 3D ray-plane galaxy shading
    this.cellCount = 0;
    this.candX = new Float32Array(0);
    this.candY = new Float32Array(0);
    this.candSx = new Float32Array(0);
    this.candSy = new Float32Array(0);
    this.candHash = new Uint8Array(0);
    this.candOdd = new Uint8Array(0);
    this.candEdgeFade = new Float32Array(0);

    // Offscreen cache for distant companion galaxies, cosmic dust clouds & deep field
    this._deepCanvas = null;
    this._deepW = 0;
    this._deepH = 0;
    this._deepDpr = 0;
    this._deepEco = null;
    this._deepGlyphStyle = '';

    this.spinAngle = 0.45;
    this.pointerX = 0;
    this.pointerY = 0;
    this.targetPointerX = 0;
    this.targetPointerY = 0;

    this.flare = 0;
    this.waveRadius = -1;
    this.bloomTimer = 0;
    this.bloomSpawnAccum = 0;

    this.burstPool = new ObjectPool(BURST_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1.5,
      char: '✦',
      colorKey: 'galaxyCyan',
      scale: 0.9
    }));

    this.cometPool = new ObjectPool(COMET_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1.25,
      colorKey: 'galaxyCyan'
    }));

    this.buildCosmos();
  }

  getStarCount() {
    return this.bgStars.length;
  }

  getArmParticleCount() {
    return this.cellCount;
  }

  isNebulaBloomActive() {
    return this.bloomTimer > 0;
  }

  setPointer(x, y, active) {
    if (!active) {
      this.targetPointerX = 0;
      this.targetPointerY = 0;
      return;
    }
    this.targetPointerX = clamp((x / Math.max(1, this.width) - 0.5) * 2, -1, 1);
    this.targetPointerY = clamp((y / Math.max(1, this.height) - 0.5) * 2, -1, 1);
  }

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this._deepW = 0;
    this.buildCosmos();
  }

  buildGalaxyGrid() {
    const w = this.width;
    const h = this.height;
    this.centerX = w * 0.5;
    this.centerY = h * 0.49;
    this.radius = Math.max(180, Math.min(w * 0.48, h * 0.62));

    const areaRatio = (w * h) / (1280 * 800);
    const cellScale = clamp(Math.sqrt(Math.max(0.45, areaRatio)), 0.88, 1.65);
    const stepX = (CELL_W * cellScale) / GRID_RES;
    const stepY = (CELL_H * cellScale) / GRID_RES;
    this.glyphScale = (0.94 * Math.pow(cellScale, 0.68)) / 1.38;

    const maxReachX = Math.min(w * 0.55, this.radius * 1.58);
    const maxReachY = Math.min(h * 0.55, this.radius * 1.18);
    const halfCols = Math.ceil(maxReachX / stepX);
    const halfRows = Math.ceil(maxReachY / stepY);
    const invR = 1 / Math.max(1, this.radius);

    const xArr = [];
    const yArr = [];
    const sxArr = [];
    const syArr = [];
    const hashArr = [];
    const oddArr = [];
    const fadeArr = [];

    for (let row = -halfRows; row <= halfRows; row++) {
      const py = this.centerY + row * stepY;
      if (py < -stepY || py > h + stepY) continue;
      const dy = py - this.centerY;

      for (let col = -halfCols; col <= halfCols; col++) {
        const px = this.centerX + col * stepX;
        if (px < -stepX || px > w + stepX) continue;
        const dx = px - this.centerX;

        const normEll = (dx / maxReachX) * (dx / maxReachX) + (dy / maxReachY) * (dy / maxReachY);
        if (normEll > 1.03) continue;

        const edgeFade = smoothstep(1.02, 0.72, Math.sqrt(normEll));
        if (edgeFade <= 0.005) continue;

        const hash = Math.abs((col * 73856093) ^ (row * 19349663)) % 12;
        xArr.push(px);
        yArr.push(py);
        sxArr.push(dx * invR);
        syArr.push(dy * invR);
        hashArr.push(hash);
        oddArr.push((col + row) & 1);
        fadeArr.push(edgeFade);
      }
    }

    this.cellCount = xArr.length;
    this.candX = Float32Array.from(xArr);
    this.candY = Float32Array.from(yArr);
    this.candSx = Float32Array.from(sxArr);
    this.candSy = Float32Array.from(syArr);
    this.candHash = Uint8Array.from(hashArr);
    this.candOdd = Uint8Array.from(oddArr);
    this.candEdgeFade = Float32Array.from(fadeArr);
  }

  buildCosmos() {
    const w = this.width;
    const h = this.height;
    this.buildGalaxyGrid();

    // 1. Deep-space twinkling background starfield
    this.bgStars = new Array(BG_STAR_COUNT);
    for (let i = 0; i < BG_STAR_COUNT; i++) {
      const r1 = seededRand(i * 11 + 3);
      const r2 = seededRand(i * 17 + 7);
      const r3 = seededRand(i * 23 + 13);
      this.bgStars[i] = {
        x: r1 * w,
        y: r2 * h,
        char: STAR_CHARS[Math.floor(r3 * STAR_CHARS.length)],
        colorKey: STAR_COLORS[i % STAR_COLORS.length],
        phase: seededRand(i * 29 + 1) * Math.PI * 2,
        speed: 0.7 + seededRand(i * 31 + 5) * 2.1,
        baseAlpha: 0.16 + seededRand(i * 37 + 9) * 0.56,
        scale: 0.56 + seededRand(i * 41 + 2) * 0.34
      };
    }

    // 2. Hero foreground JWST-style stars with 4-point optical diffraction spikes
    const heroAnchors = [
      { nx: 0.12, ny: 0.17, colorKey: 'galaxyStarBlue', size: 3, phase: 0.3 },
      { nx: 0.87, ny: 0.19, colorKey: 'galaxyGold', size: 4, phase: 1.7 },
      { nx: 0.24, ny: 0.79, colorKey: 'galaxyCyan', size: 3, phase: 2.9 },
      { nx: 0.79, ny: 0.68, colorKey: 'galaxyPinkBright', size: 3, phase: 4.1 },
      { nx: 0.08, ny: 0.56, colorKey: 'starWarm', size: 2, phase: 5.0 },
      { nx: 0.92, ny: 0.44, colorKey: 'galaxyViolet', size: 2, phase: 0.9 }
    ];
    this.heroStars = heroAnchors.map((a) => ({
      x: a.nx * w,
      y: a.ny * h,
      colorKey: a.colorKey,
      size: a.size,
      phase: a.phase
    }));

    // 3. 3D spherical bulge + globular halo stars orbiting above/below the tilted disk
    this.haloStars = new Array(HALO_STAR_COUNT);
    for (let i = 0; i < HALO_STAR_COUNT; i++) {
      const s1 = seededRand(i * 19 + 11);
      const s2 = seededRand(i * 29 + 17);
      const s3 = seededRand(i * 43 + 23);
      const s4 = seededRand(i * 61 + 31);
      const isCluster = i < 42;
      let rNorm;
      let angle;
      let z;
      if (isCluster) {
        // Two luminous globular star clusters hovering above/below the galactic core
        const clusterA = i % 2 === 0;
        const cx = clusterA ? -0.34 : 0.40;
        const cy = clusterA ? 0.28 : -0.26;
        const cz = clusterA ? 0.24 : -0.22;
        const spread = Math.pow(s1, 1.4) * 0.11;
        const a1 = s2 * Math.PI * 2;
        const a2 = (s3 - 0.5) * Math.PI;
        const gx = cx + Math.cos(a1) * Math.cos(a2) * spread;
        const gy = cy + Math.sin(a1) * Math.cos(a2) * spread;
        rNorm = Math.hypot(gx, gy);
        angle = Math.atan2(gy, gx);
        z = cz + Math.sin(a2) * spread;
      } else {
        rNorm = 0.05 + Math.pow(s1, 1.25) * 1.05;
        angle = s2 * Math.PI * 2;
        z = (s3 - 0.5) * 0.42 * (1.05 - rNorm * 0.48);
      }

      this.haloStars[i] = {
        rNorm,
        angle,
        z,
        orbitRate: 0.04 + 0.08 / (0.3 + rNorm),
        char: isCluster ? (s4 > 0.6 ? '*' : '+') : s4 > 0.72 ? '✦' : s4 > 0.35 ? '*' : '·',
        colorKey: isCluster
          ? s4 > 0.5
            ? 'galaxyGold'
            : 'galaxyCore'
          : s4 > 0.75
            ? 'galaxyCyan'
            : s4 > 0.45
              ? 'galaxyPinkBright'
              : 'galaxyStarBlue',
        phase: s4 * Math.PI * 2,
        scale: isCluster ? 0.62 + s3 * 0.26 : 0.68 + s3 * 0.30,
        glow: isCluster ? s4 > 0.65 : s4 > 0.7
      };
    }

    // 4. 11 volumetric nebula clouds phase-locked to the rotating 3D spiral arms (theta = 3.25 * ln(r + 0.16))
    const armTheta = (r) => 3.25 * Math.log(r + 0.16);
    this.nebulaKnots = [
      { rNorm: 0.0, angle: 0.0, z: 0.0, radius: 0.34, rgba: 'rgba(255, 244, 210, 0.28)', bloomRgba: 'rgba(255, 254, 242, 0.36)' },
      { rNorm: 0.16, angle: armTheta(0.16), z: 0.0, radius: 0.26, rgba: 'rgba(251, 191, 36, 0.18)', bloomRgba: 'rgba(253, 230, 138, 0.28)' },
      { rNorm: 0.16, angle: armTheta(0.16) + Math.PI, z: 0.0, radius: 0.26, rgba: 'rgba(251, 191, 36, 0.18)', bloomRgba: 'rgba(253, 230, 138, 0.28)' },
      { rNorm: 0.40, angle: armTheta(0.40), z: 0.01, radius: 0.34, rgba: 'rgba(34, 211, 238, 0.18)', bloomRgba: 'rgba(34, 211, 238, 0.28)' },
      { rNorm: 0.40, angle: armTheta(0.40) + Math.PI, z: -0.01, radius: 0.34, rgba: 'rgba(56, 189, 248, 0.18)', bloomRgba: 'rgba(56, 189, 248, 0.28)' },
      { rNorm: 0.58, angle: armTheta(0.58), z: 0.01, radius: 0.36, rgba: 'rgba(244, 114, 182, 0.18)', bloomRgba: 'rgba(251, 113, 133, 0.28)' },
      { rNorm: 0.58, angle: armTheta(0.58) + Math.PI, z: -0.01, radius: 0.36, rgba: 'rgba(232, 121, 249, 0.17)', bloomRgba: 'rgba(244, 114, 182, 0.27)' },
      { rNorm: 0.80, angle: armTheta(0.80), z: 0.0, radius: 0.40, rgba: 'rgba(139, 92, 246, 0.16)', bloomRgba: 'rgba(167, 139, 250, 0.25)' },
      { rNorm: 0.80, angle: armTheta(0.80) + Math.PI, z: 0.0, radius: 0.40, rgba: 'rgba(99, 102, 241, 0.16)', bloomRgba: 'rgba(139, 92, 246, 0.25)' },
      { rNorm: 0.98, angle: armTheta(0.98), z: 0.0, radius: 0.36, rgba: 'rgba(45, 212, 191, 0.10)', bloomRgba: 'rgba(34, 211, 238, 0.18)' },
      { rNorm: 0.98, angle: armTheta(0.98) + Math.PI, z: 0.0, radius: 0.36, rgba: 'rgba(192, 132, 252, 0.11)', bloomRgba: 'rgba(232, 121, 249, 0.19)' }
    ];
  }

  ensureDeepFieldCache(atlas, ecoActive) {
    const dpr = atlas.dpr || 1;
    const style = atlas.glyphStyle || 'classic';
    const w = this.width;
    const h = this.height;
    if (
      this._deepCanvas &&
      this._deepW === w &&
      this._deepH === h &&
      this._deepDpr === dpr &&
      this._deepEco === ecoActive &&
      this._deepGlyphStyle === style
    ) {
      return this._deepCanvas;
    }

    const pxW = Math.max(1, Math.ceil(w * dpr));
    const pxH = Math.max(1, Math.ceil(h * dpr));
    let cache = this._deepCanvas;
    if (!cache || cache.width !== pxW || cache.height !== pxH) {
      if (typeof OffscreenCanvas !== 'undefined') {
        cache = new OffscreenCanvas(pxW, pxH);
      } else {
        cache = document.createElement('canvas');
        cache.width = pxW;
        cache.height = pxH;
      }
    }

    const dctx = cache.getContext('2d');
    dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dctx.clearRect(0, 0, w, h);

    // 1. Wide atmospheric deep-space nebula clouds framing the corners
    const cornerClouds = [
      { x: w * 0.14, y: h * 0.22, rad: Math.min(w, h) * 0.34, c0: 'rgba(139, 92, 246, 0.11)', c1: 'rgba(56, 189, 248, 0.04)' },
      { x: w * 0.85, y: h * 0.78, rad: Math.min(w, h) * 0.36, c0: 'rgba(232, 121, 249, 0.10)', c1: 'rgba(30, 58, 138, 0.04)' },
      { x: w * 0.82, y: h * 0.20, rad: Math.min(w, h) * 0.28, c0: 'rgba(34, 211, 238, 0.08)', c1: 'rgba(15, 23, 42, 0)' },
      { x: w * 0.18, y: h * 0.82, rad: Math.min(w, h) * 0.30, c0: 'rgba(244, 114, 182, 0.08)', c1: 'rgba(15, 23, 42, 0)' }
    ];
    dctx.globalAlpha = 1;
    for (let i = 0; i < cornerClouds.length; i++) {
      const cc = cornerClouds[i];
      const g = dctx.createRadialGradient(cc.x, cc.y, 4, cc.x, cc.y, cc.rad);
      g.addColorStop(0, cc.c0);
      g.addColorStop(0.55, cc.c1);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = g;
      dctx.fillRect(0, 0, w, h);
    }

    // 2. Companion elliptical dwarf galaxy (M110-style) in upper-left quadrant
    const dwX = w * 0.17;
    const dwY = h * 0.24;
    const dwRx = clamp(w * 0.055, 36, 72);
    const dwRy = dwRx * 0.46;
    const dwStep = ecoActive ? 7.5 : 5.2;
    const dwCos = Math.cos(-0.42);
    const dwSin = Math.sin(-0.42);

    const dwHalo = dctx.createRadialGradient(dwX, dwY, 2, dwX, dwY, dwRx * 1.4);
    dwHalo.addColorStop(0, 'rgba(253, 230, 138, 0.22)');
    dwHalo.addColorStop(0.45, 'rgba(167, 139, 250, 0.10)');
    dwHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dctx.fillStyle = dwHalo;
    dctx.beginPath();
    dctx.arc(dwX, dwY, dwRx * 1.4, 0, Math.PI * 2);
    dctx.fill();

    for (let ly = -dwRy; ly <= dwRy; ly += dwStep) {
      for (let lx = -dwRx; lx <= dwRx; lx += dwStep) {
        const rn = Math.hypot(lx / dwRx, ly / dwRy);
        if (rn > 1.0) continue;
        const px = dwX + lx * dwCos - ly * dwSin;
        const py = dwY + lx * dwSin + ly * dwCos;
        const inten = Math.pow(1 - rn, 1.85);
        const ch = inten > 0.65 ? '@' : inten > 0.40 ? '#' : inten > 0.20 ? '*' : inten > 0.09 ? ':' : '·';
        const col = inten > 0.55 ? 'galaxyCore' : inten > 0.26 ? 'galaxyGold' : 'galaxyViolet';
        dctx.globalAlpha = clamp(inten * 0.85, 0.08, 0.9);
        atlas.drawGlyph(dctx, ch, col, inten > 0.5 && !ecoActive, px, py, 0.58);
      }
    }

    // 3. Distant edge-on spiral galaxy (Sombrero-style) in lower-right quadrant
    const eoX = w * 0.84;
    const eoY = h * 0.78;
    const eoRx = clamp(w * 0.068, 44, 88);
    const eoRy = eoRx * 0.20;
    const eoCos = Math.cos(0.32);
    const eoSin = Math.sin(0.32);

    const eoHalo = dctx.createRadialGradient(eoX, eoY, 2, eoX, eoY, eoRx * 1.2);
    eoHalo.addColorStop(0, 'rgba(125, 211, 252, 0.18)');
    eoHalo.addColorStop(0.5, 'rgba(99, 102, 241, 0.08)');
    eoHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dctx.fillStyle = eoHalo;
    dctx.beginPath();
    dctx.arc(eoX, eoY, eoRx * 1.2, 0, Math.PI * 2);
    dctx.fill();

    for (let ly = -eoRy * 1.5; ly <= eoRy * 1.5; ly += dwStep) {
      for (let lx = -eoRx; lx <= eoRx; lx += dwStep) {
        const diskR = Math.hypot(lx / eoRx, ly / eoRy);
        const bulgeR = Math.hypot(lx / (eoRx * 0.24), ly / (eoRy * 1.35));
        if (diskR > 1.0 && bulgeR > 1.0) continue;
        const px = eoX + lx * eoCos - ly * eoSin;
        const py = eoY + lx * eoSin + ly * eoCos;
        // Thin dark dust lane bisecting the edge-on galaxy equator
        const isDustBand = Math.abs(ly) < 2.2 && Math.abs(lx) > eoRx * 0.12;
        const inten = Math.max(Math.max(0, 1 - diskR), Math.max(0, 1 - bulgeR) * 1.2);
        const ch = isDustBand ? '-' : inten > 0.7 ? '@' : inten > 0.42 ? '=' : inten > 0.2 ? '~' : '·';
        const col = isDustBand ? 'galaxyDustDark' : inten > 0.68 ? 'galaxyCore' : inten > 0.36 ? 'galaxyStarBlue' : 'galaxyIndigo';
        dctx.globalAlpha = isDustBand ? 0.55 : clamp(inten * 0.78, 0.08, 0.88);
        atlas.drawGlyph(dctx, ch, col, inten > 0.65 && !ecoActive, px, py, 0.56);
      }
    }

    // 4. Wispy outer cosmic ASCII nebula filaments drifting in the upper-right and lower-left
    const filCount = ecoActive ? 60 : 125;
    for (let i = 0; i < filCount; i++) {
      const branch = i % 2 === 0;
      const t = (i / filCount) * Math.PI * 2.2;
      const fx = branch
        ? w * 0.76 + Math.cos(t * 1.3) * w * 0.16 + (seededRand(i * 13) - 0.5) * 44
        : w * 0.22 + Math.cos(t * 1.1) * w * 0.16 + (seededRand(i * 17) - 0.5) * 44;
      const fy = branch
        ? h * 0.22 + Math.sin(t * 0.9) * h * 0.14 + (seededRand(i * 19) - 0.5) * 38
        : h * 0.77 + Math.sin(t * 0.9) * h * 0.13 + (seededRand(i * 23) - 0.5) * 38;
      const ch = i % 4 === 0 ? '~' : i % 3 === 0 ? ':' : '·';
      const col = branch ? (i % 2 === 0 ? 'galaxyCyan' : 'galaxyIndigo') : i % 2 === 0 ? 'galaxyMagenta' : 'galaxyViolet';
      dctx.globalAlpha = 0.14 + seededRand(i * 31) * 0.18;
      atlas.drawGlyph(dctx, ch, col, false, fx, fy, 0.66);
    }

    dctx.globalAlpha = 1;
    this._deepCanvas = cache;
    this._deepW = w;
    this._deepH = h;
    this._deepDpr = dpr;
    this._deepEco = ecoActive;
    this._deepGlyphStyle = style;
    return cache;
  }

  spawnComet(originX = null, originY = null) {
    const c = this.cometPool.acquire(true);
    if (!c) return;
    const fromLeft = Math.random() < 0.5;
    c.active = true;
    c.x = originX !== null ? originX : fromLeft ? randRange(0, this.width * 0.45) : randRange(this.width * 0.55, this.width);
    c.y = originY !== null ? originY : randRange(this.height * 0.05, this.height * 0.42);
    const speed = randRange(360, 580);
    const angle = fromLeft ? randRange(0.22, 0.64) : randRange(Math.PI - 0.64, Math.PI - 0.22);
    c.vx = Math.cos(angle) * speed;
    c.vy = Math.sin(angle) * speed;
    c.age = 0;
    c.life = randRange(0.75, 1.35);
    c.colorKey = Math.random() < 0.45 ? 'galaxyCyan' : Math.random() < 0.75 ? 'galaxyGold' : 'galaxyPinkBright';
  }

  triggerPulse(x, y, count = 22) {
    this.flare = Math.min(1.4, this.flare + 0.62);
    const palette = ['galaxyCore', 'galaxyCyan', 'galaxyPinkBright', 'galaxyGold', 'galaxyViolet'];
    for (let i = 0; i < count; i++) {
      const p = this.burstPool.acquire(true);
      if (!p) break;
      const angle = (i / count) * Math.PI * 2 + randRange(-0.16, 0.16);
      const speed = randRange(52, 185);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.age = 0;
      p.life = randRange(0.85, 1.65);
      p.char = i % 3 === 0 ? '✦' : i % 2 === 0 ? '*' : '+';
      p.colorKey = palette[i % palette.length];
      p.scale = randRange(0.74, 1.08);
    }
    this.spawnComet(x, y);
  }

  triggerSupernova() {
    this.flare = 1.5;
    this.waveRadius = 0.02;
    this.triggerPulse(this.centerX, this.centerY, 28);
    this.triggerPulse(this.centerX - this.radius * 0.46, this.centerY - this.radius * 0.16, 16);
    this.triggerPulse(this.centerX + this.radius * 0.46, this.centerY + this.radius * 0.16, 16);
    this.spawnComet();
    this.spawnComet();
  }

  triggerNebulaBloom(durationSec = 25) {
    this.bloomTimer = Math.max(this.bloomTimer, durationSec);
    this.triggerSupernova();
  }

  update(dt, _time) {
    this.pointerX = lerp(this.pointerX, this.targetPointerX, 1 - dampFactor(0.92, dt));
    this.pointerY = lerp(this.pointerY, this.targetPointerY, 1 - dampFactor(0.92, dt));

    const spinBoost = 1 + (this.bloomTimer > 0 ? 0.55 : 0) + this.flare * 0.35;
    this.spinAngle += dt * 0.092 * spinBoost;
    this.flare = Math.max(0, this.flare - dt * 0.62);

    if (this.waveRadius >= 0) {
      this.waveRadius += dt * 0.64;
      if (this.waveRadius > 1.24) this.waveRadius = -1;
    }

    if (this.bloomTimer > 0) {
      this.bloomTimer = Math.max(0, this.bloomTimer - dt);
      this.bloomSpawnAccum += dt;
      if (this.bloomSpawnAccum >= 0.40) {
        this.bloomSpawnAccum = 0;
        this.spawnComet();
      }
    } else if (Math.random() < dt * 0.18) {
      this.spawnComet();
    }

    const burstDamp = dampFactor(0.94, dt);
    const bursts = this.burstPool.items;
    for (let i = 0; i < bursts.length; i++) {
      const p = bursts[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= burstDamp;
      p.vy *= burstDamp;
    }

    const comets = this.cometPool.items;
    for (let i = 0; i < comets.length; i++) {
      const c = comets[i];
      if (!c.active) continue;
      c.age += dt;
      if (c.age >= c.life) {
        c.active = false;
        continue;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    }
  }

  renderHeroStar(ctx, atlas, star, time, ecoActive) {
    const twinkle = 0.76 + 0.24 * Math.sin(time * 2.4 + star.phase);
    const x = star.x;
    const y = star.y;
    const armLen = star.size;

    // Soft diffraction halo
    const grad = ctx.createRadialGradient(x, y, 1, x, y, armLen * 11);
    grad.addColorStop(0, `rgba(255, 254, 242, ${0.22 * twinkle})`);
    grad.addColorStop(0.45, `rgba(125, 211, 252, ${0.08 * twinkle})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, armLen * 11, 0, Math.PI * 2);
    ctx.fill();

    // 4-point JWST optical diffraction spikes
    for (let k = 1; k <= armLen; k++) {
      const fade = (1 - (k - 0.5) / (armLen + 0.4)) * 0.75 * twinkle;
      ctx.globalAlpha = fade;
      const hChar = k === armLen ? '·' : '-';
      const vChar = k === armLen ? '·' : '|';
      atlas.drawGlyph(ctx, hChar, star.colorKey, false, x - k * 6.5, y, 0.68);
      atlas.drawGlyph(ctx, hChar, star.colorKey, false, x + k * 6.5, y, 0.68);
      atlas.drawGlyph(ctx, vChar, star.colorKey, false, x, y - k * 7.2, 0.68);
      atlas.drawGlyph(ctx, vChar, star.colorKey, false, x, y + k * 7.2, 0.68);
    }

    ctx.globalAlpha = 0.96 * twinkle;
    atlas.drawGlyph(ctx, '✦', 'galaxyCore', !ecoActive, x, y, 0.92);
  }

  render(ctx, atlas, time, _solarPhase, ecoActive = false) {
    const w = this.width;
    const h = this.height;
    const cx = this.centerX;
    const cy = this.centerY;
    const R = this.radius;
    const bloomActive = this.bloomTimer > 0;
    const bloomBoost = bloomActive ? 1.24 : 1.0;

    // 1. Cached deep cosmos background (corner nebulae + companion dwarf & edge-on galaxies)
    const deepField = this.ensureDeepFieldCache(atlas, ecoActive);
    ctx.globalAlpha = 1;
    ctx.drawImage(deepField, 0, 0, w, h);

    // 2. Twinkling deep-space stars
    const bgStep = ecoActive ? 2 : 1;
    for (let i = 0; i < this.bgStars.length; i += bgStep) {
      const s = this.bgStars[i];
      const twinkle = 0.58 + 0.42 * Math.sin(time * s.speed + s.phase);
      ctx.globalAlpha = s.baseAlpha * twinkle;
      atlas.drawGlyph(ctx, s.char, s.colorKey, false, s.x, s.y, s.scale);
    }

    // 3. 3D Orthonormal Disk Orientation Basis (tilted + subtle precession + pointer parallax)
    const tiltX = 0.94 + Math.sin(time * 0.14) * 0.045 + this.pointerY * 0.12;
    const rollZ = -0.28 + Math.cos(time * 0.10) * 0.035 + this.pointerX * 0.09;
    const cosTilt = Math.cos(tiltX);
    const sinTilt = Math.sin(tiltX);
    const cosRoll = Math.cos(rollZ);
    const sinRoll = Math.sin(rollZ);

    const ux = cosRoll;
    const uy = sinRoll;
    const vx = -sinRoll * cosTilt;
    const vy = cosRoll * cosTilt;
    const vz = sinTilt;
    const nx = sinRoll * sinTilt;
    const ny = -cosRoll * sinTilt;
    const nz = cosTilt;
    const camNz = CAM_DIST * nz;

    // 4. Rotating 3D volumetric nebula clouds projected behind the ASCII galaxy field
    // Co-rotate in the same trailing (-spinAngle) direction as the spiral arms
    ctx.globalAlpha = 1;
    for (let i = 0; i < this.nebulaKnots.length; i++) {
      const k = this.nebulaKnots[i];
      const ang = k.angle - this.spinAngle;
      const lx = Math.cos(ang) * k.rNorm;
      const ly = Math.sin(ang) * k.rNorm;
      const px = lx * ux + ly * vx + k.z * nx;
      const py = lx * uy + ly * vy + k.z * ny;
      const pz = ly * vz + k.z * nz;
      const persp = CAM_DIST / Math.max(0.8, CAM_DIST - pz);

      const sx = cx + px * R * persp;
      const sy = cy + py * R * persp;
      const rad = k.radius * R * persp * (1 + this.flare * 0.14);

      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
      g.addColorStop(0, bloomActive ? k.bloomRgba : k.rgba);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Continuous 3D Ray-Plane ASCII Spiral Galaxy & Nebula Shader Grid
    const candX = this.candX;
    const candY = this.candY;
    const candSx = this.candSx;
    const candSy = this.candSy;
    const candHash = this.candHash;
    const candOdd = this.candOdd;
    const candFade = this.candEdgeFade;
    const count = this.cellCount;
    const gScale = this.glyphScale;
    const spin = this.spinAngle;
    const waveR = this.waveRadius;
    const waveEnv =
      waveR >= 0
        ? smoothstep(0.0, 0.12, waveR) * smoothstep(1.22, 0.62, waveR)
        : 0;
    const flare = this.flare;

    for (let i = 0; i < count; i++) {
      if (ecoActive && candOdd[i]) continue;

      const sx = candSx[i];
      const sy = candSy[i];
      const denom = camNz - sx * nx - sy * ny;
      if (denom <= 0.35) continue;

      const t = camNz / denom;
      if (t < 0.30 || t > 3.2) continue;

      const gx = t * (sx * ux + sy * uy);
      const gy = t * (sx * vx + sy * vy) + CAM_DIST * (1 - t) * vz;
      const rSq = gx * gx + gy * gy;
      if (rSq > 2.12) continue;

      const r = Math.sqrt(rSq);
      const radialFade = smoothstep(1.44, 0.72, r);
      if (radialFade <= 0.01) continue;

      const theta = Math.atan2(gy, gx);
      const logR = Math.log(r + 0.16);

      // Barred inner galactic bulge co-rotating in the trailing (-spin) direction
      const barAngle = theta + spin - 0.35;
      const barDist = Math.hypot(
        r * Math.cos(barAngle) * 0.80,
        r * Math.sin(barAngle) * 1.42
      );
      const coreBulge = Math.exp(-barDist * barDist * 30.0) * 0.92 + Math.exp(-rSq * 5.2) * 0.48;

      // Physically accurate TRAILING logarithmic spiral arms:
      // Crest obeys theta(r, t) = 3.25 * ln(r + 0.16) - spin -> outer tips trail behind -theta rotation
      const armPhase = 2.0 * (theta - 3.25 * logR + spin);
      const subPhase = 4.0 * (theta - 3.55 * logR + spin * 1.05 + 1.15);
      const filNoise =
        0.5 +
        0.28 * Math.sin(armPhase * 2.0 + r * 9.5 + spin * 1.4) +
        0.22 * Math.cos(theta * 5.0 - logR * 11.0 + spin * 2.0);

      const primaryArm = Math.pow(0.5 + 0.5 * Math.cos(armPhase + filNoise * 0.52), 1.75);
      const secondarySpur = Math.pow(0.5 + 0.5 * Math.cos(subPhase - filNoise * 0.38), 2.15) * 0.52;

      // Sculptural dark cosmic dust lane hugging the inner concave edge of each trailing spiral arm
      const dustPhase = armPhase - 0.68 + filNoise * 0.28;
      const dustRidge = Math.pow(0.5 + 0.5 * Math.cos(dustPhase), 6.0) * smoothstep(0.18, 0.36, r) * smoothstep(1.06, 0.52, r);
      const isDarkDust = dustRidge > 0.38 && coreBulge < 0.44;

      // H-II ionized pink/magenta star-forming nebula nurseries along leading arm crests
      const clump =
        0.5 +
        0.30 * Math.sin(theta * 7.0 - logR * 15.0 + spin * 2.2) +
        0.20 * Math.cos(theta * 11.0 + r * 14.0 - spin);
      const h2Knot =
        primaryArm *
        smoothstep(0.18, 0.34, r) *
        smoothstep(0.98, 0.42, r) *
        smoothstep(0.52, 0.88, clump);

      // Ambient ionized disk haze + smooth supernova shockwave (fully attenuated by radial & edge fades!)
      const diskHaze = Math.exp(-rSq * 1.45) * 0.30;
      const shockRing =
        waveEnv > 0.005
          ? Math.exp(-Math.pow((r - waveR) / 0.095, 2)) * 0.82 * waveEnv
          : 0;

      const edgeMask = radialFade * candFade[i];
      const shockBoost = shockRing * edgeMask;

      let lum =
        (coreBulge + (primaryArm * 0.76 + secondarySpur + diskHaze) * (0.70 + filNoise * 0.40) + h2Knot * 0.38 + shockRing) *
        edgeMask;

      if (isDarkDust) {
        lum *= 0.32;
      }

      // Depth perspective brightness modulation (near side pops slightly brighter)
      const persp = clamp(1 / t, 0.66, 1.36);
      lum *= (0.72 + 0.24 * persp) * bloomBoost * (1 + flare * 0.16);

      if (lum < 0.08 && !isDarkDust) continue;

      // Select character from multi-tier density levels or orbital tangent flow strokes
      const hIdx = candHash[i];
      let ch;
      if (isDarkDust) {
        ch = hIdx % 3 === 0 ? '~' : hIdx % 2 === 0 ? ':' : '.';
      } else if (lum > 0.66 && r > 0.16 && (hIdx === 1 || hIdx === 6)) {
        const tx = gy * ux - gx * vx;
        const ty = gy * uy - gx * vy;
        ch = TANGENT_CHARS[getTangentCharIndex(tx, ty)];
      } else {
        const tier = lum > 0.88 ? 3 : lum > 0.56 ? 2 : lum > 0.28 ? 1 : 0;
        ch = FILL_LEVELS[tier][hIdx];
      }

      // Astrophysical color mapping across bulge, dust lanes, H-II knots, cyan arms & violet halo
      let colorKey;
      let glow = false;
      if (shockBoost > 0.40 || lum > 1.14) {
        colorKey = shockBoost > 0.52 ? 'galaxyCore' : 'galaxyCyan';
        glow = !ecoActive;
      } else if (shockBoost > 0.16) {
        colorKey = waveR < 0.55 ? 'galaxyCyan' : 'galaxyStarBlue';
        glow = !ecoActive && shockBoost > 0.28;
      } else if (isDarkDust) {
        colorKey = dustRidge > 0.58 ? 'galaxyDustDark' : 'galaxyDust';
      } else if (coreBulge > 0.54) {
        colorKey = coreBulge > 0.96 ? 'galaxyCore' : coreBulge > 0.72 ? 'galaxyGold' : 'galaxyAmber';
        glow = !ecoActive && coreBulge > 0.84;
      } else if (h2Knot > 0.28) {
        colorKey = h2Knot > 0.52 ? 'galaxyPinkBright' : h2Knot > 0.40 ? 'galaxyRose' : 'galaxyMagenta';
        glow = !ecoActive && h2Knot > 0.44;
      } else if (r < 0.36) {
        colorKey = primaryArm > 0.48 ? 'galaxyGold' : 'galaxyCyan';
        glow = !ecoActive && lum > 0.76;
      } else if (r < 0.72) {
        colorKey =
          primaryArm > 0.60
            ? 'galaxyCyan'
            : primaryArm > 0.36
              ? 'galaxyStarBlue'
              : secondarySpur > 0.20
                ? 'galaxyBlue'
                : 'galaxyViolet';
        glow = !ecoActive && primaryArm > 0.72 && lum > 0.64;
      } else {
        colorKey =
          primaryArm > 0.46
            ? 'galaxyViolet'
            : lum > 0.24
              ? 'galaxyIndigo'
              : 'galaxyDeepBlue';
        glow = false;
      }

      const maxCoreAlpha = r < 0.24 ? 0.82 : 0.94;
      ctx.globalAlpha = isDarkDust ? clamp(0.40 * radialFade, 0.08, 0.48) : clamp(lum * 0.86, 0.07, maxCoreAlpha);
      atlas.drawGlyph(ctx, ch, colorKey, glow, candX[i], candY[i], gScale * clamp(persp, 0.80, 1.18));
    }

    // 6. 3D Halo Stars & Orbiting Globular Clusters co-rotating in trailing (-spin) direction
    const haloStep = ecoActive ? 2 : 1;
    for (let i = 0; i < this.haloStars.length; i += haloStep) {
      const hs = this.haloStars[i];
      const ang = hs.angle - spin * (0.55 + hs.orbitRate);
      const lx = Math.cos(ang) * hs.rNorm;
      const ly = Math.sin(ang) * hs.rNorm;
      const px = lx * ux + ly * vx + hs.z * nx;
      const py = lx * uy + ly * vy + hs.z * ny;
      const pz = ly * vz + hs.z * nz;
      const persp = CAM_DIST / Math.max(0.8, CAM_DIST - pz);

      const sx = cx + px * R * persp;
      const sy = cy + py * R * persp;
      if (sx < -16 || sx > w + 16 || sy < -16 || sy > h + 16) continue;

      const twinkle = 0.68 + 0.32 * Math.sin(time * 2.5 + hs.phase);
      ctx.globalAlpha = clamp(0.76 * twinkle * bloomBoost, 0.12, 0.98);
      atlas.drawGlyph(ctx, hs.char, hs.colorKey, hs.glow && !ecoActive, sx, sy, hs.scale * persp);
    }

    // 7. Hero Foreground Stars with 4-point Optical Diffraction Spikes
    for (let i = 0; i < this.heroStars.length; i++) {
      this.renderHeroStar(ctx, atlas, this.heroStars[i], time, ecoActive);
    }

    // 8. Shooting Comets with luminous curved dust tails
    const comets = this.cometPool.items;
    for (let i = 0; i < comets.length; i++) {
      const c = comets[i];
      if (!c.active) continue;
      const ct = c.age / c.life;
      const fade = ct < 0.16 ? ct / 0.16 : 1 - ct;
      for (let k = 0; k < 6; k++) {
        const tx = c.x - c.vx * k * 0.017;
        const ty = c.y - c.vy * k * 0.017;
        const ch = k === 0 ? '✦' : k === 1 ? '*' : k === 2 ? '+' : k === 3 ? ':' : '·';
        ctx.globalAlpha = clamp(fade * (1 - k * 0.16), 0, 1);
        atlas.drawGlyph(ctx, ch, k === 0 ? 'galaxyCore' : c.colorKey, k < 2 && !ecoActive, tx, ty, 0.96 - k * 0.09);
      }
    }

    // 9. Supernova / Click Starburst Shockwave Particles
    const bursts = this.burstPool.items;
    for (let i = 0; i < bursts.length; i++) {
      const b = bursts[i];
      if (!b.active) continue;
      const bt = b.age / b.life;
      const alpha = (1 - bt) * 0.96;
      if (alpha <= 0.03) continue;
      ctx.globalAlpha = alpha;
      atlas.drawGlyph(ctx, b.char, b.colorKey, !ecoActive, b.x, b.y, b.scale * (1 - bt * 0.25));
    }

    ctx.globalAlpha = 1;
  }
}
