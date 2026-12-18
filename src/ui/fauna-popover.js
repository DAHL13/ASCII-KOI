import { t } from '../core/i18n.js';

const PRESET_SPECIES = {
  koi: { koi: true, turtle: false, whaleShark: false, hammerhead: false, mantaRay: false, giantCarp: false },
  ocean: { koi: false, turtle: true, whaleShark: true, hammerhead: true, mantaRay: true, giantCarp: false },
  reef: { koi: false, turtle: true, whaleShark: false, hammerhead: false, mantaRay: true, giantCarp: false },
  all: { koi: true, turtle: true, whaleShark: true, hammerhead: true, mantaRay: true, giantCarp: true }
};

function matchesPreset(species, presetObj) {
  return Object.keys(presetObj).every((key) => Boolean(species[key]) === presetObj[key]);
}

export function createFaunaPopoverController(options) {
  const {
    faunaBtn,
    faunaBtnLabel,
    faunaPopover,
    fishSlider,
    fishCountValue,
    speciesCards,
    faunaPresets,
    envChips,
    fireflyModeButtons,
    envConfig,
    getPrefs,
    engine,
    onSpeciesChange,
    onEnvToggle,
    onFirefliesChange,
    onFishCountChange,
    onOpenChange,
    onInertSync
  } = options;

  const SPECIES_SHORT_LABELS = {
    koi: t('speciesKoiShort'),
    turtle: t('speciesTurtleShort'),
    whaleShark: t('speciesWhaleShort'),
    hammerhead: t('speciesHammerShort'),
    mantaRay: t('speciesMantaShort'),
    giantCarp: t('speciesCarpShort')
  };

  function positionPopover() {
    if (faunaPopover.hidden) return;
    const margin = 12;
    const triggerRect = faunaBtn.getBoundingClientRect();
    const popWidth = faunaPopover.offsetWidth || Math.min(520, window.innerWidth - margin * 2);
    const maxLeft = Math.max(margin, window.innerWidth - popWidth - margin);
    const left = Math.round(Math.max(margin, Math.min(triggerRect.left, maxLeft)));
    const top = Math.round(Math.max(52, triggerRect.bottom + 10));
    faunaPopover.style.left = `${left}px`;
    faunaPopover.style.top = `${top}px`;
  }

  function syncFishCountAccessibility() {
    const prefs = getPrefs();
    const sp = prefs.species;
    const activeSpeciesCount = Object.keys(SPECIES_SHORT_LABELS).filter((k) => sp[k]).length;
    const activeTotal = engine.getCreatureCount();
    fishCountValue.textContent = String(activeTotal);
    if (activeSpeciesCount === 0) {
      fishSlider.setAttribute('aria-valuetext', t('sliderValuetextNone', prefs.fishCount));
      fishCountValue.title = t('sliderTitleNone');
    } else {
      fishSlider.setAttribute('aria-valuetext', t('sliderValuetextActive', [prefs.fishCount, activeTotal]));
      fishCountValue.title = t('sliderTitleActive', [activeTotal, prefs.fishCount]);
    }
  }

  function updateFaunaTriggerLabel() {
    const prefs = getPrefs();
    const sp = prefs.species;
    const activeKeys = Object.keys(SPECIES_SHORT_LABELS).filter((k) => sp[k]);
    if (activeKeys.length === 0) {
      faunaBtnLabel.textContent = prefs.firefliesMode === 'on' ? t('firefliesLabel') : t('faunaZero');
    } else if (activeKeys.length === 1) {
      faunaBtnLabel.textContent = SPECIES_SHORT_LABELS[activeKeys[0]];
    } else {
      faunaBtnLabel.textContent = t('faunaMulti', activeKeys.length);
    }
    syncFishCountAccessibility();
  }

  function syncUI() {
    const prefs = getPrefs();
    speciesCards.forEach((card) => {
      const active = Boolean(prefs.species[card.dataset.species]);
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    });

    faunaPresets.forEach((btn) => {
      const presetObj = PRESET_SPECIES[btn.dataset.preset];
      const active = presetObj ? matchesPreset(prefs.species, presetObj) : false;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    fireflyModeButtons.forEach((btn) => {
      const active = btn.dataset.fireflies === prefs.firefliesMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    envChips.forEach((chip) => {
      const cfg = envConfig[chip.dataset.env];
      const active = cfg ? Boolean(prefs[cfg.prefKey]) : false;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    });

    fishSlider.value = String(prefs.fishCount);
    updateFaunaTriggerLabel();
  }

  function setOpen(open, restoreFocus = false, viaKeyboard = false) {
    faunaPopover.hidden = !open;
    faunaBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      positionPopover();
      if (onOpenChange) {
        onOpenChange(true);
      }
    }
    onInertSync();
    if (open) {
      if (viaKeyboard) {
        const firstControl = faunaPopover.querySelector('button');
        if (firstControl) firstControl.focus();
      } else {
        faunaPopover.focus({ preventScroll: true });
      }
    } else if (restoreFocus) {
      faunaBtn.focus();
    }
  }

  faunaBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const viaKeyboard = e.detail === 0;
    setOpen(faunaPopover.hidden, false, viaKeyboard);
  });

  speciesCards.forEach((card) => {
    card.addEventListener('click', () => {
      const key = card.dataset.species;
      const prefs = getPrefs();
      onSpeciesChange({ ...prefs.species, [key]: !prefs.species[key] });
    });
  });

  faunaPresets.forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetObj = PRESET_SPECIES[btn.dataset.preset];
      if (presetObj) {
        onSpeciesChange({ ...presetObj });
      }
    });
  });

  envChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.env;
      const cfg = envConfig[key];
      if (!cfg) return;
      onEnvToggle(key, !getPrefs()[cfg.prefKey]);
    });
  });

  fireflyModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      onFirefliesChange(btn.dataset.fireflies);
    });
  });

  let sliderPersistTimer = null;
  const flushSliderPersist = () => {
    if (sliderPersistTimer !== null) {
      clearTimeout(sliderPersistTimer);
      sliderPersistTimer = null;
      onFishCountChange(fishSlider.value, true);
    }
  };

  fishSlider.addEventListener('input', (e) => {
    onFishCountChange(e.target.value, false);
    clearTimeout(sliderPersistTimer);
    sliderPersistTimer = setTimeout(() => {
      sliderPersistTimer = null;
      onFishCountChange(fishSlider.value, true);
    }, 250);
  });

  fishSlider.addEventListener('change', () => {
    clearTimeout(sliderPersistTimer);
    sliderPersistTimer = null;
    onFishCountChange(fishSlider.value, true);
  });

  const onDocClick = (e) => {
    if (!faunaPopover.hidden && !faunaPopover.contains(e.target) && !faunaBtn.contains(e.target)) {
      setOpen(false);
    }
  };
  let resizeRafId = null;
  const onResize = () => {
    if (faunaPopover.hidden || resizeRafId !== null) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      if (!faunaPopover.hidden) positionPopover();
    });
  };
  document.addEventListener('click', onDocClick);
  window.addEventListener('resize', onResize);

  return {
    setOpen,
    isOpen: () => !faunaPopover.hidden,
    syncUI,
    syncFishCountAccessibility,
    updateFaunaTriggerLabel,
    destroy() {
      flushSliderPersist();
      if (resizeRafId !== null) {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = null;
      }
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('resize', onResize);
    }
  };
}
