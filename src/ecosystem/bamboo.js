import { CELL_H, CELL_W } from '../core/constants.js';
import { clamp, dampFactor, lerp, randRange } from '../core/math.js';
import { ObjectPool } from '../core/object-pool.js';

const RAIN_COUNT = 165;
const LEAF_POOL_SIZE = 72;
const PUDDLE_POOL_SIZE = 44;
const FIREFLY_COUNT = 26;

const LEAF_CHARS = ['/', '\\', '~', "'", ',', '^'];
const MIST_CHARS = ['~', '·', '.', ':'];
const POW_LUT_SIZE = 256;
const POW_165_LUT = new Float32Array(POW_LUT_SIZE + 1);
for (let i = 0; i <= POW_LUT_SIZE; i++) {
  POW_165_LUT[i] = Math.pow(i / POW_LUT_SIZE, 1.65);
}

function createOffscreen(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}

let LANTERN_HALO_SPRITE = null;
function getLanternHaloSprite() {
  if (!LANTERN_HALO_SPRITE) {
    const c = createOffscreen(128, 128);
    const gctx = c.getContext('2d');
    const g = gctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(253, 230, 138, 0.26)');
    g.addColorStop(0.42, 'rgba(251, 191, 36, 0.11)');
    g.addColorStop(1, 'rgba(251, 191, 36, 0)');
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, 128, 128);
    LANTERN_HALO_SPRITE = c;
  }
  return LANTERN_HALO_SPRITE;
}

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export class BambooLayer {
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);

    this.stepX = CELL_W;
    this.stepY = CELL_H;
    this.glyphScale = 1;
    this.groundY = this.height * 0.84;

    this.stalks = [];
    this.stalksByDepth = [[], [], []];
    this.raindrops = [];
    this.raindropsByLayer = [[], [], []];
    this.fireflies = [];
    this.mistWisps = [];
    this.stones = [];
    this.lantern = { x: this.width * 0.145, y: this.groundY - 8 };

    this._bgCanvas = null;
    this._bgW = 0;
    this._bgH = 0;
    this._bgBloom = null;
    this._atlasIdxRef = null;
    this._bChars = null;
    this._bCols = null;

    this.pointerNormX = 0;
    this.targetPointerNormX = 0;

    this.gustStrength = 0;
    this.gustOriginX = this.width * 0.5;
    this.gustAge = 99;
    this.bloomTimer = 0;
    this.bloomSpawnAccum = 0;

    this.leafPool = new ObjectPool(LEAF_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 4.5,
      phase: 0,
      spin: 2.2,
      char: '/',
      colorKey: 'bambooLeaf',
      scale: 0.9
    }));

    this.puddlePool = new ObjectPool(PUDDLE_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      age: 0,
      duration: 0.9,
      maxRadius: 28,
      colorKey: 'bambooRain'
    }));

    this.buildGrove();
  }

  getStalkCount() {
    return this.stalks.length;
  }

  getRaindropCount() {
    return this.raindrops.length;
  }

  isMonsoonBloomActive() {
    return this.bloomTimer > 0;
  }

  setPointer(x, _y, active) {
    if (!active) {
      this.targetPointerNormX = 0;
      return;
    }
    this.targetPointerNormX = clamp((x / Math.max(1, this.width) - 0.5) * 2, -1, 1);
  }

  disposeCaches() {
    if (this._bgCanvas) {
      this._bgCanvas.width = 0;
      this._bgCanvas.height = 0;
      this._bgCanvas = null;
      this._bgW = 0;
    }
  }

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this._bgW = 0;
    this.buildGrove();
  }

  buildGrove() {
    const w = this.width;
    const h = this.height;
    const areaRatio = (w * h) / (1280 * 800);
    const cellScale = clamp(Math.sqrt(Math.max(0.45, areaRatio)), 0.85, 1.45);
    this.stepX = CELL_W * cellScale * 0.92;
    this.stepY = CELL_H * cellScale * 0.88;
    this.glyphScale = 0.9 * Math.pow(cellScale, 0.55);
    this.groundY = h * 0.86;
    this.lantern = {
      x: clamp(w * 0.145, 76, Math.max(96, w * 0.22)),
      y: h * 0.87
    };

    // Build 3 parallax depth planes (0 = far misty canopy, 1 = mid grove, 2 = foreground framing culms)
    this.stalks = [];
    this.stalksByDepth = [[], [], []];
    const specs = [
      { depth: 0, count: clamp(Math.round(w / 82), 11, 18), widthCols: 1, nodeSpacing: 46, sway: 8, parallax: 6 },
      { depth: 1, count: clamp(Math.round(w / 98), 9, 15), widthCols: 2, nodeSpacing: 60, sway: 14, parallax: 14 },
      { depth: 2, count: clamp(Math.round(w / 140), 6, 10), widthCols: 3, nodeSpacing: 76, sway: 22, parallax: 24 }
    ];

    let seed = 17;
    for (let s = 0; s < specs.length; s++) {
      const sp = specs[s];
      for (let i = 0; i < sp.count; i++) {
        seed++;
        let nx = (i + 0.25 + hash01(seed) * 0.55) / sp.count;
        if (sp.depth === 2) {
          const onLeft = i < Math.ceil(sp.count / 2);
          if (onLeft) {
            nx = 0.02 + (i / Math.max(1, Math.ceil(sp.count / 2))) * 0.24 + hash01(seed + 3) * 0.035;
          } else {
            const ri = i - Math.ceil(sp.count / 2);
            const rCount = Math.max(1, sp.count - Math.ceil(sp.count / 2));
            nx = 0.72 + (ri / rCount) * 0.25 + hash01(seed + 5) * 0.035;
          }
        } else if (sp.depth === 1 && nx > 0.36 && nx < 0.64) {
          nx = nx < 0.5 ? nx - 0.14 : nx + 0.14;
        }

        const baseX = clamp(nx * w, 12, w - 12);
        const lean = (hash01(seed + 11) - 0.5) * (sp.depth === 2 ? 32 : 22);
        const phase = hash01(seed + 19) * Math.PI * 2;
        const speed = 0.65 + hash01(seed + 23) * 0.55;
        const baseY =
          sp.depth === 2
            ? h + 18
            : sp.depth === 1
              ? h * 0.95 + hash01(seed + 29) * 28
              : this.groundY + hash01(seed + 29) * 32;
        const nodeOffset = hash01(seed + 31) * sp.nodeSpacing;

        // Pre-compute lush leaf cluster placements + static frond Y jitter
        const leafClusters = [];
        const clusterCount = sp.depth === 0 ? 4 : sp.depth === 1 ? 5 : 6;
        const invBaseY = 1 / Math.max(1, baseY);
        for (let c = 0; c < clusterCount; c++) {
          const frac = 0.04 + (c / clusterCount) * 0.62 + hash01(seed * 7 + c * 13) * 0.06;
          const dir = (c + i) % 2 === 0 ? 1 : -1;
          const frondLen = sp.depth === 0 ? 4 : sp.depth === 1 ? 5 : 6;
          const clPhase = hash01(seed * 11 + c * 19) * Math.PI * 2;
          const cy = frac * h;
          const tPow = Math.pow(clamp((baseY - cy) * invBaseY, 0, 1), 1.65);
          const frondSinY = new Float32Array(frondLen + 1);
          for (let k = 1; k <= frondLen; k++) {
            frondSinY[k] = Math.sin(k * 0.7 + clPhase) * 2.2;
          }
          leafClusters.push({
            yFrac: frac,
            cy,
            tPow,
            dir,
            frondLen,
            phase: clPhase,
            frondSinY
          });
        }

        const stalkObj = {
          depth: sp.depth,
          baseX,
          baseY,
          invBaseY,
          lean,
          widthCols: sp.widthCols,
          nodeSpacing: sp.nodeSpacing * (0.88 + hash01(seed + 37) * 0.24),
          nodeOffset,
          swayAmp: sp.sway * (0.8 + hash01(seed + 41) * 0.4),
          parallax: sp.parallax,
          phase,
          speed,
          leafClusters
        };
        this.stalks.push(stalkObj);
        this.stalksByDepth[sp.depth].push(stalkObj);
      }
    }

    // Stepping stones along the misty bottom path
    this.stones = [];
    const stoneCount = clamp(Math.round(w / 180), 5, 9);
    for (let i = 0; i < stoneCount; i++) {
      this.stones.push({
        x: ((i + 0.5) / stoneCount) * w + (hash01(i * 19 + 5) - 0.5) * 48,
        y: this.groundY + 12 + hash01(i * 23 + 7) * Math.max(24, h - this.groundY - 26),
        rx: 18 + hash01(i * 31 + 3) * 20
      });
    }

    // Volumetric mist wisps (with precomputed static wave offsets)
    this.mistWisps = [];
    const wispCount = 16;
    for (let i = 0; i < wispCount; i++) {
      const len = 4 + Math.floor(hash01(i * 37 + 4) * 5);
      const mPhase = hash01(i * 41 + 5) * Math.PI * 2;
      const yOffsets = new Float32Array(len);
      for (let k = 0; k < len; k++) {
        yOffsets[k] = Math.sin(k * 0.8 + mPhase) * 3;
      }
      this.mistWisps.push({
        x: hash01(i * 13 + 1) * w,
        y: h * (0.58 + hash01(i * 17 + 2) * 0.36),
        vx: 10 + hash01(i * 29 + 3) * 18,
        len,
        phase: mPhase,
        alpha: 0.12 + hash01(i * 43 + 6) * 0.14,
        yOffsets
      });
    }

    // Raindrops grouped across 3 depth layers
    this.raindrops = new Array(RAIN_COUNT);
    this.raindropsByLayer = [[], [], []];
    for (let i = 0; i < RAIN_COUNT; i++) {
      const layer = i % 3;
      const drop = {
        x: Math.random() * w,
        y: Math.random() * h,
        speed: layer === 2 ? randRange(480, 660) : layer === 1 ? randRange(330, 460) : randRange(210, 310),
        vx: layer === 2 ? -86 : layer === 1 ? -60 : -38,
        layer,
        char: layer === 2 ? '/' : layer === 1 ? '|' : "'",
        alpha: layer === 2 ? 0.62 : layer === 1 ? 0.40 : 0.22
      };
      this.raindrops[i] = drop;
      this.raindropsByLayer[layer].push(drop);
    }

    // Misty grove fireflies
    this.fireflies = new Array(FIREFLY_COUNT);
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      this.fireflies[i] = {
        x: Math.random() * w,
        y: randRange(h * 0.18, h * 0.88),
        vx: randRange(-12, 12),
        vy: randRange(-10, 10),
        phase: randRange(0, Math.PI * 2),
        pulseSpeed: randRange(1.2, 2.6),
        warm: i % 3 === 0
      };
    }
  }

  spawnLeaf(x, y, burstVx = 0, burstVy = 0, golden = false) {
    const leaf = this.leafPool.acquire(true);
    if (!leaf) return;
    leaf.active = true;
    leaf.x = x;
    leaf.y = y;
    leaf.vx = burstVx + randRange(-54, -18);
    leaf.vy = burstVy + randRange(24, 62);
    leaf.age = 0;
    leaf.life = randRange(3.2, 6.2);
    leaf.phase = randRange(0, Math.PI * 2);
    leaf.spin = randRange(1.8, 4.2);
    leaf.char = LEAF_CHARS[Math.floor(Math.random() * LEAF_CHARS.length)];
    leaf.colorKey = golden ? 'bambooLanternWarm' : Math.random() < 0.45 ? 'bambooBright' : 'bambooLeaf';
    leaf.scale = randRange(0.76, 1.04);
  }

  spawnPuddle(x, y, maxRadius = 26) {
    const p = this.puddlePool.acquire(true);
    if (!p) return;
    p.active = true;
    p.x = x;
    p.y = y;
    p.age = 0;
    p.duration = randRange(0.75, 1.25);
    p.maxRadius = maxRadius;
    p.colorKey = Math.random() < 0.35 ? 'bambooMist' : 'bambooRain';
  }

  triggerGust(x, y) {
    this.gustOriginX = x;
    this.gustAge = 0;
    this.gustStrength = Math.min(1.5, this.gustStrength + 0.95);
    for (let i = 0; i < 12; i++) {
      this.spawnLeaf(
        x + randRange(-75, 75),
        clamp(y + randRange(-60, 40), 16, this.groundY - 12),
        randRange(-110, -25),
        randRange(-24, 30),
        i % 4 === 0
      );
    }
    this.spawnPuddle(x, clamp(Math.max(y, this.groundY + 6), this.groundY + 4, this.height - 14), 42);
  }

  triggerMonsoonGust() {
    this.gustOriginX = this.width * 0.5;
    this.gustAge = 0;
    this.gustStrength = 1.65;
    for (let i = 0; i < 24; i++) {
      this.spawnLeaf(
        randRange(this.width * 0.08, this.width * 0.95),
        randRange(16, this.height * 0.55),
        randRange(-125, -40),
        randRange(-12, 34),
        i % 3 === 0
      );
    }
  }

  triggerMonsoonBloom(durationSec = 25) {
    this.bloomTimer = Math.max(this.bloomTimer, durationSec);
    this.triggerMonsoonGust();
  }

  update(dt, time) {
    const w = this.width;
    const h = this.height;
    this.pointerNormX = lerp(this.pointerNormX, this.targetPointerNormX, 1 - dampFactor(0.90, dt));

    this.gustAge += dt;
    this.gustStrength = Math.max(0, this.gustStrength - dt * 0.58);

    if (this.bloomTimer > 0) {
      this.bloomTimer = Math.max(0, this.bloomTimer - dt);
      this.bloomSpawnAccum += dt;
      if (this.bloomSpawnAccum >= 0.22) {
        this.bloomSpawnAccum = 0;
        this.spawnLeaf(
          randRange(w * 0.1, w * 1.05),
          randRange(-10, h * 0.35),
          randRange(-85, -30),
          randRange(18, 44),
          Math.random() < 0.42
        );
      }
    } else if (Math.random() < dt * 1.2) {
      this.spawnLeaf(randRange(w * 0.05, w * 1.02), -8, randRange(-40, -10), randRange(20, 42), false);
    }

    // Update rain
    const windBoost = 1 + this.gustStrength * 0.85 + (this.bloomTimer > 0 ? 0.3 : 0);
    for (let i = 0; i < this.raindrops.length; i++) {
      const r = this.raindrops[i];
      r.x += r.vx * windBoost * dt;
      r.y += r.speed * (0.94 + this.gustStrength * 0.18) * dt;
      if (r.y > this.groundY + (r.layer === 2 ? 42 : 16)) {
        if (r.layer >= 1 && Math.random() < 0.26) {
          this.spawnPuddle(r.x, clamp(r.y, this.groundY + 2, h - 10), r.layer === 2 ? 32 : 20);
        }
        r.y = randRange(-40, -6);
        r.x = randRange(0, w + 140);
      }
      if (r.x < -20) r.x += w + 120;
    }

    // Update drifting mist wisps
    for (let i = 0; i < this.mistWisps.length; i++) {
      const m = this.mistWisps[i];
      m.x += m.vx * (1 + this.gustStrength * 0.6) * dt;
      if (m.x > w + 80) {
        m.x = -80;
        m.y = h * randRange(0.56, 0.92);
      }
    }

    // Update falling leaves
    const leaves = this.leafPool.items;
    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      if (!lf.active) continue;
      lf.age += dt;
      if (lf.age >= lf.life || lf.y > h + 20 || lf.x < -30) {
        lf.active = false;
        continue;
      }
      const flutter = Math.sin(time * lf.spin + lf.phase);
      lf.x += (lf.vx - this.gustStrength * 52 + flutter * 24) * dt;
      lf.y += (lf.vy + Math.cos(time * lf.spin * 0.7 + lf.phase) * 14) * dt;
    }

    // Update ground rain puddles
    const puddles = this.puddlePool.items;
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.duration) {
        p.active = false;
      }
    }

    // Update forest fireflies
    const damp = dampFactor(0.975, dt);
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      f.vx = (f.vx + randRange(-26, 26) * dt) * damp;
      f.vy = (f.vy + randRange(-22, 22) * dt) * damp;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 16) {
        f.x = 16;
        f.vx = Math.abs(f.vx);
      } else if (f.x > w - 16) {
        f.x = w - 16;
        f.vx = -Math.abs(f.vx);
      }
      if (f.y < h * 0.12) {
        f.y = h * 0.12;
        f.vy = Math.abs(f.vy);
      } else if (f.y > this.groundY + 12) {
        f.y = this.groundY + 12;
        f.vy = -Math.abs(f.vy);
      }
    }
  }

  ensureBackdropCache(bloomActive) {
    const w = this.width;
    const h = this.height;
    if (this._bgCanvas && this._bgW === w && this._bgH === h && this._bgBloom === bloomActive) {
      return this._bgCanvas;
    }
    const scale = 0.25;
    const pxW = Math.max(1, Math.ceil(w * scale));
    const pxH = Math.max(1, Math.ceil(h * scale));
    if (!this._bgCanvas || this._bgCanvas.width !== pxW || this._bgCanvas.height !== pxH) {
      this._bgCanvas = createOffscreen(pxW, pxH);
    }
    const bctx = this._bgCanvas.getContext('2d');
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, pxW, pxH);
    bctx.setTransform(scale, 0, 0, scale, 0, 0);

    const canopyGrad = bctx.createLinearGradient(0, 0, 0, h);
    canopyGrad.addColorStop(0.0, 'rgba(4, 20, 14, 0.32)');
    canopyGrad.addColorStop(0.55, 'rgba(8, 32, 23, 0.16)');
    canopyGrad.addColorStop(0.84, 'rgba(14, 50, 38, 0.38)');
    canopyGrad.addColorStop(1.0, 'rgba(4, 14, 11, 0.78)');
    bctx.fillStyle = canopyGrad;
    bctx.fillRect(0, 0, w, h);

    const beamGrad = bctx.createLinearGradient(w * 0.28, 0, w * 0.62, h * 0.88);
    beamGrad.addColorStop(0.0, 'rgba(153, 246, 228, 0.08)');
    beamGrad.addColorStop(0.45, 'rgba(110, 231, 183, 0.04)');
    beamGrad.addColorStop(1.0, 'rgba(4, 15, 12, 0)');
    bctx.fillStyle = beamGrad;
    bctx.fillRect(0, 0, w, h);

    const mistGrad = bctx.createRadialGradient(
      w * 0.5,
      this.groundY + 40,
      20,
      w * 0.5,
      this.groundY + 10,
      Math.max(w * 0.58, h * 0.62)
    );
    mistGrad.addColorStop(0, bloomActive ? 'rgba(110, 231, 183, 0.18)' : 'rgba(153, 246, 228, 0.11)');
    mistGrad.addColorStop(0.45, 'rgba(27, 102, 75, 0.05)');
    mistGrad.addColorStop(1, 'rgba(4, 15, 12, 0)');
    bctx.fillStyle = mistGrad;
    bctx.fillRect(0, 0, w, h);

    this._bgW = w;
    this._bgH = h;
    this._bgBloom = bloomActive;
    return this._bgCanvas;
  }

  ensureAtlasIndices(atlas) {
    if (this._atlasIdxRef === atlas) return;
    this._atlasIdxRef = atlas;
    const ci = atlas.charIndex;
    const co = atlas.colorIndex;
    this._bChars = {
      eq: ci['='],
      pipe: ci['|'],
      dash: ci['-'],
      colon: ci[':'],
      hash: ci['#'],
      slash: ci['/'],
      bslash: ci['\\'],
      apos: ci["'"],
      tilde: ci['~'],
      caret: ci['^']
    };
    this._bCols = {
      deep: co.bambooDeep,
      shadow: co.bambooShadow,
      mid: co.bambooMid,
      leaf: co.bambooLeaf,
      bright: co.bambooBright,
      node: co.bambooNode
    };
  }

  renderLantern(ctx, atlas, time, bloomActive) {
    const lx = this.lantern.x - this.pointerNormX * 16;
    const ly = this.lantern.y;
    const flicker = 0.86 + 0.14 * Math.sin(time * 3.7) * Math.cos(time * 2.1);
    const haloRadius = (bloomActive ? 148 : 112) * flicker;

    // Pre-baked golden glow halo (0 gradients / 0 string allocs per frame)
    ctx.globalAlpha = (bloomActive ? 1.12 : 0.84) * flicker;
    ctx.drawImage(getLanternHaloSprite(), lx - haloRadius, ly - 32 - haloRadius, haloRadius * 2, haloRadius * 2);

    const sx = this.stepX * 0.96;
    const sy = this.stepY * 0.94;
    const gs = this.glyphScale * 1.04;

    // Stone pagoda roof (kasa)
    ctx.globalAlpha = 0.84;
    atlas.drawGlyph(ctx, '^', 'bambooStone', false, lx, ly - sy * 4.7, gs);
    atlas.drawGlyph(ctx, '/', 'bambooStone', false, lx - sx, ly - sy * 3.9, gs);
    atlas.drawGlyph(ctx, '=', 'bambooMid', false, lx, ly - sy * 3.9, gs);
    atlas.drawGlyph(ctx, '\\', 'bambooStone', false, lx + sx, ly - sy * 3.9, gs);
    atlas.drawGlyph(ctx, '/', 'bambooStone', false, lx - sx * 1.8, ly - sy * 3.2, gs);
    atlas.drawGlyph(ctx, '=', 'bambooStone', false, lx - sx * 0.9, ly - sy * 3.2, gs);
    atlas.drawGlyph(ctx, '=', 'bambooStone', false, lx, ly - sy * 3.2, gs);
    atlas.drawGlyph(ctx, '=', 'bambooStone', false, lx + sx * 0.9, ly - sy * 3.2, gs);
    atlas.drawGlyph(ctx, '\\', 'bambooStone', false, lx + sx * 1.8, ly - sy * 3.2, gs);

    // Firebox (hibukuro) with warm glowing flame
    atlas.drawGlyph(ctx, '|', 'bambooStone', false, lx - sx, ly - sy * 2.3, gs);
    atlas.drawGlyph(ctx, '|', 'bambooStone', false, lx + sx, ly - sy * 2.3, gs);
    ctx.globalAlpha = 0.94 * flicker;
    atlas.drawGlyph(ctx, bloomActive ? '@' : '*', 'bambooLanternWarm', true, lx, ly - sy * 2.3, gs * 1.05);
    ctx.globalAlpha = 0.65 * flicker;
    atlas.drawGlyph(ctx, '+', 'bambooLantern', true, lx, ly - sy * 2.3, gs * 1.25);

    // Pedestal & base
    ctx.globalAlpha = 0.78;
    atlas.drawGlyph(ctx, '=', 'bambooStone', false, lx - sx, ly - sy * 1.4, gs);
    atlas.drawGlyph(ctx, '#', 'bambooStone', false, lx, ly - sy * 1.4, gs);
    atlas.drawGlyph(ctx, '=', 'bambooStone', false, lx + sx, ly - sy * 1.4, gs);
    atlas.drawGlyph(ctx, '|', 'bambooStone', false, lx, ly - sy * 0.5, gs);
    atlas.drawGlyph(ctx, '_', 'bambooStone', false, lx - sx, ly + sy * 0.3, gs);
    atlas.drawGlyph(ctx, '=', 'bambooStone', false, lx, ly + sy * 0.3, gs);
    atlas.drawGlyph(ctx, '_', 'bambooStone', false, lx + sx, ly + sy * 0.3, gs);
  }

  renderStalk(ctx, atlas, stalk, time, ecoActive, bloomActive, useFast) {
    const sy = this.stepY * (ecoActive ? 1.45 : 1.0);
    const sx = this.stepX * 0.78;
    const gs = this.glyphScale * (stalk.depth === 2 ? 1.02 : stalk.depth === 1 ? 0.88 : 0.74);

    // Wind wave + local gust influence
    let gustWave = 0;
    if (this.gustStrength > 0.01) {
      const gd = (Math.abs(stalk.baseX - this.gustOriginX) - this.gustAge * 260) / 220;
      if (gd > -3 && gd < 3) gustWave = this.gustStrength * Math.exp(-(gd * gd));
    }
    const totalBend =
      stalk.lean +
      Math.sin(time * stalk.speed + stalk.phase) * stalk.swayAmp +
      Math.sin(time * 2.1 + stalk.baseX * 0.012) * (stalk.swayAmp * 0.32) -
      (gustWave + (bloomActive ? 0.28 : 0)) * stalk.swayAmp * 1.45;

    const baseX = stalk.baseX - this.pointerNormX * stalk.parallax;
    const baseY = stalk.baseY;
    const invBaseY = stalk.invBaseY;
    const mistStartY = this.groundY - 40;
    const halfW = this.width * 0.5;
    const centerZoneW = this.width * 0.22;
    const nodeSpacing = stalk.nodeSpacing;
    const nodeOffset = stalk.nodeOffset;
    const nodeThresh = sy * 0.92;
    const baseAlpha = stalk.depth === 2 ? 0.86 : stalk.depth === 1 ? 0.62 : 0.36;

    const coreColor = stalk.depth === 2 ? 'bambooLeaf' : stalk.depth === 1 ? 'bambooMid' : 'bambooShadow';
    const edgeColor = stalk.depth === 2 ? 'bambooMid' : stalk.depth === 1 ? 'bambooShadow' : 'bambooDeep';
    const nodeColor = stalk.depth === 2 ? 'bambooNode' : stalk.depth === 1 ? 'bambooBright' : 'bambooMid';

    let bc, bcol, coreIdx, edgeIdx, nodeIdx;
    if (useFast) {
      bc = this._bChars;
      bcol = this._bCols;
      coreIdx = stalk.depth === 2 ? bcol.leaf : stalk.depth === 1 ? bcol.mid : bcol.shadow;
      edgeIdx = stalk.depth === 2 ? bcol.mid : stalk.depth === 1 ? bcol.shadow : bcol.deep;
      nodeIdx = stalk.depth === 2 ? bcol.node : stalk.depth === 1 ? bcol.bright : bcol.mid;
    }

    // Column-batched culm rendering (eliminates 2-3x globalAlpha thrash per vertical segment)
    const widthCols = stalk.widthCols;
    const colPasses = widthCols === 1 ? 1 : widthCols === 2 ? 2 : 3;
    for (let pass = 0; pass < colPasses; pass++) {
      let xOff = 0;
      let alphaMult = 1.0;
      let passChar = '|';
      let passNodeChar = '=';
      let passColKey = coreColor;
      let passCharIdx = useFast ? bc.pipe : 0;
      let passNodeCharIdx = useFast ? bc.eq : 0;
      let passColIdx = coreIdx;

      if (widthCols === 2) {
        if (pass === 0) {
          xOff = -sx * 0.45;
        } else {
          xOff = sx * 0.45;
          alphaMult = 0.78;
          passChar = ':';
          passNodeChar = '-';
          passColKey = edgeColor;
          if (useFast) {
            passCharIdx = bc.colon;
            passNodeCharIdx = bc.dash;
            passColIdx = edgeIdx;
          }
        }
      } else if (widthCols === 3) {
        if (pass === 0) {
          xOff = -sx * 0.85;
          alphaMult = 0.92;
          passColKey = 'bambooBright';
          if (useFast) passColIdx = bcol.bright;
        } else if (pass === 1) {
          passChar = '#';
          if (useFast) passCharIdx = bc.hash;
        } else {
          xOff = sx * 0.85;
          alphaMult = 0.72;
          passNodeChar = '-';
          passColKey = edgeColor;
          if (useFast) {
            passNodeCharIdx = bc.dash;
            passColIdx = edgeIdx;
          }
        }
      }

      let lastAlpha = -1;
      for (let y = baseY; y >= -sy; y -= sy) {
        const yFromBase = y < baseY ? baseY - y : 0;
        const t = clamp(yFromBase * invBaseY, 0, 1);
        const curveX = baseX + totalBend * POW_165_LUT[(t * POW_LUT_SIZE + 0.5) | 0];

        const mistFade = y > mistStartY ? clamp(1 - (y - mistStartY) / 90, 0.25, 1) : 1;
        const centerBreath =
          stalk.depth === 0 && Math.abs(curveX - halfW) < centerZoneW ? 0.68 : 1;
        const alpha = baseAlpha * alphaMult * mistFade * centerBreath;
        if (alpha <= 0.04) continue;
        if (Math.abs(alpha - lastAlpha) > 0.03) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }

        const isNode = ((yFromBase + nodeOffset) % nodeSpacing) < nodeThresh;
        if (useFast) {
          atlas.drawGlyphIndexed(
            ctx,
            isNode ? passNodeCharIdx : passCharIdx,
            isNode ? nodeIdx : passColIdx,
            false,
            curveX + xOff,
            y,
            gs
          );
        } else {
          atlas.drawGlyph(
            ctx,
            isNode ? passNodeChar : passChar,
            isNode ? nodeColor : passColKey,
            false,
            curveX + xOff,
            y,
            gs
          );
        }
      }
    }

    // Draw hanging leaf clusters at nodes (precomputed tPow & frondSinY)
    const leafColor = stalk.depth === 2 ? 'bambooBright' : stalk.depth === 1 ? 'bambooLeaf' : 'bambooMid';
    const leafColIdx = useFast ? (stalk.depth === 2 ? bcol.bright : stalk.depth === 1 ? bcol.leaf : bcol.mid) : 0;
    const leafGlow = stalk.depth === 2 && !ecoActive && bloomActive;
    const leafScale = gs * 0.92;
    const subLeafScale = gs * 0.8;

    for (let c = 0; c < stalk.leafClusters.length; c++) {
      const cl = stalk.leafClusters[c];
      const cy = cl.cy;
      const cx = baseX + totalBend * cl.tPow;
      const flutter = Math.sin(time * 2.6 + cl.phase + gustWave * 2.4) * 3.5;
      const frondSinY = cl.frondSinY;

      for (let k = 1; k <= cl.frondLen; k++) {
        const lx = cx + cl.dir * (k * sx * 1.08) + flutter * (k * 0.34);
        const ly = cy + k * sy * 0.36 + frondSinY[k];
        ctx.globalAlpha = baseAlpha * (0.96 - k * 0.11);
        if (useFast) {
          const chIdx =
            k === 1 ? (cl.dir > 0 ? bc.bslash : bc.slash) : k === cl.frondLen ? bc.apos : (k & 1) === 0 ? bc.tilde : bc.caret;
          atlas.drawGlyphIndexed(ctx, chIdx, leafColIdx, leafGlow && k === 2, lx, ly, leafScale);
          if (k >= 2 && k <= cl.frondLen - 1 && !ecoActive) {
            ctx.globalAlpha = baseAlpha * (0.62 - k * 0.08);
            atlas.drawGlyphIndexed(ctx, cl.dir > 0 ? bc.bslash : bc.slash, bcol.mid, false, lx - cl.dir * sx * 0.35, ly + sy * 0.42, subLeafScale);
          }
        } else {
          const ch = k === 1 ? (cl.dir > 0 ? '\\' : '/') : k === cl.frondLen ? "'" : k % 2 === 0 ? '~' : '^';
          atlas.drawGlyph(ctx, ch, leafColor, leafGlow && k === 2, lx, ly, leafScale);
          if (k >= 2 && k <= cl.frondLen - 1 && !ecoActive) {
            ctx.globalAlpha = baseAlpha * (0.62 - k * 0.08);
            atlas.drawGlyph(ctx, cl.dir > 0 ? '\\' : '/', 'bambooMid', false, lx - cl.dir * sx * 0.35, ly + sy * 0.42, subLeafScale);
          }
        }
      }
    }
  }

  render(ctx, atlas, time, _solarPhase, ecoActive = false) {
    const w = this.width;
    const h = this.height;
    const bloomActive = this.bloomTimer > 0;
    const useFast = !atlas.hasCustomDrawGlyph();
    if (useFast) this.ensureAtlasIndices(atlas);

    // 1. Cached atmospheric backdrop (replaces 3 full-viewport gradients/frame = -6.22M logical px/frame)
    ctx.globalAlpha = 1;
    ctx.drawImage(this.ensureBackdropCache(bloomActive), 0, 0, w, h);

    // 2. Far bamboo culms
    const farStalks = this.stalksByDepth[0];
    const farStep = ecoActive ? 2 : 1;
    for (let i = 0; i < farStalks.length; i += farStep) {
      this.renderStalk(ctx, atlas, farStalks[i], time, ecoActive, bloomActive, useFast);
    }

    // 3. Drifting ground mist wisps (precomputed static wave offsets)
    for (let i = 0; i < this.mistWisps.length; i++) {
      const m = this.mistWisps[i];
      const pulse = 0.65 + 0.35 * Math.sin(time * 0.9 + m.phase);
      ctx.globalAlpha = m.alpha * pulse;
      for (let k = 0; k < m.len; k++) {
        const ch = MIST_CHARS[(i + k) % MIST_CHARS.length];
        atlas.drawGlyph(
          ctx,
          ch,
          'bambooMist',
          false,
          m.x + k * this.stepX * 1.5,
          m.y + m.yOffsets[k],
          this.glyphScale * 0.85
        );
      }
    }

    // 4. Mid bamboo culms
    const midStalks = this.stalksByDepth[1];
    const midStep = ecoActive ? 2 : 1;
    for (let i = 0; i < midStalks.length; i += midStep) {
      this.renderStalk(ctx, atlas, midStalks[i], time, ecoActive, bloomActive, useFast);
    }

    // 5. Wet mossy stepping stones & stone tōrō lantern
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < this.stones.length; i++) {
      const st = this.stones[i];
      const sx = st.x - this.pointerNormX * 12;
      atlas.drawGlyph(ctx, '(', 'bambooStone', false, sx - st.rx * 0.55, st.y, this.glyphScale * 0.86);
      atlas.drawGlyph(ctx, '_', 'bambooMid', false, sx, st.y, this.glyphScale * 0.92);
      atlas.drawGlyph(ctx, ')', 'bambooStone', false, sx + st.rx * 0.55, st.y, this.glyphScale * 0.86);
    }
    this.renderLantern(ctx, atlas, time, bloomActive);

    // 6. Rain streaks batched by 3 discrete depth layers (3 globalAlpha writes instead of 165)
    const rainStep = ecoActive ? 2 : 1;
    const bloomAlphaMult = bloomActive ? 1.18 : 1;
    for (let layer = 0; layer < 3; layer++) {
      const drops = this.raindropsByLayer[layer];
      if (!drops.length) continue;
      const isFront = layer === 2;
      ctx.globalAlpha = drops[0].alpha * bloomAlphaMult;
      const colKey = isFront ? 'bambooRain' : 'bambooMist';
      const glow = isFront && !ecoActive;
      const rScale = this.glyphScale * (isFront ? 0.94 : 0.78);
      for (let i = 0; i < drops.length; i += rainStep) {
        const r = drops[i];
        atlas.drawGlyph(ctx, r.char, colKey, glow, r.x, r.y, rScale);
      }
    }

    // 7. Ground rain puddles
    const puddles = this.puddlePool.items;
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p.active) continue;
      const t = p.age / p.duration;
      const rad = p.maxRadius * t;
      const alpha = (1 - t) * 0.55;
      if (alpha <= 0.03) continue;
      ctx.globalAlpha = alpha;
      atlas.drawGlyph(ctx, '(', p.colorKey, false, p.x - rad, p.y, this.glyphScale * 0.76);
      atlas.drawGlyph(ctx, ')', p.colorKey, false, p.x + rad, p.y, this.glyphScale * 0.76);
      if (t < 0.45) {
        atlas.drawGlyph(ctx, '·', 'bambooMist', false, p.x, p.y, this.glyphScale * 0.72);
      }
    }

    // 8. Foreground bamboo stalks framing the grove
    const nearStalks = this.stalksByDepth[2];
    for (let i = 0; i < nearStalks.length; i++) {
      this.renderStalk(ctx, atlas, nearStalks[i], time, ecoActive, bloomActive, useFast);
    }

    // 9. Falling bamboo leaves
    const leaves = this.leafPool.items;
    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      if (!lf.active) continue;
      const fade = lf.age < 0.35 ? lf.age / 0.35 : clamp(1 - (lf.age - lf.life * 0.72) / (lf.life * 0.28), 0, 1);
      ctx.globalAlpha = 0.85 * fade;
      atlas.drawGlyph(
        ctx,
        lf.char,
        lf.colorKey,
        bloomActive && !ecoActive,
        lf.x,
        lf.y,
        this.glyphScale * lf.scale
      );
    }

    // 10. Luminous forest fireflies
    const ffStep = ecoActive ? 2 : 1;
    for (let i = 0; i < this.fireflies.length; i += ffStep) {
      const f = this.fireflies[i];
      const pulse = 0.5 + 0.5 * Math.sin(time * f.pulseSpeed + f.phase);
      const alpha = (bloomActive ? 0.38 : 0.22) + pulse * (bloomActive ? 0.62 : 0.56);
      const ch = pulse > 0.74 ? '*' : pulse > 0.38 ? '+' : '·';
      const col = bloomActive || f.warm ? 'bambooLanternWarm' : 'fireflyGreen';
      ctx.globalAlpha = alpha;
      atlas.drawGlyph(ctx, ch, col, !ecoActive, f.x, f.y, this.glyphScale * (0.76 + pulse * 0.24));
    }

    ctx.globalAlpha = 1;
  }
}
