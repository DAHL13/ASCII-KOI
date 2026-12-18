import { CELL_H, CELL_W, RIPPLE_CHARS } from '../core/constants.js';
import { clamp, dampFactor, lerp, randRange } from '../core/math.js';
import { ObjectPool } from '../core/object-pool.js';
import { BaitSchool } from './bait-school.js';
import { GiantCarp } from './species/carp.js';
import { KoiFish } from './species/koi.js';
import { MantaRay } from './species/manta.js';
import { HammerheadShark, WhaleShark } from './species/sharks.js';
import { SeaTurtle } from './species/turtle.js';

const RIPPLE_POOL_SIZE = 60;
const FOOD_POOL_SIZE = 30;
const TRAIL_POOL_SIZE = 140;

export class KoiPondEngine {
  constructor(canvas, atlas, ecosystem, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.atlas = atlas;
    this.ecosystem = ecosystem;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = window.devicePixelRatio || 1;

    this.fishCount = clamp(options.fishCount || 12, 5, 25);
    this.enabledSpecies = Object.assign(
      { koi: true, turtle: false, whaleShark: false, hammerhead: false, mantaRay: false, giantCarp: false },
      options.species || {}
    );
    this.ecoMode = ['auto', 'on', 'off'].includes(options.ecoMode) ? options.ecoMode : 'auto';
    this.adaptiveEcoActive = false;
    this._slowAccumSec = 0;
    this._fastAccumSec = 0;

    this.obstacleRect = null;
    this.stonesRect = null;
    this.creatures = [];

    if (this.ecosystem && this.ecosystem.setOnPetalLand) {
      this.ecosystem.setOnPetalLand((x, y) => {
        this.spawnRipple(x, y, 42, 0.85, 0.36);
      });
    }

    this.foodPool = new ObjectPool(FOOD_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      age: 0,
      vx: 0,
      vy: 0
    }));

    this.ripplePool = new ObjectPool(RIPPLE_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      age: 0,
      duration: 1,
      maxRadius: 80,
      intensity: 0.7,
      alt: false
    }));
    this.rippleSeq = 0;

    this.trailPool = new ObjectPool(TRAIL_POOL_SIZE, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      char: '·',
      colorKey: null
    }));

    this.schoolEnabled = Boolean(options.schoolEnabled);
    this._baitSchool = this.schoolEnabled ? new BaitSchool(this.width, this.height) : null;
    this._populationDirty = this.isNonAquaticMode();
    this._hasActiveFood = false;
    this._hasActiveRipples = false;
    this._hasActiveTrails = false;
    this.onEcoChange = options.onEcoChange || null;
    this._lastNotifiedEco = null;

    this.mouse = {
      x: this.width * 0.5,
      y: this.height * 0.5,
      lastSpawnX: this.width * 0.5,
      lastSpawnY: this.height * 0.5,
      active: false,
      energy: 0
    };

    this.time = 0;
    this.lastFrameTime = 0;
    this.rafId = null;
    this.running = false;
    this.pausedByVisibility = false;

    this.fps = 60;
    this.frameTimeMs = 0;
    this.fpsSampleStart = 0;
    this.fpsFrameCount = 0;
    this.onMetrics = options.onMetrics || null;

    this._resizeTimer = null;
    this._dprMql = null;
    this._onDprChange = null;
    this._motionMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    this.reducedMotion = Boolean(this._motionMql && this._motionMql.matches);
    this._onMotionChange = (e) => {
      this.reducedMotion = Boolean(e.matches);
    };
    if (this._motionMql && typeof this._motionMql.addEventListener === 'function') {
      this._motionMql.addEventListener('change', this._onMotionChange);
    }

    this.resize();
    if (!this._populationDirty) {
      this.syncPopulation();
    }

    this.handleResize = () => {
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        this.resize();
      }, 120);
    };
    this.handleVisibilityChange = this.onVisibilityChange.bind(this);
    this.loop = this.frameLoop.bind(this);

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.watchDpr();
    this.syncAtlasGlow();
  }

  get baitSchool() {
    if (!this._baitSchool) {
      this._baitSchool = new BaitSchool(this.width, this.height);
    }
    return this._baitSchool;
  }

  getCreatureCount() {
    return this.creatures.length;
  }

  isSpaceMode() {
    return Boolean(this.ecosystem && this.ecosystem.isSpaceBiome && this.ecosystem.isSpaceBiome());
  }

  isWaveMode() {
    return Boolean(this.ecosystem && this.ecosystem.isWaveBiome && this.ecosystem.isWaveBiome());
  }

  isBambooMode() {
    return Boolean(this.ecosystem && this.ecosystem.isBambooBiome && this.ecosystem.isBambooBiome());
  }

  isGalaxyMode() {
    return Boolean(this.ecosystem && this.ecosystem.isGalaxyBiome && this.ecosystem.isGalaxyBiome());
  }

  isMatrixMode() {
    return Boolean(this.ecosystem && this.ecosystem.isMatrixBiome && this.ecosystem.isMatrixBiome());
  }

  isNonAquaticMode() {
    if (!this.ecosystem) return false;
    if (this.ecosystem.isNonAquaticBiome) return Boolean(this.ecosystem.isNonAquaticBiome());
    return this.isSpaceMode();
  }

  isEcoActive() {
    return this.ecoMode === 'on' || (this.ecoMode === 'auto' && this.adaptiveEcoActive);
  }

  syncAtlasGlow() {
    const ecoActive = this.isEcoActive();
    if (this.atlas && typeof this.atlas.setGlowEnabled === 'function') {
      this.atlas.setGlowEnabled(!ecoActive);
    }
    if (ecoActive !== this._lastNotifiedEco) {
      this._lastNotifiedEco = ecoActive;
      if (this.onEcoChange) {
        this.onEcoChange(ecoActive);
      }
      const targetDpr = Math.min(window.devicePixelRatio || 1, ecoActive ? 1.5 : 2.0);
      if (Math.abs(targetDpr - this.dpr) >= 0.05) {
        this.resize();
      }
    }
  }

  setEcoMode(mode) {
    if (mode !== 'auto' && mode !== 'on' && mode !== 'off') return;
    this.ecoMode = mode;
    if (mode !== 'auto') {
      this.adaptiveEcoActive = false;
      this._slowAccumSec = 0;
      this._fastAccumSec = 0;
    }
    this.syncAtlasGlow();
  }

  evaluateAdaptiveQuality(frameMs, dt) {
    if (this.ecoMode !== 'auto') return false;
    const prev = this.isEcoActive();
    if (frameMs > 24) {
      this._slowAccumSec += dt;
      this._fastAccumSec = 0;
      if (!this.adaptiveEcoActive && this._slowAccumSec >= 3.0) {
        this.adaptiveEcoActive = true;
      }
    } else if (this.adaptiveEcoActive && frameMs < 11) {
      this._fastAccumSec += dt;
      this._slowAccumSec = 0;
      if (this._fastAccumSec >= 6.0) {
        this.adaptiveEcoActive = false;
      }
    } else {
      this._slowAccumSec = Math.max(0, this._slowAccumSec - dt * 0.5);
      if (!this.adaptiveEcoActive) {
        this._fastAccumSec = 0;
      }
    }
    const next = this.isEcoActive();
    if (next !== prev) {
      this.syncAtlasGlow();
      return true;
    }
    return false;
  }

  getMetrics() {
    return {
      fps: this.fps,
      frameTimeMs: this.frameTimeMs,
      ecoActive: this.isEcoActive(),
      ecoMode: this.ecoMode
    };
  }

  watchDpr() {
    if (this._dprMql && this._onDprChange && typeof this._dprMql.removeEventListener === 'function') {
      this._dprMql.removeEventListener('change', this._onDprChange);
    }
    if (typeof window.matchMedia !== 'function') return;
    const dpr = window.devicePixelRatio || 1;
    this._dprMql = window.matchMedia(`(resolution: ${dpr}dppx)`);
    this._onDprChange = () => {
      this.resize();
      this.watchDpr();
    };
    if (typeof this._dprMql.addEventListener === 'function') {
      this._dprMql.addEventListener('change', this._onDprChange, { once: true });
    }
  }

  onVisibilityChange() {
    if (document.hidden) {
      this.pausedByVisibility = true;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.pausedByVisibility = false;
      if (this.running && this.rafId === null) {
        const now = performance.now();
        this.lastFrameTime = now;
        this.fpsSampleStart = now;
        this.fpsFrameCount = 0;
        this.rafId = requestAnimationFrame(this.loop);
      }
    }
  }

  resize() {
    const maxDpr = this.isEcoActive() ? 1.5 : 2.0;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.atlas) {
      this.atlas.ensureDpr(this.dpr);
    }
    if (this.ecosystem) {
      this.ecosystem.resize(this.width, this.height);
    }

    const maxX = Math.max(20, this.width - 20);
    const maxY = Math.max(20, this.height - 20);
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      const nx = clamp(c.x, 20, maxX);
      const ny = clamp(c.y, 20, maxY);
      const dx = nx - c.x;
      const dy = ny - c.y;
      if (dx !== 0 || dy !== 0) {
        c.x = nx;
        c.y = ny;
        for (let n = 0; n < c.nodeCount; n++) {
          c.baseNodes[n].x += dx;
          c.baseNodes[n].y += dy;
          c.nodes[n].x += dx;
          c.nodes[n].y += dy;
        }
        c.centerX += dx;
        c.centerY += dy;
      }
    }
    if (this._baitSchool) {
      this._baitSchool.resize(this.width, this.height);
    }
  }

  setObstacleRect(rect) {
    this.obstacleRect = rect;
    if (this.ecosystem) {
      this.ecosystem.setObstacleRect(rect);
    }
  }

  setStonesRect(rect) {
    this.stonesRect = rect;
    if (this.ecosystem && this.ecosystem.setStonesRect) {
      this.ecosystem.setStonesRect(rect);
    }
  }

  setSpecies(speciesMap) {
    this.enabledSpecies = Object.assign({}, this.enabledSpecies, speciesMap);
    this.syncPopulation();
  }

  setSchoolEnabled(enabled) {
    this.schoolEnabled = Boolean(enabled);
    if (this.schoolEnabled && !this._baitSchool) {
      this._baitSchool = new BaitSchool(this.width, this.height);
    }
  }

  syncFishCount(targetCount) {
    this.fishCount = clamp(Math.round(targetCount), 5, 25);
    this.syncPopulation();
  }

  computeSpeciesTargets() {
    const sp = this.enabledSpecies;
    const total = this.fishCount;
    const activeList = [];
    if (sp.koi) activeList.push('koi');
    if (sp.turtle) activeList.push('turtle');
    if (sp.whaleShark) activeList.push('whaleShark');
    if (sp.hammerhead) activeList.push('hammerhead');
    if (sp.mantaRay) activeList.push('mantaRay');
    if (sp.giantCarp) activeList.push('giantCarp');

    const targets = { koi: 0, turtle: 0, whaleShark: 0, hammerhead: 0, mantaRay: 0, giantCarp: 0 };
    if (activeList.length === 0) return targets;

    if (activeList.length === 1) {
      const only = activeList[0];
      if (only === 'koi') targets.koi = total;
      else if (only === 'turtle') targets.turtle = clamp(Math.round(total * 0.55), 3, 12);
      else if (only === 'whaleShark') targets.whaleShark = clamp(Math.round(total * 0.2), 1, 4);
      else if (only === 'hammerhead') targets.hammerhead = clamp(Math.round(total * 0.36), 2, 8);
      else if (only === 'mantaRay') targets.mantaRay = clamp(Math.round(total * 0.25), 1, 5);
      else if (only === 'giantCarp') targets.giantCarp = clamp(Math.round(total * 0.35), 2, 7);
      return targets;
    }

    if (sp.whaleShark) {
      targets.whaleShark = total >= 16 ? 2 : 1;
    }
    if (sp.mantaRay) {
      targets.mantaRay = total >= 14 ? 2 : 1;
    }
    if (sp.hammerhead) {
      targets.hammerhead = clamp(Math.round(total * 0.18), 1, 4);
    }
    if (sp.turtle) {
      targets.turtle = clamp(Math.round(total * 0.25), 1, 6);
    }
    if (sp.giantCarp) {
      targets.giantCarp = clamp(Math.round(total * 0.16), 1, 3);
    }
    if (sp.koi) {
      const used =
        targets.whaleShark + targets.mantaRay + targets.hammerhead + targets.turtle + targets.giantCarp;
      targets.koi = Math.max(2, total - used);
    }
    return targets;
  }

  createCreature(species, idx) {
    const depth = lerp(0.62, 1.14, (idx * 0.6180339887) % 1);
    if (species === 'turtle') return new SeaTurtle(this.width, this.height, depth);
    if (species === 'whaleShark') return new WhaleShark(this.width, this.height, clamp(depth, 0.68, 1.08));
    if (species === 'hammerhead') return new HammerheadShark(this.width, this.height, depth);
    if (species === 'mantaRay') return new MantaRay(this.width, this.height, clamp(depth, 0.66, 1.12));
    if (species === 'giantCarp') return new GiantCarp(this.width, this.height, depth);
    return new KoiFish(this.width, this.height, depth);
  }

  syncPopulation() {
    this._populationDirty = false;
    const targets = this.computeSpeciesTargets();
    const bySpecies = { koi: [], turtle: [], whaleShark: [], hammerhead: [], mantaRay: [], giantCarp: [] };

    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      if (bySpecies[c.species]) {
        bySpecies[c.species].push(c);
      }
    }

    const nextList = [];
    const order = ['koi', 'giantCarp', 'turtle', 'mantaRay', 'hammerhead', 'whaleShark'];
    for (let s = 0; s < order.length; s++) {
      const sp = order[s];
      const wanted = targets[sp];
      const existing = bySpecies[sp];
      for (let i = 0; i < wanted; i++) {
        if (i < existing.length) {
          nextList.push(existing[i]);
        } else {
          nextList.push(this.createCreature(sp, nextList.length));
        }
      }
    }

    nextList.sort((a, b) => a.depth - b.depth);
    this.creatures = nextList;
  }

  activateFoodSlot(x, y, delay = 0) {
    const slot = this.foodPool.acquire(true);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.age = -delay;
    slot.vx = randRange(-5, 5);
    slot.vy = randRange(-5, 5);
    this._hasActiveFood = true;
  }

  dropFood(x, y) {
    if (this.isSpaceMode()) {
      if (this.ecosystem.triggerSpacePulse) {
        this.ecosystem.triggerSpacePulse(x, y, 8);
      }
      this.spawnRipple(x, y, 96, 1.25, 0.82);
      return;
    }
    if (this.isWaveMode()) {
      if (this.ecosystem.triggerWaveSurge) {
        this.ecosystem.triggerWaveSurge(x, y);
      }
      this.spawnRipple(x, y, 92, 1.15, 0.78);
      return;
    }
    if (this.isBambooMode()) {
      if (this.ecosystem.triggerBambooGust) {
        this.ecosystem.triggerBambooGust(x, y);
      }
      this.spawnRipple(x, y, 88, 1.1, 0.72);
      return;
    }
    if (this.isGalaxyMode()) {
      if (this.ecosystem.triggerGalaxyPulse) {
        this.ecosystem.triggerGalaxyPulse(x, y, 18);
      }
      this.spawnRipple(x, y, 98, 1.25, 0.8);
      return;
    }
    if (this.isMatrixMode()) {
      if (this.ecosystem.triggerMatrixGlitch) {
        this.ecosystem.triggerMatrixGlitch(x, y);
      }
      this.spawnRipple(x, y, 90, 1.15, 0.76);
      return;
    }
    if (this.isNonAquaticMode()) {
      if (this.ecosystem.triggerAuroraPulse) {
        this.ecosystem.triggerAuroraPulse(x, y, 10);
      }
      this.spawnRipple(x, y, 92, 1.2, 0.76);
      return;
    }
    this.activateFoodSlot(x, y, 0);
    this.spawnRipple(x, y, 108, 1.35, 0.9);
  }

  dropMultipleFood(count = 8) {
    if (this.isSpaceMode()) {
      if (this.ecosystem.triggerSpaceMultiPulse) {
        this.ecosystem.triggerSpaceMultiPulse();
      }
      const cx = this.width * 0.5;
      const cy = this.height * 0.49;
      this.spawnRipple(cx - 120, cy - 18, 88, 1.2, 0.72);
      this.spawnRipple(cx, cy, 118, 1.35, 0.88);
      this.spawnRipple(cx + 120, cy + 18, 88, 1.2, 0.72);
      return;
    }
    if (this.isWaveMode()) {
      if (this.ecosystem.triggerWaveSwell) {
        this.ecosystem.triggerWaveSwell();
      }
      const st = this.ecosystem.waveLayer && this.ecosystem.waveLayer.getWaveState();
      const cx = st ? st.crestX : this.width * 0.34;
      const cy = st ? st.crestY : this.height * 0.24;
      this.spawnRipple(cx, cy, 118, 1.3, 0.88);
      this.spawnRipple(this.width * 0.52, this.height * 0.64, 96, 1.2, 0.74);
      this.spawnRipple(this.width * 0.76, this.height * 0.56, 88, 1.15, 0.7);
      return;
    }
    if (this.isBambooMode()) {
      if (this.ecosystem.triggerBambooMonsoon) {
        this.ecosystem.triggerBambooMonsoon();
      }
      this.spawnRipple(this.width * 0.28, this.height * 0.85, 86, 1.15, 0.72);
      this.spawnRipple(this.width * 0.68, this.height * 0.87, 94, 1.2, 0.76);
      return;
    }
    if (this.isGalaxyMode()) {
      if (this.ecosystem.triggerGalaxySupernova) {
        this.ecosystem.triggerGalaxySupernova();
      }
      this.spawnRipple(this.width * 0.5, this.height * 0.5, 132, 1.4, 0.9);
      return;
    }
    if (this.isMatrixMode()) {
      if (this.ecosystem.triggerMatrixSurge) {
        this.ecosystem.triggerMatrixSurge();
      }
      this.spawnRipple(this.width * 0.5, this.height * 0.48, 114, 1.25, 0.82);
      return;
    }
    if (this.isNonAquaticMode()) {
      if (this.ecosystem.triggerAuroraMultiPulse) {
        this.ecosystem.triggerAuroraMultiPulse();
      }
      const cy = this.height * 0.34;
      this.spawnRipple(this.width * 0.25, cy, 90, 1.25, 0.72);
      this.spawnRipple(this.width * 0.50, cy - 22, 116, 1.35, 0.85);
      this.spawnRipple(this.width * 0.75, cy, 90, 1.25, 0.72);
      return;
    }

    const margin = 90;
    for (let i = 0; i < count; i++) {
      const fx = randRange(margin, Math.max(margin + 10, this.width - margin));
      let fy = randRange(margin, Math.max(margin + 10, this.height - margin));

      if (this.obstacleRect) {
        const r = this.obstacleRect;
        if (fx > r.left - 24 && fx < r.right + 24 && fy > r.top - 24 && fy < r.bottom + 24) {
          fy =
            Math.random() > 0.5
              ? Math.max(70, r.top - randRange(45, 120))
              : Math.min(this.height - 70, r.bottom + randRange(45, 120));
        }
      }

      this.activateFoodSlot(fx, fy, i * 0.08);
      this.spawnRipple(fx, fy, 92, 1.25, 0.75);
    }
  }

  spawnRipple(x, y, maxRadius = 85, duration = 1.2, intensity = 0.7) {
    const slot = this.ripplePool.acquire(true);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.age = 0;
    slot.duration = duration;
    slot.maxRadius = maxRadius;
    slot.intensity = intensity;
    slot.alt = (this.rippleSeq++ & 1) === 1;
    this._hasActiveRipples = true;
  }

  spawnTrailGlyph(x, y, char = '·', colorKey = null) {
    const slot = this.trailPool.acquire(true);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = randRange(-10, 10);
    slot.vy = randRange(-10, 10);
    slot.age = 0;
    slot.life = randRange(0.65, 1.2);
    slot.char = char;
    slot.colorKey = colorKey;
    this._hasActiveTrails = true;
  }

  onMouseMove(x, y) {
    this.mouse.x = x;
    this.mouse.y = y;
    if (this.isNonAquaticMode()) {
      this.mouse.active = false;
      this.mouse.energy = 0;
      if (this.ecosystem && this.ecosystem.setPointer) {
        this.ecosystem.setPointer(x, y, true);
      }
      return;
    }

    this.mouse.active = true;
    this.mouse.energy = Math.min(1.0, this.mouse.energy + 0.35);

    const dx = x - this.mouse.lastSpawnX;
    const dy = y - this.mouse.lastSpawnY;
    const distSq = dx * dx + dy * dy;
    if (distSq > 324) {
      this.mouse.lastSpawnX = x;
      this.mouse.lastSpawnY = y;

      for (let i = 0; i < 2; i++) {
        this.spawnTrailGlyph(
          x + randRange(-10, 10),
          y + randRange(-8, 8),
          Math.random() > 0.42 ? '~' : '·',
          null
        );
      }

      if (distSq > 1156) {
        this.spawnRipple(x, y, 48, 0.85, 0.32);
      }

      if (this.ecosystem && this.ecosystem.isPlanktonEnabled && this.ecosystem.isPlanktonEnabled()) {
        const sparks = distSq > 1764 ? 3 : 1;
        for (let i = 0; i < sparks; i++) {
          this.ecosystem.spawnPlankton(x + randRange(-12, 12), y + randRange(-10, 10));
        }
      }
    }
  }

  onMouseLeave() {
    this.mouse.active = false;
    if (this.ecosystem && this.ecosystem.setPointer) {
      this.ecosystem.setPointer(this.mouse.x, this.mouse.y, false);
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    const now = performance.now();
    this.lastFrameTime = now;
    this.fpsSampleStart = now;
    this.fpsFrameCount = 0;
    if (!document.hidden) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  destroy() {
    this.stop();
    clearTimeout(this._resizeTimer);
    this._resizeTimer = null;
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    if (this._dprMql && this._onDprChange && typeof this._dprMql.removeEventListener === 'function') {
      this._dprMql.removeEventListener('change', this._onDprChange);
    }
    if (this._motionMql && this._onMotionChange && typeof this._motionMql.removeEventListener === 'function') {
      this._motionMql.removeEventListener('change', this._onMotionChange);
    }
  }

  frameLoop(now) {
    if (!this.running || this.pausedByVisibility) return;

    const ecoNow = this.isEcoActive();
    const minFrameMs = this.reducedMotion ? 46.0 : ecoNow ? 29.0 : 0;
    if (minFrameMs > 0 && now - this.lastFrameTime < minFrameMs) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    const rawDt = Math.min(Math.max(0, (now - this.lastFrameTime) / 1000), 0.05);
    this.lastFrameTime = now;
    const dt = this.reducedMotion ? rawDt * 0.35 : rawDt;

    const workStart = performance.now();
    this.update(dt);
    this.render();
    const workMs = performance.now() - workStart;

    this.frameTimeMs = this.frameTimeMs === 0 ? workMs : this.frameTimeMs * 0.88 + workMs * 0.12;
    this.fpsFrameCount++;
    const elapsed = now - this.fpsSampleStart;
    if (elapsed >= 350) {
      this.fps = Math.round((this.fpsFrameCount * 1000) / elapsed);
      const realFrameMs = elapsed / Math.max(1, this.fpsFrameCount);
      this.fpsSampleStart = now;
      this.fpsFrameCount = 0;
      const effectiveMs =
        minFrameMs === 0 && realFrameMs > 26
          ? Math.max(this.frameTimeMs, realFrameMs)
          : this.frameTimeMs;
      this.evaluateAdaptiveQuality(effectiveMs, elapsed / 1000);
      if (this.onMetrics) {
        this.onMetrics(this.fps, this.frameTimeMs, this.isEcoActive());
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  }

  update(dt) {
    this.time += dt;
    this.mouse.energy = Math.max(0, this.mouse.energy - dt * 0.9);

    if (this.ecosystem) {
      this.ecosystem.update(dt);
    }

    if (this._hasActiveRipples) {
      let anyRipple = false;
      const ripples = this.ripplePool.items;
      for (let i = 0; i < RIPPLE_POOL_SIZE; i++) {
        const r = ripples[i];
        if (!r.active) continue;
        r.age += dt;
        if (r.age >= r.duration) {
          r.active = false;
        } else {
          anyRipple = true;
        }
      }
      this._hasActiveRipples = anyRipple;
    }

    if (this._hasActiveTrails) {
      let anyTrail = false;
      const trailDamp = dampFactor(0.96, dt);
      const trails = this.trailPool.items;
      for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
        const p = trails[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= trailDamp;
        p.vy *= trailDamp;
        anyTrail = true;
      }
      this._hasActiveTrails = anyTrail;
    }

    if (this.isNonAquaticMode()) return;

    if (this._populationDirty) {
      this.syncPopulation();
    }

    const foods = this.foodPool.items;
    if (this._hasActiveFood) {
      let anyFood = false;
      const foodDamp = dampFactor(0.97, dt);
      for (let i = 0; i < FOOD_POOL_SIZE; i++) {
        const f = foods[i];
        if (!f.active) continue;
        f.age += dt;
        if (f.age < 0) {
          anyFood = true;
          continue;
        }

        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vx *= foodDamp;
        f.vy *= foodDamp;

        let eaten = false;
        for (let k = 0; k < this.creatures.length; k++) {
          const c = this.creatures[k];
          const dx = c.x - f.x;
          const dy = c.y - f.y;
          const eatR = 18 + c.maxRadius * 0.4;
          if (dx * dx + dy * dy < eatR * eatR) {
            eaten = true;
            this.spawnRipple(f.x, f.y, 72, 0.95, 0.68);
            break;
          }
        }

        if (eaten || f.age > 24) {
          f.active = false;
        } else {
          anyFood = true;
        }
      }
      this._hasActiveFood = anyFood;
    }

    for (let i = 0; i < this.creatures.length; i++) {
      this.creatures[i].updatePhysics(
        dt,
        this.width,
        this.height,
        this.creatures,
        this._hasActiveFood ? foods : null,
        this.mouse,
        this.obstacleRect,
        this.stonesRect,
        this.ecosystem,
        this
      );
    }

    if (this.schoolEnabled) {
      this.baitSchool.update(
        dt,
        this.width,
        this.height,
        this.creatures,
        this.mouse,
        this.obstacleRect,
        this.stonesRect
      );
    }
  }

  render() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.renderScene(this.ctx, this.atlas, this.isEcoActive());
  }

  renderScene(ctx, atlas, ecoActive = this.isEcoActive()) {
    const theme = this.ecosystem.getTheme();
    const nonAquatic = this.isNonAquaticMode();

    this.ecosystem.renderSubaqueous(ctx, atlas, ecoActive, theme);

    if (!nonAquatic && this.schoolEnabled) {
      this.baitSchool.render(ctx, atlas, ecoActive);
    }

    if (this._hasActiveTrails) {
      const trails = this.trailPool.items;
      for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
        const p = trails[i];
        if (!p.active) continue;
        const alpha = (1 - p.age / p.life) * 0.36;
        if (alpha <= 0.02) continue;
        const gx = (Math.floor(p.x / CELL_W) + 0.5) * CELL_W;
        const gy = (Math.floor(p.y / CELL_H) + 0.5) * CELL_H;
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, p.char, p.colorKey || theme.trailKey, false, gx, gy);
      }
      ctx.globalAlpha = 1;
    }

    if (!nonAquatic) {
      if (this._populationDirty) {
        this.syncPopulation();
      }
      for (let i = 0; i < this.creatures.length; i++) {
        this.creatures[i].render(ctx, atlas, this.ecosystem, this.time, this.width, this.height, ecoActive);
      }
    }

    if (this._hasActiveRipples) {
      const ripples = this.ripplePool.items;
      for (let i = 0; i < RIPPLE_POOL_SIZE; i++) {
        const r = ripples[i];
        if (!r.active) continue;
        const progress = r.age / r.duration;
        const radius = Math.max(4, progress * r.maxRadius);
        const alpha = (1 - progress) * r.intensity * 0.58;
        if (alpha <= 0.02) continue;

        const charIndex = clamp(Math.floor(progress * RIPPLE_CHARS.length), 0, RIPPLE_CHARS.length - 1);
        const char = RIPPLE_CHARS[charIndex];
        const stepAngle = Math.max(0.18, CELL_W / radius);
        const colorKey = r.alt ? theme.rippleSecondaryKey : theme.ripplePrimaryKey;
        const glow = !ecoActive && progress < 0.35;

        ctx.globalAlpha = alpha;
        let prevGx = NaN;
        let prevGy = NaN;
        let firstGx = NaN;
        let firstGy = NaN;
        for (let a = 0; a < Math.PI * 2; a += stepAngle) {
          const rx = r.x + Math.cos(a) * radius;
          const ry = r.y + Math.sin(a) * radius;
          const gx = (Math.floor(rx / CELL_W) + 0.5) * CELL_W;
          const gy = (Math.floor(ry / CELL_H) + 0.5) * CELL_H;
          if (gx === prevGx && gy === prevGy) continue;
          if (a > 0 && gx === firstGx && gy === firstGy) continue;
          if (Number.isNaN(firstGx)) {
            firstGx = gx;
            firstGy = gy;
          }
          prevGx = gx;
          prevGy = gy;
          atlas.drawGlyph(ctx, char, colorKey, glow, gx, gy);
        }
      }
    }

    if (!nonAquatic && this._hasActiveFood) {
      const foods = this.foodPool.items;
      for (let i = 0; i < FOOD_POOL_SIZE; i++) {
        const f = foods[i];
        if (!f.active || f.age < 0) continue;

        const pulse = 0.78 + 0.22 * Math.sin(this.time * 7 + i);
        const gx = (Math.floor(f.x / CELL_W) + 0.5) * CELL_W;
        const gy = (Math.floor(f.y / CELL_H) + 0.5) * CELL_H;

        ctx.globalAlpha = pulse;
        atlas.drawGlyph(ctx, '*', theme.pelletKey, !ecoActive, gx, gy);

        if (Math.sin(this.time * 5 + i) > 0.1) {
          ctx.globalAlpha = 0.28;
          atlas.drawGlyph(ctx, '·', theme.pelletKey, !ecoActive, gx - CELL_W, gy);
          atlas.drawGlyph(ctx, '·', theme.pelletKey, !ecoActive, gx + CELL_W, gy);
        }
      }
    }

    ctx.globalAlpha = 1;
    this.ecosystem.renderSurface(ctx, atlas, ecoActive, theme);
    this.ecosystem.renderAtmospheric(ctx, atlas, ecoActive, theme);
  }
}
