export const ATLAS_CHARS = [
  '@', '#', '%', '*', '+', ':', '.', '~', '|', '/', "'", '(', ')', '·', 'o', '✿', '❀',
  '≈', '-', '>', '<', '°', '❄',
  ',', ';', '_', '=', '\\', '^', '!', 'I', 'r', 't', 'v', 'c', 'x', 'z', 'e', 'a', 's', 'n', 'u',
  '0', 'O', 'Q', 'S', '8', 'B', 'R', 'K', 'N', 'M', 'W', '$',
  '1', '2', '3', '4', '5', '6', '7', '9',
  '█', '▓', '▒', '░', '▪', '◦', '│', '─', '║', '═', '✦', '✧', '◈', '◆', '◇',
  'ｱ', 'ｲ', 'ｳ', 'ｴ', 'ｵ', 'ｶ', 'ｷ', 'ｸ', 'ｹ', 'ｺ', 'ｻ', 'ｼ', 'ｽ', 'ｾ', 'ｿ',
  'ﾀ', 'ﾁ', 'ﾂ', 'ﾃ', 'ﾄ', 'ﾅ', 'ﾆ', 'ﾇ', 'ﾈ', 'ﾉ', 'ﾊ', 'ﾋ', 'ﾌ', 'ﾍ', 'ﾎ',
  'ﾏ', 'ﾐ', 'ﾑ', 'ﾒ', 'ﾓ', 'ﾔ', 'ﾕ', 'ﾖ', 'ﾗ', 'ﾘ', 'ﾙ', 'ﾚ', 'ﾛ', 'ﾜ', 'ﾝ'
];

export const GLYPH_STYLES = Object.freeze(['classic', 'blocks', 'minimal']);

const BLOCKS_CHAR_MAP = Object.freeze({
  '@': '█', M: '█', W: '█', $: '█', N: '█', '█': '█', '◆': '█',
  '#': '▓', B: '▓', 8: '▓', 0: '▓', O: '▓', Q: '▓', R: '▓', K: '▓', S: '▓', '▓': '▓', '║': '▓', '◈': '▓',
  '%': '▒', '*': '▒', '+': '▒', '=': '▒', '≈': '▒', '~': '▒', '|': '▒', '!': '▒', I: '▒', '/': '▒', '\\': '▒',
  a: '▒', e: '▒', u: '▒', n: '▒', s: '▒', x: '▒', z: '▒', c: '▒', v: '▒', r: '▒', t: '▒', o: '▒',
  '✿': '▒', '❀': '▒', '❄': '▒', '✦': '▒', '✧': '▒', '◇': '▒', '>': '▒', '<': '▒', '^': '▒', '(': '▒', ')': '▒',
  '▒': '▒', '│': '▒', '═': '▒',
  ':': '░', ';': '░', '-': '░', _: '░', '°': '░', "'": '░', ',': '░', '░': '░', '─': '░', '◦': '░',
  '.': '▪', '·': '▪', '▪': '▪'
});

const MINIMAL_CHAR_MAP = Object.freeze({
  '@': '◦', M: '◦', W: '◦', $: '◦', N: '◦', '█': '◦', '◆': '◦', '◈': '◦',
  '#': '+', B: '+', 8: '+', 0: '+', O: '+', Q: '+', R: '+', K: '+', S: '+', '▓': '+', '✦': '+',
  '%': ':', '*': ':', a: ':', e: ':', u: ':', n: ':', s: ':', x: ':', z: ':', c: ':', v: ':', r: ':', t: ':',
  o: ':', '✿': '◦', '❀': '◦', '❄': '+', '✧': '+', '◇': ':', '▒': ':',
  '|': '│', '!': '│', I: '│', '║': '│', '│': '│',
  '=': '─', '≈': '─', '~': '─', '-': '─', _: '─', '═': '─', '─': '─',
  '/': '/', '\\': '\\',
  '+': '·', '>': '·', '<': '·', '^': '·', '(': '·', ')': '·', ':': '·', ';': '·', '°': '·', '░': '·', '◦': '◦',
  ',': '.', "'": '.', '.': '.', '·': '.', '▪': '.'
});

const BLOCK_GRADIENT = ['█', '▓', '▒', '░'];
const MINIMAL_GRADIENT = ['◦', '+', ':', '·'];

export function mapGlyphForStyle(char, style = 'classic') {
  if (style === 'classic' || !char) return char;
  if (style === 'blocks') {
    const mapped = BLOCKS_CHAR_MAP[char];
    if (mapped) return mapped;
    return BLOCK_GRADIENT[char.charCodeAt(0) & 3];
  }
  if (style === 'minimal') {
    const mapped = MINIMAL_CHAR_MAP[char];
    if (mapped) return mapped;
    return MINIMAL_GRADIENT[char.charCodeAt(0) & 3];
  }
  return char;
}

export const PALETTE_COLORS = {
  kohakuWhite: '#f4f8ff',
  tanchoWhite: '#ffffff',
  crimson: '#ff2a4b',
  vermilion: '#ff3b2f',
  goldOgon: '#ffc83d',
  goldHighlight: '#ffea94',
  sumiCharcoal: '#2b3447',
  sumiFin: '#52607a',
  asagiBlue: '#2563eb',
  asagiLight: '#93c5fd',
  asagiOrange: '#ff7a2f',
  ghostCyan: '#bae6fd',
  ghostBright: '#e0f7ff',
  ghostFin: '#67e8f9',
  kohakuFin: '#c9def8',
  goldFin: '#fde08d',
  eyeDark: '#070c16',

  lilyRimDay: '#1f5c43',
  lilyMidDay: '#2d7a58',
  lilyVeinDay: '#52b788',
  lilyRimSunset: '#214d42',
  lilyMidSunset: '#2f6b56',
  lilyVeinSunset: '#62a886',
  lilyRimNight: '#16382c',
  lilyMidNight: '#1f4d3b',
  lilyVeinNight: '#3a7a60',

  lotusPink: '#fbcfe8',
  lotusPinkDeep: '#f9a8d4',
  lotusWhite: '#fff5f7',
  lotusStamen: '#fde047',

  fireflyGreen: '#bef264',
  fireflyGold: '#fde047',
  rainDay: '#bae6fd',
  rainSunset: '#f8c8e0',
  rainNight: '#94c6f5',

  waterCyan: '#7dd3fc',
  waterBlue: '#38bdf8',
  waterAmber: '#fbbf24',
  waterMagenta: '#f472b6',
  pelletGold: '#fde68a',

  sakuraLight: '#ffb7c5',
  sakuraDeep: '#ff8fa3',
  sakuraPale: '#fff0f3',

  turtleShellDark: '#1b4332',
  turtleShellMid: '#2d6a4f',
  turtleScuteGold: '#e9c46a',
  turtleSkin: '#52b788',
  turtleFinTip: '#74c69d',

  whaleBack: '#2c5364',
  whaleFlank: '#3b6e8c',
  whaleSpot: '#e0f4ff',
  whaleFin: '#5b8fa8',

  hammerDark: '#475569',
  hammerMid: '#64748b',
  hammerEdge: '#cbd5e1',
  hammerFin: '#54647a',

  planktonCyan: '#00f5d4',
  planktonBlue: '#38bdf8',
  bubblePearl: '#e0f7ff',
  currentTeal: '#2dd4bf',
  currentDeep: '#0ea5e9',
  baitSilver: '#cbd5e1',
  baitNeon: '#67e8f9',
  jellyBell: '#c084fc',
  jellyRim: '#f0abfc',
  jellyTentacle: '#818cf8',
  kelpDark: '#113b36',
  kelpMid: '#1b5e50',
  kelpTip: '#2e8b72',

  mantaBack: '#1e293b',
  mantaWing: '#334155',
  mantaEdge: '#94a3b8',
  mantaSpot: '#e2e8f0',

  carpGoldDeep: '#f59e0b',
  carpGoldBright: '#fde047',
  carpFinAmber: '#fdba74',
  carpCream: '#fef3c7',

  reefCoral: '#fb7185',
  reefTeal: '#2dd4bf',
  snowWhite: '#f8fafc',
  snowBlue: '#bae6fd',
  iceCyan: '#67e8f9',

  spaceEmber: '#6e280a',
  spaceRust: '#a8430c',
  spaceAmber: '#d97706',
  spaceGold: '#fbbf24',
  spacePale: '#fde68a',
  spaceCore: '#fffbeb',
  spaceSunsetOrange: '#ea580c',
  starCool: '#cbd5e1',
  starBlue: '#93c5fd',
  starWarm: '#fde68a',

  planetSlateDark: '#1e293b',
  planetSlateMid: '#475569',
  planetIceLight: '#cbd5e1',
  planetOceanDark: '#102a4c',
  planetOceanMid: '#2563eb',
  planetOceanLight: '#7dd3fc',
  planetVioletDark: '#2e1a47',
  planetVioletMid: '#7c3aed',
  planetVioletLight: '#ddd6fe',
  planetOchreDark: '#593b18',
  planetOchreMid: '#b07b38',
  planetOchreLight: '#f3d5a5',
  planetCrimsonDark: '#4c1118',
  planetCrimsonMid: '#b91c1c',
  planetCrimsonLight: '#fca5a5',
  planetEmeraldDark: '#0b3828',
  planetEmeraldMid: '#10b981',
  planetEmeraldLight: '#a7f3d0',
  planetRingDust: '#d6b68a',

  quasarEmber: '#0c2d57',
  quasarRust: '#1d4ed8',
  quasarAmber: '#0284c7',
  quasarGold: '#38bdf8',
  quasarPale: '#bae6fd',
  quasarCore: '#f0f9ff',

  violetEmber: '#2e1065',
  violetRust: '#6d28d9',
  violetAmber: '#9333ea',
  violetGold: '#c084fc',
  violetPale: '#e9d5ff',
  violetCore: '#faf5ff',

  nebulaGoldA: '#5c4328',
  nebulaGoldB: '#8a6d4b',
  nebulaBlueA: '#1e3a5f',
  nebulaBlueB: '#3b6ea5',
  nebulaVioletA: '#3b1f5e',
  nebulaVioletB: '#7044a3',

  auroraCore: '#d9ffe8',
  auroraLime: '#6ee7b7',
  auroraMint: '#4ade80',
  auroraEmerald: '#34d399',
  auroraGreenDeep: '#059669',
  auroraCyan: '#22d3ee',
  auroraTeal: '#0d9488',
  auroraAquaDeep: '#0f5c6e',
  auroraIndigo: '#6366f1',
  auroraViolet: '#a78bfa',
  auroraPurpleDeep: '#5b21b6',
  auroraMagenta: '#e879f9',
  auroraCrimson: '#f43f8e',
  mountainRidge: '#2a4858',
  fjordRockDark: '#0b1826',
  fjordRockMid: '#162d42',
  fjordRockLight: '#2b4f6b',
  fjordSnowLit: '#d4f3f9',
  fjordSnowMid: '#7cb5cc',
  fjordPineDark: '#07171f',
  fjordPineMid: '#11333b',
  fjordPineTip: '#216160',

  waveAbyss: '#07152e',
  wavePrussianDeep: '#0f2b5c',
  wavePrussianMid: '#1d4e89',
  wavePrussianLight: '#2e6fb3',
  waveCerulean: '#5ba3d9',
  waveSeafoam: '#9ed4f2',
  waveFoamIce: '#d8effc',
  waveFoamWhite: '#f6fbff',
  waveWashiCream: '#e8d5b5',
  waveWashiWarm: '#cbb28a',
  waveFujiDark: '#182d52',
  waveFujiMid: '#2a4a78',
  waveWoodDark: '#7a5428',
  waveWoodMid: '#b88948',
  waveWoodLight: '#e4be7a',
  waveInk: '#030a18',
  waveFoamAqua: '#7ec4e8',
  waveIndigoMid: '#153973',

  bambooDeep: '#09241b',
  bambooShadow: '#0f3d2e',
  bambooMid: '#1b664b',
  bambooLeaf: '#2fa374',
  bambooBright: '#6ee7b7',
  bambooNode: '#a7f3d0',
  bambooMist: '#99f6e4',
  bambooLantern: '#fbbf24',
  bambooLanternWarm: '#fde68a',
  bambooRain: '#bae6fd',
  bambooStone: '#1e3a34',

  galaxyCore: '#fffef2',
  galaxyGold: '#fde68a',
  galaxyAmber: '#f59e0b',
  galaxyRose: '#fb7185',
  galaxyMagenta: '#e879f9',
  galaxyViolet: '#a78bfa',
  galaxyIndigo: '#6366f1',
  galaxyBlue: '#38bdf8',
  galaxyCyan: '#22d3ee',
  galaxyTeal: '#2dd4bf',
  galaxyDust: '#475569',
  galaxyDeepBlue: '#1e3a8a',
  galaxyDustDark: '#2b1840',
  galaxyPinkBright: '#f472b6',
  galaxyStarBlue: '#7dd3fc',

  matrixHead: '#ecfdf5',
  matrixBright: '#4ade80',
  matrixMid: '#22c55e',
  matrixDark: '#15803d',
  matrixFade: '#064e3b',
  neonCyan: '#22d3ee',
  neonMagenta: '#f472b6',
  neonPink: '#fb7185',
  neonAmber: '#fbbf24',
  tokyoTower: '#f43f5e',
  tokyoDark: '#0b1220',
  tokyoBuilding: '#131d33',
  tokyoWindow: '#38bdf8',
  tokyoSteel: '#1e293b',
  tokyoGrid: '#334866',
  tokyoOrange: '#fb923c',
  tokyoPurple: '#a855f7'
};

const LOGICAL_CELL = 22;
const ATLAS_COLS = 32;
const INITIAL_ROWS = 8;
const FONT_SPEC = '600 12px "Cascadia Code", "JetBrains Mono", "Fira Code", Consolas, monospace';

export class GlyphAtlas {
  constructor(dpr = window.devicePixelRatio || 1, glyphStyle = 'classic', initialRows = INITIAL_ROWS) {
    this.dpr = 0;
    this.invDpr = 1;
    this.cellLogical = LOGICAL_CELL;
    this.cellStepLogical = LOGICAL_CELL;
    this.halfStepLogical = LOGICAL_CELL * 0.5;
    this.cellPx = 0;
    this.canvas = null;
    this.actx = null;
    this.initialRows = Math.max(INITIAL_ROWS, initialRows | 0);
    this.rows = this.initialRows;
    this.glowEnabled = true;
    this.glyphStyle = GLYPH_STYLES.includes(glyphStyle) ? glyphStyle : 'classic';
    this.capacity = ATLAS_COLS * this.initialRows;
    this.nextSlot = 0;

    // Fast numeric index lookups to avoid string concatenation or object allocation at draw time
    this.charIndex = Object.create(null);
    for (let i = 0; i < ATLAS_CHARS.length; i++) {
      this.charIndex[ATLAS_CHARS[i]] = i;
    }

    this.colorKeys = Object.keys(PALETTE_COLORS);
    this.colorIndex = Object.create(null);
    for (let i = 0; i < this.colorKeys.length; i++) {
      this.colorIndex[this.colorKeys[i]] = i;
    }

    this.charCount = ATLAS_CHARS.length;
    this.slotLookup = new Int16Array(this.charCount * this.colorKeys.length * 2);
    this.slotLookup.fill(-1);
    this.ensureDpr(dpr);
  }

  ensureDpr(dpr) {
    const normalizedDpr = Math.max(1, Math.min(dpr || 1, 2.5));
    if (Math.abs(normalizedDpr - this.dpr) < 0.01 && this.canvas) {
      return false;
    }
    this.dpr = normalizedDpr;
    this.buildAtlas();
    return true;
  }

  createCanvas(widthPx, heightPx) {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(widthPx, heightPx);
    }
    const el = document.createElement('canvas');
    el.width = widthPx;
    el.height = heightPx;
    return el;
  }

  buildAtlas() {
    const cellPx = Math.ceil(this.cellLogical * this.dpr);
    const cellStepLogical = cellPx / this.dpr;
    this.cellPx = cellPx;
    this.cellStepLogical = cellStepLogical;
    this.halfStepLogical = cellStepLogical * 0.5;
    this.invDpr = 1 / this.dpr;

    this.rows = this.initialRows;
    this.capacity = ATLAS_COLS * this.initialRows;
    this.nextSlot = 0;
    this.slotLookup.fill(-1);

    const offscreen = this.createCanvas(ATLAS_COLS * cellPx, this.rows * cellPx);
    const actx = offscreen.getContext('2d');
    actx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    actx.font = FONT_SPEC;
    actx.textAlign = 'center';
    actx.textBaseline = 'middle';

    this.canvas = offscreen;
    this.actx = actx;
  }

  growAtlas() {
    const nextRows = this.rows * 2;
    const nextCanvas = this.createCanvas(ATLAS_COLS * this.cellPx, nextRows * this.cellPx);
    const nextCtx = nextCanvas.getContext('2d');
    // Copy already-rasterized physical pixels 1:1 before setting DPR transform
    nextCtx.setTransform(1, 0, 0, 1, 0, 0);
    nextCtx.drawImage(this.canvas, 0, 0);
    nextCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    nextCtx.font = FONT_SPEC;
    nextCtx.textAlign = 'center';
    nextCtx.textBaseline = 'middle';

    this.canvas = nextCanvas;
    this.actx = nextCtx;
    this.rows = nextRows;
    this.capacity = ATLAS_COLS * nextRows;
  }

  rasterizeGlyph(char, rIdx, isGlowing, key) {
    if (this.nextSlot >= this.capacity) {
      this.growAtlas();
    }
    const slot = this.nextSlot++;
    const col = slot & 31;
    const row = slot >> 5;
    const step = this.cellStepLogical;
    const actx = this.actx;
    const hex = PALETTE_COLORS[this.colorKeys[rIdx]];

    const renderChar = this.resolveStyledChar(char);
    actx.save();
    actx.beginPath();
    actx.rect(col * step, row * step, step, step);
    actx.clip();
    actx.fillStyle = hex;
    actx.shadowBlur = isGlowing ? 5.5 : 0;
    actx.shadowColor = isGlowing ? hex : 'transparent';
    actx.fillText(renderChar, (col + 0.5) * step, (row + 0.5) * step);
    actx.restore();

    this.slotLookup[key] = slot;
    return slot;
  }

  resolveStyledChar(char) {
    return mapGlyphForStyle(char, this.glyphStyle);
  }

  getGlyphStyle() {
    return this.glyphStyle;
  }

  setGlyphStyle(style) {
    const next = GLYPH_STYLES.includes(style) ? style : 'classic';
    if (next === this.glyphStyle) return false;
    this.glyphStyle = next;
    if (this.canvas) {
      this.buildAtlas();
    }
    return true;
  }

  setGlowEnabled(enabled) {
    this.glowEnabled = Boolean(enabled);
  }

  ensureCapacityFor(minSlots) {
    if (minSlots <= this.capacity || !this.canvas) return;
    while (this.capacity < minSlots) {
      this.growAtlas();
    }
  }

  hasCustomDrawGlyph() {
    return this.drawGlyph !== GlyphAtlas.prototype.drawGlyph;
  }

  drawGlyphIndexed(ctx, cIdx, rIdx, isGlowing, x, y, scale = 1) {
    const effectiveGlow = isGlowing && this.glowEnabled;
    const key = ((rIdx * this.charCount + cIdx) << 1) | (effectiveGlow ? 1 : 0);
    let slot = this.slotLookup[key];
    if (slot === -1) {
      slot = this.rasterizeGlyph(ATLAS_CHARS[cIdx], rIdx, effectiveGlow, key);
    }

    const cp = this.cellPx;
    const sx = (slot & 31) * cp;
    const sy = (slot >> 5) * cp;
    const size = scale === 1 ? this.cellStepLogical : this.cellStepLogical * scale;
    const half = scale === 1 ? this.halfStepLogical : size * 0.5;
    const dx = Math.round((x - half) * this.dpr) * this.invDpr;
    const dy = Math.round((y - half) * this.dpr) * this.invDpr;

    ctx.drawImage(this.canvas, sx, sy, cp, cp, dx, dy, size, size);
  }

  drawGlyph(ctx, char, colorKey, isGlowing, x, y, scale = 1) {
    const cIdx = this.charIndex[char];
    const rIdx = this.colorIndex[colorKey];
    if (cIdx === undefined || rIdx === undefined) return;

    const effectiveGlow = isGlowing && this.glowEnabled;
    const key = ((rIdx * this.charCount + cIdx) << 1) | (effectiveGlow ? 1 : 0);
    let slot = this.slotLookup[key];
    if (slot === -1) {
      slot = this.rasterizeGlyph(char, rIdx, effectiveGlow, key);
    }

    const cp = this.cellPx;
    const sx = (slot & 31) * cp;
    const sy = (slot >> 5) * cp;
    const size = scale === 1 ? this.cellStepLogical : this.cellStepLogical * scale;
    const half = scale === 1 ? this.halfStepLogical : size * 0.5;
    const dx = Math.round((x - half) * this.dpr) * this.invDpr;
    const dy = Math.round((y - half) * this.dpr) * this.invDpr;

    ctx.drawImage(this.canvas, sx, sy, cp, cp, dx, dy, size, size);
  }
}
