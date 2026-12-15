import { CELL_H, CELL_W } from '../core/constants.js';
import { clamp, lerp, randRange } from '../core/math.js';
import { ObjectPool } from '../core/object-pool.js';

const MOTE_POOL_SIZE = 72;
const MILKY_DUST_COUNT = 68;
const STAR_CHARS = ['·', '.', '*', '+'];
const STAR_COLORS = ['starCool', 'starCool', 'starBlue', 'starWarm'];
const DUST_CHARS = ['·', '.', ','];

const FLOOR_CHARS = ['#', '@', '%', 'M', 'W'];
const STREAM_CHARS = ['|', '!', 'I', '#', '%', '+'];
const VEIL_CHARS = ['|', '!', ':', ';', '+', '*', '~'];
const CROWN_CHARS = [':', "'", '^', '·', '.', ','];
const WATER_CHARS = ['≈', '~', '=', '-', ':', '·'];
const METEOR_CHARS = ['*', '+', ':', '·', '.'];
const METEOR_COLORS = ['starWarm', 'starWarm', 'starBlue', 'starCool', 'starCool'];

const RIBBON_SPECS = [
  // 0: Hero grand S-fold curtain sweeping across upper sky with tight perspective fold on the right
  {
    altBias: 0.0,
    weight: 1.08,
    glowColor: 'rgba(74, 222, 128, 0.30)',
    glowMid: 'rgba(34, 211, 238, 0.16)',
    glowTop: 'rgba(167, 139, 250, 0.04)'
  },
  // 1: High-altitude counter-drifting arc emphasizing cyan -> indigo -> violet -> crimson crown
  {
    altBias: 0.18,
    weight: 0.80,
    glowColor: 'rgba(34, 211, 238, 0.22)',
    glowMid: 'rgba(99, 102, 241, 0.14)',
    glowTop: 'rgba(244, 63, 142, 0.05)'
  },
  // 2: Soft distant fjord mist veil gently illuminating the upper mountain saddle
  {
    altBias: -0.02,
    weight: 0.44,
    glowColor: 'rgba(52, 211, 153, 0.20)',
    glowMid: 'rgba(13, 148, 136, 0.10)',
    glowTop: 'rgba(34, 211, 238, 0.03)'
  }
];

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export class AuroraLayer {
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);

    this.stepX = CELL_W;
    this.stepY = CELL_H;
    this.glyphScale = 1;
    this.cols = 0;
    this.rows = 0;
    this.skyRows = 0;
    this.shoreY = this.height * 0.785;

    this.farRidgeY = [];
    this.nearRidgeY = [];
    this.pines = [];
    this.cabinPos = { x: this.width * 0.258, y: this.shoreY - 12 };
    this.stars = [];
    this.milkyDust = [];
    this.shootingStars = [
      { active: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0.85, cooldown: 3.8 },
      { active: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0.85, cooldown: 9.5 },
      { active: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0.85, cooldown: 15.2 }
    ];

    this.surgeTimer = 0;
    this.surgeSpawnAccum = 0;
    this.pulseBoost = 0;
    this.waveOriginX = this.width * 0.5;
    this.waveAge = 99;

    this._terrainCanvas = null;
    this._terrainW = 0;
    this._terrainH = 0;
    this._terrainDpr = 0;
    this._terrainEco = null;

    // Reusable typed-array sky accumulator buffers (zero per-frame allocations)
    this._frameTag = 0;
    this._touchedCount = 0;
    this._cellTag = new Uint32Array(0);
    this._touchedIndices = new Int32Array(0);
    this._intensityBuf = new Float32Array(0);
    this._altSumBuf = new Float32Array(0);
    this._foldSumBuf = new Float32Array(0);
    this._rayPhaseBuf = new Float32Array(0);

    // Pre-allocated scratch buffers for ribbon sampling & soft volumetric back-glow
    this._glowCount = 26;
    this._glowBaseX = new Float32Array(this._glowCount);
    this._glowBaseY = new Float32Array(this._glowCount);
    this._glowTopX = new Float32Array(this._glowCount);
    this._glowTopY = new Float32Array(this._glowCount);
    this._sampleA = { x: 0, y: 0, rayH: 0, fold: 0, pillar: 0 };
    this._sampleB = { x: 0, y: 0, rayH: 0, fold: 0, pillar: 0 };

    this.motePool = new ObjectPool(MOTE_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 2.0,
      phase: 0,
      char: '·',
      colorKey: 'auroraEmerald'
    }));

    this.buildLandscape();
    this.initStars();
  }

  getStarCount() {
    return this.stars.length;
  }

  getRidgeSampleCount() {
    return this.farRidgeY.length;
  }

  setPointer() {
    // Arctic sky intentionally ignores pointer hover trails
  }

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this._terrainW = 0;
    this.buildLandscape();
    this.initStars();
  }

  evalFarRidge(nx, h) {
    const peak = (center, spread, amp) => {
      const d = Math.abs(nx - center) / spread;
      return d < 1 ? amp * Math.pow(1 - d, 1.42) : 0;
    };

    const leftOuter = peak(0.03, 0.14, 0.25);
    const leftSpire = peak(0.15, 0.15, 0.35);
    const leftHorn = peak(0.29, 0.11, 0.17);
    const midSaddle = peak(0.50, 0.16, 0.045);
    const rightCathedral = peak(0.74, 0.13, 0.25);
    const rightSpire = peak(0.87, 0.15, 0.37);
    const rightShoulder = peak(0.98, 0.10, 0.19);

    const ridgeDetail =
      0.014 * Math.sin(nx * 23.0 + 0.5) +
      0.007 * Math.cos(nx * 47.0 - 0.8);

    const total =
      leftOuter + leftSpire + leftHorn + midSaddle + rightCathedral + rightSpire + rightShoulder + ridgeDetail;
    return Math.min(this.shoreY - 6, this.shoreY - h * (0.035 + total));
  }

  evalNearRidge(nx, h) {
    const leftHeadland = nx < 0.36 ? Math.pow(1 - nx / 0.36, 1.35) * 0.145 : 0;
    const rightHeadland = nx > 0.64 ? Math.pow((nx - 0.64) / 0.36, 1.35) * 0.155 : 0;
    const crag = 0.006 * Math.sin(nx * 37.0 + 0.8) + 0.004 * Math.cos(nx * 71.0);
    const shoreFade = smoothstep(0.0, 0.08, Math.abs(nx - 0.5) - 0.13);
    return Math.min(this.shoreY + 2, this.shoreY + 2 - h * (leftHeadland + rightHeadland + crag * shoreFade));
  }

  buildLandscape() {
    const w = this.width;
    const h = this.height;
    const areaRatio = (w * h) / (1280 * 800);
    const cellScale = clamp(Math.sqrt(Math.max(0.45, areaRatio)), 0.85, 1.65);

    this.stepX = CELL_W * cellScale * 0.84;
    this.stepY = CELL_H * cellScale * 0.80;
    this.glyphScale = 0.84 * Math.pow(cellScale, 0.65);
    this.cols = Math.ceil(w / this.stepX) + 1;
    this.rows = Math.ceil(h / this.stepY) + 1;
    this.shoreY = h * 0.785;
    this.skyRows = Math.min(this.rows, Math.ceil(this.shoreY / this.stepY) + 1);

    const skyCells = Math.max(1, this.cols * this.skyRows);
    if (this._cellTag.length !== skyCells) {
      this._cellTag = new Uint32Array(skyCells);
      this._touchedIndices = new Int32Array(skyCells);
      this._intensityBuf = new Float32Array(skyCells);
      this._altSumBuf = new Float32Array(skyCells);
      this._foldSumBuf = new Float32Array(skyCells);
      this._rayPhaseBuf = new Float32Array(skyCells);
      this._frameTag = 0;
    }

    this.farRidgeY = new Array(this.cols);
    this.nearRidgeY = new Array(this.cols);
    for (let c = 0; c < this.cols; c++) {
      const nx = clamp((c * this.stepX) / Math.max(1, w), 0, 1);
      this.farRidgeY[c] = this.evalFarRidge(nx, h);
      this.nearRidgeY[c] = this.evalNearRidge(nx, h);
    }

    // Boreal spruce forest clustered along left and right headlands
    const pines = [];
    const pineCount = Math.max(32, Math.min(60, Math.floor(w / 24)));
    for (let i = 0; i < pineCount; i++) {
      const sideLeft = i < pineCount * 0.5;
      const t = sideLeft ? i / Math.max(1, pineCount * 0.5 - 1) : (i - pineCount * 0.5) / Math.max(1, pineCount * 0.5 - 1);
      const jitter = Math.sin(i * 11.7) * 0.012;
      const nx = sideLeft ? clamp(0.015 + t * 0.315 + jitter, 0.012, 0.335) : clamp(0.665 + t * 0.32 + jitter, 0.66, 0.988);
      const distFromShore = sideLeft ? 1 - t : t;
      const px = nx * w;
      const baseY = this.evalNearRidge(nx, h) + 2 + Math.sin(i * 5.3) * 4;
      const tiers = Math.round(lerp(3, 8, Math.pow(distFromShore, 0.72))) + (i % 3 === 0 ? 1 : 0);
      pines.push({
        x: px,
        y: Math.min(this.shoreY - 2, baseY),
        tiers: clamp(tiers, 3, 9),
        facingLeft: !sideLeft
      });
    }
    this.pines = pines;

    // Miniature Nordic cabin (Rorbu) nestled on the left rocky spit above the fjord shore
    const cabinNx = 0.258;
    const cabinY = Math.min(this.shoreY - 8, this.evalNearRidge(cabinNx, h) + 2);
    this.cabinPos = { x: cabinNx * w, y: cabinY };
  }

  initStars() {
    const count = 210;
    const stars = new Array(count);
    for (let i = 0; i < count; i++) {
      const tier = i % 11 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
      const x = randRange(8, Math.max(16, this.width - 8));
      const y = randRange(6, Math.max(24, this.shoreY * 0.92));
      stars[i] = {
        x,
        y,
        phase: randRange(0, Math.PI * 2),
        speed: randRange(0.85, 2.3),
        baseAlpha: tier === 2 ? randRange(0.72, 0.96) : tier === 1 ? randRange(0.45, 0.75) : randRange(0.22, 0.52),
        char: tier === 2 ? '*' : tier === 1 ? (i % 2 === 0 ? '+' : '·') : STAR_CHARS[i % 2],
        colorKey: STAR_COLORS[i % STAR_COLORS.length],
        glow: tier === 2,
        scale: tier === 2 ? 0.96 : tier === 1 ? 0.84 : 0.74
      };
    }
    this.stars = stars;

    const dust = new Array(MILKY_DUST_COUNT);
    for (let i = 0; i < MILKY_DUST_COUNT; i++) {
      const u = i / MILKY_DUST_COUNT;
      const bandX = lerp(this.width * 0.05, this.width * 0.95, u) + randRange(-95, 95);
      const bandY = lerp(this.height * 0.36, this.height * 0.06, u) + randRange(-65, 65);
      dust[i] = {
        x: clamp(bandX, 8, this.width - 8),
        y: clamp(bandY, 8, this.shoreY * 0.88),
        char: DUST_CHARS[i % DUST_CHARS.length],
        alpha: randRange(0.10, 0.24),
        phase: randRange(0, Math.PI * 2)
      };
    }
    this.milkyDust = dust;
  }

  spawnMote(x, y, warm = false) {
    const slot = this.motePool.acquire(true);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = randRange(-20, 20);
    slot.vy = randRange(-74, -30);
    slot.age = 0;
    slot.life = randRange(1.5, 2.8);
    slot.phase = randRange(0, Math.PI * 2);
    slot.char = Math.random() > 0.42 ? '*' : Math.random() > 0.5 ? '+' : '·';
    if (warm) {
      slot.colorKey = Math.random() > 0.45 ? 'auroraCrimson' : 'auroraMagenta';
    } else {
      const r = Math.random();
      slot.colorKey = r > 0.66 ? 'auroraCore' : r > 0.33 ? 'auroraLime' : 'auroraCyan';
    }
  }

  triggerPulse(x, y, count = 10) {
    this.pulseBoost = Math.min(1.15, this.pulseBoost + 0.68);
    this.waveOriginX = x;
    this.waveAge = 0;
    for (let i = 0; i < count; i++) {
      this.spawnMote(
        x + randRange(-48, 48),
        Math.min(y + randRange(-22, 22), this.shoreY * 0.92),
        i % 3 === 0
      );
    }
  }

  triggerMultiPulse() {
    this.pulseBoost = Math.min(1.3, this.pulseBoost + 0.95);
    this.waveOriginX = this.width * 0.5;
    this.waveAge = 0;
    for (let i = 0; i < 18; i++) {
      const mx = (i + 0.5) * (this.width / 18) + randRange(-18, 18);
      const my = randRange(this.height * 0.14, this.height * 0.52);
      this.spawnMote(mx, my, i % 3 === 0);
    }
  }

  triggerAuroraSurge(durationSeconds = 25) {
    this.surgeTimer = Math.max(this.surgeTimer, durationSeconds);
    this.surgeSpawnAccum = 0;
    this.triggerMultiPulse();
  }

  resetShootingStar(s) {
    const fromLeft = Math.random() > 0.5;
    s.active = true;
    s.age = 0;
    s.life = randRange(0.5, 0.88);
    s.x = fromLeft ? randRange(this.width * 0.04, this.width * 0.42) : randRange(this.width * 0.58, this.width * 0.96);
    s.y = randRange(this.height * 0.03, this.height * 0.24);
    s.vx = (fromLeft ? 1 : -1) * randRange(410, 620);
    s.vy = randRange(110, 210);
    s.cooldown = randRange(6.5, 14.5);
  }

  update(dt) {
    if (this.pulseBoost > 0) {
      this.pulseBoost = Math.max(0, this.pulseBoost - dt * 0.42);
    }
    this.waveAge += dt;

    if (this.surgeTimer > 0) {
      this.surgeTimer = Math.max(0, this.surgeTimer - dt);
      this.surgeSpawnAccum += dt;
      while (this.surgeSpawnAccum >= 0.18) {
        this.surgeSpawnAccum -= 0.18;
        this.spawnMote(
          randRange(this.width * 0.05, this.width * 0.95),
          randRange(this.height * 0.12, this.height * 0.55),
          Math.random() > 0.55
        );
      }
    }

    for (let i = 0; i < this.shootingStars.length; i++) {
      const s = this.shootingStars[i];
      if (s.active) {
        s.age += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.age >= s.life) s.active = false;
      } else {
        s.cooldown -= dt;
        if (s.cooldown <= 0) this.resetShootingStar(s);
      }
    }

    const motes = this.motePool.items;
    for (let i = 0; i < MOTE_POOL_SIZE; i++) {
      const m = motes[i];
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.life) {
        m.active = false;
        continue;
      }
      m.x += (m.vx + Math.sin(m.age * 3.8 + m.phase) * 18) * dt;
      m.y += m.vy * dt;
    }
  }

  evalRibbonPoint(bandIdx, u, time, w, h, surgeActive, out) {
    let nx;
    let ny;
    let rayH;
    let pillar;

    if (bandIdx === 0) {
      // Hero Grand S-Fold Curtain sweeping gracefully across upper sky with lush 3D fold on the right
      nx =
        lerp(-0.04, 1.04, u) +
        0.075 * Math.sin(u * Math.PI * 2.15 - 0.55 + time * 0.13) +
        0.032 * Math.sin(u * Math.PI * 4.1 + time * 0.20);
      ny =
        0.41 -
        0.145 * Math.sin(u * Math.PI * 0.94 + 0.18) +
        0.036 * Math.cos(u * Math.PI * 2.3 - time * 0.17) +
        0.012 * Math.sin(u * Math.PI * 4.4 + time * 0.26);
      rayH = h * (0.21 + 0.032 * Math.sin(u * Math.PI * 2.6 + time * 0.30)) * (1 + surgeActive * 0.22);
      pillar =
        0.52 +
        0.30 * Math.sin(u * 34.0 - time * 1.15) +
        0.18 * Math.cos(u * 61.0 + time * 1.55);
    } else if (bandIdx === 1) {
      // High-altitude counter-drifting arc emphasizing cyan -> indigo -> violet -> crimson crown
      nx = lerp(-0.02, 1.02, u) + 0.065 * Math.cos(u * Math.PI * 2.2 + time * 0.10 + 0.8);
      ny =
        0.24 +
        0.042 * Math.sin(u * Math.PI * 1.8 - time * 0.14 + 1.2) +
        0.014 * Math.cos(u * Math.PI * 3.8 + time * 0.19);
      rayH = h * (0.165 + 0.028 * Math.sin(u * Math.PI * 2.7 - time * 0.25)) * (1 + surgeActive * 0.22);
      pillar =
        0.48 +
        0.32 * Math.sin(u * 30.0 + time * 0.92 + 1.4) +
        0.20 * Math.cos(u * 54.0 - time * 1.3);
    } else {
      // Soft distant emerald glow tucked behind the upper mountain saddle (keeps search hint crisp)
      nx = lerp(0.16, 0.84, u) + 0.035 * Math.sin(u * Math.PI * 2.0 + time * 0.09);
      ny = 0.56 - 0.035 * Math.sin(u * Math.PI) + 0.014 * Math.sin(u * Math.PI * 2.8 - time * 0.15);
      rayH = h * (0.105 + 0.020 * Math.cos(u * Math.PI * 2.4 + time * 0.20)) * (1 + surgeActive * 0.18);
      pillar =
        0.42 +
        0.26 * Math.sin(u * 24.0 - time * 0.85 + 2.1) +
        0.16 * Math.cos(u * 42.0 + time * 1.1);
    }

    out.x = nx * w;
    out.y = ny * h;
    out.rayH = rayH;
    out.pillar = clamp(pillar, 0.14, 1.04);
    return out;
  }

  renderSoftSkyGlow(ctx, time, surgeActive, ecoActive) {
    const w = this.width;
    const h = this.height;
    const energy = 1 + this.pulseBoost * 0.32 + surgeActive * 0.38;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Seamless radial emerald mist nestled in the central fjord saddle
    const saddleX = w * 0.5;
    const saddleY = this.shoreY * 0.86;
    const horizonGrad = ctx.createRadialGradient(saddleX, saddleY, 10, saddleX, saddleY, w * 0.38);
    horizonGrad.addColorStop(0, `rgba(52, 211, 153, ${(0.14 * energy).toFixed(3)})`);
    horizonGrad.addColorStop(0.55, `rgba(13, 148, 136, ${(0.065 * energy).toFixed(3)})`);
    horizonGrad.addColorStop(1, 'rgba(2, 7, 18, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, Math.max(0, saddleY - w * 0.38), w, this.shoreY - Math.max(0, saddleY - w * 0.38) + 8);

    // Soft overlapping radial light plumes along each ribbon (zero hard polygon edges)
    const plumeCount = ecoActive ? 12 : 20;
    const zenX = w * 0.52;
    const zenY = -h * 0.72;

    for (let b = 0; b < RIBBON_SPECS.length; b++) {
      if (ecoActive && b === 1) continue;
      const spec = RIBBON_SPECS[b];
      const baseAlpha = (b === 0 ? 0.14 : b === 1 ? 0.10 : 0.08) * energy;

      for (let i = 0; i < plumeCount; i++) {
        const u = (i + 0.5) / plumeCount;
        const pt = this.evalRibbonPoint(b, u, time, w, h, surgeActive, this._sampleA);
        const rayDx = (zenX - pt.x) / Math.max(1, pt.y - zenY);
        const midY = pt.y - pt.rayH * 0.42;
        const midX = pt.x + rayDx * (pt.rayH * 0.42);
        const rad = Math.max(48, pt.rayH * 0.72);
        const env = Math.sin(u * Math.PI);
        const alpha = clamp(baseAlpha * (0.55 + 0.45 * env) * pt.pillar, 0.01, 0.22);

        const g = ctx.createRadialGradient(midX, midY, 2, midX, midY, rad);
        g.addColorStop(0, spec.glowColor);
        g.addColorStop(0.45, spec.glowMid);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(midX, midY, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  accumulateAuroraCurtains(time, surgeActive, ecoActive) {
    this._frameTag++;
    this._touchedCount = 0;

    const w = this.width;
    const h = this.height;
    const cols = this.cols;
    const skyRows = this.skyRows;
    const stepX = this.stepX;
    const stepY = this.stepY;
    const frameTag = this._frameTag;
    const cellMask = ecoActive ? 1 : 0;

    const steps = ecoActive ? 140 : 280;
    const du = 0.004;
    const nominalDx = (1.08 * w) / steps;
    const zenX = w * 0.52;
    const zenY = -h * 0.72;

    const energyGain = 1 + this.pulseBoost * 0.46 + surgeActive * 0.44;
    const waveSpeed = 480;
    const waveRadius = this.waveAge * waveSpeed;
    const hasShock = this.waveAge < 2.2;
    const shockFade = hasShock ? (1 - this.waveAge / 2.2) * 0.62 : 0;

    for (let b = 0; b < RIBBON_SPECS.length; b++) {
      if (ecoActive && b === 1) continue;
      const spec = RIBBON_SPECS[b];

      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const pA = this.evalRibbonPoint(b, u, time, w, h, surgeActive, this._sampleA);
        const pB = this.evalRibbonPoint(b, Math.min(1, u + du), time, w, h, surgeActive, this._sampleB);

        const bx = pA.x;
        const by = pA.y;
        if (bx < -stepX * 2 || bx > w + stepX * 2) continue;

        const dxStep = (pB.x - pA.x) / (du * steps);
        const foldRatio = Math.abs(dxStep) / Math.max(1, nominalDx);
        const foldFactor = clamp(1.0 - foldRatio * 0.78, 0, 1);
        const foldBoost = 1.0 + 1.25 * foldFactor * foldFactor;

        const shock = hasShock
          ? Math.exp(-Math.pow((Math.abs(bx - this.waveOriginX) - waveRadius) / 96, 2)) * shockFade
          : 0;

        const rayH = pA.rayH;
        const vStride = ecoActive ? stepY * 2 : stepY;
        const vSteps = Math.max(4, Math.ceil((rayH + stepY) / vStride));
        const rayDx = (zenX - bx) / Math.max(1, by - zenY);
        const sampleScale = (ecoActive ? 1.45 : 0.72) * spec.weight * energyGain * (1 + shock) * foldBoost * pA.pillar;

        for (let v = 0; v <= vSteps; v++) {
          const hNorm = v / vSteps;
          const dy = hNorm * rayH - stepY * 0.35;
          const sx = bx + rayDx * Math.max(0, dy);
          const sy = by - dy;

          if (sy < 0 || sy >= this.shoreY) continue;
          let col = Math.round(sx / stepX);
          let row = Math.round(sy / stepY);
          if (ecoActive) {
            col &= ~cellMask;
            row &= ~cellMask;
          }
          if (col < 0 || col >= cols || row < 0 || row >= skyRows) continue;
          if (row * stepY >= (this.farRidgeY[col] ?? this.shoreY) - 2) continue;

          const lowerRim = Math.exp(-Math.pow(hNorm / 0.14, 2)) * 0.56;
          const bodyFade = Math.pow(1 - hNorm, 1.18) * smoothstep(-0.02, 0.06, hNorm) * smoothstep(1.0, 0.68, hNorm);
          const ripple = 0.86 + 0.14 * Math.sin(hNorm * 14.0 - time * 1.9 + u * 22.0);
          const intensity = (bodyFade + lowerRim) * ripple * sampleScale;
          if (intensity <= 0.06) continue;

          const idx = row * cols + col;
          if (this._cellTag[idx] !== frameTag) {
            this._cellTag[idx] = frameTag;
            this._touchedIndices[this._touchedCount++] = idx;
            this._intensityBuf[idx] = intensity;
            const alt = clamp(hNorm + spec.altBias, 0, 1);
            this._altSumBuf[idx] = intensity * alt;
            this._foldSumBuf[idx] = intensity * foldFactor;
            this._rayPhaseBuf[idx] = intensity * (0.5 + 0.5 * Math.sin(u * 32.0 + time));
          } else {
            this._intensityBuf[idx] += intensity;
            const alt = clamp(hNorm + spec.altBias, 0, 1);
            this._altSumBuf[idx] += intensity * alt;
            this._foldSumBuf[idx] += intensity * foldFactor;
            this._rayPhaseBuf[idx] += intensity * (0.5 + 0.5 * Math.sin(u * 32.0 + time));
          }
        }
      }
    }
  }

  flushAuroraGrid(ctx, atlas, time, surgeActive, ecoActive) {
    const cols = this.cols;
    const stepX = this.stepX;
    const stepY = this.stepY;
    const wHalf = this.width * 0.5;
    const hUiCenter = this.height * 0.49;
    const curtainScale = ecoActive ? this.glyphScale * 1.48 : this.glyphScale;
    const timeTick = Math.floor(time * 4.2);

    let lastAlpha = -1;
    const count = this._touchedCount;

    for (let i = 0; i < count; i++) {
      const idx = this._touchedIndices[i];
      const rawInt = this._intensityBuf[idx];
      if (rawInt <= 0.13) continue;

      const row = Math.floor(idx / cols);
      const col = idx - row * cols;
      const sx = col * stepX;
      const sy = row * stepY;

      const inv = 1 / rawInt;
      const hNorm = clamp(this._altSumBuf[idx] * inv, 0, 1);
      const foldAvg = clamp(this._foldSumBuf[idx] * inv, 0, 1);
      const intensity = 1 - Math.exp(-rawInt * 0.92);

      // Smooth radial legibility feathering behind central clock, spotlight search & hint
      const ux = (sx - wHalf) / 320;
      const uy = (sy - hUiCenter) / 195;
      const r2 = ux * ux + uy * uy;
      const uiAtten = r2 < 1 ? lerp(0.24, 1.0, smoothstep(0.14, 1.0, r2)) : 1.0;

      const alpha = clamp(intensity * (0.86 + foldAvg * 0.16) * uiAtten, 0.08, 0.97);
      if (alpha <= 0.08) continue;

      let colorKey;
      let glowing = false;

      if (hNorm < 0.14) {
        if (intensity > 0.72 || foldAvg > 0.45) {
          colorKey = 'auroraCore';
          glowing = !ecoActive;
        } else if (intensity > 0.46) {
          colorKey = 'auroraLime';
          glowing = !ecoActive;
        } else {
          colorKey = 'auroraMint';
        }
      } else if (hNorm < 0.30) {
        colorKey = intensity > 0.62 ? 'auroraMint' : intensity > 0.36 ? 'auroraEmerald' : 'auroraGreenDeep';
        glowing = !ecoActive && intensity > 0.68;
      } else if (hNorm < 0.52) {
        colorKey = intensity > 0.52 ? 'auroraCyan' : intensity > 0.30 ? 'auroraTeal' : 'auroraAquaDeep';
        glowing = !ecoActive && intensity > 0.65;
      } else if (hNorm < 0.74) {
        colorKey = intensity > 0.42 || surgeActive > 0.2 ? 'auroraViolet' : 'auroraIndigo';
      } else {
        colorKey = intensity > 0.40 || surgeActive > 0.25 ? 'auroraCrimson' : intensity > 0.25 ? 'auroraMagenta' : 'auroraPurpleDeep';
      }

      const hash = (col * 17 + row * 29 + timeTick) % 7;
      let ch;
      if (hNorm < 0.14 && intensity > 0.66) {
        ch = FLOOR_CHARS[hash % FLOOR_CHARS.length];
      } else if (intensity > 0.48) {
        ch = STREAM_CHARS[hash % STREAM_CHARS.length];
      } else if (hNorm < 0.68 && intensity > 0.24) {
        ch = VEIL_CHARS[hash % VEIL_CHARS.length];
      } else {
        ch = CROWN_CHARS[hash % CROWN_CHARS.length];
      }

      if (Math.abs(alpha - lastAlpha) > 0.04) {
        ctx.globalAlpha = alpha;
        lastAlpha = alpha;
      }

      atlas.drawGlyph(ctx, ch, colorKey, glowing, sx, sy, curtainScale);
    }
  }

  drawMountainPolygon(ctx, ridgeY, fillStyle, baseY) {
    const cols = ridgeY.length;
    if (cols < 2) return;
    ctx.globalAlpha = 1;
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let c = 0; c < cols; c++) {
      ctx.lineTo(Math.min(this.width, c * this.stepX), ridgeY[c]);
    }
    ctx.lineTo(this.width, baseY);
    ctx.closePath();
    ctx.fill();
  }

  drawPineSilhouette(tctx, atlas, pine, gScale) {
    const px = pine.x;
    const py = pine.y;
    const tiers = pine.tiers;
    const tierH = 5.4 * gScale;
    const tierStepX = 4.2 * gScale;

    for (let tier = 0; tier < tiers; tier++) {
      const yPos = py - (tiers - 1 - tier) * tierH;
      if (tier === 0) {
        tctx.globalAlpha = 0.94;
        atlas.drawGlyph(tctx, '^', 'auroraMint', false, px, yPos, gScale * 0.88);
        continue;
      }

      const halfSpan = Math.min(3, Math.floor((tier + 1) * 0.52));
      for (let dx = -halfSpan; dx <= halfSpan; dx++) {
        const gx = px + dx * tierStepX;
        const isRim = pine.facingLeft ? dx === -halfSpan : dx === halfSpan;
        let ch;
        if (dx === -halfSpan) ch = '/';
        else if (dx === halfSpan) ch = '\\';
        else ch = (tier + dx) % 2 === 0 ? '#' : '*';

        const colorKey = isRim ? 'fjordPineTip' : tier <= 2 ? 'lilyMidNight' : 'fjordPineMid';
        tctx.globalAlpha = isRim ? 0.92 : 0.86;
        atlas.drawGlyph(tctx, ch, colorKey, false, gx, yPos, gScale * 0.84);
      }
    }

    tctx.globalAlpha = 0.86;
    atlas.drawGlyph(tctx, '|', 'fjordPineTip', false, px, py + tierH * 0.8, gScale * 0.78);
  }

  drawNordicCabin(tctx, atlas, gScale) {
    const cx = this.cabinPos.x;
    const cy = this.cabinPos.y;
    const sx = 6.4 * gScale;
    const sy = 6.8 * gScale;

    // Snow-dusted pitched roof
    tctx.globalAlpha = 0.92;
    atlas.drawGlyph(tctx, '^', 'fjordSnowLit', false, cx, cy - sy * 1.4, gScale * 0.85);
    atlas.drawGlyph(tctx, '/', 'fjordSnowMid', false, cx - sx * 0.9, cy - sy * 0.7, gScale * 0.85);
    atlas.drawGlyph(tctx, '\\', 'fjordSnowMid', false, cx + sx * 0.9, cy - sy * 0.7, gScale * 0.85);

    // Timber walls & warm glowing window
    tctx.globalAlpha = 0.94;
    atlas.drawGlyph(tctx, '#', 'fjordRockLight', false, cx - sx * 0.85, cy + sy * 0.15, gScale * 0.82);
    atlas.drawGlyph(tctx, '#', 'fjordRockLight', false, cx + sx * 0.85, cy + sy * 0.15, gScale * 0.82);
    tctx.globalAlpha = 1;
    atlas.drawGlyph(tctx, '*', 'spaceGold', true, cx, cy + sy * 0.15, gScale * 0.92);
    tctx.globalAlpha = 0.82;
    atlas.drawGlyph(tctx, '+', 'starWarm', false, cx, cy + sy * 0.15, gScale * 0.72);
  }

  ensureTerrainCache(atlas, ecoActive) {
    const dpr = atlas.dpr || 1;
    const style = atlas.glyphStyle || 'classic';
    const w = this.width;
    const h = this.height;
    if (
      this._terrainCanvas &&
      this._terrainW === w &&
      this._terrainH === h &&
      this._terrainDpr === dpr &&
      this._terrainEco === ecoActive &&
      this._terrainGlyphStyle === style
    ) {
      return this._terrainCanvas;
    }

    const pxW = Math.max(1, Math.ceil(w * dpr));
    const pxH = Math.max(1, Math.ceil(h * dpr));
    let cache = this._terrainCanvas;
    if (!cache || cache.width !== pxW || cache.height !== pxH) {
      if (typeof OffscreenCanvas !== 'undefined') {
        cache = new OffscreenCanvas(pxW, pxH);
      } else {
        cache = document.createElement('canvas');
        cache.width = pxW;
        cache.height = pxH;
      }
    }

    const tctx = cache.getContext('2d');
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.clearRect(0, 0, w, h);

    const gScale = this.glyphScale;
    const colStep = ecoActive ? 2 : 1;
    const rowStep = this.stepY * (ecoActive ? 2 : 1);
    const shoreY = this.shoreY;

    // 1. Far Lofoten alpine mountain body
    const mountainGrad = tctx.createLinearGradient(0, h * 0.36, 0, shoreY);
    mountainGrad.addColorStop(0, 'rgba(13, 28, 46, 0.98)');
    mountainGrad.addColorStop(0.55, 'rgba(8, 17, 31, 0.98)');
    mountainGrad.addColorStop(1, 'rgba(4, 10, 20, 0.99)');
    this.drawMountainPolygon(tctx, this.farRidgeY, mountainGrad, shoreY + 2);

    // Chiaroscuro 3D-faceted glacier snow & basalt cliff ASCII shading (macro facet slope avoids vertical stripes)
    for (let col = 0; col < this.cols; col += colStep) {
      const px = col * this.stepX;
      if (px > w) continue;
      const nx = px / Math.max(1, w);
      const fy = this.farRidgeY[col];
      const ny = this.nearRidgeY[col];
      const prevFy = this.farRidgeY[Math.max(0, col - 1)];
      const localSlope = fy - prevFy;
      const macroSlope =
        this.farRidgeY[Math.min(this.cols - 1, col + 3)] - this.farRidgeY[Math.max(0, col - 3)];

      // Slopes angled toward the central aurora sky receive snow/ice rim light; outer slopes stay in shadow
      const litFace = nx < 0.5 ? macroSlope > -1.0 : macroSlope < 1.0;
      const isPeakZone = fy < h * 0.64;
      const crestChar = Math.abs(localSlope) < 1.3 ? '^' : localSlope < 0 ? '/' : '\\';

      tctx.globalAlpha = isPeakZone ? 0.88 : 0.64;
      const crestColor = isPeakZone ? (litFace ? 'fjordSnowLit' : 'auroraMint') : 'fjordSnowMid';
      atlas.drawGlyph(tctx, crestChar, crestColor, false, px, fy + 1.5, gScale * 0.96);

      const bottomBound = Math.min(shoreY - 4, ny + 4);
      for (let py = fy + this.stepY; py < bottomBound; py += rowStep) {
        const depthFromCrest = (py - fy) / Math.max(24, shoreY - fy);
        const valleyMist = smoothstep(0.55, 0.98, (py - fy) / Math.max(24, bottomBound - fy));
        const snowBand = isPeakZone && depthFromCrest < 0.54;

        let ch;
        let colorKey;
        let alpha;

        if (litFace && snowBand) {
          const hVal = (col * 13 + Math.round(py)) % 5;
          ch = hVal === 0 ? '#' : hVal === 1 ? '%' : hVal === 2 ? 'S' : localSlope < 0 ? '/' : '\\';
          colorKey = depthFromCrest < 0.20 ? 'fjordSnowLit' : depthFromCrest < 0.36 ? 'snowBlue' : 'fjordSnowMid';
          alpha = 0.74 * (1 - valleyMist * 0.68);
        } else if (!litFace && isPeakZone && depthFromCrest < 0.24) {
          // Soft ridge-cap snow dusting on leeward slopes so crest transitions stay sculpted
          ch = (col + Math.round(py / this.stepY)) % 2 === 0 ? ':' : localSlope < 0 ? '/' : '\\';
          colorKey = depthFromCrest < 0.11 ? 'fjordSnowMid' : 'fjordRockLight';
          alpha = 0.56 * (1 - depthFromCrest * 1.4);
        } else if (litFace) {
          ch = (col + Math.round(py / this.stepY)) % 2 === 0 ? ':' : '+';
          colorKey = 'fjordRockLight';
          alpha = 0.50 * (1 - valleyMist * 0.72);
        } else {
          const hVal = (col * 7 + Math.round(py / this.stepY)) % 4;
          ch = hVal === 0 ? ':' : hVal === 1 ? ';' : hVal === 2 ? '=' : '-';
          colorKey = depthFromCrest < 0.34 ? 'fjordRockLight' : 'fjordRockMid';
          alpha = 0.46 * (1 - valleyMist * 0.76);
        }

        if (alpha <= 0.05) continue;
        tctx.globalAlpha = alpha;
        atlas.drawGlyph(tctx, ch, colorKey, false, px, py, gScale * 0.88);
      }
    }

    // 2. Near obsidian-navy fjord headlands framing left & right shores
    this.drawMountainPolygon(tctx, this.nearRidgeY, 'rgba(3, 9, 18, 0.99)', shoreY + 3);
    for (let col = 0; col < this.cols; col += colStep) {
      const px = col * this.stepX;
      if (px > w) continue;
      const ny = this.nearRidgeY[col];
      if (ny >= shoreY - 1) continue;
      const prevNy = this.nearRidgeY[Math.max(0, col - 1)];
      const slope = ny - prevNy;
      const ridgeChar = Math.abs(slope) < 1.3 ? '_' : slope < 0 ? '/' : '\\';
      tctx.globalAlpha = 0.72;
      atlas.drawGlyph(tctx, ridgeChar, 'fjordPineTip', false, px, ny + 1, gScale * 0.88);
    }

    // 3. Multi-tier boreal spruce silhouettes & warm Nordic cabin
    for (let i = 0; i < this.pines.length; i++) {
      this.drawPineSilhouette(tctx, atlas, this.pines[i], gScale);
    }
    this.drawNordicCabin(tctx, atlas, gScale);

    // 4. Glacial fjord water base & static inverted peak silhouette reflection
    const waterGrad = tctx.createLinearGradient(0, shoreY, 0, h);
    waterGrad.addColorStop(0, 'rgba(5, 16, 31, 0.97)');
    waterGrad.addColorStop(0.55, 'rgba(3, 10, 22, 0.98)');
    waterGrad.addColorStop(1, 'rgba(2, 6, 15, 0.99)');
    tctx.globalAlpha = 1;
    tctx.fillStyle = waterGrad;
    tctx.fillRect(0, shoreY, w, h - shoreY + 4);

    // Inverted dark peak silhouette reflection inside the fjord mirror
    tctx.globalAlpha = 0.56;
    tctx.fillStyle = '#020710';
    tctx.beginPath();
    tctx.moveTo(0, shoreY);
    for (let c = 0; c < this.cols; c++) {
      const px = Math.min(w, c * this.stepX);
      const peakHeight = Math.max(0, shoreY - this.farRidgeY[c]);
      const reflY = Math.min(h, shoreY + peakHeight * 0.56);
      tctx.lineTo(px, reflY);
    }
    tctx.lineTo(w, shoreY);
    tctx.closePath();
    tctx.fill();

    // Crisp icy shoreline seam separating peaks from fjord water
    for (let col = 0; col < this.cols; col += colStep) {
      const px = col * this.stepX;
      if (px > w) continue;
      const nx = px / Math.max(1, w);
      const ch = col % 4 === 0 ? '~' : col % 2 === 0 ? '_' : '-';
      const isCenter = nx > 0.34 && nx < 0.66;
      tctx.globalAlpha = isCenter ? 0.52 : 0.36;
      atlas.drawGlyph(tctx, ch, isCenter ? 'iceCyan' : 'snowBlue', false, px, shoreY + 1, gScale * 0.85);
    }

    tctx.globalAlpha = 1;
    this._terrainCanvas = cache;
    this._terrainW = w;
    this._terrainH = h;
    this._terrainDpr = dpr;
    this._terrainEco = ecoActive;
    this._terrainGlyphStyle = style;
    return cache;
  }

  renderFjordReflection(ctx, atlas, time, surgeActive, ecoActive) {
    const w = this.width;
    const h = this.height;
    const cols = this.cols;
    const skyRows = this.skyRows;
    const stepX = this.stepX;
    const stepY = this.stepY;
    const shoreY = this.shoreY;
    const frameTag = this._frameTag;
    const scale = ecoActive ? this.glyphScale * 1.38 : this.glyphScale * 0.92;
    const colStep = ecoActive ? 2 : 1;
    const rowStep = ecoActive ? 2 : 1;
    const dockCenterX = w * 0.5;
    const dockTopY = h - 115;

    let lastAlpha = -1;
    const startRow = Math.ceil((shoreY + stepY * 0.8) / stepY);

    for (let row = startRow; row < this.rows; row += rowStep) {
      const wy = row * stepY;
      if (wy > h - 4) break;

      const depthT = clamp((wy - shoreY) / Math.max(24, h - shoreY), 0, 1);
      // Map the bright upper aurora sky [0.46h .. 0.08h] directly into the fjord mirror [shoreY .. h]
      const skyY = lerp(h * 0.44, h * 0.08, depthT);
      let skyRow = Math.round(skyY / stepY);
      if (ecoActive) skyRow &= ~1;
      if (skyRow < 0 || skyRow >= skyRows) continue;

      const depthFade = (1 - depthT * 0.48) * smoothstep(0.0, 0.07, depthT);

      for (let col = 0; col < cols; col += colStep) {
        const wx = col * stepX;
        if (wx > w) continue;

        const rippleOffset = Math.sin(wy * 0.24 - time * 2.2 + col * 0.14) * (1.2 + depthT * 2.4);
        let srcCol = Math.round(col + rippleOffset);
        if (ecoActive) srcCol &= ~1;
        if (srcCol < 0 || srcCol >= cols) continue;

        const srcIdx = skyRow * cols + srcCol;
        const hasSky = this._cellTag[srcIdx] === frameTag;
        const rawInt = hasSky ? this._intensityBuf[srcIdx] : 0;

        // Avoid obscuring inverted peak shadow near dark outer flanks while keeping open fjord bay luminous
        const nx = wx / Math.max(1, w);
        const farPeakH = shoreY - (this.farRidgeY[srcCol] ?? shoreY);
        const inPeakShadow = wy < shoreY + farPeakH * 0.42;
        const shadowAtten = inPeakShadow ? (nx < 0.28 || nx > 0.72 ? 0.36 : 0.68) : 1.0;

        // Softly attenuate behind bottom river stones dock
        const dockAtten = Math.abs(wx - dockCenterX) < 255 && wy > dockTopY ? 0.44 : 1.0;

        let alpha;
        let colorKey;
        if (rawInt > 0.14) {
          const skyInt = 1 - Math.exp(-rawInt * 0.98);
          alpha = clamp(skyInt * depthFade * shadowAtten * dockAtten * 0.86, 0.07, 0.82);
          const hNorm = clamp(this._altSumBuf[srcIdx] / rawInt, 0, 1);
          if (hNorm < 0.18) {
            colorKey = skyInt > 0.65 ? 'auroraLime' : 'auroraMint';
          } else if (hNorm < 0.38) {
            colorKey = 'auroraEmerald';
          } else if (hNorm < 0.58) {
            colorKey = skyInt > 0.45 ? 'auroraCyan' : 'auroraTeal';
          } else if (hNorm < 0.78) {
            colorKey = 'auroraViolet';
          } else {
            colorKey = surgeActive > 0.2 ? 'auroraCrimson' : 'auroraMagenta';
          }
        } else if ((col + row) % 3 === 0) {
          // Subtle ambient icy water shimmer across dark fjord surface
          alpha = clamp(0.14 * depthFade * shadowAtten * dockAtten, 0.03, 0.14);
          colorKey = 'fjordRockLight';
        } else {
          continue;
        }

        if (alpha <= 0.04) continue;

        const waveShift = Math.floor(time * 3.5 + depthT * 5);
        const ch = WATER_CHARS[(col + row * 3 + waveShift) % WATER_CHARS.length];

        if (Math.abs(alpha - lastAlpha) > 0.04) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }
        atlas.drawGlyph(ctx, ch, colorKey, false, wx, wy, scale);
      }
    }

    // Animated warm golden water reflection column directly below the Nordic cabin
    const cabinX = this.cabinPos.x;
    for (let k = 0; k < 5; k++) {
      const ry = shoreY + 8 + k * (stepY * 1.15);
      if (ry >= h - 6) break;
      const sway = Math.sin(time * 3.1 + k * 1.4) * (2.5 + k * 0.9);
      const alpha = (0.62 - k * 0.10) * (0.78 + 0.22 * Math.sin(time * 4.5 + k));
      ctx.globalAlpha = alpha;
      atlas.drawGlyph(
        ctx,
        k < 2 ? '~' : k < 4 ? '-' : '·',
        k < 2 ? 'starWarm' : 'spaceGold',
        false,
        cabinX + sway,
        ry,
        scale * 0.9
      );
    }
  }

  render(ctx, atlas, time, _solarPhase, ecoActive = false) {
    const w = this.width;
    const h = this.height;
    const surgeActive = this.surgeTimer > 0 ? Math.min(1, this.surgeTimer / 2.5) : 0;

    // 1. Faint polar Milky Way dust across the high arctic night sky
    let lastStarAlpha = -1;
    for (let i = 0; i < this.milkyDust.length; i++) {
      const d = this.milkyDust[i];
      const cIdx = clamp(Math.round(d.x / this.stepX), 0, this.farRidgeY.length - 1);
      if (d.y >= this.farRidgeY[cIdx] - 8) continue;
      const alpha = d.alpha * (0.8 + 0.2 * Math.sin(time * 0.7 + d.phase));
      if (Math.abs(alpha - lastStarAlpha) > 0.03) {
        ctx.globalAlpha = alpha;
        lastStarAlpha = alpha;
      }
      atlas.drawGlyph(ctx, d.char, 'starBlue', false, d.x, d.y, 0.72);
    }

    // 2. Twinkling arctic starfield clipped cleanly above mountain ridges
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      const cIdx = clamp(Math.round(st.x / this.stepX), 0, this.farRidgeY.length - 1);
      if (st.y >= this.farRidgeY[cIdx] - 8) continue;
      const twinkle = 0.52 + 0.48 * Math.sin(time * st.speed + st.phase);
      const alpha = st.baseAlpha * twinkle;
      if (alpha <= 0.03) continue;
      if (Math.abs(alpha - lastStarAlpha) > 0.03) {
        ctx.globalAlpha = alpha;
        lastStarAlpha = alpha;
      }
      atlas.drawGlyph(ctx, st.char, st.colorKey, !ecoActive && st.glow, st.x, st.y, st.scale);
    }

    // 3. Multi-segment polar shooting stars
    for (let i = 0; i < this.shootingStars.length; i++) {
      const s = this.shootingStars[i];
      if (!s.active) continue;
      const fade = Math.sin((s.age / s.life) * Math.PI);
      if (fade <= 0.02) continue;

      for (let seg = 0; seg < METEOR_CHARS.length; seg++) {
        const mx = s.x - s.vx * (seg * 0.015);
        const my = s.y - s.vy * (seg * 0.015);
        if (mx < 0 || mx > w || my < 0) continue;
        const cIdx = clamp(Math.round(mx / this.stepX), 0, this.farRidgeY.length - 1);
        if (my >= this.farRidgeY[cIdx] - 6) continue;
        ctx.globalAlpha = fade * (0.9 - seg * 0.17);
        atlas.drawGlyph(
          ctx,
          METEOR_CHARS[seg],
          METEOR_COLORS[seg],
          !ecoActive && seg === 0,
          mx,
          my,
          0.98 - seg * 0.07
        );
      }
    }

    // 4. Soft volumetric screen-blended back-glow + 3D-perspective ASCII aurora curtains
    this.renderSoftSkyGlow(ctx, time, surgeActive, ecoActive);
    this.accumulateAuroraCurtains(time, surgeActive, ecoActive);
    this.flushAuroraGrid(ctx, atlas, time, surgeActive, ecoActive);

    // 5. Cached faceted Lofoten alpine peaks, boreal spruce forest, cabin & fjord mirror base
    const terrainCache = this.ensureTerrainCache(atlas, ecoActive);
    ctx.globalAlpha = 1;
    ctx.drawImage(terrainCache, 0, 0, w, h);

    // 6. Live rippled aurora & cabin water reflection below the glacial shoreline
    this.renderFjordReflection(ctx, atlas, time, surgeActive, ecoActive);

    // 7. Rising helical geomagnetic ion motes from click, Flare (F), & Pomodoro storm
    const motes = this.motePool.items;
    for (let i = 0; i < MOTE_POOL_SIZE; i++) {
      const m = motes[i];
      if (!m.active) continue;
      const lifeT = m.age / m.life;
      const alpha = Math.sin(lifeT * Math.PI) * 0.90;
      if (alpha <= 0.03) continue;
      ctx.globalAlpha = alpha;
      atlas.drawGlyph(ctx, m.char, m.colorKey, !ecoActive, m.x, m.y, 0.90 + (1 - lifeT) * 0.22);
    }

    ctx.globalAlpha = 1;
  }
}
