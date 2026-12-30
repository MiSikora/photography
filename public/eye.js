export function createEye(entry, motion, { blink = false } = {}) {
  const frames = [
    '<path d="M3 9Q12 20 21 9M6 12l-2 3m6-1-1 4m5-4 1 4m3-6 2 3"/>',
    '<path d="M2.5 10Q12 20 21.5 10Q12 16 2.5 10ZM6 13l-1.5 2m6 0-.5 2m5-2 .5 2m2.5-4 1.5 2"/>',
    '<path d="M2 11Q12 22 22 11Q12 10 2 11ZM9.3 11a3 3 0 1 0 5.4 0M6 14l-1 1.5m13-1.5 1 1.5"/>',
    '<path d="M2 12Q12 4 22 12Q12 24 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    '<path d="M2 12Q12 -1 22 12Q12 25 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  ];
  entry.innerHTML =
    '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg>';
  const svg = entry.querySelector("svg");
  let frame = 0;
  let timer;
  svg.innerHTML = frames[frame];

  function setOpen(open, step = 80) {
    clearTimeout(timer);
    const target = open ? frames.length - 1 : 0;
    if (frame === target) return;
    frame = motion.matches && step ? frame + Math.sign(target - frame) : target;
    svg.innerHTML = frames[frame];
    if (frame !== target) timer = setTimeout(() => setOpen(open, step), step);
  }

  let blinkTimer;
  function scheduleBlink() {
    clearTimeout(blinkTimer);
    if (
      !blink ||
      !motion.matches ||
      document.hidden ||
      document.querySelector("dialog[open]")
    )
      return;
    blinkTimer = setTimeout(
      () => {
        setOpen(false, 110);
        blinkTimer = setTimeout(() => {
          setOpen(true, 110);
          scheduleBlink();
        }, 940);
      },
      8000 + Math.random() * 12000,
    );
  }

  let hovering = false;
  function bindHover(target) {
    target.onpointermove = (event) => {
      if (hovering || event.pointerType !== "mouse" || entry.disabled) return;
      hovering = true;
      clearTimeout(blinkTimer);
      setOpen(false);
    };
    target.onpointerleave = target.onpointercancel = () => {
      hovering = false;
      if (!entry.disabled) setOpen(true);
      scheduleBlink();
    };
  }
  bindHover(entry);

  if (blink) {
    const reset = () => {
      hovering = false;
      setOpen(true, 0);
      scheduleBlink();
    };
    const observer = new MutationObserver(reset);
    for (const dialog of document.querySelectorAll("dialog"))
      observer.observe(dialog, { attributeFilter: ["open"] });
    document.addEventListener("visibilitychange", reset);
    window.addEventListener("blur", reset);
    motion.addEventListener("change", reset);
    reset();
  }

  function showEye(visible) {
    if (visible === !entry.disabled) return;
    hovering = false;
    entry.disabled = !visible;
    setOpen(visible, 100);
  }

  return { showEye, bindHover };
}
