import { t } from '../core/i18n.js';

export function createBiomePopoverController(options) {
  const {
    biomeBtn,
    biomeBtnSwatch,
    biomeBtnLabel,
    biomePopover,
    biomeButtons,
    spaceOptionsSection,
    spacePaletteButtons = [],
    spaceSpeedButtons = [],
    spaceBarPaletteButtons = [],
    spaceBarSpeedButtons = [],
    onSelectBiome,
    onSelectSpacePalette,
    onSelectSpaceSpeed,
    onOpenChange,
    onInertSync
  } = options;

  function getBiomeMeta(biome) {
    if (biome === 'ocean') return { label: t('biomeOcean'), swatchClass: 'swatch swatch-ocean' };
    if (biome === 'reef') return { label: t('biomeReef'), swatchClass: 'swatch swatch-reef' };
    if (biome === 'winter') return { label: t('biomeWinter'), swatchClass: 'swatch swatch-winter' };
    if (biome === 'space') return { label: t('biomeSpace'), swatchClass: 'swatch swatch-space' };
    if (biome === 'galaxy') return { label: t('biomeGalaxy'), swatchClass: 'swatch swatch-galaxy' };
    if (biome === 'aurora') return { label: t('biomeAurora'), swatchClass: 'swatch swatch-aurora' };
    if (biome === 'wave') return { label: t('biomeWave'), swatchClass: 'swatch swatch-wave' };
    if (biome === 'bamboo') return { label: t('biomeBamboo'), swatchClass: 'swatch swatch-bamboo' };
    if (biome === 'matrix') return { label: t('biomeMatrix'), swatchClass: 'swatch swatch-matrix' };
    return { label: t('biomePond'), swatchClass: 'swatch swatch-pond' };
  }

  function positionPopover() {
    if (biomePopover.hidden) return;
    const margin = 12;
    const triggerRect = biomeBtn.getBoundingClientRect();
    const popWidth = biomePopover.offsetWidth || Math.min(564, window.innerWidth - margin * 2);
    const maxLeft = Math.max(margin, window.innerWidth - popWidth - margin);
    const left = Math.round(Math.max(margin, Math.min(triggerRect.left, maxLeft)));
    const top = Math.round(Math.max(52, triggerRect.bottom + 10));
    biomePopover.style.left = `${left}px`;
    biomePopover.style.top = `${top}px`;
  }

  function syncUI(biome, spacePalette = 'gold', spaceOrbitSpeed = 1) {
    const meta = getBiomeMeta(biome);
    if (biomeBtnLabel) biomeBtnLabel.textContent = meta.label;
    if (biomeBtnSwatch) biomeBtnSwatch.className = meta.swatchClass;

    biomeButtons.forEach((btn) => {
      const active = btn.dataset.biome === biome;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (spaceOptionsSection) {
      spaceOptionsSection.hidden = biome !== 'space';
    }

    spacePaletteButtons.forEach((btn) => {
      const active = btn.dataset.spacePalette === spacePalette;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    spaceBarPaletteButtons.forEach((btn) => {
      const active = btn.dataset.spaceBarPalette === spacePalette;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    spaceSpeedButtons.forEach((btn) => {
      const active = Number(btn.dataset.spaceSpeed) === Number(spaceOrbitSpeed);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    spaceBarSpeedButtons.forEach((btn) => {
      const active = Number(btn.dataset.spaceBarSpeed) === Number(spaceOrbitSpeed);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setOpen(open, restoreFocus = false, viaKeyboard = false) {
    biomePopover.hidden = !open;
    biomeBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      positionPopover();
      if (onOpenChange) {
        onOpenChange(true);
      }
    }
    onInertSync();
    if (open) {
      if (viaKeyboard) {
        const activeBtn = biomePopover.querySelector('.biome-btn.is-active') || biomePopover.querySelector('button');
        if (activeBtn) activeBtn.focus();
      } else {
        biomePopover.focus({ preventScroll: true });
      }
    } else if (restoreFocus) {
      biomeBtn.focus();
    }
  }

  biomeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const viaKeyboard = e.detail === 0;
    setOpen(biomePopover.hidden, false, viaKeyboard);
  });

  biomeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextBiome = btn.dataset.biome;
      if (onSelectBiome) {
        onSelectBiome(nextBiome);
      }
      setOpen(false);
    });
  });

  const onPopoverKeyDown = (e) => {
    const idx = biomeButtons.indexOf(document.activeElement);
    if (idx === -1) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % biomeButtons.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + biomeButtons.length) % biomeButtons.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = biomeButtons.length - 1;
    }
    if (nextIdx !== -1) {
      e.preventDefault();
      biomeButtons[nextIdx].focus();
    }
  };
  biomePopover.addEventListener('keydown', onPopoverKeyDown);

  spacePaletteButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (onSelectSpacePalette) {
        onSelectSpacePalette(btn.dataset.spacePalette);
      }
    });
  });

  spaceBarPaletteButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (onSelectSpacePalette) {
        onSelectSpacePalette(btn.dataset.spaceBarPalette);
      }
    });
  });

  spaceSpeedButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (onSelectSpaceSpeed) {
        onSelectSpaceSpeed(Number(btn.dataset.spaceSpeed));
      }
    });
  });

  spaceBarSpeedButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (onSelectSpaceSpeed) {
        onSelectSpaceSpeed(Number(btn.dataset.spaceBarSpeed));
      }
    });
  });

  const onDocClick = (e) => {
    if (!biomePopover.hidden && !biomePopover.contains(e.target) && !biomeBtn.contains(e.target)) {
      setOpen(false);
    }
  };
  let resizeRafId = null;
  const onResize = () => {
    if (biomePopover.hidden || resizeRafId !== null) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      if (!biomePopover.hidden) positionPopover();
    });
  };
  document.addEventListener('click', onDocClick);
  window.addEventListener('resize', onResize);

  return {
    setOpen,
    isOpen: () => !biomePopover.hidden,
    syncUI,
    destroy() {
      if (resizeRafId !== null) {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = null;
      }
      biomePopover.removeEventListener('keydown', onPopoverKeyDown);
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('resize', onResize);
    }
  };
}
