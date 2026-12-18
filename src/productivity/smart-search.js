import { getShortLang, t } from '../core/i18n.js';
import { buildSiteCatalog, searchSiteSuggestions } from './site-autocomplete.js';
import {
  buildBangQueryUrl,
  canonicalSiteKey,
  deriveSiteTitle,
  extractHostname,
  formatUrlForInput,
  mergeBangs,
  resolveDirectUrl,
  sanitizeHttpUrl
} from './url-utils.js';

const SOURCE_BADGE_KEYS = {
  stone: 'siteSourceStone',
  recent: 'siteSourceRecent',
  topSite: 'siteSourceTop'
};

function supportsNativeFavicon() {
  if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.getURL !== 'function') {
    return false;
  }
  if (typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent || '')) {
    return false;
  }
  if (typeof chrome.runtime.getManifest === 'function') {
    const manifest = chrome.runtime.getManifest();
    if (manifest && Array.isArray(manifest.permissions) && !manifest.permissions.includes('favicon')) {
      return false;
    }
  }
  return true;
}

export function openUrlInNewTab(url) {
  const safeUrl = sanitizeHttpUrl(url);
  if (!safeUrl) return false;

  const fallbackWindowOpen = () => {
    try {
      return Boolean(window.open(safeUrl, '_blank', 'noopener,noreferrer'));
    } catch (_) {
      return false;
    }
  };

  if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.create === 'function') {
    try {
      const maybePromise = chrome.tabs.create({ url: safeUrl }, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          fallbackWindowOpen();
        }
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          fallbackWindowOpen();
        });
      }
      return true;
    } catch (_) {
      // Fall through to window.open
    }
  }

  return fallbackWindowOpen();
}

export class SmartSearchController {
  constructor(options) {
    this.form = options.form;
    this.input = options.input;
    this.badgeEl = options.badgeEl;
    this.suggestionsEl = options.suggestionsEl || null;
    this.navigate = options.navigate || openUrlInNewTab;
    this.onVisitSite = options.onVisitSite || null;
    this.onRemoveRecentSite = options.onRemoveRecentSite || null;

    this.defaultPlaceholder = this.input.placeholder;
    this.activeBang = null;
    this.bangMap = mergeBangs(options.customBangs || []);
    this.stones = Array.isArray(options.stones) ? options.stones.slice() : [];
    this.topSites = Array.isArray(options.topSites) ? options.topSites.slice() : [];
    this.recentSites = Array.isArray(options.recentSites) ? options.recentSites.slice() : [];
    this.siteCatalog = [];

    this.suggestionMode = '';
    this.matchingBangs = [];
    this.matchingSites = [];
    this.selectedIdx = -1;

    this.rebuildSiteCatalog();
    this.bindEvents();
  }

  rebuildSiteCatalog() {
    this.siteCatalog = buildSiteCatalog({
      stones: this.stones,
      recentSites: this.recentSites,
      topSites: this.topSites,
      bangMap: this.bangMap
    });
  }

  refreshSuggestionsIfActive() {
    this.rebuildSiteCatalog();
    if (
      (this.suggestionsEl && !this.suggestionsEl.hidden) ||
      document.activeElement === this.input
    ) {
      this.updateSuggestions();
    }
  }

  setCustomBangs(customList) {
    this.bangMap = mergeBangs(customList || []);
    if (this.activeBang && !this.bangMap[this.activeBang.prefix]) {
      this.clearBang();
    }
    this.refreshSuggestionsIfActive();
  }

  setStones(stones) {
    this.stones = Array.isArray(stones) ? stones.slice() : [];
    this.refreshSuggestionsIfActive();
  }

  setTopSites(sites) {
    this.topSites = Array.isArray(sites) ? sites.slice() : [];
    this.refreshSuggestionsIfActive();
  }

  setRecentSites(sites) {
    this.recentSites = Array.isArray(sites) ? sites.slice() : [];
    this.refreshSuggestionsIfActive();
  }

  updateSuggestions() {
    if (!this.suggestionsEl) return;
    if (this.activeBang) {
      this.closeSuggestions();
      return;
    }

    const raw = this.input.value;
    if (/^\s*!/.test(raw)) {
      const match = raw.match(/^\s*!([a-z0-9_-]*)$/i);
      if (!match) {
        this.closeSuggestions();
        return;
      }

      const fragment = match[1].toLowerCase();
      const list = Object.values(this.bangMap).filter((b) => b.prefix.slice(1).startsWith(fragment));
      if (list.length === 0) {
        this.closeSuggestions();
        return;
      }

      this.suggestionMode = 'bang';
      this.matchingBangs = list;
      this.matchingSites = [];
      this.selectedIdx = 0;
      this.renderSuggestions();
      return;
    }

    const sites = searchSiteSuggestions(raw, this.siteCatalog, 6);
    if (sites.length === 0) {
      this.closeSuggestions();
      return;
    }

    this.suggestionMode = 'site';
    this.matchingBangs = [];
    this.matchingSites = sites;
    this.selectedIdx = -1;
    this.renderSuggestions();
  }

  createSiteIconNode(site) {
    const iconBox = document.createElement('span');
    iconBox.className = 'site-suggest-icon';
    iconBox.setAttribute('aria-hidden', 'true');

    const host = extractHostname(site.url).replace(/^www\./i, '');
    const showFallback = () => {
      if (iconBox.querySelector('.site-suggest-fallback')) return;
      iconBox.innerHTML = '';
      const fallback = document.createElement('span');
      fallback.className = 'site-suggest-fallback';
      fallback.textContent = (host || site.title || 'S').charAt(0).toUpperCase();
      iconBox.appendChild(fallback);
    };

    if (supportsNativeFavicon()) {
      const img = document.createElement('img');
      img.className = 'site-suggest-favicon';
      img.alt = '';
      img.width = 18;
      img.height = 18;
      img.decoding = 'async';
      img.addEventListener('error', showFallback);
      img.addEventListener('load', () => {
        if (img.naturalWidth === 0) showFallback();
      });
      img.src = chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(site.url) + '&size=32');
      iconBox.appendChild(img);
    } else {
      showFallback();
    }

    return iconBox;
  }

  renderBangSuggestions() {
    const frag = document.createDocumentFragment();
    this.matchingBangs.forEach((bang, idx) => {
      const li = document.createElement('li');
      li.id = `bang-opt-${idx}`;
      li.role = 'option';
      li.className = 'bang-suggest-item' + (idx === this.selectedIdx ? ' is-selected' : '');
      li.setAttribute('aria-selected', String(idx === this.selectedIdx));

      const code = document.createElement('code');
      code.textContent = bang.prefix;
      const lbl = document.createElement('span');
      lbl.textContent = bang.label;

      li.appendChild(code);
      li.appendChild(lbl);
      li.addEventListener('mousedown', (e) => {
        if (e.button !== 0 && e.button !== 1) return;
        e.preventDefault();
        this.applySuggestion(bang);
      });
      frag.appendChild(li);
    });
    this.suggestionsEl.appendChild(frag);
  }

  renderSiteSuggestions() {
    const frag = document.createDocumentFragment();
    this.matchingSites.forEach((site, idx) => {
      const li = document.createElement('li');
      li.id = `site-opt-${idx}`;
      li.role = 'option';
      li.className = 'site-suggest-item' + (idx === this.selectedIdx ? ' is-selected' : '');
      li.setAttribute('aria-selected', String(idx === this.selectedIdx));

      const iconBox = this.createSiteIconNode(site);

      const meta = document.createElement('span');
      meta.className = 'site-suggest-meta';

      const titleEl = document.createElement('span');
      titleEl.className = 'site-suggest-title';
      titleEl.textContent = site.title;

      const urlEl = document.createElement('span');
      urlEl.className = 'site-suggest-url';
      urlEl.textContent = site.displayUrl;

      meta.appendChild(titleEl);
      meta.appendChild(urlEl);

      li.appendChild(iconBox);
      li.appendChild(meta);

      const badgeText =
        site.source === 'bang' && site.bangPrefix
          ? site.bangPrefix
          : SOURCE_BADGE_KEYS[site.source]
            ? t(SOURCE_BADGE_KEYS[site.source])
            : '';

      if (badgeText) {
        const badge = document.createElement('span');
        badge.className = `site-suggest-badge site-suggest-badge-${site.source}`;
        badge.textContent = badgeText;
        li.appendChild(badge);
      }

      if (site.source === 'recent') {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.tabIndex = -1;
        removeBtn.className = 'site-suggest-remove';
        removeBtn.textContent = '×';
        removeBtn.title = t('siteRemoveRecentTitle');
        removeBtn.setAttribute('aria-label', t('siteRemoveRecentAria', site.title));
        removeBtn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.removeRecentSiteEntry(site);
        });
        li.appendChild(removeBtn);
      }

      li.addEventListener('mousedown', (e) => {
        if (e.button !== 0 && e.button !== 1) return;
        e.preventDefault();
        this.navigateToSite(site);
      });

      frag.appendChild(li);
    });

    const hintRow = document.createElement('li');
    hintRow.role = 'presentation';
    hintRow.className = 'site-suggest-hint-row';
    hintRow.textContent = t('siteSuggestHint');
    frag.appendChild(hintRow);
    this.suggestionsEl.appendChild(frag);
  }

  renderSuggestions() {
    if (!this.suggestionsEl) return;
    this.suggestionsEl.innerHTML = '';

    if (this.suggestionMode === 'bang') {
      this.renderBangSuggestions();
    } else if (this.suggestionMode === 'site') {
      this.renderSiteSuggestions();
    }

    this.suggestionsEl.hidden = false;
    this.input.setAttribute('aria-expanded', 'true');
    this.syncActiveDescendant();
  }

  syncActiveDescendant() {
    const items =
      this.suggestionMode === 'bang' ? this.matchingBangs : this.matchingSites;
    const prefix = this.suggestionMode === 'bang' ? 'bang-opt-' : 'site-opt-';
    if (this.selectedIdx >= 0 && items[this.selectedIdx]) {
      this.input.setAttribute('aria-activedescendant', `${prefix}${this.selectedIdx}`);
    } else {
      this.input.removeAttribute('aria-activedescendant');
    }
  }

  updateSelectionState() {
    if (!this.suggestionsEl) return;
    const optionEls = this.suggestionsEl.querySelectorAll('[role="option"]');
    let selectedEl = null;
    for (let idx = 0; idx < optionEls.length; idx++) {
      const el = optionEls[idx];
      const selected = idx === this.selectedIdx;
      el.classList.toggle('is-selected', selected);
      el.setAttribute('aria-selected', String(selected));
      if (selected) selectedEl = el;
    }
    this.syncActiveDescendant();
    if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
      selectedEl.scrollIntoView({ block: 'nearest' });
    }
  }

  closeSuggestions() {
    if (!this.suggestionsEl) return;
    this.suggestionsEl.hidden = true;
    this.suggestionsEl.innerHTML = '';
    this.suggestionMode = '';
    this.matchingBangs = [];
    this.matchingSites = [];
    this.selectedIdx = -1;
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
  }

  applySuggestion(bang) {
    if (!bang) return;
    this.setBang(bang);
    this.input.value = '';
    this.closeSuggestions();
    this.input.focus();
  }

  completeSiteIntoInput(site) {
    if (!site) return;
    const nextValue = formatUrlForInput(site.url);
    this.input.value = nextValue;
    this.closeSuggestions();
    this.input.focus();
    if (typeof this.input.setSelectionRange === 'function') {
      this.input.setSelectionRange(nextValue.length, nextValue.length);
    }
  }

  recordVisitedSite(site) {
    const rawUrl = typeof site === 'string' ? site : site && site.url;
    const rawTitle = typeof site === 'object' && site ? site.title : '';
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (!safeUrl) return;

    const key = canonicalSiteKey(safeUrl);
    const catalogMatch = this.siteCatalog.find((entry) => entry.key === key);
    const resolvedTitle = rawTitle || (catalogMatch ? catalogMatch.title : deriveSiteTitle(safeUrl));

    if (typeof this.onVisitSite === 'function') {
      const updated = this.onVisitSite({ title: resolvedTitle, url: safeUrl });
      if (Array.isArray(updated)) {
        this.recentSites = updated;
      }
    } else {
      const existing = this.recentSites.find((entry) => canonicalSiteKey(entry.url) === key);
      const nextEntry = {
        title: deriveSiteTitle(safeUrl, resolvedTitle || (existing ? existing.title : '')),
        url: safeUrl,
        visits: existing ? Math.min(9999, (Number(existing.visits) || 1) + 1) : 1,
        lastVisited: Date.now()
      };
      this.recentSites = [
        nextEntry,
        ...this.recentSites.filter((entry) => canonicalSiteKey(entry.url) !== key)
      ].slice(0, 50);
    }

    this.rebuildSiteCatalog();
  }

  removeRecentSiteEntry(site) {
    if (!site || !site.url) return;
    const key = canonicalSiteKey(site.url);
    if (typeof this.onRemoveRecentSite === 'function') {
      const updated = this.onRemoveRecentSite(site.url);
      if (Array.isArray(updated)) {
        this.recentSites = updated;
      }
    } else {
      this.recentSites = this.recentSites.filter((entry) => canonicalSiteKey(entry.url) !== key);
    }
    this.rebuildSiteCatalog();
    this.updateSuggestions();
  }

  navigateToSite(site) {
    if (!site) return;
    const safeUrl = sanitizeHttpUrl(site.url);
    if (!safeUrl) return;
    this.closeSuggestions();
    this.recordVisitedSite({ title: site.title, url: safeUrl });
    this.navigate(safeUrl);
  }

  bindEvents() {
    if (this.suggestionsEl) {
      this.suggestionsEl.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
    }

    this.input.addEventListener('input', () => {
      if (this.activeBang) return;
      const val = this.input.value;
      const match = val.match(/^\s*(![a-z0-9_-]{1,10})\s+(.*)$/i);
      if (match) {
        const bang = this.bangMap[match[1].toLowerCase()];
        if (bang) {
          this.setBang(bang);
          this.input.value = match[2];
          this.closeSuggestions();
          return;
        }
      }
      this.updateSuggestions();
    });

    this.input.addEventListener('focus', () => {
      if (!this.activeBang && this.input.value.trim()) {
        this.updateSuggestions();
      }
    });

    this.input.addEventListener('keydown', (e) => {
      if (this.suggestionsEl && !this.suggestionsEl.hidden) {
        if (this.suggestionMode === 'bang' && this.matchingBangs.length > 0) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.selectedIdx = (this.selectedIdx + 1) % this.matchingBangs.length;
            this.updateSelectionState();
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedIdx = (this.selectedIdx - 1 + this.matchingBangs.length) % this.matchingBangs.length;
            this.updateSelectionState();
            return;
          }
          if (e.key === 'Tab' || (e.key === 'Enter' && this.selectedIdx >= 0)) {
            e.preventDefault();
            const chosen = this.matchingBangs[Math.max(0, this.selectedIdx)];
            this.applySuggestion(chosen);
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            this.closeSuggestions();
            return;
          }
        } else if (this.suggestionMode === 'site' && this.matchingSites.length > 0) {
          const len = this.matchingSites.length;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.selectedIdx = this.selectedIdx < 0 ? 0 : (this.selectedIdx + 1) % len;
            this.updateSelectionState();
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedIdx =
              this.selectedIdx < 0 ? len - 1 : this.selectedIdx === 0 ? -1 : this.selectedIdx - 1;
            this.updateSelectionState();
            return;
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            const chosen = this.matchingSites[this.selectedIdx >= 0 ? this.selectedIdx : 0];
            this.completeSiteIntoInput(chosen);
            return;
          }
          if (e.key === 'Enter' && this.selectedIdx >= 0 && this.matchingSites[this.selectedIdx]) {
            e.preventDefault();
            this.navigateToSite(this.matchingSites[this.selectedIdx]);
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            this.closeSuggestions();
            return;
          }
        }
      }

      if (e.key === 'Backspace' && this.activeBang && this.input.value === '') {
        e.preventDefault();
        this.clearBang();
      }
    });

    this.input.addEventListener('blur', () => {
      this.closeSuggestions();
    });

    this.badgeEl.addEventListener('click', () => {
      this.clearBang();
      this.input.focus();
    });

    this.form.addEventListener('submit', (e) => {
      const query = this.input.value.trim();

      if (this.activeBang) {
        e.preventDefault();
        if (!query) {
          this.input.focus();
          return;
        }
        this.closeSuggestions();
        this.navigate(buildBangQueryUrl(this.activeBang, query, getShortLang()));
        return;
      }

      if (!query) {
        e.preventDefault();
        this.closeSuggestions();
        this.input.focus();
        return;
      }

      this.closeSuggestions();

      const directUrl = resolveDirectUrl(query);
      if (directUrl) {
        e.preventDefault();
        this.recordVisitedSite(directUrl);
        this.navigate(directUrl);
        return;
      }

      e.preventDefault();
      const fallbackUrl = 'https://www.google.com/search?q=' + encodeURIComponent(query);
      if (typeof chrome !== 'undefined' && chrome.search && typeof chrome.search.query === 'function') {
        try {
          const maybePromise = chrome.search.query(
            { text: query, disposition: 'NEW_TAB' },
            () => {
              if (chrome.runtime && chrome.runtime.lastError) {
                this.navigate(fallbackUrl);
              }
            }
          );
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {
              this.navigate(fallbackUrl);
            });
          }
          return;
        } catch (_) {
          // Fall through to Google search fallback
        }
      }
      this.navigate(fallbackUrl);
    });
  }

  setBang(bang) {
    this.activeBang = bang;
    this.badgeEl.textContent = bang.label;
    this.badgeEl.className = `bang-badge ${bang.className || 'bang-custom'}`;
    this.badgeEl.setAttribute('aria-label', t('bangRemoveAria', bang.label));
    this.badgeEl.hidden = false;
    this.input.placeholder = t('searchInLabel', bang.label);
  }

  clearBang() {
    this.activeBang = null;
    this.badgeEl.hidden = true;
    this.badgeEl.textContent = '';
    this.badgeEl.className = 'bang-badge';
    this.badgeEl.removeAttribute('aria-label');
    this.input.placeholder = this.defaultPlaceholder;
  }
}
