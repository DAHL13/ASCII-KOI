import { GlyphAtlas } from '../render/glyph-atlas.js';

export function buildWallpaperFilename(biome = 'pond', date = new Date()) {
  const safeBiome = String(biome || 'pond').replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'pond';
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `ascii-koi-${safeBiome}-${y}${mo}${d}-${h}${mi}${s}.png`;
}

function readAtmosphereTokens(rootEl = document.documentElement) {
  const targetEl =
    rootEl === document.documentElement && typeof document !== 'undefined' && document.body
      ? document.body
      : rootEl;
  const styles = typeof getComputedStyle === 'function' ? getComputedStyle(targetEl) : null;
  const rootStyles =
    targetEl !== rootEl && typeof getComputedStyle === 'function' ? getComputedStyle(rootEl) : null;
  const read = (prop, fallback) => {
    const val = styles ? styles.getPropertyValue(prop).trim() : '';
    if (val) return val;
    const rootVal = rootStyles ? rootStyles.getPropertyValue(prop).trim() : '';
    return rootVal || fallback;
  };
  return {
    bgBase: read('--bg-base', '#05080f'),
    bgRadial1: read('--bg-radial-1', 'rgba(18, 36, 62, 0.36)'),
    bgRadial2: read('--bg-radial-2', 'rgba(9, 18, 32, 0.22)'),
    bgRadialAccent: read('--bg-radial-accent', 'rgba(56, 189, 248, 0.05)')
  };
}

function paintAtmosphereBackground(ctx, width, height, tokens) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = tokens.bgBase;
  ctx.fillRect(0, 0, width, height);

  // Layer 2 (under accent): ellipse 80% 70% at 50% 48%
  ctx.save();
  ctx.translate(width * 0.5, height * 0.48);
  ctx.scale(Math.max(1, width * 0.8), Math.max(1, height * 0.7));
  const ellGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  ellGrad.addColorStop(0, tokens.bgRadial1);
  ellGrad.addColorStop(0.48, tokens.bgRadial2);
  ellGrad.addColorStop(1, tokens.bgBase);
  ctx.fillStyle = ellGrad;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();

  // Layer 1 (top): radial-gradient(circle at 76% 24%, var(--bg-radial-accent) 0%, transparent 48%)
  const ax = width * 0.76;
  const ay = height * 0.24;
  const accentRad = Math.max(width, height) * 0.48;
  const accGrad = ctx.createRadialGradient(ax, ay, 0, ax, ay, accentRad);
  accGrad.addColorStop(0, tokens.bgRadialAccent);
  accGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = accGrad;
  ctx.fillRect(0, 0, width, height);
}

export function renderWallpaperCanvas({
  engine,
  atlas,
  rootEl = document.documentElement,
  targetScale = null
}) {
  const logicalW = Math.max(1, Math.round(engine.width || window.innerWidth || 1280));
  const logicalH = Math.max(1, Math.round(engine.height || window.innerHeight || 800));
  const baseDpr = targetScale || Math.max(window.devicePixelRatio || 1, 2);
  const maxScaleForWidth = 3840 / Math.max(1, logicalW);
  const maxScaleForHeight = 2160 / Math.max(1, logicalH);
  const exportDpr = Math.max(1, Math.min(baseDpr, 2.5, maxScaleForWidth, maxScaleForHeight));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(1, Math.round(logicalW * exportDpr));
  outCanvas.height = Math.max(1, Math.round(logicalH * exportDpr));

  const ctx = outCanvas.getContext('2d', { alpha: false }) || outCanvas.getContext('2d');
  ctx.setTransform(exportDpr, 0, 0, exportDpr, 0, 0);

  const tokens = readAtmosphereTokens(rootEl);
  paintAtmosphereBackground(ctx, logicalW, logicalH, tokens);

  const style = atlas && typeof atlas.getGlyphStyle === 'function' ? atlas.getGlyphStyle() : 'classic';
  const exportAtlas = new GlyphAtlas(exportDpr, style);
  exportAtlas.setGlowEnabled(true);

  if (typeof engine.renderScene === 'function') {
    engine.renderScene(ctx, exportAtlas, false);
  } else if (engine.canvas) {
    ctx.drawImage(engine.canvas, 0, 0, logicalW, logicalH);
  }

  return outCanvas;
}

export function exportWallpaperPng({ engine, atlas, biome = 'pond', rootEl = document.documentElement }) {
  return new Promise((resolve) => {
    try {
      const outCanvas = renderWallpaperCanvas({ engine, atlas, rootEl });
      const filename = buildWallpaperFilename(biome);

      const triggerDownload = (href, revokeAfter = false) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (revokeAfter) {
          setTimeout(() => URL.revokeObjectURL(href), 1000);
        }
        resolve({ ok: true, filename, width: outCanvas.width, height: outCanvas.height });
      };

      if (typeof outCanvas.toBlob === 'function') {
        outCanvas.toBlob((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            triggerDownload(url, true);
          } else {
            triggerDownload(outCanvas.toDataURL('image/png'), false);
          }
        }, 'image/png');
      } else {
        triggerDownload(outCanvas.toDataURL('image/png'), false);
      }
    } catch (err) {
      resolve({ ok: false, error: err });
    }
  });
}
