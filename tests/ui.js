import { PREFS_STORAGE_KEY } from '../src/core/constants.js';
import { t } from '../src/core/i18n.js';

const reportEl = document.getElementById('test-report');
const summaryEl = document.getElementById('test-summary');
const logEl = document.getElementById('test-log');

const results = [];
const globalErrors = [];

window.addEventListener('error', (e) => {
  globalErrors.push(e.message || String(e.error || 'Unknown error'));
});
window.addEventListener('unhandledrejection', (e) => {
  globalErrors.push('UnhandledRejection: ' + (e.reason?.message || String(e.reason)));
});

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

function assertEqual(actual, expected, msg) {
  if (!Object.is(actual, expected)) {
    throw new Error(`${msg || 'Expected equality'}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

async function check(name, fn) {
  try {
    await fn();
    results.push({ ok: true, name });
  } catch (err) {
    results.push({ ok: false, name, err: err?.stack || String(err) });
  }
}

async function main() {
  localStorage.clear();

  const res = await fetch('/index.html');
  assert(res.ok, 'Failed to fetch /index.html');
  const html = await res.text();
  const parsed = new DOMParser().parseFromString(html, 'text/html');

  // Inject real index.html body before importing src/main.js
  for (const node of Array.from(parsed.body.childNodes)) {
    if (node.nodeName === 'SCRIPT') continue;
    document.body.insertBefore(document.importNode(node, true), reportEl);
  }

  const { destroyApp } = await import('../src/main.js');
  await new Promise((r) => requestAnimationFrame(() => r()));

  try {

  await check('Startup DOM hydration & dead element cleanup', () => {
    assert(document.getElementById('clock').textContent.trim().length > 0, 'Clock must be populated');
    assert(document.getElementById('greeting').textContent.trim().length > 0, 'Greeting must be populated');
    assertEqual(document.querySelectorAll('#river-stones-list .river-stone').length, 6, '6 default river stones rendered');
    assertEqual(document.getElementById('lilies-btn'), null, 'Dead #lilies-btn id must be absent');
    assertEqual(document.querySelectorAll('.control-label').length, 0, 'No .control-label elements in DOM');
  });

  await check('Biome & solar toggles update attributes, document title, and ARIA states', () => {
    const oceanBtn = document.querySelector('.biome-btn[data-biome="ocean"]');
    oceanBtn.click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'ocean');
    assertEqual(oceanBtn.getAttribute('aria-pressed'), 'true');
    assertEqual(document.title, t('pageTitleOcean'), `Expected ocean title, got ${document.title}`);

    const dayBtn = document.querySelector('.solar-btn[data-time-mode="day"]');
    dayBtn.click();
    assertEqual(document.documentElement.getAttribute('data-solar'), 'day');
    assertEqual(dayBtn.getAttribute('aria-pressed'), 'true');
  });

  await check('Fauna popover open/close updates aria-expanded, inert, and restores focus', () => {
    const faunaBtn = document.getElementById('fauna-btn');
    const faunaPopover = document.getElementById('fauna-popover');
    faunaBtn.click();
    assertEqual(faunaPopover.hidden, false);
    assertEqual(faunaBtn.getAttribute('aria-expanded'), 'true');
    assertEqual(faunaPopover.inert, false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assertEqual(faunaPopover.hidden, true);
    assertEqual(faunaBtn.getAttribute('aria-expanded'), 'false');
    assertEqual(document.activeElement, faunaBtn);
  });

  await check('Zero-species selection & fireflies label synchronization', () => {
    for (const card of document.querySelectorAll('.species-card.is-active')) {
      card.click();
    }
    assertEqual(document.getElementById('fish-count-value').textContent, '0');
    assert(document.getElementById('fish-count').getAttribute('aria-valuetext').includes('0'));
    document.querySelector('.firefly-mode-btn[data-fireflies="on"]').click();
    assertEqual(document.getElementById('fauna-btn-label').textContent, t('firefliesLabel'));
  });

  await check('Zen Mode toggles inert across regions and ignores typing Z in search input', () => {
    const searchInput = document.getElementById('search-input');
    searchInput.focus();
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    assertEqual(document.body.classList.contains('zen-mode'), false, 'Typing Z in search must not activate Zen');

    searchInput.blur();
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-zen'), 'true');
    assertEqual(document.getElementById('top-bar').inert, true);
    assertEqual(document.getElementById('center-stage').inert, true);
    assertEqual(document.getElementById('zen-exit-btn').inert, false);
    assertEqual(document.getElementById('zen-wallpaper-btn').inert, false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-zen'), null);
    assertEqual(document.getElementById('top-bar').inert, false);
    assertEqual(document.getElementById('zen-exit-btn').inert, true);
    assertEqual(document.getElementById('zen-wallpaper-btn').inert, true);
  });

  await check('River stone modal sets inert on background, traps Tab focus, and restores trigger focus', () => {
    const addBtn = document.getElementById('stone-add-btn');
    const modal = document.getElementById('stone-modal');
    addBtn.focus();
    addBtn.click();
    assertEqual(modal.hidden, false);
    assertEqual(document.getElementById('top-bar').inert, true);

    const cancelBtn = document.getElementById('stone-cancel-btn');
    const saveBtn = modal.querySelector('.stone-btn-save');
    const titleInput = document.getElementById('stone-title-input');
    saveBtn.focus();
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assertEqual(document.activeElement, titleInput, 'Tab on last modal focusable must wrap to first input');

    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    assertEqual(document.activeElement, saveBtn, 'Shift+Tab on first modal input must wrap to last button');

    cancelBtn.click();
    assertEqual(modal.hidden, true);
    assertEqual(document.getElementById('top-bar').inert, false);
    assertEqual(document.activeElement, addBtn);
  });

  await check('PointerEvents interaction on document and canvas', () => {
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 250, clientY: 250, isPrimary: true }));
    document.getElementById('koi-canvas').dispatchEvent(new MouseEvent('click', { clientX: 300, clientY: 300 }));
    document.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch' }));
  });

  await check('Cross-tab storage sync updates UI prefs live', () => {
    const next = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
    next.biome = 'pond';
    next.timeMode = 'sunset';
    next.fishCount = 21;
    next.species = { koi: true, turtle: false, whaleShark: false, hammerhead: false };
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new StorageEvent('storage', { key: PREFS_STORAGE_KEY }));

    assertEqual(document.documentElement.getAttribute('data-biome'), 'pond');
    assertEqual(document.documentElement.getAttribute('data-solar'), 'sunset');
    assertEqual(document.getElementById('fish-count').value, '21');
    assertEqual(document.getElementById('fish-count-value').textContent, '21');
  });

  await check('Reef & Winter biomes, new species (mantaRay, giantCarp), and snow chip', () => {
    document.querySelector('.biome-btn[data-biome="reef"]').click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'reef');
    assertEqual(document.title, t('pageTitleReef'));

    document.querySelector('.biome-btn[data-biome="winter"]').click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'winter');
    assertEqual(document.title, t('pageTitleWinter'));
    assertEqual(document.querySelector('.env-chip[data-env="snow"]').getAttribute('aria-pressed'), 'true');

    document.querySelector('.species-card[data-species="mantaRay"]').click();
    document.querySelector('.species-card[data-species="giantCarp"]').click();
    assert(Number(document.getElementById('fish-count-value').textContent) > 0);
  });

  await check('Settings modal: username greeting, 12h clock, daily focus, eco mode, and custom bangs', () => {
    const settingsBtn = document.getElementById('settings-btn');
    const settingsModal = document.getElementById('settings-modal');
    settingsBtn.focus();
    settingsBtn.click();
    assertEqual(settingsModal.hidden, false);
    assertEqual(document.getElementById('top-bar').inert, true);

    const closeBtn = document.getElementById('settings-close-btn');
    const importBtn = document.getElementById('backup-import-btn');
    importBtn.focus();
    settingsModal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assertEqual(document.activeElement, closeBtn, 'Tab from last control in settings modal must wrap to closeBtn');

    const userInput = document.getElementById('settings-username');
    userInput.value = 'Kai';
    userInput.dispatchEvent(new Event('input'));
    assert(document.getElementById('greeting').textContent.includes('Kai'), 'Greeting must display custom user name');

    document.querySelector('.clock-format-btn[data-clock-format="12h"]').click();
    const clk = document.getElementById('clock').textContent;
    assert(clk.includes('AM') || clk.includes('PM'), `Expected 12h AM/PM clock, got ${clk}`);

    const focusCheckbox = document.getElementById('settings-show-focus');
    focusCheckbox.checked = false;
    focusCheckbox.dispatchEvent(new Event('change'));
    assertEqual(document.getElementById('daily-focus-wrap').hidden, true);
    focusCheckbox.checked = true;
    focusCheckbox.dispatchEvent(new Event('change'));
    assertEqual(document.getElementById('daily-focus-wrap').hidden, false);

    document.querySelector('.eco-mode-btn[data-eco-mode="on"]').click();
    assertEqual(document.querySelector('.eco-mode-btn[data-eco-mode="on"]').getAttribute('aria-pressed'), 'true');

    document.querySelector('.glyph-style-btn[data-glyph-style="blocks"]').click();
    assertEqual(document.querySelector('.glyph-style-btn[data-glyph-style="blocks"]').getAttribute('aria-pressed'), 'true');
    assertEqual(JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY)).glyphStyle, 'blocks');
    document.querySelector('.glyph-style-btn[data-glyph-style="minimal"]').click();
    assertEqual(document.querySelector('.glyph-style-btn[data-glyph-style="minimal"]').getAttribute('aria-pressed'), 'true');
    document.querySelector('.glyph-style-btn[data-glyph-style="classic"]').click();
    assertEqual(document.querySelector('.glyph-style-btn[data-glyph-style="classic"]').getAttribute('aria-pressed'), 'true');

    document.getElementById('bang-prefix-input').value = '!npm';
    document.getElementById('bang-name-input').value = 'npm';
    document.getElementById('bang-url-input').value = 'https://www.npmjs.com/search?q={q}';
    document.getElementById('bang-add-form').dispatchEvent(new Event('submit', { cancelable: true }));
    assert(document.getElementById('custom-bang-list').textContent.includes('!npm'));

    closeBtn.click();
    assertEqual(settingsModal.hidden, true);
    assertEqual(document.getElementById('top-bar').inert, false);
    assertEqual(document.activeElement, settingsBtn);
  });

  await check('Search bang & site autocomplete + global keyboard shortcuts (/, F, R, P)', () => {
    const searchInput = document.getElementById('search-input');
    const suggestions = document.getElementById('bang-suggestions');
    searchInput.value = '!np';
    searchInput.dispatchEvent(new Event('input'));
    assertEqual(suggestions.hidden, false);
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    assertEqual(document.getElementById('bang-badge').textContent, 'npm');
    document.getElementById('bang-badge').click();

    // Site autocomplete on typo & partial input
    searchInput.focus();
    searchInput.value = 'yutub';
    searchInput.dispatchEvent(new Event('input'));
    assertEqual(suggestions.hidden, false, 'Site autocomplete must open on misspelled site name');
    assertEqual(searchInput.getAttribute('aria-expanded'), 'true');
    assert(suggestions.textContent.includes('YouTube'), 'YouTube must appear for typo yutub');
    assert(
      document.documentElement.scrollWidth <= window.innerWidth + 1,
      `Horizontal overflow with site autocomplete open: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}`
    );

    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    assertEqual(searchInput.getAttribute('aria-activedescendant'), 'site-opt-0');
    assert(suggestions.querySelector('#site-opt-0.is-selected'), 'First site item must highlight on ArrowDown');

    const origWindowOpen = window.open;
    const openedInTab = [];
    try {
      window.open = (url, target, features) => {
        openedInTab.push({ url, target, features });
        return {};
      };
      searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assertEqual(openedInTab[0]?.url, 'https://www.youtube.com/', 'Enter on selected site must open it in a new tab');
      assertEqual(openedInTab[0]?.target, '_blank');
      assertEqual(suggestions.hidden, true);
    } finally {
      window.open = origWindowOpen;
    }

    searchInput.value = 'yutub';
    searchInput.dispatchEvent(new Event('input'));
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assertEqual(searchInput.value, 'www.youtube.com', 'Tab must complete selected site URL into input');
    assertEqual(suggestions.hidden, true);

    searchInput.value = 'githb';
    searchInput.dispatchEvent(new Event('input'));
    assertEqual(suggestions.hidden, false);
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assertEqual(suggestions.hidden, true, 'Escape must close site suggestions');
    assertEqual(document.documentElement.getAttribute('data-zen'), null, 'Escape on suggestions must not toggle Zen');
    searchInput.value = '';

    searchInput.blur();
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    assertEqual(document.activeElement, searchInput, 'Shortcut / should focus search input');

    searchInput.blur();
    const rainBefore = document.getElementById('rain-btn').getAttribute('aria-pressed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    assert(document.getElementById('rain-btn').getAttribute('aria-pressed') !== rainBefore, 'Shortcut R should toggle rain');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    assertEqual(document.getElementById('pomo-play-btn').classList.contains('is-running'), true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    assertEqual(document.getElementById('pomo-play-btn').classList.contains('is-running'), false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
  });

  await check('River stone reorder controls & responsive overflow check', () => {
    const firstTitleBefore = document.querySelector('#river-stones-list .stone-title').textContent;
    const editBtn = document.getElementById('stone-edit-btn');
    editBtn.click();
    document.querySelector('#river-stones-list .stone-mini-right').click();
    const secondTitleAfter = document.querySelectorAll('#river-stones-list .stone-title')[1].textContent;
    assertEqual(secondTitleAfter, firstTitleBefore, 'Clicking move-right must swap stone into second position');
    editBtn.click();

    assert(
      document.documentElement.scrollWidth <= window.innerWidth + 1,
      `Horizontal overflow detected: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}`
    );

    if (window.innerWidth >= 1000) {
      const stoneTops = Array.from(document.querySelectorAll('#river-stones-list .river-stone')).map((el) =>
        Math.round(el.getBoundingClientRect().top)
      );
      const rowDelta = Math.max(...stoneTops) - Math.min(...stoneTops);
      assert(rowDelta <= 2, `Expected all 6 river stones on a single row at ${window.innerWidth}px, rowDelta=${rowDelta}`);
    }

    // Adding a River Stone dynamically updates search bar autocomplete
    document.getElementById('stone-add-btn').click();
    document.getElementById('stone-title-input').value = 'MiIntranet';
    document.getElementById('stone-url-input').value = 'miintranet.org';
    document.getElementById('stone-modal-form').dispatchEvent(new Event('submit', { cancelable: true }));

    const searchInput = document.getElementById('search-input');
    const suggestions = document.getElementById('bang-suggestions');
    searchInput.value = 'miintr';
    searchInput.dispatchEvent(new Event('input'));
    assertEqual(suggestions.hidden, false);
    assert(suggestions.textContent.includes('MiIntranet'), 'New River Stone must appear in autocomplete');
    assert(suggestions.textContent.includes(t('siteSourceStone')), 'River Stone suggestion should display shortcut badge');
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));

    editBtn.click();
    const delButtons = document.querySelectorAll('#river-stones-list .stone-mini-del');
    delButtons[delButtons.length - 1].click();
    editBtn.click();
  });

  await check('Background selector switches Space (palettes/orbit/meteor) & Aurora biomes + B shortcut', () => {
    const prevAquaticBiome = document.documentElement.getAttribute('data-biome') || 'pond';
    const biomeBtn = document.getElementById('biome-btn');
    const biomePopover = document.getElementById('biome-popover');
    const spaceOptions = document.getElementById('space-options-section');
    const controlFish = document.querySelector('.control-fish');
    const solarSelector = document.querySelector('.solar-selector');
    const controlToggles = document.querySelector('.control-toggles');
    const rainBtn = document.getElementById('rain-btn');
    const pomoTestBtn = document.getElementById('pomo-test-btn');
    const pomoStatus = document.getElementById('pomo-status');

    biomeBtn.click();
    assertEqual(biomePopover.hidden, false);
    assertEqual(biomeBtn.getAttribute('aria-expanded'), 'true');
    assertEqual(biomePopover.inert, false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assertEqual(biomePopover.hidden, true);
    assertEqual(biomeBtn.getAttribute('aria-expanded'), 'false');
    assertEqual(document.activeElement, biomeBtn);

    // 1. Switch to Space & test Space options (palettes + orbit speed + meteor shower reward)
    biomeBtn.click();
    document.querySelector('#biome-popover .biome-btn[data-biome="space"]').click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'space');
    assertEqual(document.title, t('pageTitleSpace'));
    assertEqual(document.getElementById('biome-btn-label').textContent, t('biomeSpace'));
    assertEqual(document.getElementById('feed-btn-label').textContent, t('spacePulseBtn'));
    assertEqual(document.getElementById('pond-hint-prefix').textContent, t('spaceHintPrefix'));
    assertEqual(controlFish.inert, true);
    assertEqual(solarSelector.inert, true);
    assertEqual(controlToggles.inert, true);
    assertEqual(biomePopover.hidden, true);
    assertEqual(pomoTestBtn.textContent.trim(), '☄️');
    pomoTestBtn.click();
    assertEqual(pomoStatus.textContent, t('pomoStatusMeteor'));

    biomeBtn.click();
    assertEqual(spaceOptions.hidden, false, 'Space options section must appear inside popover when Space is active');
    document.querySelector('.space-palette-btn[data-space-palette="quasar"]').click();
    assertEqual(document.documentElement.getAttribute('data-space-palette'), 'quasar');
    assertEqual(biomePopover.hidden, false, 'Clicking palette chip should keep popover open for preview');
    document.querySelector('.space-speed-btn[data-space-speed="0"]').click();
    assertEqual(
      document.querySelector('.space-speed-btn[data-space-speed="0"]').getAttribute('aria-pressed'),
      'true'
    );

    const rainBeforeSpaceR = rainBtn.getAttribute('aria-pressed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    assertEqual(rainBtn.getAttribute('aria-pressed'), rainBeforeSpaceR, 'Shortcut R must be ignored in Space mode');

    // 2. Switch to Aurora & test UI adaptation + aurora Pomodoro reward
    document.querySelector('#biome-popover .biome-btn[data-biome="aurora"]').click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'aurora');
    assertEqual(document.title, t('pageTitleAurora'));
    assertEqual(document.getElementById('biome-btn-label').textContent, t('biomeAurora'));
    assertEqual(document.getElementById('feed-btn-label').textContent, t('auroraPulseBtn'));
    assertEqual(document.getElementById('pond-hint-prefix').textContent, t('auroraHintPrefix'));
    assertEqual(spaceOptions.hidden, true);
    assertEqual(controlFish.inert, true);
    assertEqual(solarSelector.inert, true);
    assertEqual(controlToggles.inert, true);
    assertEqual(pomoTestBtn.textContent.trim(), '✨');
    pomoTestBtn.click();
    assertEqual(pomoStatus.textContent, t('pomoStatusAurora'));

    const rainBeforeAuroraR = rainBtn.getAttribute('aria-pressed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    assertEqual(rainBtn.getAttribute('aria-pressed'), rainBeforeAuroraR, 'Shortcut R must be ignored in Aurora mode');

    // 3. Shortcut B toggles quickly between cosmic/sky scene and last aquatic scene
    document.getElementById('search-input').blur();
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    assertEqual(
      document.documentElement.getAttribute('data-biome'),
      prevAquaticBiome,
      'Shortcut B should toggle back to last aquatic biome'
    );
    assertEqual(controlFish.inert, false);
    assertEqual(solarSelector.inert, false);
    assertEqual(controlToggles.inert, false);
    assertEqual(document.getElementById('feed-btn-label').textContent, t('feedBtn'));
    assertEqual(pomoTestBtn.textContent.trim(), '🌸');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-biome'), 'aurora', 'Shortcut B should return to last cosmic biome');

    biomeBtn.click();
    document.querySelector('#biome-popover .biome-btn[data-biome="pond"]').click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'pond');

    // Verify B preserves customized env chips across non-aquatic toggle, and / closes open popover
    const kelpChip = document.querySelector('.env-chip[data-env="kelp"]');
    kelpChip.click();
    assertEqual(kelpChip.getAttribute('aria-pressed'), 'true');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-biome'), 'aurora');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-biome'), 'pond');
    assertEqual(kelpChip.getAttribute('aria-pressed'), 'true', 'Shortcut B must preserve customized aquatic env layers');

    // 4. Switch to Great Wave (Japanese culture) & verify UI adaptation, tempest reward, and B toggle
    biomeBtn.click();
    document.querySelector('#biome-popover .biome-btn[data-biome="wave"]').click();
    assertEqual(document.documentElement.getAttribute('data-biome'), 'wave');
    assertEqual(document.title, t('pageTitleWave'));
    assertEqual(document.getElementById('biome-btn-label').textContent, t('biomeWave'));
    assertEqual(document.getElementById('feed-btn-label').textContent, t('waveSwellBtn'));
    assertEqual(document.getElementById('pond-hint-prefix').textContent, t('waveHintPrefix'));
    assertEqual(controlFish.inert, true);
    assertEqual(solarSelector.inert, true);
    assertEqual(controlToggles.inert, true);
    assertEqual(pomoTestBtn.textContent.trim(), '🌊');
    pomoTestBtn.click();
    assertEqual(pomoStatus.textContent, t('pomoStatusWave'));

    const rainBeforeWaveR = rainBtn.getAttribute('aria-pressed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    assertEqual(rainBtn.getAttribute('aria-pressed'), rainBeforeWaveR, 'Shortcut R must be ignored in Great Wave mode');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-biome'), 'pond', 'Shortcut B must return from Great Wave to Pond');
    assertEqual(kelpChip.getAttribute('aria-pressed'), 'true', 'Shortcut B must preserve customized aquatic env layers after Great Wave');

    biomeBtn.click();
    assertEqual(biomePopover.hidden, false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    assertEqual(biomePopover.hidden, true, 'Shortcut / should close open popover');
    assertEqual(document.activeElement, document.getElementById('search-input'));
    document.getElementById('search-input').blur();

    assert(
      document.documentElement.scrollWidth <= window.innerWidth + 1,
      `Horizontal overflow detected after biome switch: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}`
    );
  });

  await check('Top bar spatial stability, Space quick controls sync, and popover focus/anchoring', () => {
    const biomeBtn = document.getElementById('biome-btn');
    const biomePopover = document.getElementById('biome-popover');
    const settingsBtn = document.getElementById('settings-btn');
    const stonesBtn = document.getElementById('stones-toggle-btn');
    const controlSpace = document.querySelector('.control-space');

    // Establish baseline anchor positions in Pond
    document.querySelector('#biome-popover .biome-btn[data-biome="pond"]').click();
    const baseBiomeLeft = Math.round(biomeBtn.getBoundingClientRect().left);
    const baseSettingsRight = Math.round(settingsBtn.getBoundingClientRect().right);
    const baseStonesLeft = Math.round(stonesBtn.getBoundingClientRect().left);
    assertEqual(controlSpace.inert, true, 'Space quick controls must be inert in Pond');

    for (const biome of ['ocean', 'reef', 'winter', 'space', 'galaxy', 'aurora', 'wave', 'bamboo', 'matrix', 'pond']) {
      document.querySelector(`#biome-popover .biome-btn[data-biome="${biome}"]`).click();
      const biomeLeft = Math.round(biomeBtn.getBoundingClientRect().left);
      const settingsRight = Math.round(settingsBtn.getBoundingClientRect().right);
      const stonesLeft = Math.round(stonesBtn.getBoundingClientRect().left);
      assert(
        Math.abs(biomeLeft - baseBiomeLeft) <= 1,
        `#biome-btn jumped horizontally in ${biome}: left=${biomeLeft} vs base=${baseBiomeLeft}`
      );
      if (window.innerWidth >= 960) {
        assert(
          Math.abs(settingsRight - baseSettingsRight) <= 1,
          `#settings-btn shifted in ${biome}: right=${settingsRight} vs base=${baseSettingsRight}`
        );
        assert(
          Math.abs(stonesLeft - baseStonesLeft) <= 1,
          `#stones-toggle-btn shifted in ${biome}: left=${stonesLeft} vs base=${baseStonesLeft}`
        );
      }
      assertEqual(controlSpace.inert, biome !== 'space', `controlSpace.inert mismatch for ${biome}`);
    }

    // Space quick-bar syncs bidirectionally with popover chips
    document.querySelector('#biome-popover .biome-btn[data-biome="space"]').click();
    document.querySelector('.space-bar-palette-btn[data-space-bar-palette="violet"]').click();
    assertEqual(document.documentElement.getAttribute('data-space-palette'), 'violet');
    assertEqual(
      document.querySelector('.space-palette-btn[data-space-palette="violet"]').getAttribute('aria-pressed'),
      'true',
      'Popover palette chip must sync with top bar selection'
    );
    document.querySelector('.space-bar-speed-btn[data-space-bar-speed="2"]').click();
    assertEqual(
      document.querySelector('.space-speed-btn[data-space-speed="2"]').getAttribute('aria-pressed'),
      'true',
      'Popover orbit speed chip must sync with top bar selection'
    );

    // Mouse click opens popover without ghost-focusing Estanque; keyboard focuses active scene
    biomeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    assertEqual(biomePopover.hidden, false);
    assertEqual(document.activeElement, biomePopover, 'Pointer click must focus popover container, not Estanque');
    const popRect = biomePopover.getBoundingClientRect();
    assert(popRect.left >= 11, `Popover left out of viewport bounds: ${popRect.left}`);
    assert(popRect.right <= window.innerWidth - 11, `Popover right out of viewport bounds: ${popRect.right}`);
    biomeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    assertEqual(biomePopover.hidden, true);

    biomeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    assertEqual(
      document.activeElement,
      document.querySelector('#biome-popover .biome-btn[data-biome="space"]'),
      'Keyboard open must focus the currently active biome button'
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assertEqual(biomePopover.hidden, true);
    assertEqual(document.activeElement, biomeBtn);

    // Restore pond
    document.querySelector('#biome-popover .biome-btn[data-biome="pond"]').click();
  });

  await check('New scenes (Bamboo, Galaxy 3D, Matrix Neon Tokyo) UI adaptation, Pomodoro rewards & B toggle', () => {
    const biomeBtn = document.getElementById('biome-btn');
    const pomoTestBtn = document.getElementById('pomo-test-btn');
    const pomoStatus = document.getElementById('pomo-status');
    const rainBtn = document.getElementById('rain-btn');

    const cases = [
      {
        biome: 'bamboo',
        titleKey: 'pageTitleBamboo',
        labelKey: 'biomeBamboo',
        actionKey: 'bambooGustBtn',
        hintKey: 'bambooHintPrefix',
        pomoIcon: '🎋',
        pomoStatusKey: 'pomoStatusBamboo'
      },
      {
        biome: 'galaxy',
        titleKey: 'pageTitleGalaxy',
        labelKey: 'biomeGalaxy',
        actionKey: 'galaxyPulseBtn',
        hintKey: 'galaxyHintPrefix',
        pomoIcon: '🌌',
        pomoStatusKey: 'pomoStatusGalaxy'
      },
      {
        biome: 'matrix',
        titleKey: 'pageTitleMatrix',
        labelKey: 'biomeMatrix',
        actionKey: 'matrixSurgeBtn',
        hintKey: 'matrixHintPrefix',
        pomoIcon: '⚡',
        pomoStatusKey: 'pomoStatusMatrix'
      }
    ];

    for (const c of cases) {
      biomeBtn.click();
      document.querySelector(`#biome-popover .biome-btn[data-biome="${c.biome}"]`).click();
      assertEqual(document.documentElement.getAttribute('data-biome'), c.biome);
      assertEqual(document.title, t(c.titleKey));
      assertEqual(document.getElementById('biome-btn-label').textContent, t(c.labelKey));
      assertEqual(document.getElementById('feed-btn-label').textContent, t(c.actionKey));
      assertEqual(document.getElementById('pond-hint-prefix').textContent, t(c.hintKey));
      assertEqual(pomoTestBtn.textContent.trim(), c.pomoIcon);
      pomoTestBtn.click();
      assertEqual(pomoStatus.textContent, t(c.pomoStatusKey));

      const rainBefore = rainBtn.getAttribute('aria-pressed');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
      assertEqual(rainBtn.getAttribute('aria-pressed'), rainBefore, `Shortcut R must be ignored in ${c.biome}`);
    }

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    assertEqual(document.documentElement.getAttribute('data-biome'), 'pond', 'Shortcut B must return from Matrix to Pond');
  });

  let passed = 0;
  let failed = 0;
  for (const r of results) {
    const li = document.createElement('li');
    if (r.ok) {
      passed++;
      li.className = 'pass';
      li.textContent = `PASS: ${r.name}`;
    } else {
      failed++;
      li.className = 'fail';
      li.textContent = `FAIL: ${r.name} -> ${r.err}`;
    }
    logEl.appendChild(li);
  }
  for (const ge of globalErrors) {
    failed++;
    const li = document.createElement('li');
    li.className = 'fail';
    li.textContent = `EXCEPTION: ${ge}`;
    logEl.appendChild(li);
  }

  reportEl.dataset.status = 'done';
  reportEl.dataset.pass = String(passed);
  reportEl.dataset.fail = String(failed);
  summaryEl.textContent = `PASS=${passed}\nFAIL=${failed}`;
  document.title = `UI:${failed === 0 ? 'PASS' : 'FAIL'}:${passed}/${passed + failed}`;
  } finally {
    destroyApp();
  }
}

main().catch((err) => {
  reportEl.dataset.status = 'done';
  reportEl.dataset.fail = '1';
  summaryEl.textContent = `FATAL: ${err?.stack || err}`;
});
