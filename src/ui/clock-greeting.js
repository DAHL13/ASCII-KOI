import { getShortLang, getUiLocale } from '../core/i18n.js';
import { loadDailyFocus, saveDailyFocus } from '../core/storage.js';
import { getCreativeGreeting } from './greetings.js';

export function createClockController(options) {
  const {
    clockEl,
    dateLabelEl,
    greetingEl,
    dailyFocusWrap,
    dailyFocusInput,
    onSolarAutoTick
  } = options;

  let clockFormat = '24h';
  let userName = '';
  let showDailyFocus = true;
  let lastClockKey = '';
  let lastDateKey = '';
  let lastGreetingText = '';
  let cachedLocale = '';
  let cachedDateFormatter = null;
  let timerId = null;
  let saveDebounceId = null;

  function formatDateLabel(now, locale) {
    try {
      if (locale !== cachedLocale || !cachedDateFormatter) {
        cachedLocale = locale;
        cachedDateFormatter = new Intl.DateTimeFormat(locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long'
        });
      }
      return cachedDateFormatter.format(now);
    } catch (_) {
      return '';
    }
  }

  function formatClockText(hours, mins) {
    if (clockFormat === '12h') {
      const suffix = hours >= 12 ? 'PM' : 'AM';
      const h12 = hours % 12 || 12;
      return `${h12}:${mins} ${suffix}`;
    }
    return `${String(hours).padStart(2, '0')}:${mins}`;
  }

  function update(force = false) {
    const now = new Date();
    const hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const hoursStr = String(hours).padStart(2, '0');
    const locale = getUiLocale();
    const lang = getShortLang();
    const key = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${hoursStr}-${minutes}-${clockFormat}-${userName}-${locale}`;
    if (!force && key === lastClockKey) return;
    lastClockKey = key;

    clockEl.textContent = formatClockText(hours, minutes);
    clockEl.setAttribute('datetime', `${hoursStr}:${minutes}`);

    const nextGreeting = getCreativeGreeting({
      date: now,
      hour: hours,
      userName,
      lang
    });
    if (nextGreeting !== lastGreetingText) {
      lastGreetingText = nextGreeting;
      greetingEl.textContent = nextGreeting;
    }

    const dateKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${locale}`;
    if (force || dateKey !== lastDateKey) {
      lastDateKey = dateKey;
      dateLabelEl.textContent = formatDateLabel(now, locale);
    }

    if (onSolarAutoTick) {
      onSolarAutoTick();
    }
  }

  function scheduleNextMinuteTick() {
    stopTimer();
    if (document.hidden) return;
    const now = new Date();
    const delayMs = Math.max(250, (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 100);
    timerId = setTimeout(() => {
      timerId = null;
      update(false);
      scheduleNextMinuteTick();
    }, delayMs);
  }

  function stopTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopTimer();
    } else {
      update(false);
      scheduleNextMinuteTick();
    }
  }

  function syncDailyFocusVisibility() {
    if (dailyFocusWrap) {
      dailyFocusWrap.hidden = !showDailyFocus;
    }
  }

  function setDailyFocus(value) {
    if (!dailyFocusInput || document.activeElement === dailyFocusInput) return;
    const clean = typeof value === 'string' ? value : '';
    if (dailyFocusInput.value !== clean) {
      dailyFocusInput.value = clean;
    }
  }

  function commitDailyFocus() {
    if (!dailyFocusInput) return;
    clearTimeout(saveDebounceId);
    saveDailyFocus(dailyFocusInput.value);
  }

  if (dailyFocusInput) {
    dailyFocusInput.value = loadDailyFocus();
    dailyFocusInput.addEventListener('input', () => {
      clearTimeout(saveDebounceId);
      saveDebounceId = setTimeout(() => {
        saveDailyFocus(dailyFocusInput.value);
      }, 250);
    });
    dailyFocusInput.addEventListener('change', commitDailyFocus);
    dailyFocusInput.addEventListener('blur', commitDailyFocus);
  }

  document.addEventListener('visibilitychange', onVisibilityChange);
  update(true);
  scheduleNextMinuteTick();

  return {
    applyPrefs(prefs) {
      clockFormat = prefs.clockFormat === '12h' ? '12h' : '24h';
      userName = typeof prefs.userName === 'string' ? prefs.userName.trim() : '';
      showDailyFocus = prefs.showDailyFocus !== undefined ? Boolean(prefs.showDailyFocus) : true;
      syncDailyFocusVisibility();
      update(false);
    },
    setDailyFocus,
    forceUpdate: () => update(true),
    destroy() {
      stopTimer();
      clearTimeout(saveDebounceId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}
