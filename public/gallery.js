import { layoutPhotos } from "./layout.js";

const gallery = document.querySelector(".gallery");
const tiles = gallery ? [...gallery.children] : [];
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let layoutWidth = 0;
setupThemes();
if (gallery) {
  for (const tile of tiles) preparePhoto(tile.querySelector("img"));
  const resize = () => layoutGallery(gallery);
  window.addEventListener("resize", resize);
  new ResizeObserver(() => {
    // Ignore height changes caused by placing the tiles.
    if (gallery.clientWidth !== layoutWidth) requestAnimationFrame(resize);
  }).observe(gallery);
  setupViewer(gallery);
}

function fadeIn(element) {
  element.animate({ opacity: [0, 1] }, { duration: 320, easing: "ease-out" });
}

function preparePhoto(image) {
  image.classList.add("loading");
  const reveal = () => {
    image.classList.remove("loading");
    if (image.isConnected && motion.matches) fadeIn(image);
  };
  // Wait for lazy images to load naturally before asking for a decode.
  const decode = () => image.decode().then(reveal, reveal);
  if (image.complete) decode();
  else {
    image.addEventListener("load", decode, { once: true });
    image.addEventListener("error", reveal, { once: true });
  }
}

function setupThemes() {
  const bar = document.querySelector(".themes");
  const links = new Map(
    [...document.querySelectorAll("[data-theme]")].map((link) => [
      link.dataset.theme,
      link,
    ]),
  );
  const buttons = bar ? [...bar.querySelectorAll("button")] : [];
  const all = bar?.querySelector(".all");
  const title = document.title;
  const favicon = document.head.querySelector('link[rel="icon"]');
  let pageUrl = location.href;

  function expand(active) {
    for (const button of buttons) {
      const open = button === active;
      button.setAttribute("aria-expanded", open);
      document.getElementById(button.getAttribute("aria-controls")).hidden =
        !open;
    }
  }
  function update() {
    const url = new URL(location.href);
    const link = links.get(url.searchParams.get("theme"));
    if (!link && url.searchParams.has("theme")) {
      url.searchParams.delete("theme");
      history.replaceState(null, "", url);
    }
    const changed = pageUrl !== url.href;
    pageUrl = url.href;
    if (favicon && changed) {
      // WebKit can still report the previous URL during popstate. Let it
      // catch up before DuckDuckGo observes the icon for this history entry.
      setTimeout(() => document.head.append(favicon), 0);
    }
    if (gallery && (!layoutWidth || changed)) {
      const selected = link
        ? tiles.filter((tile) =>
            tile.dataset.themes.split(" ").includes(link.dataset.theme),
          )
        : tiles;
      const render = () => {
        if (link || gallery.childElementCount !== tiles.length)
          gallery.replaceChildren(...selected);
        layoutGallery(gallery);
      };
      if (!layoutWidth || !motion.matches) render();
      else if (document.startViewTransition)
        document.startViewTransition(render);
      else {
        render();
        fadeIn(gallery);
      }
    }
    if (!bar) return;
    expand(null);
    bar.querySelector("[aria-current]")?.removeAttribute("aria-current");
    (link || all).setAttribute("aria-current", "page");
    const name = (link || all).textContent;
    document.title = link ? name + " · " + title : title;
    document.querySelector("h1").textContent = name;
    let focus = link || all;
    for (const button of buttons) {
      const selected =
        link && link.parentElement.id === button.getAttribute("aria-controls");
      button.querySelector("span").textContent = selected ? " · " + name : "";
      if (selected) focus = button;
    }
    if (focus !== all)
      focus.scrollIntoView({ block: "nearest", inline: "nearest" });
    else rail.scrollLeft = 0;
    fadeEdges();
    return focus;
  }
  const rail = bar?.querySelector(".theme-rail");
  function fadeEdges() {
    rail.classList.toggle("more-left", rail.scrollLeft > 1);
    rail.classList.toggle(
      "more-right",
      rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1,
    );
  }
  update();
  if (!bar) return;
  rail.addEventListener("scroll", fadeEdges);
  new ResizeObserver(fadeEdges).observe(rail);
  bar.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) {
      expand(button.getAttribute("aria-expanded") === "true" ? null : button);
      return;
    }
    const link = event.target.closest("a");
    if (
      !link ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    const url = new URL(location.href);
    if (link === all) url.searchParams.delete("theme");
    else url.searchParams.set("theme", link.dataset.theme);
    if (url.href !== location.href) history.pushState(null, "", url);
    const active = update();
    if (event.detail === 0) active.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  bar.addEventListener("keydown", (event) => {
    const button = event.target.closest("button");
    if (button && event.key === "ArrowDown") {
      event.preventDefault();
      expand(button);
      bar.querySelector(".theme-panel:not([hidden]) a").focus();
    }
    if (event.key === "Escape") {
      bar.querySelector('[aria-expanded="true"]')?.focus();
      expand(null);
    }
  });
  document.addEventListener("click", (event) => {
    if (!bar.contains(event.target)) expand(null);
  });
  document.addEventListener("focusin", (event) => {
    if (!bar.contains(event.target)) expand(null);
  });
  window.addEventListener("popstate", () => {
    document.querySelector(".viewer[open]")?.close();
    update();
  });
}

function layoutGallery(gallery) {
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
}

function setupViewer(gallery) {
  const tiles = gallery.children;
  const dialog = document.querySelector(".viewer");
  if (typeof dialog?.showModal !== "function") return;
  const close = dialog.querySelector(".close");
  const previous = dialog.querySelector(".previous");
  const next = dialog.querySelector(".next");
  const image = dialog.querySelector("img");
  let index = 0;
  let pointerOpener;

  function showPhoto(position) {
    if (position < 0 || position >= tiles.length) return;
    index = position;
    image.alt = tiles[index].querySelector("img").alt;
    image.src = tiles[index].href;
    previous.setAttribute("aria-disabled", String(index === 0));
    next.setAttribute("aria-disabled", String(index === tiles.length - 1));
  }

  gallery.addEventListener("click", (event) => {
    const tile = event.target.closest(".tile");
    if (
      !tile ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.defaultPrevented
    )
      return;
    event.preventDefault();
    pointerOpener = event.detail > 0 ? tile : null;
    showPhoto(Array.prototype.indexOf.call(tiles, tile));
    dialog.showModal();
  });

  close.addEventListener("click", () => dialog.close());
  previous.addEventListener("click", () => showPhoto(index - 1));
  next.addEventListener("click", () => showPhoto(index + 1));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      showPhoto(index + (event.key === "ArrowLeft" ? -1 : 1));
    }
  });
  dialog.addEventListener("close", () => {
    image.removeAttribute("src");
    // Escape can leave a focus ring when the dialog restores a clicked tile.
    pointerOpener?.blur();
  });
}
