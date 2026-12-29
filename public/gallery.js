import { layoutPhotos } from "./layout.js";
import { setupThemes, isPlainClick } from "./navigation.js";

const gallery = document.querySelector(".gallery");
const allTiles = gallery ? [...gallery.children] : [];
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let layoutWidth = 0;

setupThemes(showTheme);

if (gallery) {
  for (const tile of allTiles) preparePhoto(tile.querySelector("img"));
  window.addEventListener("resize", layoutGallery);
  new ResizeObserver(() => {
    // Ignore height changes caused by placing the tiles.
    if (gallery.clientWidth !== layoutWidth)
      requestAnimationFrame(layoutGallery);
  }).observe(gallery);
  setupViewer();
}

function showTheme(slug, changed) {
  if (!gallery || (layoutWidth && !changed)) return;

  function render() {
    if (slug) {
      const matches = allTiles.filter((tile) =>
        tile.dataset.themes.split(" ").includes(slug),
      );
      gallery.replaceChildren(...matches);
    } else if (gallery.childElementCount !== allTiles.length) {
      gallery.replaceChildren(...allTiles);
    }
    layoutGallery();
  }

  if (!layoutWidth || !motion.matches) render();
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
}

function setupViewer() {
  const dialog = document.querySelector(".viewer");
  if (typeof dialog?.showModal !== "function") return;
  const close = dialog.querySelector(".close");
  const previous = dialog.querySelector(".previous");
  const next = dialog.querySelector(".next");
  const image = dialog.querySelector("img");
  let current;
  let pointerOpener;

  function showPhoto(tile) {
    if (!tile) return;
    current = tile;
    image.alt = tile.querySelector("img").alt;
    image.src = tile.href;
    previous.setAttribute("aria-disabled", !tile.previousElementSibling);
    next.setAttribute("aria-disabled", !tile.nextElementSibling);
  }

  const showPrevious = () => showPhoto(current.previousElementSibling);
  const showNext = () => showPhoto(current.nextElementSibling);

  gallery.addEventListener("click", (event) => {
    const tile = event.target.closest(".tile");
    if (!tile || !isPlainClick(event) || event.defaultPrevented) return;
    event.preventDefault();
    pointerOpener = event.detail > 0 ? tile : null;
    showPhoto(tile);
    dialog.showModal();
  });

  close.addEventListener("click", () => dialog.close());
  previous.addEventListener("click", showPrevious);
  next.addEventListener("click", showNext);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    if (event.key === "ArrowLeft") showPrevious();
    else showNext();
  });
  dialog.addEventListener("close", () => {
    image.removeAttribute("src");
    // Escape can leave a focus ring when the dialog restores a clicked tile.
    pointerOpener?.blur();
  });
}
