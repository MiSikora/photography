import { glow } from "./glow.js";

function animateEyeButton(entry, motion) {
  const frames = [
    '<path d="M3 9Q12 20 21 9M6 12l-2 3m6-1-1 4m5-4 1 4m3-6 2 3"/>',
    '<path d="M2.5 10Q12 20 21.5 10Q12 16 2.5 10ZM6 13l-1.5 2m6 0-.5 2m5-2 .5 2m2.5-4 1.5 2"/>',
    '<path d="M2 11Q12 22 22 11Q12 10 2 11ZM9.3 11a3 3 0 1 0 5.4 0M6 14l-1 1.5m13-1.5 1 1.5"/>',
    '<path d="M2 12Q12 4 22 12Q12 24 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    '<path d="M2 12Q12 -1 22 12Q12 25 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  ];
  entry.innerHTML =
    '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg>';
  let frame = 0,
    timer,
    hovering = false;
  const draw = (i) => {
    frame = i;
    entry.querySelector("svg").innerHTML = frames[i];
  };
  function scheduleBlink() {
    if (
      hovering ||
      !motion.matches ||
      document.hidden ||
      document.querySelector("dialog[open]")
    )
      return;
    timer = setTimeout(
      () => animateEye(true, true),
      8000 + Math.random() * 12000,
    );
  }
  function animateEye(open, idle = false) {
    clearTimeout(timer);
    const target = open ? frames.length - 1 : 0;
    if (!motion.matches) {
      draw(target);
      return;
    }
    if (frame !== target) {
      draw(frame + Math.sign(target - frame));
      timer = setTimeout(() => animateEye(open, idle), idle ? 110 : 80);
    } else if (idle && open) {
      timer = setTimeout(() => animateEye(false, true), 500);
    } else if (!open) {
      scheduleBlink();
    }
  }
  function resetEye() {
    hovering = false;
    clearTimeout(timer);
    draw(0);
    scheduleBlink();
  }
  entry.onpointermove = (event) => {
    if (
      hovering ||
      event.pointerType !== "mouse" ||
      document.querySelector("dialog[open]")
    )
      return;
    hovering = true;
    animateEye(true);
  };
  entry.onpointerleave = () => {
    if (!hovering) return;
    hovering = false;
    animateEye(false);
  };
  entry.onpointercancel = resetEye;
  window.addEventListener("blur", resetEye);
  const observer = new MutationObserver(resetEye);
  for (const dialog of document.querySelectorAll("dialog"))
    observer.observe(dialog, { attributeFilter: ["open"] });
  document.addEventListener("visibilitychange", resetEye);
  motion.addEventListener("change", resetEye);
  resetEye();
}

const orderKey = "photography.beforeYouSee.order";
const currentKey = "photography.beforeYouSee.current";

function readingOrder(tiles) {
  const remaining = new Map(tiles.map((tile) => [tile.dataset.photo, tile]));
  const order = [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(orderKey));
    if (Array.isArray(saved)) {
      for (const id of saved) {
        const tile = remaining.get(id);
        if (tile) {
          order.push(tile);
          remaining.delete(id);
        }
      }
    }
  } catch {}

  const added = [...remaining.values()];
  for (let i = added.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [added[i], added[j]] = [added[j], added[i]];
  }
  order.push(...added);
  try {
    sessionStorage.setItem(
      orderKey,
      JSON.stringify(order.map((tile) => tile.dataset.photo)),
    );
  } catch {}
  return order;
}

export function setupReader(entries, motion) {
  const tiles = readingOrder(entries);
  const entry = document.querySelector(".verse-entry");
  const reader = document.querySelector(".reader");
  const turn = reader.querySelector(".turn");
  const reading = reader.querySelector("#reading");
  const leave = reader.querySelector(".leave");
  const nav = reader.querySelector("nav");
  const [back, next] = nav.querySelectorAll("button");
  let index = 0;
  try {
    const current = sessionStorage.getItem(currentKey);
    index = Math.max(
      0,
      tiles.findIndex((tile) => tile.dataset.photo === current),
    );
  } catch {}
  let page;
  let closing = false;
  animateEyeButton(entry, motion);

  const hint = document.createElement("strong");
  hint.lang = /^pl(-|$)/i.test(navigator.language) ? "pl" : "en";
  hint.textContent = hint.lang === "pl" ? "dotknij mnie" : "touch me";
  const storageKey = "photography.beforeYouSee.revealed";
  let discovered = false;
  let hintTimer;
  try {
    discovered = localStorage.getItem(storageKey) === "1";
  } catch {}

  function hideHint() {
    clearTimeout(hintTimer);
    hint.remove();
  }

  function showSide(revealed) {
    if (revealed && !discovered) {
      hideHint();
      discovered = true;
      nav.hidden = false;
      if (motion.matches)
        nav.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 600,
          easing: "ease-out",
        });
      try {
        localStorage.setItem(storageKey, "1");
      } catch {}
    }
    page.classList.toggle("revealed", revealed);
    turn.setAttribute(
      "aria-label",
      revealed ? "Read again" : "Reveal photograph",
    );
    reading.lang = revealed ? "en" : "pl";
    reading.textContent = revealed
      ? page.querySelector("img").alt
      : tiles[index].dataset.verse;
  }

  async function load(position) {
    const tile = tiles[position];
    if (!tile || closing) return;
    index = position;
    try {
      sessionStorage.setItem(currentKey, tile.dataset.photo);
    } catch {}
    const previous = page;
    page = document.createElement("span");
    page.className = "page";
    page.setAttribute("aria-hidden", "true");
    page.innerHTML =
      '<span class="print"></span><span class="leaf" lang="pl"><span class="words"><span></span></span></span>';
    const words = page.querySelector(".words");
    words.firstElementChild.textContent = tile.dataset.verse;
    hideHint();
    if (!discovered) hintTimer = setTimeout(() => words.append(hint), 3000);
    turn.append(page);
    if (previous) {
      if (motion.matches) {
        const fade = previous.animate(
          [
            { opacity: getComputedStyle(previous).opacity },
            { opacity: 0, filter: "blur(7px)" },
          ],
          {
            duration: previous.classList.contains("revealed") ? 400 : 260,
            fill: "forwards",
          },
        );
        fade.onfinish = () => previous.remove();
      } else previous.remove();
    }
    showSide(false);
    nav.hidden = !discovered;
    nav.querySelector("span").textContent = `${index + 1} / ${tiles.length}`;
    back.disabled = index === 0;
    next.disabled = index === tiles.length - 1;
    turn.focus({ preventScroll: true });

    const thumbnail = tile.querySelector("img");
    const image = new Image();
    image.src = thumbnail.src;
    image.alt = thumbnail.alt;
    const target = page;
    turn.setAttribute("aria-busy", "true");
    let waiting = false;
    turn.onclick = () => {
      if (closing) return;
      turn.focus({ preventScroll: true });
      if (!image.isConnected) waiting = !waiting;
      else showSide(!target.classList.contains("revealed"));
    };
    try {
      await image.decode();
    } catch {
      if (target !== page) return;
      turn.removeAttribute("aria-busy");
      hideHint();
      nav.hidden = false;
      turn.onclick = null;
      const error = document.createElement("span");
      error.lang = "en";
      error.textContent = "Photo unavailable";
      target.querySelector(".leaf").append(error);
      reading.append(error.cloneNode(true));
      return;
    }
    if (target !== page) return;
    target.querySelector(".print").append(image);
    const old = reader.querySelectorAll(".glow");
    const background = glow(image);
    reader.insertBefore(background, turn);
    const clear = () => old.forEach((node) => node.remove());
    if (motion.matches)
      background.animate([{ opacity: 0 }, { opacity: 1 }], 620).onfinish =
        clear;
    else clear();
    turn.removeAttribute("aria-busy");
    if (waiting) showSide(true);
  }

  function open() {
    if (reader.open) return;
    leave.classList.remove("hovering");
    reader.showModal();
    if (motion.matches) reader.animate([{ opacity: 0 }, { opacity: 1 }], 620);
    load(index);
  }

  async function close() {
    if (!reader.open || closing) return;
    closing = true;
    hideHint();
    if (motion.matches) {
      await reader.animate(
        [{ opacity: getComputedStyle(reader).opacity }, { opacity: 0 }],
        { duration: 480, easing: "ease-in-out" },
      ).finished;
    }
    reader.close();
    page = null;
    turn.onclick = null;
    turn.replaceChildren();
    reader.querySelectorAll(".glow").forEach((node) => node.remove());
    closing = false;
    if (history.state?.reader) open();
  }

  entry.onclick = () => {
    history.pushState({ reader: true }, "", location.href);
    open();
  };
  window.addEventListener("popstate", () =>
    history.state?.reader ? open() : close(),
  );
  if (history.state?.reader) open();
  leave.onpointermove = (event) => {
    if (event.pointerType === "mouse") leave.classList.add("hovering");
  };
  leave.onpointerleave = () => leave.classList.remove("hovering");
  leave.onclick = () => {
    if (!closing && history.state?.reader) history.back();
  };
  reader.oncancel = (event) => event.preventDefault();
  back.onclick = () => load(index - 1);
  next.onclick = () => load(index + 1);
  reader.onkeydown = (event) => {
    if (event.key === "Escape") event.preventDefault();
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      load(index + (event.key === "ArrowLeft" ? -1 : 1));
    }
  };
}
