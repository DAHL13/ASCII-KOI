export function createZenController(options) {
  const { zenBtn, zenToast, searchInput, onStateChange } = options;

  let enabled = false;
  let toastTimer = null;
  let zenPeekTimer = null;
  let lastPeekTs = 0;
  let peekActive = false;
  const defaultToastNodes = zenToast ? Array.from(zenToast.childNodes).map((n) => n.cloneNode(true)) : [];

  function restoreDefaultToast() {
    if (!zenToast) return;
    zenToast.replaceChildren(...defaultToastNodes.map((n) => n.cloneNode(true)));
  }

  function showZenToast() {
    restoreDefaultToast();
    zenToast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      zenToast.classList.remove('is-visible');
    }, 2600);
  }

  function showToastMessage(message, durationMs = 2400) {
    if (!zenToast) return;
    zenToast.textContent = message;
    zenToast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      zenToast.classList.remove('is-visible');
      restoreDefaultToast();
    }, durationMs);
  }

  function apply(nextEnabled, notify = false) {
    enabled = Boolean(nextEnabled);
    if (enabled) {
      document.documentElement.setAttribute('data-zen', 'true');
    } else {
      document.documentElement.removeAttribute('data-zen');
    }
    document.body.classList.toggle('zen-mode', enabled);
    zenBtn.setAttribute('aria-pressed', String(enabled));

    if (enabled) {
      if (searchInput) searchInput.blur();
      if (notify) showZenToast();
    } else {
      zenToast.classList.remove('is-visible');
    }

    if (onStateChange) {
      onStateChange(enabled);
    }
  }

  function handlePointerMove(e) {
    if (!enabled) return;
    const nearTopRight = e.clientX > window.innerWidth - 360 && e.clientY < 110;
    if (nearTopRight) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (peekActive && now - lastPeekTs < 250) return;
      lastPeekTs = now;
      if (!peekActive) {
        peekActive = true;
        document.body.classList.add('zen-ui-peek');
      }
      clearTimeout(zenPeekTimer);
      zenPeekTimer = setTimeout(() => {
        peekActive = false;
        document.body.classList.remove('zen-ui-peek');
      }, 1600);
    }
  }

  return {
    apply,
    isEnabled: () => enabled,
    showToastMessage,
    handlePointerMove,
    destroy() {
      clearTimeout(toastTimer);
      clearTimeout(zenPeekTimer);
    }
  };
}
