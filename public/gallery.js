import { createEye } from "./eye.js";
import { glow, loadGlow, setGalleryGlow, setGalleryHidden } from "./glow.js";
import { localize, localizePage } from "./language.js";
import { layoutPhotos } from "./layout.js";
import { setupNavigation, isPlainClick, setupSwipe } from "./navigation.js";

// Direct photo visits start with the full image and load the shared grid once.
localizePage(document);
const entry = document.querySelector(".photo-entry");
if (entry) {
  const response = await fetch(entry.dataset.gallery);
  if (!response.ok) throw new Error(localize("gallery_load_error"));
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  localizePage(template.content);
  entry.replaceWith(template.content);
}

const gallery = document.querySelector(".gallery");
const allTiles = gallery ? [...gallery.children] : [];
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let layoutWidth = 0;

const showPhoto = setupViewer();
const selectPhoto = setupNavigation(allTiles, showTheme, showPhoto);

if (gallery) {
  for (const tile of allTiles) preparePhoto(tile.querySelector("img"));
  window.addEventListener("resize", layoutGallery);
  if (matchMedia("(pointer: coarse)").matches) setupRotation();
  new ResizeObserver(() => {
    // Ignore height changes caused by placing the tiles.
    if (gallery.clientWidth !== layoutWidth)
      requestAnimationFrame(layoutGallery);
  }).observe(gallery);
}

if (document.querySelector(".reader")) {
  const { setupReader } = await import("./reader.js");
  setupReader(
    allTiles.filter((tile) => tile.hasAttribute("data-verse")),
    motion,
  );
}

function showTheme(tiles, resetScroll) {
  if (!gallery) return;

  function render() {
    gallery.replaceChildren(...tiles);
    layoutGallery();
    if (resetScroll) window.scrollTo(0, 0);
  }

  // History navigation needs the new layout before the browser restores scroll.
  if (!resetScroll || !motion.matches) render();
  else if (document.startViewTransition) document.startViewTransition(render);
  else {
    render();
    fadeIn(gallery);
  }
}

function fadeIn(element) {
  element.animate({ opacity: [0, 1] }, { duration: 320, easing: "ease-out" });
}

function preparePhoto(image) {
  image.classList.add("loading");
  const reveal = () => {
    image.classList.remove("loading");
    if (image.isConnected && motion.matches && !document.activeViewTransition)
      fadeIn(image);
  };
  // Wait for lazy images to load naturally before asking for a decode.
  const decode = () => image.decode().then(reveal, reveal);
  if (image.complete) decode();
  else {
    image.addEventListener("load", decode, { once: true });
    image.addEventListener("error", reveal, { once: true });
  }
}

function setupRotation() {
  const landscape = matchMedia("(orientation: landscape)");
  const root = document.documentElement;
  let frame;

  // On iPhone the layout can turn before the device angle and final height arrive.
  landscape.addEventListener("change", () => {
    cancelAnimationFrame(frame);
    const deadline = performance.now() + 600;
    function settle() {
      const angle = window.orientation ?? screen.orientation?.angle;
      if (
        angle != null &&
        landscape.matches !== (Math.abs(angle) % 180 === 90) &&
        performance.now() < deadline
      ) {
        root.classList.add("rotating");
        frame = requestAnimationFrame(settle);
      } else if (root.classList.contains("rotating")) {
        frame = requestAnimationFrame(() => {
          root.classList.remove("rotating");
          layoutGallery();
        });
      }
    }
    settle();
  });
}

function layoutGallery() {
  layoutWidth = gallery.clientWidth;
  if (!layoutWidth || !window.innerHeight) return;
  const gap = parseFloat(getComputedStyle(gallery).columnGap);
  const tiles = gallery.children;
  const images = Array.from(tiles, (tile) => tile.querySelector("img"));
  const ratios = images.map(
    (img) =>
      Number(img.getAttribute("width")) / Number(img.getAttribute("height")),
  );

  const layout = layoutPhotos(ratios, layoutWidth, gap, window.innerHeight);
  for (const [index, { left, top, width }] of layout.tiles.entries()) {
    const tile = tiles[index];
    tile.style.left = `${left}px`;
    tile.style.top = `${top}px`;
    tile.style.width = `${width}px`;
    images[index].sizes = `${Math.ceil(width)}px`;
  }
  gallery.style.height = `${layout.height}px`;
  gallery.classList.add("mosaic");
  const selected = gallery.querySelector(".viewing");
  if (selected) revealTile(selected);
}

function revealTile(tile) {
  const { top, bottom } = tile.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(tile).scrollMarginTop);
  if (top < margin && bottom > innerHeight) return;
  const delta = top < margin ? top - margin : Math.max(0, bottom - innerHeight);
  if (delta) window.scrollBy({ top: delta, behavior: "instant" });
}

function setupPhotoLoading(dialog) {
  const preloaded = new Map();
  let hoverTimer;

  function loadPhoto(tile, priority) {
    const cached = preloaded.get(tile);
    if (cached && (!cached.photo.complete || cached.photo.naturalWidth)) {
      cached.photo.fetchPriority = priority;
      return cached;
    }

    const photo = new Image();
    photo.fetchPriority = priority;
    photo.src = tile.querySelector("img").src;
    const images = { photo, layer: loadGlow(tile) };
    preloaded.set(tile, images);
    return images;
  }

  function anticipateClick(tile) {
    if (!tile.isConnected || dialog.open || preloaded.has(tile)) return;
    preloaded.clear();
    loadPhoto(tile, "low");
  }

  for (const tile of allTiles) {
    tile.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse")
        hoverTimer = setTimeout(() => anticipateClick(tile), 100);
    });
    tile.addEventListener("pointerleave", () => clearTimeout(hoverTimer));
    tile.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") anticipateClick(tile);
    });
  }

  return async function displayPhoto(tile, scene) {
    clearTimeout(hoverTimer);
    if (!tile) {
      preloaded.clear();
      return;
    }

    const before = tile.previousElementSibling;
    const after = tile.nextElementSibling;
    for (const cached of preloaded.keys()) {
      if (cached !== tile && cached !== before && cached !== after)
        preloaded.delete(cached);
    }

    const thumbnail = tile.querySelector("img");
    const { photo: loaded, layer } = loadPhoto(tile, "high");
    const photo = loaded.isConnected ? loaded.cloneNode() : loaded;
    photo.alt = thumbnail.alt;

    let visible = photo;
    if (
      (!photo.complete || !photo.naturalWidth) &&
      thumbnail.naturalWidth &&
      thumbnail.currentSrc !== thumbnail.src
    ) {
      visible = new Image(
        Number(thumbnail.getAttribute("width")),
        Number(thumbnail.getAttribute("height")),
      );
      visible.alt = thumbnail.alt;
      visible.src = thumbnail.currentSrc;
    }
    scene.querySelector(".picture").append(visible);
    const background = glow(thumbnail.naturalWidth ? thumbnail : photo, layer);
    scene.prepend(background);

    try {
      await photo.decode();
    } catch {
      // Leave the thumbnail visible if the full image cannot be decoded.
      return;
    }
    if (!dialog.open || !visible.isConnected) return;
    if (visible !== photo) visible.replaceWith(photo);
    if (!background.hasChildNodes()) background.replaceWith(glow(photo));
    if (before) loadPhoto(before, "low");
    if (after) loadPhoto(after, "low");
  };
}

function setupViewer() {
  const dialog = document.querySelector(".viewer");
  if (typeof dialog?.showModal !== "function") return;
  const close = dialog.querySelector(".close");
  const previous = dialog.querySelector(".previous");
  const next = dialog.querySelector(".next");
  const copy = dialog.querySelector(".copy");
  const status = dialog.querySelector(".copy-status");
  const eye = dialog.querySelector(".read-poem");
  const { showEye, bindHover } = createEye(eye, motion);
  const displayPhoto = setupPhotoLoading(dialog);
  let skipInitialZoom = Boolean(entry);
  let feedbackTimer;
  let current;
  let pointerOpener;

  let scene;
  let pending;

  async function zoom(tile, opening) {
    if (!motion.matches) return;
    const from = tile.getBoundingClientRect();
    const image = scene.querySelector(".picture");
    const to = image.getBoundingClientRect();
    const visible =
      from.bottom > 0 && from.top < innerHeight && to.width && to.height;
    const transform = visible
      ? `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width}, ${from.height / to.height})`
      : "none";
    const timing = {
      duration: opening ? 380 : 290,
      direction: opening ? "normal" : "reverse",
      easing: opening
        ? "cubic-bezier(.23,.72,.24,1)"
        : "cubic-bezier(.5,0,.76,.62)",
      fill: "both",
    };
    const animations = [
      image.animate(
        [
          { transform, opacity: visible ? 1 : 0 },
          { transform: "none", opacity: 1 },
        ],
        timing,
      ),
    ];
    for (const node of dialog.querySelectorAll(
      ":scope > button:not(.read-poem), .copy-status, .glow",
    ))
      animations.push(node.animate([{ opacity: 0 }, {}], timing));
    await Promise.allSettled(animations.map((a) => a.finished));
    animations.forEach((a) => a.cancel());
  }

  function showPoem(reading) {
    const poem = scene.querySelector(".poem");
    const wasReading = scene.classList.contains("reading");
    status.textContent = "";
    scene.classList.toggle("reading", reading);
    scene.querySelector(".picture").inert = reading;
    if (poem) poem.inert = !reading;
    copy.inert = reading;
    if (!poem && document.activeElement === eye)
      close.focus({ preventScroll: true });
    showEye(!!poem && !reading);
    if (reading) poem.focus({ preventScroll: true });
    else if (wasReading) eye.focus({ preventScroll: true });
  }

  function createScene(tile) {
    const incoming = document.createElement("div");
    incoming.className = "scene";
    incoming.innerHTML = '<div class="stage"><div class="picture"></div></div>';
    incoming.style.setProperty(
      "--aspect",
      tile.style.getPropertyValue("--ratio"),
    );
    if (tile.dataset.verse) {
      const picture = incoming.querySelector(".picture");
      bindHover(picture);
      picture.onclick = readPoem;

      const poem = document.createElement("button");
      poem.className = "poem leaf";
      poem.inert = true;
      poem.lang = "pl";
      poem.textContent = tile.dataset.verse;
      poem.onclick = () => history.back();
      incoming.append(poem);
    }
    dialog.append(incoming);
    return { incoming, ready: displayPhoto(tile, incoming) };
  }

  async function showPhoto(tile, reading = false, preview) {
    cancelSwipe();
    if (!tile && !current) return;
    if (tile && tile === current && !pending) {
      showPoem(reading);
      return;
    }
    dialog.getAnimations({ subtree: true }).forEach((a) => a.finish());
    dialog
      .querySelectorAll(".scene[aria-hidden]")
      .forEach((node) => node.remove());
    status.textContent = "";
    pending?.remove();
    pending = null;
    const last = current;
    current = tile;
    if (!tile) {
      showEye(false);
      await new Promise(requestAnimationFrame);
      if (current) {
        if (current !== last) last.classList.remove("viewing");
        return;
      }
      history.scrollRestoration = "auto";
      revealTile(last);
      setGalleryHidden(false);
      if (scene.classList.contains("reading")) {
        last.classList.remove("viewing");
        if (motion.matches) {
          const fade = [{ opacity: 1 }, { opacity: 0 }];
          scene.querySelector(".poem").animate(fade, {
            duration: 130,
            fill: "forwards",
          });
          await dialog.animate(fade, { duration: 320, easing: "ease-in-out" })
            .finished;
        }
      } else {
        await zoom(last, false);
        if (current !== last) last.classList.remove("viewing");
      }
      if (current) return;
      displayPhoto(null);
      dialog.close();
      scene?.remove();
      scene = null;
      return;
    }
    last?.classList.remove("viewing");
    tile.classList.add("viewing");
    previous.setAttribute("aria-disabled", !tile.previousElementSibling);
    next.setAttribute("aria-disabled", !tile.nextElementSibling);
    const opening = !dialog.open;
    if (opening) dialog.showModal();
    const { incoming, ready } = preview ?? createScene(tile);
    incoming.inert = false;
    const outgoing = scene;
    if (!opening && !preview && motion.matches) {
      pending = incoming;
      incoming.style.visibility = "hidden";
      await ready;
      if (pending !== incoming) return;
      pending = null;
      incoming.style.visibility = "";
    }
    scene = incoming;
    if (!opening || skipInitialZoom) revealTile(tile);
    showPoem(reading);
    if (opening) {
      if (skipInitialZoom) skipInitialZoom = false;
      else if (!reading) await zoom(tile, true);
      if (!current) return;
    }
    setGalleryGlow(incoming.querySelector(".glow img"));
    setGalleryHidden(true);
    if (opening) return;
    if (outgoing.contains(document.activeElement))
      close.focus({ preventScroll: true });
    if (preview || !motion.matches) {
      outgoing.remove();
      return;
    }
    outgoing.inert = true;
    outgoing.setAttribute("aria-hidden", "true");
    const blend = incoming.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 260,
      easing: "ease-in-out",
    });
    blend.onfinish = () => outgoing.remove();
  }

  function readPoem() {
    if (current?.dataset.verse && !pending) selectPhoto(current, true);
  }

  function dismiss(event) {
    event.preventDefault();
    if (event.repeat) return;
    if (history.state?.poem) history.back();
    else selectPhoto(null);
  }

  function showPrevious() {
    if (current?.previousElementSibling)
      selectPhoto(current.previousElementSibling);
  }

  function showNext() {
    if (current?.nextElementSibling) selectPhoto(current.nextElementSibling);
  }

  copy.addEventListener("click", async () => {
    if (!current) return;
    const link = current.href;
    try {
      await navigator.clipboard.writeText(link);
      if (current?.href !== link) return;
      status.textContent = localize("viewer_link_copied");
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => (status.textContent = ""), 2000);
    } catch {
      if (current?.href === link)
        window.prompt(localize("viewer_copy_link"), link);
    }
  });

  gallery.addEventListener("click", (event) => {
    const tile = event.target.closest(".tile");
    if (!tile || !isPlainClick(event) || event.defaultPrevented) return;
    event.preventDefault();
    pointerOpener = event.detail > 0 ? tile : null;
    selectPhoto(tile);
  });

  eye.addEventListener("click", readPoem);
  close.addEventListener("click", () => selectPhoto(null));
  dialog.addEventListener("cancel", dismiss);
  previous.addEventListener("click", showPrevious);
  next.addEventListener("click", showNext);
  const cancelSwipe = setupSwipe(dialog, motion, (step) => {
    if (!current || pending) return;
    const tile =
      step < 0 ? current.previousElementSibling : current.nextElementSibling;
    if (!tile) return;
    const preview = createScene(tile);
    preview.incoming.inert = true;
    return {
      // Translating the scene itself would resize its full-screen glow and poem.
      current: scene.children,
      incoming: preview.incoming.children,
      commit: () => selectPhoto(tile, false, preview),
      discard: () => preview.incoming.remove(),
    };
  });
  dialog.addEventListener("keydown", (event) => {
    // A second Escape can trigger a non-cancelable dialog cancel event.
    if (event.key === "Escape") return dismiss(event);
    if (event.key === " ") {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (event.repeat) return;
      if (history.state?.poem) return history.back();
      return readPoem();
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    if (event.key === "ArrowLeft") showPrevious();
    else showNext();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;

    // Escape can leave a focus ring when the dialog restores a clicked tile.
    pointerOpener?.blur();
  });
  return showPhoto;
}
