import { CELL_H, CELL_W } from '../core/constants.js';
import { clamp, dampFactor, lerp, randRange } from '../core/math.js';
import { ObjectPool } from '../core/object-pool.js';

const MATRIX_GLYPHS = [
  'ｱ', 'ｲ', 'ｳ', 'ｴ', 'ｵ', 'ｶ', 'ｷ', 'ｸ', 'ｹ', 'ｺ',
  'ｻ', 'ｼ', 'ｽ', 'ｾ', 'ｿ', 'ﾀ', 'ﾁ', 'ﾂ', 'ﾃ', 'ﾄ',
  'ﾅ', 'ﾆ', 'ﾇ', 'ﾈ', 'ﾉ', 'ﾊ', 'ﾋ', 'ﾌ', 'ﾍ', 'ﾎ',
  'ﾏ', 'ﾐ', 'ﾑ', 'ﾒ', 'ﾓ', 'ﾔ', 'ﾕ', 'ﾖ', 'ﾗ', 'ﾘ',
  'ﾙ', 'ﾚ', 'ﾛ', 'ﾜ', 'ﾝ',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  ':', '=', '+', '*', '<', '>', '$'
];

const SIGN_WORDS = [
  ['ﾄ', 'ｳ', 'ｷ', 'ﾖ', 'ｳ'],
  ['ﾈ', 'ｵ', 'ﾝ', 'ｼ', 'ﾃ', 'ｲ'],
  ['ｱ', 'ｷ', 'ﾊ', 'ﾊ', 'ﾗ'],
  ['ｼ', 'ﾝ', 'ｼ', 'ﾕ', 'ｸ'],
  ['ｻ', 'ｲ', 'ﾊ', 'ﾈ', 'ﾂ'],
  ['ﾏ', 'ﾄ', 'ﾘ', 'ｸ', 'ｽ'],
  ['ﾃ', 'ｸ', 'ﾉ', 'ﾗ', 'ﾎ']
];

const WATER_CHARS = ['≈', '~', '=', '-', ':', '·'];
const SPARK_COLORS = ['matrixHead', 'matrixBright', 'neonCyan', 'neonMagenta', 'neonAmber'];
const MATRIX_COLOR_KEYS = [
  'matrixHead',
  'matrixBright',
  'matrixMid',
  'matrixDark',
  'matrixFade',
  'neonCyan',
  'neonMagenta',
  'neonPink',
  'tokyoWindow',
  'tokyoTower'
];
const CK_HEAD = 0;
const CK_BRIGHT = 1;
const CK_MID = 2;
const CK_DARK = 3;
const CK_FADE = 4;
const CK_CYAN = 5;
const CK_MAGENTA = 6;
const CK_PINK = 7;
const CK_WINDOW = 8;
const CK_TOWER = 9;

const TRAIL_ALPHA_LUT = new Array(33);
for (let len = 1; len <= 32; len++) {
  const arr = new Float32Array(len);
  const denom = Math.max(1, len - 1);
  for (let k = 0; k < len; k++) {
    arr[k] = Math.pow(1 - k / denom, 1.32);
  }
  TRAIL_ALPHA_LUT[len] = arr;
}

const SPARK_POOL_SIZE = 96;
const PUDDLE_POOL_SIZE = 28;
const DRONE_COUNT = 12;

function createOffscreen(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash01(seed) {
  const s = Math.sin(seed * 78.233 + 45.164) * 43758.5453;
  return s - Math.floor(s);
}

export class MatrixLayer {
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);

    this.stepX = CELL_W * 1.24;
    this.stepY = CELL_H * 1.12;
    this.glyphScale = 0.9;
    this.cols = 0;
    this.rows = 0;
    this.horizonY = this.height * 0.865;
    this.viaductY = this.horizonY - 22;

    this.streams = [];
    this.farArcologies = [];
    this.buildings = [];
    this.neonSigns = [];
    this.roofBanners = [];
    this.searchlights = [];
    this.drones = [];
    this.trains = [];
    this.reflectionPillars = [];
    this.tower = { x: this.width * 0.78, baseY: this.horizonY, height: this.height * 0.36 };

    this.pointerX = -1000;
    this.pointerY = -1000;
    this.pointerNormX = 0;
    this.targetPointerNormX = 0;
    this.pointerActive = false;

    this.scanlineY = -1;
    this.surgeFlash = 0;
    this.overdriveTimer = 0;

    this._skylineCanvas = null;
    this._skylineW = 0;
    this._skylineH = 0;
    this._skylineDpr = 0;
    this._skylineEco = null;
    this._skylineGlyphStyle = '';
    this._skylineTopY = 0;
    this._skylineCropY = 0;
    this._skylineCropH = 0;
    this._beamLen = 0;
    this._reflLutNormal = null;
    this._reflLutEco = null;
    this._neonHaloSprites = null;
    this._headlightSprites = null;
    this._scanSprite = null;
    this._gradCtx = null;
    this._gradW = 0;
    this._gradH = 0;
    this._hazeGradNormal = null;
    this._hazeGradOverdrive = null;
    this._searchGradsNormal = null;
    this._searchGradsOverdrive = null;
    this._atlasRef = null;
    this._atlasGlyphStyle = '';
    this._matrixCharAtlasIdx = new Int16Array(MATRIX_GLYPHS.length);
    this._waterCharAtlasIdx = new Int16Array(WATER_CHARS.length);
    this._colorRowIdx = new Int16Array(MATRIX_COLOR_KEYS.length);

    this.sparkPool = new ObjectPool(SPARK_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 0.95,
      char: '1',
      colorKey: 'neonCyan',
      scale: 0.92
    }));

    this.puddlePool = new ObjectPool(PUDDLE_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      age: 0,
      duration: 0.85,
      maxRadius: 24,
      colorKey: 'neonCyan'
    }));

    this.buildScene();
  }

  getStreamCount() {
    return this.streams.length;
  }

  getBuildingCount() {
    return this.buildings.length;
  }

  isOverdriveActive() {
    return this.overdriveTimer > 0;
  }

  setPointer(x, y, active) {
    this.pointerActive = Boolean(active);
    if (active) {
      this.pointerX = x;
      this.pointerY = y;
      this.targetPointerNormX = clamp((x / Math.max(1, this.width) - 0.5) * 2, -1, 1);
    } else {
      this.targetPointerNormX = 0;
    }
  }

  disposeCaches() {
    this._skylineCanvas = null;
    this._skylineW = 0;
    this._skylineH = 0;
    this._skylineDpr = 0;
    this._skylineEco = null;
    this._neonHaloSprites = null;
    this._headlightSprites = null;
    this._scanSprite = null;
    this._gradCtx = null;
    this._hazeGradNormal = null;
    this._hazeGradOverdrive = null;
    this._searchGradsNormal = null;
    this._searchGradsOverdrive = null;
  }

  ensureAtlasMaps(atlas) {
    const style = atlas.glyphStyle || 'classic';
    if (this._atlasRef === atlas && this._atlasGlyphStyle === style) return;
    this._atlasRef = atlas;
    this._atlasGlyphStyle = style;
    for (let i = 0; i < MATRIX_GLYPHS.length; i++) {
      const idx = atlas.charIndex[MATRIX_GLYPHS[i]];
      this._matrixCharAtlasIdx[i] = idx !== undefined ? idx : -1;
    }
    for (let i = 0; i < WATER_CHARS.length; i++) {
      const idx = atlas.charIndex[WATER_CHARS[i]];
      this._waterCharAtlasIdx[i] = idx !== undefined ? idx : -1;
    }
    for (let i = 0; i < MATRIX_COLOR_KEYS.length; i++) {
      const idx = atlas.colorIndex[MATRIX_COLOR_KEYS[i]];
      this._colorRowIdx[i] = idx !== undefined ? idx : -1;
    }
  }

  ensureSprites() {
    if (this._neonHaloSprites) return;
    const specs = [
      ['neonMagenta', 'rgba(244, 114, 182, 0.16)'],
      ['neonCyan', 'rgba(34, 211, 238, 0.16)'],
      ['matrixBright', 'rgba(74, 222, 128, 0.15)']
    ];
    this._neonHaloSprites = {};
    for (let i = 0; i < specs.length; i++) {
      const [key, rgba] = specs[i];
      const c = createOffscreen(68, 68);
      const gctx = c.getContext('2d');
      const g = gctx.createRadialGradient(34, 34, 2, 34, 34, 34);
      g.addColorStop(0, rgba);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 68, 68);
      this._neonHaloSprites[key] = c;
    }

    const mkHeadlight = (dir, rgba) => {
      const c = createOffscreen(84, 32);
      const gctx = c.getContext('2d');
      const g = gctx.createRadialGradient(42 + dir * 4, 16, 2, 42 + dir * 26, 16, 38);
      g.addColorStop(0, rgba);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 84, 32);
      return c;
    };
    this._headlightSprites = [
      mkHeadlight(-1, 'rgba(251, 191, 36, 0.30)'),
      mkHeadlight(1, 'rgba(34, 211, 238, 0.34)')
    ];

    const sc = createOffscreen(1, 52);
    const sctx = sc.getContext('2d');
    const sg = sctx.createLinearGradient(0, 0, 0, 52);
    sg.addColorStop(0, 'rgba(34, 211, 238, 0)');
    sg.addColorStop(0.45, 'rgba(74, 222, 128, 0.24)');
    sg.addColorStop(0.55, 'rgba(34, 211, 238, 0.24)');
    sg.addColorStop(1, 'rgba(244, 114, 182, 0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 1, 52);
    this._scanSprite = sc;
  }

  ensureRenderGradients(ctx) {
    const w = this.width;
    const h = this.height;
    if (this._gradCtx === ctx && this._gradW === w && this._gradH === h && this._hazeGradNormal) {
      return;
    }
    const mkHaze = (od) => {
      const g = ctx.createLinearGradient(0, h * 0.36, 0, h);
      g.addColorStop(0, 'rgba(2, 10, 8, 0)');
      g.addColorStop(0.55, od ? 'rgba(34, 211, 238, 0.14)' : 'rgba(16, 185, 129, 0.08)');
      g.addColorStop(0.82, od ? 'rgba(244, 114, 182, 0.18)' : 'rgba(244, 114, 182, 0.10)');
      g.addColorStop(1, 'rgba(4, 8, 18, 0.42)');
      return g;
    };
    this._hazeGradNormal = mkHaze(false);
    this._hazeGradOverdrive = mkHaze(true);

    const beamLen = this._beamLen;
    this._searchGradsNormal = new Array(this.searchlights.length);
    this._searchGradsOverdrive = new Array(this.searchlights.length);
    for (let i = 0; i < this.searchlights.length; i++) {
      const sl = this.searchlights[i];
      const gN = ctx.createLinearGradient(0, 0, beamLen, 0);
      gN.addColorStop(0, sl.rgba);
      gN.addColorStop(0.55, 'rgba(16, 185, 129, 0.02)');
      gN.addColorStop(1, 'rgba(0, 0, 0, 0)');
      this._searchGradsNormal[i] = gN;

      const gO = ctx.createLinearGradient(0, 0, beamLen, 0);
      gO.addColorStop(0, sl.rgba);
      gO.addColorStop(0.55, 'rgba(34, 211, 238, 0.035)');
      gO.addColorStop(1, 'rgba(0, 0, 0, 0)');
      this._searchGradsOverdrive[i] = gO;
    }
    this._gradCtx = ctx;
    this._gradW = w;
    this._gradH = h;
  }

  buildReflectionLut(stepX) {
    const w = this.width;
    const pillars = this.reflectionPillars;
    const count = Math.max(0, Math.ceil((w - 20) / stepX));
    const xs = new Float32Array(count);
    const boosts = new Float32Array(count);
    const colIds = new Uint8Array(count);
    const colKeys = new Array(count);
    let idx = 0;
    for (let x = 10; x < w - 10; x += stepX) {
      let bestCol = 'matrixMid';
      let bestId = CK_MID;
      let boost = 0.14;
      for (let p = 0; p < pillars.length; p++) {
        const pl = pillars[p];
        const dist = Math.abs(x - pl.x);
        if (dist < pl.halfW) {
          const weight = (1 - dist / pl.halfW) * pl.intensity;
          if (weight > boost) {
            boost = weight;
            bestCol = pl.colorKey;
            bestId =
              bestCol === 'tokyoTower'
                ? CK_TOWER
                : bestCol === 'neonMagenta'
                  ? CK_MAGENTA
                  : bestCol === 'neonCyan'
                    ? CK_CYAN
                    : bestCol === 'matrixBright'
                      ? CK_BRIGHT
                      : CK_MID;
          }
        }
      }
      xs[idx] = x;
      boosts[idx] = boost;
      colIds[idx] = bestId;
      colKeys[idx] = bestCol;
      idx++;
    }
    return { count: idx, xs, boosts, colIds, colKeys };
  }

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this._skylineW = 0;
    this._gradW = 0;
    this.buildScene();
  }

  buildScene() {
    const w = this.width;
    const h = this.height;
    const areaRatio = (w * h) / (1280 * 800);
    const cellScale = clamp(Math.sqrt(Math.max(0.45, areaRatio)), 0.85, 1.45);

    this.stepX = CELL_W * cellScale * 1.06;
    this.stepY = CELL_H * cellScale * 1.04;
    this.glyphScale = 0.88 * Math.pow(cellScale, 0.55);
    this.cols = Math.max(18, Math.ceil(w / this.stepX));
    this.rows = Math.max(18, Math.ceil(h / this.stepY));
    this.horizonY = h * 0.865;
    this.viaductY = this.horizonY - clamp(h * 0.032, 18, 28);

    // 1. Dense 3-plane cascading Matrix digital rain streams (high simultaneous sky coverage)
    this.streams = new Array(this.cols);
    for (let c = 0; c < this.cols; c++) {
      const nx = (c + 0.5) / this.cols;
      const depth = c % 3 === 0 ? 2 : c % 2 === 0 ? 1 : 0;
      const trailLen = depth === 2 ? 17 + (c % 9) : depth === 1 ? 13 + (c % 7) : 9 + (c % 6);
      const isFlank = nx < 0.30 || nx > 0.70;
      const accentRoll = hash01(c * 31 + 7);
      const theme =
        isFlank && accentRoll > 0.68
          ? accentRoll > 0.84
            ? 'magenta'
            : 'cyan'
          : 'matrix';

      const chars = new Array(trailLen);
      const charIndices = new Uint8Array(trailLen);
      for (let k = 0; k < trailLen; k++) {
        const gIdx = Math.floor(hash01(c * 97 + k * 17 + 3) * MATRIX_GLYPHS.length);
        charIndices[k] = gIdx;
        chars[k] = MATRIX_GLYPHS[gIdx];
      }

      const xPos = (c + 0.5) * this.stepX;
      const inCenterZone = Math.abs(xPos / Math.max(1, w) - 0.5) < 0.24;
      const depthAlpha = depth === 2 ? 0.95 : depth === 1 ? 0.68 : 0.38;
      const centerAtten = inCenterZone ? (depth === 2 ? 0.58 : 0.46) : 1.0;

      this.streams[c] = {
        col: c,
        x: xPos,
        headRow: randRange(2, this.rows + trailLen * 0.4),
        speed:
          depth === 2
            ? randRange(12.5, 19.0)
            : depth === 1
              ? randRange(8.0, 13.0)
              : randRange(5.0, 8.6),
        depth,
        trailLen,
        theme,
        baseAlpha: depthAlpha * centerAtten,
        scale: this.glyphScale * (depth === 2 ? 1.0 : depth === 1 ? 0.85 : 0.72),
        chars,
        charIndices,
        mutateAccum: randRange(0, 0.16),
        mutateInterval: randRange(0.08, 0.22),
        boost: 0
      };
    }

    // 2. Varied distant cyberpunk megastructures (ziggurat, twin monoliths, blade-runner pyramid, spire)
    this.farArcologies = [
      { x: w * 0.08, baseW: clamp(w * 0.13, 100, 196), topW: clamp(w * 0.042, 34, 68), height: h * 0.43, colorKey: 'neonCyan', kind: 'ziggurat' },
      { x: w * 0.25, baseW: clamp(w * 0.095, 76, 146), topW: clamp(w * 0.072, 58, 110), height: h * 0.33, colorKey: 'tokyoPurple', kind: 'twin' },
      { x: w * 0.49, baseW: clamp(w * 0.12, 92, 174), topW: clamp(w * 0.052, 42, 78), height: h * 0.25, colorKey: 'matrixDark', kind: 'blade' },
      { x: w * 0.67, baseW: clamp(w * 0.095, 76, 146), topW: clamp(w * 0.068, 54, 104), height: h * 0.35, colorKey: 'neonMagenta', kind: 'ziggurat' },
      { x: w * 0.91, baseW: clamp(w * 0.13, 100, 196), topW: clamp(w * 0.056, 46, 86), height: h * 0.46, colorKey: 'neonMagenta', kind: 'blade' }
    ];

    // 3. Monumental Neo-Tokyo Tower on the right skyline
    this.tower = {
      x: w * 0.79,
      baseY: this.horizonY,
      height: clamp(h * 0.40, 210, 360)
    };

    // 4. Detailed Mid & Foreground Cyberpunk Skyscrapers + Neon Signs + Reflection Pillars
    this.buildings = [];
    this.neonSigns = [];
    this.roofBanners = [];
    this.reflectionPillars = [
      { x: this.tower.x, halfW: 36, colorKey: 'tokyoTower', intensity: 1.0 }
    ];

    let cursorX = -12;
    let bIdx = 0;
    while (cursorX < w + 28) {
      bIdx++;
      const bw = 42 + hash01(bIdx * 13 + 3) * 62;
      const centerNorm = (cursorX + bw * 0.5) / Math.max(1, w);
      // Tall dramatic megatowers frame the left & right flanks; lower skyline breathes under center clock
      const flankLift = 1.0 - Math.exp(-Math.pow((centerNorm - 0.5) / 0.28, 2)) * 0.50;
      const bh = h * (0.10 + hash01(bIdx * 19 + 5) * 0.21) * flankLift;
      const roofStyle = bIdx % 4 === 0 ? 'slantL' : bIdx % 4 === 1 ? 'stepped' : bIdx % 4 === 2 ? 'slantR' : 'flat';
      const hasSpire = hash01(bIdx * 23 + 11) > 0.52;
      const accentColor =
        bIdx % 4 === 0
          ? 'neonMagenta'
          : bIdx % 4 === 1
            ? 'neonCyan'
            : bIdx % 4 === 2
              ? 'matrixBright'
              : 'tokyoOrange';

      const b = {
        x: cursorX,
        width: bw,
        height: bh,
        topY: this.horizonY - bh,
        roofStyle,
        hasSpire,
        spireH: hasSpire ? 22 + hash01(bIdx * 29 + 7) * 38 : 0,
        hasDish: hash01(bIdx * 47 + 2) > 0.65,
        accentColor,
        seed: bIdx
      };
      this.buildings.push(b);

      // Framed vertical katakana neon billboards mounted on skyscrapers
      if (bh > h * 0.13 && (centerNorm < 0.34 || centerNorm > 0.66 || bIdx % 3 === 0)) {
        const word = SIGN_WORDS[bIdx % SIGN_WORDS.length];
        const maxChars = clamp(Math.floor((bh - 34) / (this.stepY * 0.96)), 3, word.length);
        const chars = word.slice(0, maxChars);
        const sx = b.x + bw * (centerNorm < 0.5 ? 0.74 : 0.26);
        const col =
          bIdx % 3 === 0 ? 'neonMagenta' : bIdx % 3 === 1 ? 'neonCyan' : 'matrixBright';
        this.neonSigns.push({
          x: sx,
          topY: b.topY + 18,
          chars,
          colorKey: col,
          phase: hash01(bIdx * 41) * Math.PI * 2,
          bordered: bh > h * 0.18
        });
        this.reflectionPillars.push({ x: sx, halfW: 26, colorKey: col, intensity: 0.85 });
      }

      // Horizontal rooftop holographic neon banners on selected wide mid-skyscrapers
      if (bw > 68 && bh > h * 0.11 && bIdx % 3 === 1) {
        const word = SIGN_WORDS[(bIdx + 2) % SIGN_WORDS.length].slice(0, 4);
        const col = bIdx % 2 === 0 ? 'neonCyan' : 'neonMagenta';
        this.roofBanners.push({
          x: b.x + bw * 0.5,
          y: b.topY - 12,
          chars: word,
          colorKey: col,
          phase: hash01(bIdx * 53) * Math.PI * 2
        });
        this.reflectionPillars.push({ x: b.x + bw * 0.5, halfW: 32, colorKey: col, intensity: 0.65 });
      }

      cursorX += bw * (0.74 + hash01(bIdx * 37 + 9) * 0.24);
    }

    // 5. Sweeping volumetric rooftop searchlights cutting through cyber fog
    this.searchlights = [
      { baseX: w * 0.13, baseY: this.horizonY - h * 0.26, baseAngle: -1.18, amp: 0.28, speed: 0.34, phase: 0.4, rgba: 'rgba(34, 211, 238, 0.065)' },
      { baseX: w * 0.86, baseY: this.horizonY - h * 0.28, baseAngle: -1.96, amp: 0.26, speed: 0.29, phase: 2.2, rgba: 'rgba(244, 114, 182, 0.060)' },
      { baseX: w * 0.42, baseY: this.horizonY - h * 0.14, baseAngle: -1.52, amp: 0.34, speed: 0.24, phase: 4.1, rgba: 'rgba(74, 222, 128, 0.050)' }
    ];

    // 6. Two cyber-maglev trains gliding in opposite directions along the elevated viaduct
    this.trains = [
      { x: w * 0.15, dir: 1, speed: 128, length: 9, colorKey: 'neonCyan', headColor: 'matrixHead' },
      { x: w * 0.82, dir: -1, speed: 104, length: 7, colorKey: 'neonMagenta', headColor: 'neonAmber' }
    ];

    // 7. Distant flying cyberpunk spinner drones cruising through skyline air corridors
    this.drones = new Array(DRONE_COUNT);
    for (let i = 0; i < DRONE_COUNT; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const lane = i % 3;
      this.drones[i] = {
        x: hash01(i * 19 + 3) * w,
        y: this.horizonY - h * (0.09 + lane * 0.075 + hash01(i * 23) * 0.03),
        vx: dir * (36 + hash01(i * 29) * 58),
        dir,
        bobPhase: hash01(i * 37) * Math.PI * 2,
        headColor: i % 3 === 0 ? 'neonCyan' : i % 3 === 1 ? 'neonAmber' : 'matrixHead',
        tailColor: i % 2 === 0 ? 'tokyoTower' : 'neonMagenta'
      };
    }

    // 8. Precompute static geometry bounds, searchlight reach & 1D street reflection LUTs
    this._beamLen = Math.hypot(w, h) * 0.72;
    let minTop = this.tower.baseY - this.tower.height - 20;
    for (let i = 0; i < this.farArcologies.length; i++) {
      const tY = this.horizonY - this.farArcologies[i].height - 44;
      if (tY < minTop) minTop = tY;
    }
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const tY = b.topY - b.spireH - 18;
      if (tY < minTop) minTop = tY;
    }
    this._skylineTopY = Math.max(0, Math.floor(minTop));
    this._reflLutNormal = this.buildReflectionLut(this.stepX * 0.95);
    this._reflLutEco = this.buildReflectionLut(this.stepX * 1.8);
  }

  spawnSparks(x, y, count = 20) {
    for (let i = 0; i < count; i++) {
      const sp = this.sparkPool.acquire(true);
      if (!sp) break;
      const angle = (i / count) * Math.PI * 2 + randRange(-0.18, 0.18);
      const speed = randRange(58, 210);
      sp.active = true;
      sp.x = x;
      sp.y = y;
      sp.vx = Math.cos(angle) * speed;
      sp.vy = Math.sin(angle) * speed;
      sp.age = 0;
      sp.life = randRange(0.55, 1.2);
      sp.char = MATRIX_GLYPHS[Math.floor(Math.random() * MATRIX_GLYPHS.length)];
      sp.colorKey = SPARK_COLORS[i % SPARK_COLORS.length];
      sp.scale = randRange(0.74, 1.05);
    }
  }

  spawnPuddle(x, y, colorKey = 'neonCyan') {
    const p = this.puddlePool.acquire(true);
    if (!p) return;
    p.active = true;
    p.x = x;
    p.y = y;
    p.age = 0;
    p.duration = randRange(0.65, 1.1);
    p.maxRadius = randRange(16, 28);
    p.colorKey = colorKey;
  }

  triggerGlitch(x, y) {
    this.surgeFlash = Math.min(1.3, this.surgeFlash + 0.62);
    this.spawnSparks(x, y, 22);
    for (let i = 0; i < this.streams.length; i++) {
      const s = this.streams[i];
      if (Math.abs(s.x - x) < 130) {
        s.boost = Math.min(1.5, s.boost + 1.05);
        const gIdx = Math.floor(Math.random() * MATRIX_GLYPHS.length);
        s.charIndices[0] = gIdx;
        s.chars[0] = MATRIX_GLYPHS[gIdx];
      }
    }
    this.spawnPuddle(x, clamp(Math.max(y, this.horizonY + 12), this.horizonY + 8, this.height - 8), 'neonMagenta');
  }

  triggerNeonSurge() {
    this.scanlineY = 0;
    this.surgeFlash = 1.4;
    this.spawnSparks(this.width * 0.5, this.height * 0.44, 24);
    this.spawnSparks(this.tower.x, this.tower.baseY - this.tower.height * 0.68, 18);
    for (let i = 0; i < this.streams.length; i++) {
      this.streams[i].boost = Math.min(1.5, this.streams[i].boost + 0.95);
    }
  }

  triggerCyberOverdrive(durationSec = 25) {
    this.overdriveTimer = Math.max(this.overdriveTimer, durationSec);
    this.triggerNeonSurge();
  }

  update(dt, _time) {
    const w = this.width;
    const h = this.height;
    const overdrive = this.overdriveTimer > 0;
    this.pointerNormX = lerp(this.pointerNormX, this.targetPointerNormX, 1 - dampFactor(0.90, dt));

    if (overdrive) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    }
    this.surgeFlash = Math.max(0, this.surgeFlash - dt * 1.05);

    if (this.scanlineY >= 0) {
      this.scanlineY += dt * h * 1.42;
      if (this.scanlineY > h + 44) {
        this.scanlineY = -1;
      }
    }

    const speedMult = overdrive ? 1.55 : 1.0;
    for (let i = 0; i < this.streams.length; i++) {
      const s = this.streams[i];
      s.boost = Math.max(0, s.boost - dt * 0.85);
      if (this.pointerActive && Math.abs(s.x - this.pointerX) < 52) {
        s.boost = Math.min(1.1, s.boost + dt * 2.6);
      }

      s.headRow += s.speed * speedMult * (1 + s.boost * 0.45) * dt;
      if (s.headRow - s.trailLen > this.rows + 2) {
        s.headRow = randRange(-s.trailLen - 6, -1);
      }

      s.mutateAccum += dt;
      if (s.mutateAccum >= s.mutateInterval) {
        s.mutateAccum = 0;
        const idx = Math.floor(Math.random() * s.trailLen);
        const gIdx1 = Math.floor(Math.random() * MATRIX_GLYPHS.length);
        const gIdx0 = Math.floor(Math.random() * MATRIX_GLYPHS.length);
        s.charIndices[idx] = gIdx1;
        s.chars[idx] = MATRIX_GLYPHS[gIdx1];
        s.charIndices[0] = gIdx0;
        s.chars[0] = MATRIX_GLYPHS[gIdx0];
      }
    }

    // Update elevated maglev trains
    const trainMult = overdrive ? 1.65 : 1 + this.surgeFlash * 0.45;
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      tr.x += tr.dir * tr.speed * trainMult * dt;
      const span = tr.length * 10 + 90;
      if (tr.dir > 0 && tr.x > w + span) tr.x = -span;
      if (tr.dir < 0 && tr.x < -span) tr.x = w + span;
    }

    // Update flying cyberpunk drones
    for (let i = 0; i < this.drones.length; i++) {
      const dr = this.drones[i];
      dr.x += dr.vx * (overdrive ? 1.4 : 1.0) * dt;
      if (dr.dir > 0 && dr.x > w + 40) dr.x = -40;
      if (dr.dir < 0 && dr.x < -40) dr.x = w + 40;
    }

    // Occasional raindrop puddle ripples on the wet street
    if (Math.random() < dt * (overdrive ? 9.5 : 5.5)) {
      const px = randRange(24, w - 24);
      const py = randRange(this.horizonY + 8, h - 8);
      const col = px < w * 0.33 ? 'neonCyan' : px > w * 0.67 ? 'neonMagenta' : 'matrixBright';
      this.spawnPuddle(px, py, col);
    }

    const puddles = this.puddlePool.items;
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.duration) p.active = false;
    }

    const sparkDamp = dampFactor(0.92, dt);
    const sparks = this.sparkPool.items;
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.active = false;
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= sparkDamp;
      sp.vy *= sparkDamp;
    }
  }

  drawDetailedTokyoTower(sctx, atlas, ecoActive) {
    const tw = this.tower;
    const baseY = tw.baseY;
    const topY = baseY - tw.height;

    // Warm crimson-orange architectural floodlight aura behind Neo-Tokyo Tower
    const towerAura = sctx.createRadialGradient(
      tw.x,
      baseY - tw.height * 0.42,
      8,
      tw.x,
      baseY - tw.height * 0.42,
      tw.height * 0.48
    );
    towerAura.addColorStop(0, 'rgba(244, 63, 94, 0.24)');
    towerAura.addColorStop(0.45, 'rgba(251, 146, 60, 0.10)');
    towerAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sctx.globalAlpha = 1;
    sctx.fillStyle = towerAura;
    sctx.beginPath();
    sctx.arc(tw.x, baseY - tw.height * 0.42, tw.height * 0.48, 0, Math.PI * 2);
    sctx.fill();

    const tiers = ecoActive ? 22 : 38;
    for (let i = 0; i < tiers; i++) {
      const frac = i / Math.max(1, tiers - 1);
      const ty = baseY - frac * tw.height;
      // Classic Eiffel / Tokyo Tower exponential hyperboloid taper
      const halfSpan = Math.pow(1 - frac, 1.85) * 48 + (frac > 0.78 ? 1.5 : 4.2);

      // Alternating classic Tokyo Tower crimson-orange & illuminated white aviation bands
      const bandIdx = Math.floor(frac * 7);
      const bandColor = bandIdx % 2 === 0 ? 'tokyoTower' : bandIdx === 3 || bandIdx === 5 ? 'matrixHead' : 'tokyoOrange';
      const isMainDeck = Math.abs(frac - 0.36) < 0.038;
      const isTopDeck = Math.abs(frac - 0.65) < 0.032;

      if (isMainDeck || isTopDeck) {
        const deckSpan = halfSpan + (isMainDeck ? 10 : 7);
        sctx.globalAlpha = 0.94;
        for (let dx = -deckSpan; dx <= deckSpan; dx += 5.5) {
          const isEdge = Math.abs(dx) > deckSpan - 6;
          atlas.drawGlyph(
            sctx,
            isEdge ? '║' : Math.abs(Math.round(dx / 5.5)) % 2 === 0 ? '#' : '═',
            isEdge ? 'tokyoTower' : isMainDeck ? 'neonAmber' : 'matrixHead',
            false,
            tw.x + dx,
            ty,
            0.72
          );
        }
        continue;
      }

      if (frac > 0.79) {
        // Upper broadcast antenna mast
        sctx.globalAlpha = 0.86;
        atlas.drawGlyph(sctx, '│', frac > 0.90 ? 'matrixHead' : 'tokyoTower', false, tw.x, ty, 0.74);
        if (i % 3 === 0) {
          sctx.globalAlpha = 0.62;
          atlas.drawGlyph(sctx, '─', 'neonPink', false, tw.x - 4, ty, 0.56);
          atlas.drawGlyph(sctx, '─', 'neonPink', false, tw.x + 4, ty, 0.56);
        }
        continue;
      }

      // Main legs + arched lower portal + internal cross-braced steel lattice
      sctx.globalAlpha = 0.82;
      atlas.drawGlyph(sctx, '/', bandColor, false, tw.x - halfSpan, ty, 0.72);
      atlas.drawGlyph(sctx, '\\', bandColor, false, tw.x + halfSpan, ty, 0.72);
      if (halfSpan > 12) {
        sctx.globalAlpha = 0.62;
        atlas.drawGlyph(sctx, '/', 'tokyoTower', false, tw.x - halfSpan + 4.5, ty, 0.66);
        atlas.drawGlyph(sctx, '\\', 'tokyoTower', false, tw.x + halfSpan - 4.5, ty, 0.66);
      }

      // Cross-bracing interior trusses (open grand arch at very bottom frac < 0.16)
      if (frac >= 0.15) {
        const innerSpan = Math.max(0, halfSpan - 7);
        const step = ecoActive ? 10 : 7.5;
        sctx.globalAlpha = 0.52;
        for (let dx = -innerSpan; dx <= innerSpan; dx += step) {
          const ch = i % 2 === 0 ? 'x' : '=';
          atlas.drawGlyph(sctx, ch, i % 3 === 0 ? bandColor : 'neonPink', false, tw.x + dx, ty, 0.62);
        }
      } else if (Math.abs(frac - 0.14) < 0.025) {
        // Grand arched portal rim
        sctx.globalAlpha = 0.76;
        for (let dx = -halfSpan + 8; dx <= halfSpan - 8; dx += 6.5) {
          atlas.drawGlyph(sctx, '═', 'tokyoOrange', false, tw.x + dx, ty, 0.66);
        }
      }
    }

    // Subtle peak glow dot at tip
    sctx.globalAlpha = 0.9;
    atlas.drawGlyph(sctx, '✦', 'tokyoTower', false, tw.x, topY - 4, 0.78);
  }

  ensureSkylineCache(atlas, ecoActive) {
    const dpr = Math.min(atlas.dpr || 1, 1.25);
    const style = atlas.glyphStyle || 'classic';
    const w = this.width;
    const h = this.height;
    if (
      this._skylineCanvas &&
      this._skylineW === w &&
      this._skylineH === h &&
      this._skylineDpr === dpr &&
      this._skylineEco === ecoActive &&
      this._skylineGlyphStyle === style
    ) {
      return this._skylineCanvas;
    }

    if (typeof atlas.ensureCapacityFor === 'function') {
      atlas.ensureCapacityFor(512);
    }

    const cropY = this._skylineTopY;
    const cropH = Math.max(1, h - cropY);
    const pxW = Math.max(1, Math.ceil(w * dpr));
    const pxH = Math.max(1, Math.ceil(cropH * dpr));
    let cache = this._skylineCanvas;
    if (!cache || cache.width !== pxW || cache.height !== pxH) {
      cache = createOffscreen(pxW, pxH);
    }

    const sctx = cache.getContext('2d');
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, pxW, pxH);
    sctx.setTransform(dpr, 0, 0, dpr, 0, -cropY * dpr);

    // 1. Varied far cyberpunk megastructures (ziggurat, twin towers, asymmetric blade monoliths)
    for (let i = 0; i < this.farArcologies.length; i++) {
      const a = this.farArcologies[i];
      const topY = this.horizonY - a.height;
      sctx.globalAlpha = 0.88;
      sctx.fillStyle = '#070e1c';

      if (a.kind === 'twin') {
        const gap = 8;
        const colW = (a.topW - gap) * 0.5;
        sctx.fillRect(a.x - a.topW * 0.5, topY + 10, colW, a.height - 10);
        sctx.fillRect(a.x + gap * 0.5, topY, colW, a.height);
        // Elevated skybridge connecting the twin towers
        const bridgeY = topY + a.height * 0.34;
        sctx.fillRect(a.x - gap, bridgeY, gap * 2, 10);
        sctx.globalAlpha = 0.52;
        atlas.drawGlyph(sctx, '═', a.colorKey, false, a.x, bridgeY + 4, 0.66);
      } else if (a.kind === 'blade') {
        const slant = 28;
        sctx.beginPath();
        sctx.moveTo(a.x - a.baseW * 0.42, this.horizonY);
        sctx.lineTo(a.x - a.topW * 0.55, topY);
        sctx.lineTo(a.x + a.topW * 0.55, topY + slant);
        sctx.lineTo(a.x + a.baseW * 0.48, this.horizonY);
        sctx.closePath();
        sctx.fill();
      } else {
        // Stepped Neo-Tokyo ziggurat arcology
        const s1 = topY + a.height * 0.24;
        const s2 = topY + a.height * 0.56;
        sctx.beginPath();
        sctx.moveTo(a.x - a.baseW * 0.5, this.horizonY);
        sctx.lineTo(a.x - a.baseW * 0.44, s2);
        sctx.lineTo(a.x - a.baseW * 0.34, s2);
        sctx.lineTo(a.x - a.baseW * 0.28, s1);
        sctx.lineTo(a.x - a.topW * 0.5, s1);
        sctx.lineTo(a.x - a.topW * 0.5, topY);
        sctx.lineTo(a.x + a.topW * 0.5, topY);
        sctx.lineTo(a.x + a.topW * 0.5, s1);
        sctx.lineTo(a.x + a.baseW * 0.28, s1);
        sctx.lineTo(a.x + a.baseW * 0.34, s2);
        sctx.lineTo(a.x + a.baseW * 0.44, s2);
        sctx.lineTo(a.x + a.baseW * 0.5, this.horizonY);
        sctx.closePath();
        sctx.fill();
      }

      // Subtle architectural diagonal/horizontal ASCII structural trusses on far megastructures
      const rowStep = ecoActive ? 14 : 9.5;
      for (let ry = topY + 8; ry < this.horizonY - 8; ry += rowStep) {
        const frac = (ry - topY) / Math.max(1, a.height);
        const halfW =
          a.kind === 'twin'
            ? a.topW * 0.5
            : a.kind === 'blade'
              ? lerp(a.topW * 0.52, a.baseW * 0.44, frac)
              : frac < 0.24
                ? a.topW * 0.5
                : frac < 0.56
                  ? a.baseW * 0.31
                  : a.baseW * 0.46;

        sctx.globalAlpha = 0.34;
        atlas.drawGlyph(sctx, a.kind === 'twin' ? '│' : '/', 'tokyoGrid', false, a.x - halfW, ry, 0.64);
        atlas.drawGlyph(sctx, a.kind === 'twin' ? '│' : '\\', 'tokyoGrid', false, a.x + halfW, ry, 0.64);

        const isSkyDeck = Math.round(frac * 10) % 3 === 0;
        const xStep = ecoActive ? 14 : 9.5;
        for (let rx = a.x - halfW + 7; rx <= a.x + halfW - 7; rx += xStep) {
          if (a.kind === 'twin' && Math.abs(rx - a.x) < 4) continue;
          if (isSkyDeck) {
            sctx.globalAlpha = 0.26;
            atlas.drawGlyph(sctx, '─', a.colorKey, false, rx, ry, 0.58);
          } else if (hash01(i * 59 + rx * 2.1 + ry * 3.7) > 0.68) {
            sctx.globalAlpha = 0.24;
            atlas.drawGlyph(sctx, ':', 'tokyoGrid', false, rx, ry, 0.56);
          }
        }
      }

      // Glowing crown strip & tall twin antenna on far arcology roof
      sctx.globalAlpha = 0.54;
      for (let rx = a.x - a.topW * 0.44; rx <= a.x + a.topW * 0.44; rx += 7) {
        if (a.kind === 'twin' && Math.abs(rx - a.x) < 4) continue;
        const crownY = a.kind === 'blade' ? topY + ((rx - (a.x - a.topW * 0.44)) / Math.max(1, a.topW)) * 24 : topY;
        atlas.drawGlyph(sctx, '═', a.colorKey, false, rx, crownY + 1, 0.64);
      }
      if (a.kind !== 'twin') {
        const antX = a.kind === 'blade' ? a.x - a.topW * 0.35 : a.x;
        sctx.globalAlpha = 0.52;
        for (let ay = topY - 5; ay >= topY - 28; ay -= 7) {
          atlas.drawGlyph(sctx, '│', 'tokyoGrid', false, antX, ay, 0.60);
        }
        sctx.globalAlpha = 0.85;
        atlas.drawGlyph(sctx, '*', 'tokyoTower', false, antX, topY - 32, 0.64);
      }
    }

    // 2. Monumental detailed Neo-Tokyo Tower
    this.drawDetailedTokyoTower(sctx, atlas, ecoActive);

    // 3. Detailed Mid & Foreground Cyberpunk Skyscrapers
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      sctx.globalAlpha = 0.96;
      sctx.fillStyle = '#050a14';

      // Architectural roof silhouette (slanted Blade-Runner roof, stepped ziggurat, or flat crown)
      sctx.beginPath();
      if (b.roofStyle === 'slantL') {
        sctx.moveTo(b.x, this.horizonY + 2);
        sctx.lineTo(b.x, b.topY);
        sctx.lineTo(b.x + b.width, b.topY + 18);
        sctx.lineTo(b.x + b.width, this.horizonY + 2);
      } else if (b.roofStyle === 'slantR') {
        sctx.moveTo(b.x, this.horizonY + 2);
        sctx.lineTo(b.x, b.topY + 18);
        sctx.lineTo(b.x + b.width, b.topY);
        sctx.lineTo(b.x + b.width, this.horizonY + 2);
      } else if (b.roofStyle === 'stepped') {
        const inset = Math.min(14, b.width * 0.22);
        sctx.moveTo(b.x, this.horizonY + 2);
        sctx.lineTo(b.x, b.topY + 14);
        sctx.lineTo(b.x + inset, b.topY + 14);
        sctx.lineTo(b.x + inset, b.topY);
        sctx.lineTo(b.x + b.width - inset, b.topY);
        sctx.lineTo(b.x + b.width - inset, b.topY + 14);
        sctx.lineTo(b.x + b.width, b.topY + 14);
        sctx.lineTo(b.x + b.width, this.horizonY + 2);
      } else {
        sctx.rect(b.x, b.topY, b.width, b.height + 2);
      }
      sctx.closePath();
      sctx.fill();

      // Structural ASCII vertical framing girders on building edges
      const frameStep = ecoActive ? 14 : 9.5;
      const leftTop = b.roofStyle === 'slantR' ? b.topY + 18 : b.roofStyle === 'stepped' ? b.topY + 14 : b.topY;
      const rightTop = b.roofStyle === 'slantL' ? b.topY + 18 : b.roofStyle === 'stepped' ? b.topY + 14 : b.topY;
      sctx.globalAlpha = 0.42;
      for (let fy = leftTop + 4; fy < this.horizonY - 4; fy += frameStep) {
        atlas.drawGlyph(sctx, '│', 'tokyoGrid', false, b.x + 2, fy, 0.64);
      }
      for (let fy = rightTop + 4; fy < this.horizonY - 4; fy += frameStep) {
        atlas.drawGlyph(sctx, '│', 'tokyoGrid', false, b.x + b.width - 2, fy, 0.64);
      }

      // Glowing neon roofline trim
      sctx.globalAlpha = 0.62;
      for (let rx = b.x + 5; rx <= b.x + b.width - 5; rx += 7.5) {
        const frac = (rx - b.x) / Math.max(1, b.width);
        const ry =
          b.roofStyle === 'slantL'
            ? b.topY + frac * 18
            : b.roofStyle === 'slantR'
              ? b.topY + (1 - frac) * 18
              : b.roofStyle === 'stepped' && (frac < 0.22 || frac > 0.78)
                ? b.topY + 14
                : b.topY;
        atlas.drawGlyph(sctx, '═', b.accentColor, false, rx, ry + 1, 0.68);
      }

      // Rooftop comms antenna & satellite dish details
      if (b.hasSpire) {
        const ax = b.x + b.width * (b.roofStyle === 'slantL' ? 0.26 : b.roofStyle === 'slantR' ? 0.74 : 0.5);
        const aBase = b.topY + (b.roofStyle === 'slantL' || b.roofStyle === 'slantR' ? 4 : 0);
        sctx.globalAlpha = 0.62;
        for (let ay = aBase - 5; ay >= aBase - b.spireH; ay -= 8) {
          atlas.drawGlyph(sctx, '│', 'tokyoGrid', false, ax, ay, 0.62);
        }
        sctx.globalAlpha = 0.90;
        atlas.drawGlyph(sctx, '*', 'tokyoTower', false, ax, aBase - b.spireH - 4, 0.66);
      }
      if (b.hasDish && b.width > 54) {
        const dx = b.x + b.width * 0.24;
        const dy = Math.max(leftTop, rightTop) - 6;
        sctx.globalAlpha = 0.52;
        atlas.drawGlyph(sctx, '(', 'tokyoGrid', false, dx - 4, dy, 0.62);
        atlas.drawGlyph(sctx, '/', 'tokyoGrid', false, dx, dy, 0.62);
        atlas.drawGlyph(sctx, ')', 'tokyoGrid', false, dx + 4, dy, 0.62);
      }

      // Rich clustered cyberpunk office floors & multi-hue windows
      const wStepX = ecoActive ? 11.5 : 8.0;
      const wStepY = ecoActive ? 12 : 9.2;
      const startY = Math.max(leftTop, rightTop) + 8;
      let rowIdx = 0;
      for (let wy = startY; wy < this.horizonY - 8; wy += wStepY) {
        rowIdx++;
        const isFloorSlab = rowIdx % 5 === 0;
        const litFloor = hash01(b.seed * 43 + rowIdx * 11) > 0.34;
        for (let wx = b.x + 8; wx < b.x + b.width - 8; wx += wStepX) {
          if (isFloorSlab) {
            sctx.globalAlpha = 0.24;
            atlas.drawGlyph(sctx, '─', 'tokyoSteel', false, wx, wy, 0.58);
            continue;
          }
          const r = hash01(b.seed * 73 + wx * 3.1 + wy * 5.7);
          const threshold = litFloor ? 0.44 : 0.76;
          if (r < threshold) {
            if (!ecoActive && r > threshold - 0.16) {
              sctx.globalAlpha = 0.14;
              atlas.drawGlyph(sctx, '·', 'tokyoGrid', false, wx, wy, 0.54);
            }
            continue;
          }
          const wCol =
            r > 0.94
              ? 'neonMagenta'
              : r > 0.87
                ? 'neonAmber'
                : r > 0.76
                  ? 'tokyoWindow'
                  : r > 0.64
                    ? 'neonCyan'
                    : 'matrixMid';
          const wChar = r > 0.90 ? '#' : r > 0.72 ? '=' : ':';
          sctx.globalAlpha = r > 0.88 ? 0.72 : 0.42;
          atlas.drawGlyph(sctx, wChar, wCol, false, wx, wy, 0.62);
        }
      }
    }

    // 4. Elevated Shinkansen / Cyber-Maglev Viaduct Bridge spanning the lower city
    const vy = this.viaductY;
    sctx.globalAlpha = 0.95;
    sctx.fillStyle = '#060c18';
    sctx.fillRect(0, vy - 3, w, 9);
    for (let vx = 4; vx < w; vx += 8) {
      sctx.globalAlpha = 0.68;
      atlas.drawGlyph(sctx, '═', 'tokyoGrid', false, vx, vy, 0.68);
      if (Math.round(vx / 8) % 6 === 0) {
        sctx.globalAlpha = 0.75;
        atlas.drawGlyph(sctx, '·', 'neonCyan', false, vx, vy + 4, 0.62);
      }
    }
    // Arched bridge support pillars down to the street
    const pillarSpacing = clamp(w / 10, 96, 148);
    for (let px = pillarSpacing * 0.5; px < w; px += pillarSpacing) {
      sctx.globalAlpha = 0.62;
      atlas.drawGlyph(sctx, '/', 'tokyoGrid', false, px - 8, vy + 7, 0.66);
      atlas.drawGlyph(sctx, '\\', 'tokyoGrid', false, px + 8, vy + 7, 0.66);
      for (let py = vy + 6; py < this.horizonY + 2; py += 8) {
        atlas.drawGlyph(sctx, '║', 'tokyoSteel', false, px, py, 0.68);
      }
    }

    // 5. Rain-drenched cyber-street / canal mirror base under horizonY
    const roadGrad = sctx.createLinearGradient(0, this.horizonY, 0, h);
    roadGrad.addColorStop(0, 'rgba(7, 13, 25, 0.96)');
    roadGrad.addColorStop(0.5, 'rgba(4, 9, 18, 0.98)');
    roadGrad.addColorStop(1, 'rgba(2, 5, 11, 1)');
    sctx.globalAlpha = 1;
    sctx.fillStyle = roadGrad;
    sctx.fillRect(0, this.horizonY, w, h - this.horizonY + 4);

    // Subtle glowing shoreline / wet avenue curb separating city & street reflection
    for (let x = 6; x < w; x += 9) {
      sctx.globalAlpha = 0.36;
      atlas.drawGlyph(sctx, '─', x % 36 < 18 ? 'neonCyan' : 'matrixMid', false, x, this.horizonY + 1, 0.64);
    }

    this._skylineCanvas = cache;
    this._skylineW = w;
    this._skylineH = h;
    this._skylineDpr = dpr;
    this._skylineEco = ecoActive;
    this._skylineGlyphStyle = style;
    this._skylineCropY = cropY;
    this._skylineCropH = cropH;
    return cache;
  }

  renderSearchlights(ctx, time, overdrive) {
    const beamLen = this._beamLen;
    const spread = overdrive ? 0.13 : 0.095;
    const bxEnd = Math.cos(spread) * beamLen;
    const bySpan = Math.sin(spread) * beamLen;
    const grads = overdrive ? this._searchGradsOverdrive : this._searchGradsNormal;

    ctx.globalAlpha = 1;
    for (let i = 0; i < this.searchlights.length; i++) {
      const sl = this.searchlights[i];
      const ang = sl.baseAngle + Math.sin(time * sl.speed + sl.phase) * sl.amp + this.pointerNormX * 0.08;
      ctx.save();
      ctx.translate(sl.baseX, sl.baseY);
      ctx.rotate(ang);
      ctx.fillStyle = grads[i];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(bxEnd, -bySpan);
      ctx.lineTo(bxEnd, bySpan);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  render(ctx, atlas, time, _solarPhase, ecoActive = false) {
    const w = this.width;
    const h = this.height;
    const overdrive = this.overdriveTimer > 0;
    const useIndexed = typeof atlas.drawGlyphIndexed === 'function' && !atlas.hasCustomDrawGlyph();
    if (useIndexed) {
      this.ensureAtlasMaps(atlas);
    }
    this.ensureRenderGradients(ctx);
    if (!ecoActive || (this.scanlineY >= 0 && this.scanlineY <= h)) {
      this.ensureSprites();
    }

    // 1. Cyber-smog Neo-Tokyo ambient horizon dome + sweeping volumetric searchlights
    ctx.globalAlpha = 1;
    ctx.fillStyle = overdrive ? this._hazeGradOverdrive : this._hazeGradNormal;
    ctx.fillRect(0, h * 0.36, w, h * 0.64);

    if (!ecoActive) {
      this.renderSearchlights(ctx, time, overdrive);
    }

    // 2. Dense 3-plane cascading Matrix Digital Rain
    const colStep = ecoActive ? 2 : 1;
    const stepY = this.stepY;
    const horizonLimit = this.horizonY + 8;
    const maxVisibleRow = Math.floor(horizonLimit / stepY - 0.5);
    const scanY = this.scanlineY;
    const scanBand = stepY * 2.8;
    const charAtlas = this._matrixCharAtlasIdx;
    const colorRows = this._colorRowIdx;
    let lastAlpha = -1;

    for (let i = 0; i < this.streams.length; i += colStep) {
      const s = this.streams[i];
      const headInt = Math.floor(s.headRow);
      const kStart = Math.max(0, headInt - maxVisibleRow);
      const kEnd = Math.min(s.trailLen - 1, headInt);
      if (kStart > kEnd) continue;

      const baseScale = s.scale;
      const streamAlpha = s.baseAlpha * (1 + s.boost * 0.48);
      const trailLut = TRAIL_ALPHA_LUT[s.trailLen];
      const isCyan = s.theme === 'cyan';
      const isMagenta = s.theme === 'magenta';
      const depth = s.depth;
      const sx = s.x;

      for (let k = kStart; k <= kEnd; k++) {
        const gy = (headInt - k + 0.5) * stepY;
        const scanNear = scanY >= 0 && Math.abs(gy - scanY) < scanBand ? 0.58 : 0;
        const alpha = clamp(streamAlpha * trailLut[k] + scanNear, 0.03, 1);

        let ckIdx;
        let glow = false;
        if (k === 0 || scanNear > 0.3) {
          ckIdx = CK_HEAD;
          glow = !ecoActive && depth >= 1;
        } else if (overdrive && ((s.col + k) & 3) === 0) {
          ckIdx = k < 4 ? CK_CYAN : CK_MAGENTA;
          glow = !ecoActive && k < 3;
        } else if (isCyan) {
          ckIdx = k < 4 ? CK_CYAN : k < 8 ? CK_WINDOW : CK_FADE;
          glow = !ecoActive && k < 2;
        } else if (isMagenta) {
          ckIdx = k < 4 ? CK_MAGENTA : k < 8 ? CK_PINK : CK_FADE;
          glow = !ecoActive && k < 2;
        } else {
          ckIdx = k < 3 ? CK_BRIGHT : k < 7 ? CK_MID : k < 12 ? CK_DARK : CK_FADE;
          glow = !ecoActive && k <= 2 && depth === 2;
        }

        if (Math.abs(alpha - lastAlpha) > 0.035) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }
        if (useIndexed) {
          const cIdx = charAtlas[s.charIndices[k]];
          const rIdx = colorRows[ckIdx];
          if (cIdx >= 0 && rIdx >= 0) {
            atlas.drawGlyphIndexed(ctx, cIdx, rIdx, glow, sx, gy, baseScale);
          }
        } else {
          atlas.drawGlyph(ctx, s.chars[k], MATRIX_COLOR_KEYS[ckIdx], glow, sx, gy, baseScale);
        }
      }
    }

    // 3. Flying cyberpunk spinner drones weaving behind/among the megatowers
    for (let i = 0; i < this.drones.length; i++) {
      const dr = this.drones[i];
      const dy = dr.y + Math.sin(time * 2.2 + dr.bobPhase) * 3.0;
      const headCh = dr.dir > 0 ? '>' : '<';
      ctx.globalAlpha = 0.90;
      atlas.drawGlyph(ctx, headCh, dr.headColor, !ecoActive, dr.x, dy, 0.72);
      for (let t = 1; t <= 3; t++) {
        ctx.globalAlpha = 0.56 - t * 0.14;
        atlas.drawGlyph(ctx, t === 1 ? '-' : '·', dr.tailColor, t === 1 && !ecoActive, dr.x - dr.dir * t * 7.5, dy, 0.64);
      }
    }

    // 4. Cached 3-layer Neo-Tokyo Metropolis, Arcologies, Tokyo Tower & Viaduct (vertically cropped)
    const skyline = this.ensureSkylineCache(atlas, ecoActive);
    ctx.globalAlpha = 1;
    ctx.drawImage(skyline, 0, this._skylineCropY, w, this._skylineCropH);

    // 5. Animated Tokyo Tower beacon & pulsing observation deck highlights
    const beaconPulse = 0.5 + 0.5 * Math.sin(time * 3.6);
    ctx.globalAlpha = 0.5 + beaconPulse * 0.5;
    atlas.drawGlyph(
      ctx,
      '✦',
      'tokyoTower',
      !ecoActive,
      this.tower.x,
      this.tower.baseY - this.tower.height - 6,
      this.glyphScale * (0.92 + beaconPulse * 0.28)
    );

    // 6. Live Framed Vertical Katakana Neon Billboards with animated marquee sweep
    const signStepY = stepY * 0.92;
    for (let i = 0; i < this.neonSigns.length; i++) {
      const sign = this.neonSigns[i];
      const stable = Math.sin(time * 8.2 + sign.phase) > -0.84;
      const flicker = stable ? 0.78 + 0.20 * Math.sin(time * 2.4 + sign.phase) : 0.22;
      const sweepIdx = Math.floor((time * 2.6 + sign.phase) % Math.max(1, sign.chars.length));
      const boxH = sign.chars.length * signStepY;

      // Subtle neon ambient bloom halo cast around framed sign (pre-baked sprite)
      if (!ecoActive && stable) {
        const sprite = this._neonHaloSprites[sign.colorKey] || this._neonHaloSprites.matrixBright;
        ctx.globalAlpha = 1;
        ctx.drawImage(sprite, sign.x - 34, sign.topY + boxH * 0.45 - 34);
      }

      if (sign.bordered) {
        ctx.globalAlpha = flicker * 0.48;
        for (let k = 0; k < sign.chars.length; k++) {
          const sy = sign.topY + k * signStepY;
          atlas.drawGlyph(ctx, '│', sign.colorKey, false, sign.x - 8.5, sy, 0.66);
          atlas.drawGlyph(ctx, '│', sign.colorKey, false, sign.x + 8.5, sy, 0.66);
        }
      }

      let signLastAlpha = -1;
      for (let k = 0; k < sign.chars.length; k++) {
        const sy = sign.topY + k * signStepY;
        const isLitChar = k === sweepIdx || (overdrive && (k & 1) === 0);
        const a = clamp(flicker * (isLitChar ? 1.2 : 0.92), 0.15, 1);
        if (Math.abs(a - signLastAlpha) > 0.03) {
          ctx.globalAlpha = a;
          signLastAlpha = a;
        }
        atlas.drawGlyph(
          ctx,
          sign.chars[k],
          isLitChar ? 'matrixHead' : sign.colorKey,
          !ecoActive && stable,
          sign.x,
          sy,
          this.glyphScale * 0.80
        );
      }
    }

    // Horizontal rooftop holographic banners
    for (let i = 0; i < this.roofBanners.length; i++) {
      const rb = this.roofBanners[i];
      const pulse = 0.72 + 0.28 * Math.sin(time * 3.1 + rb.phase);
      const startX = rb.x - ((rb.chars.length - 1) * 9.5) * 0.5;
      ctx.globalAlpha = pulse * 0.55;
      atlas.drawGlyph(ctx, '║', rb.colorKey, false, startX - 9, rb.y, 0.68);
      atlas.drawGlyph(ctx, '║', rb.colorKey, false, startX + rb.chars.length * 9.5, rb.y, 0.68);
      ctx.globalAlpha = pulse;
      for (let k = 0; k < rb.chars.length; k++) {
        atlas.drawGlyph(ctx, rb.chars[k], rb.colorKey, !ecoActive, startX + k * 9.5, rb.y, 0.74);
      }
    }

    // 7. Live Cyber-Maglev Trains gliding across the elevated viaduct!
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      const ty = this.viaductY - (tr.dir > 0 ? 5 : 2);
      // Headlight beam cone (pre-baked sprite)
      if (!ecoActive && tr.x > -50 && tr.x < w + 50) {
        ctx.globalAlpha = 1;
        ctx.drawImage(this._headlightSprites[tr.dir > 0 ? 1 : 0], tr.x - 42, ty - 16);
      }

      for (let seg = 0; seg < tr.length; seg++) {
        const sx = tr.x - tr.dir * seg * 7.5;
        if (sx < -14 || sx > w + 14) continue;
        const isNose = seg === 0;
        const isTail = seg === tr.length - 1;
        const ch = isNose ? (tr.dir > 0 ? '>' : '<') : isTail ? '~' : (seg & 1) === 0 ? '═' : '#';
        const col = isNose ? tr.headColor : isTail ? 'tokyoTower' : tr.colorKey;
        ctx.globalAlpha = isNose ? 0.98 : 0.86 - seg * 0.04;
        atlas.drawGlyph(ctx, ch, col, !ecoActive && (isNose || seg < 3), sx, ty, 0.74);
      }
      // Subtle fading speed trail behind train
      for (let trk = 1; trk <= 4; trk++) {
        const tx = tr.x - tr.dir * (tr.length * 7.5 + trk * 8);
        if (tx < -10 || tx > w + 10) continue;
        ctx.globalAlpha = 0.38 * (1 - trk * 0.22);
        atlas.drawGlyph(ctx, trk === 1 ? '-' : '·', tr.colorKey, false, tx, ty, 0.66);
      }
    }

    // 8. Shimmering wet-street neon reflections aligned to Tokyo Tower & billboards (1D column LUT)
    const reflLut = ecoActive ? this._reflLutEco : this._reflLutNormal;
    const reflRows = ecoActive ? 4 : 8;
    const reflCount = reflLut.count;
    const reflXs = reflLut.xs;
    const reflBoosts = reflLut.boosts;
    const reflColIds = reflLut.colIds;
    const reflColKeys = reflLut.colKeys;
    const reflScale = this.glyphScale * 0.78;
    const waterAtlas = this._waterCharAtlasIdx;
    const odMult = overdrive ? 1.35 : 1;
    const time25 = time * 2.5;
    const time17 = time * 1.7;
    const time24 = time * 2.4;
    lastAlpha = -1;

    for (let r = 0; r < reflRows; r++) {
      const ry = this.horizonY + 8 + r * (stepY * 0.84);
      if (ry > h - 2) break;
      const rowFade = (1 - r / Math.max(1, reflRows + 1)) * odMult;
      const allowRowGlow = r < 3 && !ecoActive;
      const rPhaseA = time25 + r * 1.35;
      const rPhaseB = r - time17;

      for (let ci = 0; ci < reflCount; ci++) {
        const x = reflXs[ci];
        const ripple = Math.sin(x * 0.055 + rPhaseA) + 0.45 * Math.cos(x * 0.025 + rPhaseB);
        if (ripple < -0.15) continue;

        const boost = reflBoosts[ci];
        const wIdx = (Math.floor(x * 0.12 + time24) + r) % WATER_CHARS.length;
        const alpha = clamp((0.12 + boost * 0.44 + (ripple > 0 ? ripple * 0.14 : 0)) * rowFade, 0.04, 0.88);
        if (Math.abs(alpha - lastAlpha) > 0.04) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }
        if (useIndexed) {
          const cIdx = waterAtlas[wIdx];
          const rIdx = colorRows[reflColIds[ci]];
          if (cIdx >= 0 && rIdx >= 0) {
            atlas.drawGlyphIndexed(
              ctx,
              cIdx,
              rIdx,
              allowRowGlow && boost > 0.52,
              x,
              ry,
              reflScale
            );
          }
        } else {
          atlas.drawGlyph(
            ctx,
            WATER_CHARS[wIdx],
            reflColKeys[ci],
            allowRowGlow && boost > 0.52,
            x,
            ry,
            reflScale
          );
        }
      }
    }

    // Wet-street raindrop puddles
    const puddles = this.puddlePool.items;
    lastAlpha = -1;
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p.active) continue;
      const pt = p.age / p.duration;
      const rad = p.maxRadius * pt;
      const a = (1 - pt) * 0.56;
      if (Math.abs(a - lastAlpha) > 0.04) {
        ctx.globalAlpha = a;
        lastAlpha = a;
      }
      atlas.drawGlyph(ctx, '(', p.colorKey, false, p.x - rad, p.y, 0.66);
      atlas.drawGlyph(ctx, ')', p.colorKey, false, p.x + rad, p.y, 0.66);
    }

    // 9. Dual-tone cyber scanline wave (pre-baked sprite)
    if (scanY >= 0 && scanY <= h) {
      ctx.globalAlpha = 1;
      ctx.drawImage(this._scanSprite, 0, scanY - 26, w, 52);
    }

    // 10. Digital glitch sparks
    const sparks = this.sparkPool.items;
    lastAlpha = -1;
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      if (!sp.active) continue;
      const st = sp.age / sp.life;
      const alpha = (1 - st) * 0.96;
      if (alpha <= 0.03) continue;
      if (Math.abs(alpha - lastAlpha) > 0.04) {
        ctx.globalAlpha = alpha;
        lastAlpha = alpha;
      }
      atlas.drawGlyph(ctx, sp.char, sp.colorKey, !ecoActive, sp.x, sp.y, sp.scale);
    }

    ctx.globalAlpha = 1;
  }
}
