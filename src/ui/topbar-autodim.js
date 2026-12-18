export const TOPBAR_AUTODIM_DELAY_MS = 5000;

export function createTopBarAutoDimController(options) {
  const {
    topBar,
    delayMs = TOPBAR_AUTODIM_DELAY_MS,
    shouldStayAwake = () => false,
    isZenMode = () => false
  } = options;

  let timerId = null;
  let isHovering = false;
  let isFocused = false;
  let destroyed = false;
  let lastMoveWakeTs = 0;

  function clearTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function setDimmed(dimmed) {
    topBar.classList.toggle('is-dimmed', Boolean(dimmed));
  }

  function canDimNow() {
    return !destroyed && !isHovering && !isFocused && !isZenMode() && !shouldStayAwake();
  }

  function scheduleDim() {
    clearTimer();
    if (!canDimNow()) return;
    timerId = setTimeout(() => {
      timerId = null;
      if (canDimNow()) {
        setDimmed(true);
      }
    }, delayMs);
  }

  function wake(reschedule = true) {
    if (destroyed) return;
    setDimmed(false);
    clearTimer();
    if (reschedule) {
      scheduleDim();
    }
  }

  function sync() {
    if (destroyed) return;
    if (isZenMode()) {
      clearTimer();
      setDimmed(false);
      return;
    }
    if (shouldStayAwake() || isHovering || isFocused) {
      clearTimer();
      setDimmed(false);
      return;
    }
    if (!topBar.classList.contains('is-dimmed') && timerId === null) {
      scheduleDim();
    }
  }

  function handlePointerMove(e) {
    if (destroyed || isZenMode()) return;
    if (e.clientY <= 68) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!topBar.classList.contains('is-dimmed') && timerId !== null && now - lastMoveWakeTs < 250) {
        return;
      }
      lastMoveWakeTs = now;
      wake(!isHovering);
    }
  }

  const onPointerEnter = () => {
    isHovering = true;
    wake(false);
  };

  const onPointerLeave = () => {
    isHovering = false;
    scheduleDim();
  };

  const onPointerDown = () => {
    wake(!isHovering);
  };

  const onFocusIn = () => {
    isFocused = true;
    wake(false);
  };

  const onFocusOut = (e) => {
    if (!topBar.contains(e.relatedTarget)) {
      isFocused = false;
      scheduleDim();
    }
  };

  const onInput = () => {
    wake(!isHovering && !isFocused);
  };

  topBar.addEventListener('pointerenter', onPointerEnter);
  topBar.addEventListener('pointerleave', onPointerLeave);
  topBar.addEventListener('pointerdown', onPointerDown);
  topBar.addEventListener('focusin', onFocusIn);
  topBar.addEventListener('focusout', onFocusOut);
  topBar.addEventListener('input', onInput);

  scheduleDim();

  return {
    wake,
    sync,
    handlePointerMove,
    isDimmed: () => topBar.classList.contains('is-dimmed'),
    destroy() {
      destroyed = true;
      clearTimer();
      setDimmed(false);
      topBar.removeEventListener('pointerenter', onPointerEnter);
      topBar.removeEventListener('pointerleave', onPointerLeave);
      topBar.removeEventListener('pointerdown', onPointerDown);
      topBar.removeEventListener('focusin', onFocusIn);
      topBar.removeEventListener('focusout', onFocusOut);
      topBar.removeEventListener('input', onInput);
    }
  };
}
