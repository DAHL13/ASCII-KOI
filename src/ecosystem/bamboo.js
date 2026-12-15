import { CELL_H, CELL_W } from '../core/constants.js';
import { clamp, dampFactor, lerp, randRange } from '../core/math.js';
import { ObjectPool } from '../core/object-pool.js';

const RAIN_COUNT = 165;
const LEAF_POOL_SIZE = 72;
const PUDDLE_POOL_SIZE = 44;
const FIREFLY_COUNT = 26;

const LEAF_CHARS = ['/', '\\', '~', "'", ',', '^'];
const MIST_CHARS = ['~', '·', '.', ':'];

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
    this.raindrops = [];
    this.fireflies = [];
    this.mistWisps = [];
    this.stones = [];
    this.lantern = { x: this.width * 0.145, y: this.groundY - 8 };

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

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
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
        // Foreground & mid culms gently frame left/right flanks so center stage stays readable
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

        // Pre-compute lush leaf cluster placements on upper 72% of each culm
        const leafClusters = [];
        const clusterCount = sp.depth === 0 ? 4 : sp.depth === 1 ? 5 : 6;
        for (let c = 0; c < clusterCount; c++) {
          const frac = 0.04 + (c / clusterCount) * 0.62 + hash01(seed * 7 + c * 13) * 0.06;
          const dir = (c + i) % 2 === 0 ? 1 : -1;
          const frondLen = sp.depth === 0 ? 4 : sp.depth === 1 ? 5 : 6;
          leafClusters.push({
            yFrac: frac,
            dir,
            frondLen,
            phase: hash01(seed * 11 + c * 19) * Math.PI * 2
          });
        }

        this.stalks.push({
          depth: sp.depth,
          baseX,
          baseY,
          lean,
          widthCols: sp.widthCols,
          nodeSpacing: sp.nodeSpacing * (0.88 + hash01(seed + 37) * 0.24),
          nodeOffset,
          swayAmp: sp.sway * (0.8 + hash01(seed + 41) * 0.4),
          parallax: sp.parallax,
          phase,
          speed,
          leafClusters
        });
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

    // Volumetric mist wisps
    this.mistWisps = [];
    const wispCount = 16;
    for (let i = 0; i < wispCount; i++) {
      this.mistWisps.push({
        x: hash01(i * 13 + 1) * w,
        y: h * (0.58 + hash01(i * 17 + 2) * 0.36),
        vx: 10 + hash01(i * 29 + 3) * 18,
        len: 4 + Math.floor(hash01(i * 37 + 4) * 5),
        phase: hash01(i * 41 + 5) * Math.PI * 2,
        alpha: 0.12 + hash01(i * 43 + 6) * 0.14
      });
    }

    // Raindrops across 3 depth layers
    this.raindrops = new Array(RAIN_COUNT);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const layer = i % 3;
      this.raindrops[i] = {
        x: Math.random() * w,
        y: Math.random() * h,
        speed: layer === 2 ? randRange(480, 660) : layer === 1 ? randRange(330, 460) : randRange(210, 310),
        vx: layer === 2 ? -86 : layer === 1 ? -60 : -38,
        layer,
        char: layer === 2 ? '/' : layer === 1 ? '|' : "'",
        alpha: layer === 2 ? 0.62 : layer === 1 ? 0.40 : 0.22
      };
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

  renderLantern(ctx, atlas, time, bloomActive) {
    const lx = this.lantern.x - this.pointerNormX * 16;
    const ly = this.lantern.y;
    const flicker = 0.86 + 0.14 * Math.sin(time * 3.7) * Math.cos(time * 2.1);
    const haloRadius = (bloomActive ? 148 : 112) * flicker;

    // Warm golden glow halo from stone tōrō lantern
    const grad = ctx.createRadialGradient(lx, ly - 32, 4, lx, ly - 32, haloRadius);
    grad.addColorStop(0, `rgba(253, 230, 138, ${(bloomActive ? 0.30 : 0.21) * flicker})`);
    grad.addColorStop(0.42, `rgba(251, 191, 36, ${(bloomActive ? 0.13 : 0.08) * flicker})`);
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, ly - 32, haloRadius, 0, Math.PI * 2);
    ctx.fill();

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

  renderStalk(ctx, atlas, stalk, time, ecoActive, bloomActive) {
    const h = this.height;
    const sy = this.stepY * (ecoActive ? 1.35 : 1.0);
    const sx = this.stepX * 0.78;
    const gs = this.glyphScale * (stalk.depth === 2 ? 1.02 : stalk.depth === 1 ? 0.88 : 0.74);

    // Wind wave + local gust influence
    const distFromGust = Math.abs(stalk.baseX - this.gustOriginX);
    const gustWave =
      this.gustStrength > 0.01
        ? this.gustStrength * Math.exp(-Math.pow((distFromGust - this.gustAge * 260) / 220, 2))
        : 0;
    const totalBend =
      stalk.lean +
      Math.sin(time * stalk.speed + stalk.phase) * stalk.swayAmp +
      Math.sin(time * 2.1 + stalk.baseX * 0.012) * (stalk.swayAmp * 0.32) -
      (gustWave + (bloomActive ? 0.28 : 0)) * stalk.swayAmp * 1.45;

    const parallaxShift = -this.pointerNormX * stalk.parallax;
    const baseX = stalk.baseX + parallaxShift;
    const baseY = stalk.baseY;

    const coreColor =
      stalk.depth === 2 ? 'bambooLeaf' : stalk.depth === 1 ? 'bambooMid' : 'bambooShadow';
    const edgeColor =
      stalk.depth === 2 ? 'bambooMid' : stalk.depth === 1 ? 'bambooShadow' : 'bambooDeep';
    const nodeColor =
      stalk.depth === 2 ? 'bambooNode' : stalk.depth === 1 ? 'bambooBright' : 'bambooMid';
    const baseAlpha = stalk.depth === 2 ? 0.86 : stalk.depth === 1 ? 0.62 : 0.36;

    // Draw bamboo culm segments bottom-to-top
    for (let y = baseY; y >= -sy; y -= sy) {
      const yFromBase = Math.max(0, baseY - y);
      const t = clamp(yFromBase / Math.max(1, baseY), 0, 1);
      const curveX = baseX + totalBend * Math.pow(t, 1.65);

      // Gentle mist fade at bottom & very top
      const mistFade = y > this.groundY - 40 ? clamp(1 - (y - (this.groundY - 40)) / 90, 0.25, 1) : 1;
      const centerBreath =
        stalk.depth === 0 && Math.abs(curveX - this.width * 0.5) < this.width * 0.22 ? 0.68 : 1;
      const alpha = baseAlpha * mistFade * centerBreath;
      if (alpha <= 0.04) continue;

      const nodePos = (yFromBase + stalk.nodeOffset) % stalk.nodeSpacing;
      const isNode = nodePos < sy * 0.92;

      if (stalk.widthCols === 1) {
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, isNode ? '=' : '|', isNode ? nodeColor : coreColor, false, curveX, y, gs);
      } else if (stalk.widthCols === 2) {
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, isNode ? '=' : '|', isNode ? nodeColor : coreColor, false, curveX - sx * 0.45, y, gs);
        ctx.globalAlpha = alpha * 0.78;
        atlas.drawGlyph(ctx, isNode ? '-' : ':', isNode ? nodeColor : edgeColor, false, curveX + sx * 0.45, y, gs);
      } else {
        ctx.globalAlpha = alpha * 0.92;
        atlas.drawGlyph(ctx, isNode ? '=' : '|', isNode ? nodeColor : 'bambooBright', false, curveX - sx * 0.85, y, gs);
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, isNode ? '=' : '#', isNode ? nodeColor : coreColor, false, curveX, y, gs);
        ctx.globalAlpha = alpha * 0.72;
        atlas.drawGlyph(ctx, isNode ? '-' : '|', isNode ? nodeColor : edgeColor, false, curveX + sx * 0.85, y, gs);
      }
    }

    // Draw hanging leaf clusters at nodes
    const leafColor = stalk.depth === 2 ? 'bambooBright' : stalk.depth === 1 ? 'bambooLeaf' : 'bambooMid';
    const leafGlow = stalk.depth === 2 && !ecoActive && bloomActive;
    for (let c = 0; c < stalk.leafClusters.length; c++) {
      const cl = stalk.leafClusters[c];
      const cy = cl.yFrac * h;
      const t = clamp((baseY - cy) / Math.max(1, baseY), 0, 1);
      const cx = baseX + totalBend * Math.pow(t, 1.65);
      const flutter = Math.sin(time * 2.6 + cl.phase + gustWave * 2.4) * 3.5;

      for (let k = 1; k <= cl.frondLen; k++) {
        const lx = cx + cl.dir * (k * sx * 1.08) + flutter * (k * 0.34);
        const ly = cy + k * sy * 0.36 + Math.sin(k * 0.7 + cl.phase) * 2.2;
        const ch = k === 1 ? (cl.dir > 0 ? '\\' : '/') : k === cl.frondLen ? "'" : k % 2 === 0 ? '~' : '^';
        ctx.globalAlpha = baseAlpha * (0.96 - k * 0.11);
        atlas.drawGlyph(ctx, ch, leafColor, leafGlow && k === 2, lx, ly, gs * 0.92);
        if (k >= 2 && k <= cl.frondLen - 1 && !ecoActive) {
          ctx.globalAlpha = baseAlpha * (0.62 - k * 0.08);
          atlas.drawGlyph(ctx, cl.dir > 0 ? '\\' : '/', 'bambooMid', false, lx - cl.dir * sx * 0.35, ly + sy * 0.42, gs * 0.8);
        }
      }
    }
  }

  render(ctx, atlas, time, _solarPhase, ecoActive = false) {
    const w = this.width;
    const h = this.height;
    const bloomActive = this.bloomTimer > 0;

    // 1. Soft misty jade twilight canopy & floor haze (seamless full-viewport fill)
    const canopyGrad = ctx.createLinearGradient(0, 0, 0, h);
    canopyGrad.addColorStop(0.0, 'rgba(4, 20, 14, 0.32)');
    canopyGrad.addColorStop(0.55, 'rgba(8, 32, 23, 0.16)');
    canopyGrad.addColorStop(0.84, 'rgba(14, 50, 38, 0.38)');
    canopyGrad.addColorStop(1.0, 'rgba(4, 14, 11, 0.78)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = canopyGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft slanting twilight moonbeam filtering through the misty bamboo canopy
    const beamGrad = ctx.createLinearGradient(w * 0.28, 0, w * 0.62, h * 0.88);
    beamGrad.addColorStop(0.0, 'rgba(153, 246, 228, 0.08)');
    beamGrad.addColorStop(0.45, 'rgba(110, 231, 183, 0.04)');
    beamGrad.addColorStop(1.0, 'rgba(4, 15, 12, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, w, h);

    // Seamless mist glow rising from the forest floor (no rectangular clip edge)
    const mistGrad = ctx.createRadialGradient(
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
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Far bamboo culms + far rain
    for (let i = 0; i < this.stalks.length; i++) {
      if (this.stalks[i].depth === 0) {
        this.renderStalk(ctx, atlas, this.stalks[i], time, ecoActive, bloomActive);
      }
    }

    // 3. Drifting ground mist wisps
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
          m.y + Math.sin(k * 0.8 + m.phase) * 3,
          this.glyphScale * 0.85
        );
      }
    }

    // 4. Mid bamboo culms
    for (let i = 0; i < this.stalks.length; i++) {
      if (this.stalks[i].depth === 1) {
        this.renderStalk(ctx, atlas, this.stalks[i], time, ecoActive, bloomActive);
      }
    }

    // 5. Wet mossy stepping stones & stone tōrō lantern
    for (let i = 0; i < this.stones.length; i++) {
      const st = this.stones[i];
      const sx = st.x - this.pointerNormX * 12;
      ctx.globalAlpha = 0.42;
      atlas.drawGlyph(ctx, '(', 'bambooStone', false, sx - st.rx * 0.55, st.y, this.glyphScale * 0.86);
      atlas.drawGlyph(ctx, '_', 'bambooMid', false, sx, st.y, this.glyphScale * 0.92);
      atlas.drawGlyph(ctx, ')', 'bambooStone', false, sx + st.rx * 0.55, st.y, this.glyphScale * 0.86);
    }
    this.renderLantern(ctx, atlas, time, bloomActive);

    // 6. Rain streaks across depth layers
    const rainStep = ecoActive ? 2 : 1;
    for (let i = 0; i < this.raindrops.length; i += rainStep) {
      const r = this.raindrops[i];
      ctx.globalAlpha = r.alpha * (bloomActive ? 1.18 : 1);
      atlas.drawGlyph(
        ctx,
        r.char,
        r.layer === 2 ? 'bambooRain' : 'bambooMist',
        r.layer === 2 && !ecoActive,
        r.x,
        r.y,
        this.glyphScale * (r.layer === 2 ? 0.94 : 0.78)
      );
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
    for (let i = 0; i < this.stalks.length; i++) {
      if (this.stalks[i].depth === 2) {
        this.renderStalk(ctx, atlas, this.stalks[i], time, ecoActive, bloomActive);
      }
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
