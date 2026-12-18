import { BIOME_KEYS, CELL_H, CELL_W } from '../core/constants.js';
import { clamp, dampFactor, randRange } from '../core/math.js';
import { AuroraLayer } from './aurora.js';
import { BambooLayer } from './bamboo.js';
import { GalaxyLayer } from './galaxy.js';
import { LilyPadLayer } from './lilies.js';
import { MatrixLayer } from './matrix.js';
import { OceanLayer } from './ocean.js';
import { SPACE_PALETTES, SpaceLayer } from './space.js';
import { GreatWaveLayer } from './wave.js';
import { WeatherLayer } from './weather.js';

export const SOLAR_KEYS = {
  day: {
    causticKey: 'waterCyan',
    causticAltKey: 'waterBlue',
    ripplePrimaryKey: 'waterCyan',
    rippleSecondaryKey: 'waterBlue',
    trailKey: 'waterCyan',
    pelletKey: 'pelletGold',
    rainKey: 'rainDay',
    lilyRimKey: 'lilyRimDay',
    lilyMidKey: 'lilyMidDay',
    lilyVeinKey: 'lilyVeinDay'
  },
  sunset: {
    causticKey: 'waterAmber',
    causticAltKey: 'waterMagenta',
    ripplePrimaryKey: 'waterCyan',
    rippleSecondaryKey: 'waterBlue',
    trailKey: 'waterCyan',
    pelletKey: 'pelletGold',
    rainKey: 'rainSunset',
    lilyRimKey: 'lilyRimSunset',
    lilyMidKey: 'lilyMidSunset',
    lilyVeinKey: 'lilyVeinSunset'
  },
  night: {
    causticKey: 'waterBlue',
    causticAltKey: 'waterCyan',
    ripplePrimaryKey: 'waterCyan',
    rippleSecondaryKey: 'waterBlue',
    trailKey: 'waterCyan',
    pelletKey: 'pelletGold',
    rainKey: 'rainNight',
    lilyRimKey: 'lilyRimNight',
    lilyMidKey: 'lilyMidNight',
    lilyVeinKey: 'lilyVeinNight'
  }
};

const BIOME_SOLAR_THEMES = {
  pond: SOLAR_KEYS,
  ocean: SOLAR_KEYS,
  reef: {
    day: {
      ...SOLAR_KEYS.day,
      causticKey: 'reefTeal',
      causticAltKey: 'reefCoral',
      ripplePrimaryKey: 'reefTeal',
      rippleSecondaryKey: 'reefCoral',
      trailKey: 'reefTeal'
    },
    sunset: {
      ...SOLAR_KEYS.sunset,
      causticKey: 'waterAmber',
      causticAltKey: 'reefCoral',
      ripplePrimaryKey: 'reefCoral',
      rippleSecondaryKey: 'reefTeal',
      trailKey: 'reefCoral'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'reefTeal',
      causticAltKey: 'reefCoral',
      ripplePrimaryKey: 'reefTeal',
      rippleSecondaryKey: 'waterCyan',
      trailKey: 'reefTeal'
    }
  },
  winter: {
    day: {
      ...SOLAR_KEYS.day,
      causticKey: 'snowBlue',
      causticAltKey: 'iceCyan',
      ripplePrimaryKey: 'iceCyan',
      rippleSecondaryKey: 'snowBlue',
      trailKey: 'iceCyan',
      rainKey: 'snowBlue'
    },
    sunset: {
      ...SOLAR_KEYS.sunset,
      causticKey: 'snowBlue',
      causticAltKey: 'iceCyan',
      ripplePrimaryKey: 'iceCyan',
      rippleSecondaryKey: 'snowBlue',
      trailKey: 'snowBlue',
      rainKey: 'snowBlue'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'snowBlue',
      causticAltKey: 'iceCyan',
      ripplePrimaryKey: 'iceCyan',
      rippleSecondaryKey: 'snowBlue',
      trailKey: 'snowBlue',
      rainKey: 'snowBlue'
    }
  },
  space: {
    day: {
      ...SOLAR_KEYS.day,
      causticKey: 'spaceGold',
      causticAltKey: 'spaceAmber',
      ripplePrimaryKey: 'spaceGold',
      rippleSecondaryKey: 'spaceAmber',
      trailKey: 'spaceAmber',
      pelletKey: 'spaceCore',
      rainKey: 'spacePale'
    },
    sunset: {
      ...SOLAR_KEYS.sunset,
      causticKey: 'spaceGold',
      causticAltKey: 'spaceSunsetOrange',
      ripplePrimaryKey: 'spaceGold',
      rippleSecondaryKey: 'spaceSunsetOrange',
      trailKey: 'spaceSunsetOrange',
      pelletKey: 'spaceCore',
      rainKey: 'spacePale'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'spaceGold',
      causticAltKey: 'spaceAmber',
      ripplePrimaryKey: 'spaceGold',
      rippleSecondaryKey: 'spaceAmber',
      trailKey: 'spaceAmber',
      pelletKey: 'spaceCore',
      rainKey: 'starWarm'
    }
  },
  aurora: {
    day: {
      ...SOLAR_KEYS.night,
      causticKey: 'auroraEmerald',
      causticAltKey: 'auroraCyan',
      ripplePrimaryKey: 'auroraEmerald',
      rippleSecondaryKey: 'auroraCyan',
      trailKey: 'auroraCyan',
      pelletKey: 'auroraLime',
      rainKey: 'snowBlue'
    },
    sunset: {
      ...SOLAR_KEYS.night,
      causticKey: 'auroraEmerald',
      causticAltKey: 'auroraViolet',
      ripplePrimaryKey: 'auroraEmerald',
      rippleSecondaryKey: 'auroraViolet',
      trailKey: 'auroraCyan',
      pelletKey: 'auroraLime',
      rainKey: 'snowBlue'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'auroraEmerald',
      causticAltKey: 'auroraCyan',
      ripplePrimaryKey: 'auroraEmerald',
      rippleSecondaryKey: 'auroraViolet',
      trailKey: 'auroraCyan',
      pelletKey: 'auroraLime',
      rainKey: 'snowBlue'
    }
  },
  wave: {
    day: {
      ...SOLAR_KEYS.night,
      causticKey: 'waveCerulean',
      causticAltKey: 'waveSeafoam',
      ripplePrimaryKey: 'waveFoamWhite',
      rippleSecondaryKey: 'waveSeafoam',
      trailKey: 'waveFoamIce',
      pelletKey: 'waveWashiCream',
      rainKey: 'waveFoamIce'
    },
    sunset: {
      ...SOLAR_KEYS.night,
      causticKey: 'waveCerulean',
      causticAltKey: 'waveSeafoam',
      ripplePrimaryKey: 'waveFoamWhite',
      rippleSecondaryKey: 'waveSeafoam',
      trailKey: 'waveFoamIce',
      pelletKey: 'waveWashiCream',
      rainKey: 'waveFoamIce'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'waveCerulean',
      causticAltKey: 'waveSeafoam',
      ripplePrimaryKey: 'waveFoamWhite',
      rippleSecondaryKey: 'waveSeafoam',
      trailKey: 'waveFoamIce',
      pelletKey: 'waveWashiCream',
      rainKey: 'waveFoamIce'
    }
  },
  bamboo: {
    day: {
      ...SOLAR_KEYS.night,
      causticKey: 'bambooBright',
      causticAltKey: 'bambooMist',
      ripplePrimaryKey: 'bambooMist',
      rippleSecondaryKey: 'bambooBright',
      trailKey: 'bambooMist',
      pelletKey: 'bambooLanternWarm',
      rainKey: 'bambooRain'
    },
    sunset: {
      ...SOLAR_KEYS.night,
      causticKey: 'bambooBright',
      causticAltKey: 'bambooLantern',
      ripplePrimaryKey: 'bambooMist',
      rippleSecondaryKey: 'bambooBright',
      trailKey: 'bambooMist',
      pelletKey: 'bambooLanternWarm',
      rainKey: 'bambooRain'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'bambooBright',
      causticAltKey: 'bambooMist',
      ripplePrimaryKey: 'bambooMist',
      rippleSecondaryKey: 'bambooBright',
      trailKey: 'bambooMist',
      pelletKey: 'bambooLanternWarm',
      rainKey: 'bambooRain'
    }
  },
  galaxy: {
    day: {
      ...SOLAR_KEYS.night,
      causticKey: 'galaxyCyan',
      causticAltKey: 'galaxyMagenta',
      ripplePrimaryKey: 'galaxyCyan',
      rippleSecondaryKey: 'galaxyMagenta',
      trailKey: 'galaxyViolet',
      pelletKey: 'galaxyCore',
      rainKey: 'galaxyCyan'
    },
    sunset: {
      ...SOLAR_KEYS.night,
      causticKey: 'galaxyCyan',
      causticAltKey: 'galaxyRose',
      ripplePrimaryKey: 'galaxyCyan',
      rippleSecondaryKey: 'galaxyMagenta',
      trailKey: 'galaxyViolet',
      pelletKey: 'galaxyCore',
      rainKey: 'galaxyCyan'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'galaxyCyan',
      causticAltKey: 'galaxyMagenta',
      ripplePrimaryKey: 'galaxyCyan',
      rippleSecondaryKey: 'galaxyMagenta',
      trailKey: 'galaxyViolet',
      pelletKey: 'galaxyCore',
      rainKey: 'galaxyCyan'
    }
  },
  matrix: {
    day: {
      ...SOLAR_KEYS.night,
      causticKey: 'matrixBright',
      causticAltKey: 'neonCyan',
      ripplePrimaryKey: 'matrixBright',
      rippleSecondaryKey: 'neonCyan',
      trailKey: 'matrixBright',
      pelletKey: 'matrixHead',
      rainKey: 'matrixBright'
    },
    sunset: {
      ...SOLAR_KEYS.night,
      causticKey: 'matrixBright',
      causticAltKey: 'neonMagenta',
      ripplePrimaryKey: 'matrixBright',
      rippleSecondaryKey: 'neonMagenta',
      trailKey: 'neonCyan',
      pelletKey: 'matrixHead',
      rainKey: 'matrixBright'
    },
    night: {
      ...SOLAR_KEYS.night,
      causticKey: 'matrixBright',
      causticAltKey: 'neonCyan',
      ripplePrimaryKey: 'matrixBright',
      rippleSecondaryKey: 'neonCyan',
      trailKey: 'matrixBright',
      pelletKey: 'matrixHead',
      rainKey: 'matrixBright'
    }
  }
};

const ZERO_FLOW = (_x, _y, out) => {
  out.vx = 0;
  out.vy = 0;
};

const SPACE_PALETTE_THEMES = Object.freeze(
  Object.fromEntries(
    Object.entries(SPACE_PALETTES).map(([key, pal]) => [
      key,
      Object.freeze({
        ...BIOME_SOLAR_THEMES.space.night,
        causticKey: pal.gold,
        causticAltKey: pal.amber,
        ripplePrimaryKey: pal.gold,
        rippleSecondaryKey: pal.amber,
        trailKey: pal.amber,
        pelletKey: pal.core
      })
    ])
  )
);

function isNonAquaticKey(biome) {
  return (
    biome === 'space' ||
    biome === 'galaxy' ||
    biome === 'aurora' ||
    biome === 'wave' ||
    biome === 'bamboo' ||
    biome === 'matrix'
  );
}

export class PondEcosystem {
  constructor(width, height, options = {}) {
    this.width = width;
    this.height = height;

    this.timeMode = options.timeMode || 'auto';
    this.solarPhase = this.resolveSolarPhase();
    this.biome = BIOME_KEYS.includes(options.biome) ? options.biome : 'pond';
    this.rainEnabled = Boolean(options.rainEnabled);
    this.snowEnabled = Boolean(options.snowEnabled);
    this.liliesEnabled = options.liliesEnabled !== undefined ? Boolean(options.liliesEnabled) : true;
    this.firefliesMode = ['auto', 'on', 'off'].includes(options.firefliesMode) ? options.firefliesMode : 'auto';
    this.obstacleRect = null;
    this.stonesRect = null;
    this._solarCheckAccum = 0;
    this.time = 0;

    this._spacePalette = SPACE_PALETTES[options.spacePalette] ? options.spacePalette : 'gold';
    this._spaceOrbitSpeed = options.spaceOrbitSpeed;
    this._oceanOptions = {
      currentsEnabled: Boolean(options.currentsEnabled),
      planktonEnabled: Boolean(options.planktonEnabled),
      kelpEnabled: Boolean(options.kelpEnabled),
      jellyfishEnabled: Boolean(options.jellyfishEnabled)
    };

    this.causticPoints = [];
    this.fireflies = [];
    this._aquaticInitialized = false;

    this._liliesLayer = null;
    this._oceanLayer = null;
    this._spaceLayer = null;
    this._auroraLayer = null;
    this._waveLayer = null;
    this._bambooLayer = null;
    this._galaxyLayer = null;
    this._matrixLayer = null;
    this._dirtyLayers = Object.create(null);

    this.weatherLayer = new WeatherLayer(width, height, { onPetalLand: options.onPetalLand || null });

    this._boundFlow = (x, y, out) => {
      if (this._oceanLayer) {
        this._oceanLayer.getFlowAt(x, y, this.time, out);
      } else {
        out.vx = 0;
        out.vy = 0;
      }
    };
    this._onBubblePop = (x, y) => {
      this.weatherLayer.spawnRainRipple(x, y);
    };

    if (this.isNonAquaticBiome()) {
      this._ensureNonAquaticLayer(this.biome);
      if (this.firefliesMode === 'on') {
        this.initFireflies();
      }
    } else {
      this._ensureAquaticInitialized();
      this.weatherLayer.seedRain(this.rainEnabled);
      this.weatherLayer.seedSnow(this.snowEnabled);
    }
  }

  _ensureAquaticInitialized() {
    if (!this._aquaticInitialized) {
      this._aquaticInitialized = true;
      this.initCaustics();
      if (this.fireflies.length === 0) {
        this.initFireflies();
      }
    }
    if (this.liliesEnabled) {
      void this.liliesLayer;
    }
    if (this._hasAnyOceanFeature()) {
      void this.oceanLayer;
    }
  }

  _hasAnyOceanFeature() {
    const o = this._oceanOptions;
    return o.currentsEnabled || o.planktonEnabled || o.kelpEnabled || o.jellyfishEnabled;
  }

  _ensureLayerFresh(key, layer) {
    if (this._dirtyLayers[key]) {
      this._dirtyLayers[key] = false;
      layer.resize(this.width, this.height);
    }
    return layer;
  }

  get liliesLayer() {
    if (!this._liliesLayer) {
      this._liliesLayer = new LilyPadLayer(this.width, this.height);
      this._dirtyLayers.lilies = false;
    }
    return this._ensureLayerFresh('lilies', this._liliesLayer);
  }

  get oceanLayer() {
    if (!this._oceanLayer) {
      this._oceanLayer = new OceanLayer(this.width, this.height, this._oceanOptions);
      this._dirtyLayers.ocean = false;
    }
    return this._ensureLayerFresh('ocean', this._oceanLayer);
  }

  get spaceLayer() {
    if (!this._spaceLayer) {
      this._spaceLayer = new SpaceLayer(this.width, this.height, {
        palette: this._spacePalette,
        orbitSpeed: this._spaceOrbitSpeed
      });
      this._dirtyLayers.space = false;
    }
    return this._ensureLayerFresh('space', this._spaceLayer);
  }

  get auroraLayer() {
    if (!this._auroraLayer) {
      this._auroraLayer = new AuroraLayer(this.width, this.height);
      this._dirtyLayers.aurora = false;
    }
    return this._ensureLayerFresh('aurora', this._auroraLayer);
  }

  get waveLayer() {
    if (!this._waveLayer) {
      this._waveLayer = new GreatWaveLayer(this.width, this.height);
      this._dirtyLayers.wave = false;
    }
    return this._ensureLayerFresh('wave', this._waveLayer);
  }

  get bambooLayer() {
    if (!this._bambooLayer) {
      this._bambooLayer = new BambooLayer(this.width, this.height);
      this._dirtyLayers.bamboo = false;
    }
    return this._ensureLayerFresh('bamboo', this._bambooLayer);
  }

  get galaxyLayer() {
    if (!this._galaxyLayer) {
      this._galaxyLayer = new GalaxyLayer(this.width, this.height);
      this._dirtyLayers.galaxy = false;
    }
    return this._ensureLayerFresh('galaxy', this._galaxyLayer);
  }

  get matrixLayer() {
    if (!this._matrixLayer) {
      this._matrixLayer = new MatrixLayer(this.width, this.height);
      this._dirtyLayers.matrix = false;
    }
    return this._ensureLayerFresh('matrix', this._matrixLayer);
  }

  _ensureNonAquaticLayer(biome) {
    if (biome === 'space') return this.spaceLayer;
    if (biome === 'aurora') return this.auroraLayer;
    if (biome === 'wave') return this.waveLayer;
    if (biome === 'bamboo') return this.bambooLayer;
    if (biome === 'galaxy') return this.galaxyLayer;
    if (biome === 'matrix') return this.matrixLayer;
    return null;
  }

  _disposeBiomeCaches(biome) {
    if (biome === 'aurora' && this._auroraLayer && this._auroraLayer.disposeCaches) {
      this._auroraLayer.disposeCaches();
    } else if (biome === 'wave' && this._waveLayer && this._waveLayer.disposeCaches) {
      this._waveLayer.disposeCaches();
    } else if (biome === 'galaxy' && this._galaxyLayer && this._galaxyLayer.disposeCaches) {
      this._galaxyLayer.disposeCaches();
    } else if (biome === 'matrix' && this._matrixLayer && this._matrixLayer.disposeCaches) {
      this._matrixLayer.disposeCaches();
    } else if (biome === 'bamboo' && this._bambooLayer && this._bambooLayer.disposeCaches) {
      this._bambooLayer.disposeCaches();
    } else if (biome === 'space' && this._spaceLayer && this._spaceLayer.disposeCaches) {
      this._spaceLayer.disposeCaches();
    } else if (!isNonAquaticKey(biome) && this._liliesLayer && this._liliesLayer.disposeCaches) {
      this._liliesLayer.disposeCaches();
    }
  }

  resolveSolarPhase() {
    if (this.timeMode === 'day' || this.timeMode === 'sunset' || this.timeMode === 'night') {
      return this.timeMode;
    }
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins >= 420 && mins < 1080) return 'day';
    if (mins >= 1080 && mins < 1230) return 'sunset';
    return 'night';
  }

  setTimeMode(mode) {
    this.timeMode = mode;
    this._solarCheckAccum = 0;
    this.solarPhase = this.resolveSolarPhase();
    return this.solarPhase;
  }

  setBiome(biome) {
    const nextBiome = BIOME_KEYS.includes(biome) ? biome : 'pond';
    const prevBiome = this.biome;
    const wasNonAquatic = this.isNonAquaticBiome();
    this.biome = nextBiome;

    if (prevBiome !== nextBiome) {
      if (isNonAquaticKey(prevBiome) || isNonAquaticKey(nextBiome)) {
        this._disposeBiomeCaches(prevBiome);
      }
    }

    if (this.isNonAquaticBiome()) {
      this._ensureNonAquaticLayer(nextBiome);
      this.weatherLayer.seedRain(false);
      this.weatherLayer.seedSnow(false);
    } else {
      this._ensureAquaticInitialized();
      if (wasNonAquatic) {
        if (this.rainEnabled) this.weatherLayer.seedRain(true);
        if (this.snowEnabled) this.weatherLayer.seedSnow(true);
      }
    }
  }

  isSpaceBiome() {
    return this.biome === 'space';
  }

  isAuroraBiome() {
    return this.biome === 'aurora';
  }

  isWaveBiome() {
    return this.biome === 'wave';
  }

  isBambooBiome() {
    return this.biome === 'bamboo';
  }

  isGalaxyBiome() {
    return this.biome === 'galaxy';
  }

  isMatrixBiome() {
    return this.biome === 'matrix';
  }

  isNonAquaticBiome() {
    return (
      this.biome === 'space' ||
      this.biome === 'galaxy' ||
      this.biome === 'aurora' ||
      this.biome === 'wave' ||
      this.biome === 'bamboo' ||
      this.biome === 'matrix'
    );
  }

  setSpacePalette(palette) {
    this._spacePalette = SPACE_PALETTES[palette] ? palette : 'gold';
    if (this._spaceLayer) {
      this._spaceLayer.setPalette(this._spacePalette);
    }
  }

  setSpaceOrbitSpeed(speed) {
    this._spaceOrbitSpeed = speed;
    if (this._spaceLayer) {
      this._spaceLayer.setOrbitSpeed(speed);
    }
  }

  setPointer(x, y, active) {
    if (!this.isNonAquaticBiome()) return;
    const layer = this._ensureNonAquaticLayer(this.biome);
    if (layer && layer.setPointer) {
      layer.setPointer(x, y, active);
    }
  }

  triggerSpacePulse(x, y, count = 8) {
    this.spaceLayer.triggerPulse(x, y, count);
  }

  triggerSpaceMultiPulse() {
    this.spaceLayer.triggerMultiPulse();
  }

  triggerAuroraPulse(x, y, count = 10) {
    this.auroraLayer.triggerPulse(x, y, count);
  }

  triggerAuroraMultiPulse() {
    this.auroraLayer.triggerMultiPulse();
  }

  triggerWaveSurge(x, y) {
    this.waveLayer.triggerWaveSurge(x, y);
  }

  triggerWaveSwell() {
    this.waveLayer.triggerGreatSwell();
  }

  triggerBambooGust(x, y) {
    this.bambooLayer.triggerGust(x, y);
  }

  triggerBambooMonsoon() {
    this.bambooLayer.triggerMonsoonGust();
  }

  triggerGalaxyPulse(x, y, count = 18) {
    this.galaxyLayer.triggerPulse(x, y, count);
  }

  triggerGalaxySupernova() {
    this.galaxyLayer.triggerSupernova();
  }

  triggerMatrixGlitch(x, y) {
    this.matrixLayer.triggerGlitch(x, y);
  }

  triggerMatrixSurge() {
    this.matrixLayer.triggerNeonSurge();
  }

  setCurrentsEnabled(enabled) {
    const next = Boolean(enabled);
    this._oceanOptions.currentsEnabled = next;
    if (this._oceanLayer || next) {
      this.oceanLayer.currentsEnabled = next;
    }
  }

  setPlanktonEnabled(enabled) {
    const next = Boolean(enabled);
    this._oceanOptions.planktonEnabled = next;
    if (this._oceanLayer || next) {
      this.oceanLayer.planktonEnabled = next;
    }
  }

  isPlanktonEnabled() {
    return this._oceanLayer ? this._oceanLayer.planktonEnabled : this._oceanOptions.planktonEnabled;
  }

  setKelpEnabled(enabled) {
    const next = Boolean(enabled);
    this._oceanOptions.kelpEnabled = next;
    if (this._oceanLayer || next) {
      this.oceanLayer.kelpEnabled = next;
    }
  }

  setJellyfishEnabled(enabled) {
    const next = Boolean(enabled);
    this._oceanOptions.jellyfishEnabled = next;
    if (this._oceanLayer || next) {
      this.oceanLayer.jellyfishEnabled = next;
    }
  }

  setRainEnabled(enabled) {
    const next = Boolean(enabled);
    if (next && !this.rainEnabled) {
      this.rainEnabled = true;
      if (!this.isNonAquaticBiome()) {
        this.weatherLayer.seedRain(true);
      }
    } else {
      this.rainEnabled = next;
    }
  }

  setSnowEnabled(enabled) {
    const next = Boolean(enabled);
    if (next && !this.snowEnabled) {
      this.snowEnabled = true;
      if (!this.isNonAquaticBiome()) {
        this.weatherLayer.seedSnow(true);
      }
    } else {
      this.snowEnabled = next;
    }
  }

  setLiliesEnabled(enabled) {
    const next = Boolean(enabled);
    this.liliesEnabled = next;
    if (!next && this._liliesLayer && this._liliesLayer.disposeCaches) {
      this._liliesLayer.disposeCaches();
    }
  }

  setFirefliesMode(mode) {
    if (mode === 'auto' || mode === 'on' || mode === 'off') {
      this.firefliesMode = mode;
      if (mode === 'on' && this.fireflies.length === 0) {
        this.initFireflies();
      }
    }
  }

  isFirefliesActive() {
    if (this.firefliesMode === 'on') return true;
    if (this.firefliesMode === 'off') return false;
    return this.solarPhase === 'night' && !this.isNonAquaticBiome();
  }

  setObstacleRect(rect) {
    this.obstacleRect = rect;
  }

  setStonesRect(rect) {
    this.stonesRect = rect;
  }

  setOnPetalLand(fn) {
    this.weatherLayer.onPetalLand = fn;
  }

  triggerCherryBlossomShower(durationSeconds = 25) {
    if (this.biome === 'space') {
      this.spaceLayer.triggerMeteorShower(durationSeconds);
      return;
    }
    if (this.biome === 'aurora') {
      this.auroraLayer.triggerAuroraSurge(durationSeconds);
      return;
    }
    if (this.biome === 'wave') {
      this.waveLayer.triggerTempestTide(durationSeconds);
      return;
    }
    if (this.biome === 'bamboo') {
      this.bambooLayer.triggerMonsoonBloom(durationSeconds);
      return;
    }
    if (this.biome === 'galaxy') {
      this.galaxyLayer.triggerNebulaBloom(durationSeconds);
      return;
    }
    if (this.biome === 'matrix') {
      this.matrixLayer.triggerCyberOverdrive(durationSeconds);
      return;
    }
    this.weatherLayer.triggerCherryBlossomShower(durationSeconds);
  }

  findNearestFloatingPetal(x, y, maxDist = 250) {
    return this.weatherLayer.findNearestFloatingPetal(x, y, maxDist);
  }

  spawnPlankton(x, y, vx = 0, vy = 0) {
    if (!this.isPlanktonEnabled()) return;
    this.oceanLayer.spawnPlankton(x, y, vx, vy);
  }

  spawnBubble(x, y, surfaceY) {
    if (!this.isPlanktonEnabled()) return;
    this.oceanLayer.spawnBubble(x, y, surfaceY);
  }

  getLilyCount() {
    return this.liliesEnabled ? this.liliesLayer.lilies.length : 0;
  }

  testCircleIntersectsLilies(cx, cy, radius, outIndices) {
    if (!this.liliesEnabled) return 0;
    return this.liliesLayer.testCircleIntersects(cx, cy, radius, outIndices);
  }

  isOccludedInList(px, py, indices, count) {
    if (!this._liliesLayer) return false;
    return this._liliesLayer.isOccludedInList(px, py, indices, count);
  }

  getTheme() {
    if (this.biome === 'space') {
      const palKey = this._spaceLayer ? this._spaceLayer.getPalette() : this._spacePalette;
      return SPACE_PALETTE_THEMES[palKey] || SPACE_PALETTE_THEMES.gold;
    }
    const biomeThemes = BIOME_SOLAR_THEMES[this.biome] || BIOME_SOLAR_THEMES.pond;
    return biomeThemes[this.solarPhase] || biomeThemes.night;
  }

  resize(width, height) {
    if (width === this.width && height === this.height) {
      return;
    }
    this.width = width;
    this.height = height;

    const nonAquatic = this.isNonAquaticBiome();
    if (!nonAquatic) {
      this.initCaustics();
      if (this._liliesLayer) {
        this._liliesLayer.resize(width, height);
        this._dirtyLayers.lilies = false;
      }
      if (this._oceanLayer) {
        this._oceanLayer.resize(width, height);
        this._dirtyLayers.ocean = false;
      }
    } else {
      if (this._liliesLayer) this._dirtyLayers.lilies = true;
      if (this._oceanLayer) this._dirtyLayers.ocean = true;
    }

    this.weatherLayer.resize(width, height);

    const lazyMap = [
      ['space', this._spaceLayer],
      ['aurora', this._auroraLayer],
      ['wave', this._waveLayer],
      ['bamboo', this._bambooLayer],
      ['galaxy', this._galaxyLayer],
      ['matrix', this._matrixLayer]
    ];
    for (let i = 0; i < lazyMap.length; i++) {
      const [key, layer] = lazyMap[i];
      if (!layer) continue;
      if (this.biome === key) {
        layer.resize(width, height);
        this._dirtyLayers[key] = false;
      } else {
        this._dirtyLayers[key] = true;
      }
    }

    if (!nonAquatic) {
      if (this.rainEnabled) this.weatherLayer.seedRain(true);
      if (this.snowEnabled) this.weatherLayer.seedSnow(true);
    }
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      f.x = clamp(f.x, 16, Math.max(16, width - 16));
      f.y = clamp(f.y, 16, Math.max(16, height - 16));
    }
  }

  initCaustics() {
    const count = Math.max(36, Math.min(72, Math.floor((this.width * this.height) / 26000)));
    this.causticPoints = new Array(count);
    for (let i = 0; i < count; i++) {
      this.causticPoints[i] = {
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: randRange(4, 14),
        vy: randRange(-4, 6),
        phase: randRange(0, Math.PI * 2),
        freq: randRange(0.7, 1.5),
        alt: i % 2 === 1,
        char: i % 3 === 0 ? ':' : '·'
      };
    }
  }

  initFireflies() {
    const count = 24;
    this.fireflies = new Array(count);
    for (let i = 0; i < count; i++) {
      this.fireflies[i] = {
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: randRange(-14, 14),
        vy: randRange(-14, 14),
        phase: randRange(0, Math.PI * 2),
        pulseSpeed: randRange(1.4, 3.0),
        warm: i % 3 === 0
      };
    }
  }

  updateFireflies(dt) {
    if (!this.isFirefliesActive()) return;
    if (this.fireflies.length === 0) this.initFireflies();
    const fireflyDamp = dampFactor(0.975, dt);
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      f.vx += randRange(-44, 44) * dt;
      f.vy += randRange(-44, 44) * dt;
      f.vx *= fireflyDamp;
      f.vy *= fireflyDamp;
      const speedSq = f.vx * f.vx + f.vy * f.vy;
      if (speedSq > 676) {
        const inv = 26 / Math.sqrt(speedSq);
        f.vx *= inv;
        f.vy *= inv;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      if (f.x < 16) {
        f.x = 16;
        f.vx = Math.abs(f.vx);
      } else if (f.x > this.width - 16) {
        f.x = this.width - 16;
        f.vx = -Math.abs(f.vx);
      }
      if (f.y < 16) {
        f.y = 16;
        f.vy = Math.abs(f.vy);
      } else if (f.y > this.height - 16) {
        f.y = this.height - 16;
        f.vy = -Math.abs(f.vy);
      }
    }
  }

  update(dt) {
    this.time += dt;
    if (this.timeMode === 'auto') {
      this._solarCheckAccum += dt;
      if (this._solarCheckAccum >= 15) {
        this._solarCheckAccum = 0;
        this.solarPhase = this.resolveSolarPhase();
      }
    }

    if (this.isNonAquaticBiome()) {
      const layer = this._ensureNonAquaticLayer(this.biome);
      if (layer) layer.update(dt, this.time);
      this.updateFireflies(dt);
      if (this.weatherLayer.hasActiveWork()) {
        this.weatherLayer.update(dt, this.time, false, ZERO_FLOW, false);
      }
      return;
    }

    for (let i = 0; i < this.causticPoints.length; i++) {
      const c = this.causticPoints[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt + Math.sin(this.time * c.freq + c.phase) * 4 * dt;
      if (c.x > this.width) c.x -= this.width;
      if (c.x < 0) c.x += this.width;
      if (c.y > this.height) c.y -= this.height;
      if (c.y < 0) c.y += this.height;
    }

    if (this.liliesEnabled) {
      this.liliesLayer.update(dt, this.obstacleRect, this.stonesRect);
    }

    this.updateFireflies(dt);

    if (this.rainEnabled || this.snowEnabled || this.weatherLayer.hasActiveWork()) {
      this.weatherLayer.update(dt, this.time, this.rainEnabled, this._boundFlow, this.snowEnabled);
    }
    if (this._oceanLayer) {
      this._oceanLayer.update(dt, this.time, this.obstacleRect, this._onBubblePop);
    }
  }

  renderSubaqueous(ctx, atlas, ecoActive = false, themeOverride = null) {
    if (this.isNonAquaticBiome()) {
      const layer = this._ensureNonAquaticLayer(this.biome);
      if (layer) layer.render(ctx, atlas, this.time, this.solarPhase, ecoActive);
      ctx.globalAlpha = 1;
      return;
    }

    const theme = themeOverride || this.getTheme();
    const causticStep = ecoActive ? 2 : 1;

    if (this.solarPhase === 'day') {
      for (let i = 0; i < this.causticPoints.length; i += causticStep) {
        const c = this.causticPoints[i];
        const alpha = 0.09 + 0.09 * Math.sin(this.time * c.freq + c.phase);
        if (alpha <= 0.02) continue;
        const gx = (Math.floor(c.x / CELL_W) + 0.5) * CELL_W;
        const gy = (Math.floor(c.y / CELL_H) + 0.5) * CELL_H;
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, c.char, theme.causticKey, false, gx, gy);
      }
    } else if (this.solarPhase === 'sunset') {
      for (let i = 0; i < this.causticPoints.length; i += causticStep) {
        const c = this.causticPoints[i];
        const alpha = 0.07 + 0.07 * Math.sin(this.time * c.freq + c.phase);
        if (alpha <= 0.02) continue;
        const gx = (Math.floor(c.x / CELL_W) + 0.5) * CELL_W;
        const gy = (Math.floor(c.y / CELL_H) + 0.5) * CELL_H;
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, c.char, c.alt ? theme.causticAltKey : theme.causticKey, false, gx, gy);
      }
    } else {
      const nightStep = ecoActive ? 4 : 2;
      for (let i = 0; i < this.causticPoints.length; i += nightStep) {
        const c = this.causticPoints[i];
        const alpha = 0.05 + 0.04 * Math.sin(this.time * c.freq + c.phase);
        const gx = (Math.floor(c.x / CELL_W) + 0.5) * CELL_W;
        const gy = (Math.floor(c.y / CELL_H) + 0.5) * CELL_H;
        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, '·', theme.causticKey, false, gx, gy);
      }
    }

    if (this._oceanLayer) {
      this._oceanLayer.renderSubaqueous(ctx, atlas, this.time, this.solarPhase, ecoActive);
    }
    ctx.globalAlpha = 1;
  }

  renderSurface(ctx, atlas, ecoActive = false, themeOverride = null) {
    const theme = themeOverride || this.getTheme();
    if (this.isNonAquaticBiome()) {
      if (this.weatherLayer.hasActiveWork()) {
        this.weatherLayer.renderSurface(ctx, atlas, theme, ecoActive);
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (this._oceanLayer) {
      this._oceanLayer.renderSurface(ctx, atlas, ecoActive);
    }
    if (this.weatherLayer.hasActiveWork()) {
      this.weatherLayer.renderSurface(ctx, atlas, theme, ecoActive);
    }

    if (this.liliesEnabled) {
      this.liliesLayer.render(ctx, atlas, theme, this.solarPhase);
    }

    ctx.globalAlpha = 1;
  }

  renderAtmospheric(ctx, atlas, ecoActive = false, themeOverride = null) {
    const theme = themeOverride || this.getTheme();

    if (this.isFirefliesActive()) {
      if (this.fireflies.length === 0) this.initFireflies();
      const ffStep = ecoActive ? 2 : 1;
      for (let i = 0; i < this.fireflies.length; i += ffStep) {
        const f = this.fireflies[i];
        const pulse = 0.5 + 0.5 * Math.sin(this.time * f.pulseSpeed + f.phase);
        const alpha = 0.28 + pulse * 0.72;
        const char = pulse > 0.72 ? '*' : pulse > 0.36 ? '+' : '·';
        const key = f.warm ? 'fireflyGold' : 'fireflyGreen';

        ctx.globalAlpha = alpha;
        atlas.drawGlyph(ctx, char, key, !ecoActive, f.x, f.y, 0.9 + pulse * 0.2);
      }
    }

    if (this.weatherLayer.hasActiveWork()) {
      this.weatherLayer.renderAtmospheric(ctx, atlas, theme, ecoActive);
    }
    ctx.globalAlpha = 1;
  }
}
