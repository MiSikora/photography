import { createEye } from "./eye.js";
import { backdrop, loadMini, setGalleryHidden } from "./backdrop.js";
import { localize } from "./language.js";
import { setupSwipe } from "./navigation.js";

const readingKey = "photography.beforeYouSee.reading";

const readingSize = 5;

function fillReading(ids, reading, seen, previous) {
  const size = Math.min(readingSize, ids.length);
  if (reading.length >= size) return;
  const pool = ids.filter((id) => !reading.includes(id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Finish the current cycle first. Within each cycle, prefer a gap of one reading.
  function priority(id) {
    return (seen.has(id) ? 2 : 0) + (previous.includes(id) ? 1 : 0);
  }
  pool.sort((a, b) => priority(a) - priority(b));
  if (
    pool[0] === previous.at(-1) &&
    pool.length > 1 &&
    priority(pool[0]) === priority(pool[1])
  ) {
    [pool[0], pool[1]] = [pool[1], pool[0]];
  }
  for (const id of pool.slice(0, size - reading.length)) {
    if (seen.has(id)) seen.clear();
    seen.add(id);
    reading.push(id);
  }
}

export function setupReader(entries, motion) {
  const catalog = new Map(entries.map((tile) => [tile.dataset.photo, tile]));
  const ids = [...catalog.keys()];
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(readingKey));
  } catch {}
  function validIds(list) {
    return Array.isArray(list)
      ? [...new Set(list)].filter((id) => catalog.has(id))
      : [];
  }
  // Keep the group containing the current photo when resuming a longer reading.
  const resumed = validIds(saved?.selection);
  const position = Math.max(0, resumed.indexOf(saved?.current));
  const start = position - (position % readingSize);
  let selection = resumed.slice(start, start + readingSize);
  const seen = new Set(validIds(saved?.seen));
  fillReading(ids, selection, seen, []);

  const entry = document.querySelector(".verse-entry");
  const reader = document.querySelector(".reader");
  const turn = reader.querySelector(".turn");
  const reading = reader.querySelector("#reading");
  const epilogue = reader.querySelector(".epilogue");
  const [more, exit] = epilogue.querySelectorAll("button");
  const leave = reader.querySelector(".leave");
  const nav = reader.querySelector("nav");
  const [back, next] = nav.querySelectorAll("button");
  let index = position - start;
  let finished = saved?.finished && selection.includes(saved.current);
  function save() {
    try {
      localStorage.setItem(
        readingKey,
        JSON.stringify({
          selection,
          seen: [...seen],
          current: selection[index],
          finished,
        }),
      );
    } catch {}
  }
  let page;
  let closing = false;
  createEye(entry, motion, { blink: true });

  const hint = document.createElement("strong");
  hint.lang = document.documentElement.lang;
  hint.textContent = localize("posy_hint");
  const storageKey = "photography.beforeYouSee.revealed";
  let discovered = false;
  let hintTimer;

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
      localize(revealed ? "posy_read_again" : "posy_reveal"),
    );
    reading.lang = revealed ? document.documentElement.lang : "pl";
    reading.textContent = revealed
      ? page.querySelector("img").alt
      : catalog.get(selection[index]).dataset.verse;
  }

  let upcoming;

  function createPage(tile) {
    const page = document.createElement("span");
    page.className = "page";
    page.setAttribute("aria-hidden", "true");
    page.innerHTML =
      '<span class="print"></span><span class="leaf" lang="pl"><span class="words"><span></span></span></span>';
    const words = page.querySelector(".words");
    words.firstElementChild.textContent = tile.dataset.verse;
    turn.append(page);
    const mini = upcoming?.tile === tile ? upcoming.image : loadMini(tile);
    const background = backdrop(tile, mini, turn.previousElementSibling);
    reader.insertBefore(background, turn);
    return { page, background };
  }

  async function load(position, preview) {
    cancelSwipe();
    const tile = catalog.get(selection[position]);
    if (!tile || closing) return;
    epilogue.classList.remove("swiped");
    epilogue.inert = true;
    turn.inert = false;
    index = position;
    finished = false;
    save();
    const previous = page;
    const old = reader.querySelectorAll(".backdrop");
    const { page: target, background } = preview ?? createPage(tile);
    page = target;
    page.inert = false;
    const words = page.querySelector(".words");
    hideHint();
    if (!discovered) hintTimer = setTimeout(() => words.append(hint), 3000);
    if (previous) {
      if (!preview && motion.matches) {
        const fade = previous.animate(
          [
            { opacity: getComputedStyle(previous).opacity },
            { opacity: 0, filter: "blur(7px)" },
          ],
          {
            duration: 110,
            fill: "forwards",
          },
        );
        fade.onfinish = () => previous.remove();
      } else previous.remove();
    }
    showSide(false);
    nav.hidden = !discovered;
    back.disabled = index === 0;
    next.setAttribute(
      "aria-label",
      localize(
        index === selection.length - 1 ? "posy_finish" : "posy_next_poem",
      ),
    );
    turn.focus({ preventScroll: true });

    const thumbnail = tile.querySelector("img");
    const image = new Image();
    image.src = thumbnail.src;
    const clear = () => {
      for (const node of old) if (node !== background) node.remove();
    };
    if (!preview && motion.matches)
      background.animate([{ opacity: 0 }, { opacity: 1 }], 320).onfinish =
        clear;
    else clear();
    const following = catalog.get(selection[position + 1]);
    upcoming = following && { tile: following, image: loadMini(following) };
    image.alt = thumbnail.alt;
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
      turn.setAttribute("aria-label", localize("posy_retry"));
      turn.onclick = () => load(index);
      const error = document.createElement("span");
      error.lang = document.documentElement.lang;
      error.textContent = localize("posy_unavailable");
      target.querySelector(".leaf").append(error);
      reading.append(error.cloneNode(true));
      return;
    }
    if (target !== page) return;
    target.querySelector(".print").append(image);
    turn.removeAttribute("aria-busy");
    if (waiting && !closing) showSide(true);
  }

  async function open() {
    if (reader.open) return;
    // Another tab may have revealed a photo since this gallery loaded.
    try {
      discovered ||= localStorage.getItem(storageKey) === "1";
    } catch {}
    leave.classList.remove("hovering");
    reader.showModal();
    if (finished && discovered) showEpilogue();
    else load(index);
    if (motion.matches)
      await reader.animate([{ opacity: 0 }, { opacity: 1 }], 620).finished;
    if (reader.open && !closing) setGalleryHidden(true);
  }

  function clearPage() {
    upcoming = null;
    page = null;
    turn.onclick = null;
    turn.replaceChildren();
    reader.querySelectorAll(".backdrop").forEach((node) => node.remove());
  }

  async function close() {
    if (!reader.open || closing) return;
    cancelSwipe();
    closing = true;
    hideHint();
    setGalleryHidden(false);
    if (motion.matches) {
      await reader.animate(
        [{ opacity: getComputedStyle(reader).opacity }, { opacity: 0 }],
        { duration: 480, easing: "ease-in-out" },
      ).finished;
    }
    reader.close();
    epilogue.classList.remove("swiped");
    clearPage();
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
  leave.onpointermove = (event) => {
    if (event.pointerType === "mouse") leave.classList.add("hovering");
  };
  leave.onpointerleave = () => leave.classList.remove("hovering");
  leave.onclick = () => {
    if (!closing && history.state?.reader) history.back();
  };
  reader.oncancel = (event) => event.preventDefault();
  function canMove() {
    return discovered && !closing && epilogue.inert;
  }

  function move(step, preview) {
    if (!canMove()) return;
    if (index + step !== selection.length) return load(index + step, preview);
    cancelSwipe();
    showEpilogue();
  }

  function showEpilogue() {
    finished = true;
    save();
    hideHint();
    turn.inert = true;
    epilogue.inert = false;
    more.focus({ preventScroll: true });
  }

  exit.onclick = () => leave.click();
  more.onclick = () => {
    if (closing || epilogue.inert) return;
    const previous = selection;
    selection = [];
    fillReading(ids, selection, seen, previous);
    clearPage();
    load(0);
  };
  back.onclick = () => move(-1);
  next.onclick = () => move(1);
  const cancelSwipe = setupSwipe(reader, motion, (step) => {
    if (!canMove() || index + step < 0) return;
    const current = [page, ...reader.querySelectorAll(".backdrop")];
    const tile = catalog.get(selection[index + step]);
    const preview = tile && createPage(tile);
    const incoming = preview?.page ?? epilogue;
    incoming.inert = true;
    incoming.classList.add("swiped");
    return {
      current,
      incoming: preview ? [incoming, preview.background] : [epilogue],
      commit: () => move(step, preview),
      discard: () => {
        if (incoming === epilogue) incoming.classList.remove("swiped");
        else {
          incoming.remove();
          preview.background.remove();
        }
      },
    };
  });
  if (history.state?.reader) open();
  reader.onkeydown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (discovered && !event.repeat) leave.click();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
  };
}
