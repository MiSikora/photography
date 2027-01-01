export function setGalleryHidden(hidden) {
  document.documentElement.classList.toggle("gallery-hidden", hidden);
}

export function loadMini(tile) {
  if (!tile?.dataset.mini) return;
  const image = new Image();
  image.alt = "";
  image.fetchPriority = "low";
  image.src = tile.dataset.mini;
  return image;
}

function field(tile, image) {
  const [brightness, saturation, opacity, radius, r, g, b, x, y] = JSON.parse(
    tile.dataset.auto,
  );
  const layer = document.createElement("div");
  layer.style.opacity = brightness / 100;
  layer.style.setProperty("--saturation", saturation + "%");
  if (opacity)
    layer.style.setProperty(
      "--backdrop-accent",
      `radial-gradient(ellipse ${radius}% ${radius}% at ${x}% ${y}%, rgba(${r},${g},${b},${opacity / 100}), transparent 100%)`,
    );
  layer.append(image.isConnected ? image.cloneNode() : image);
  return layer;
}

export function backdrop(tile, image, previous) {
  const background = document.createElement("div");
  background.className = "backdrop";
  if (!image) return background;
  if (image.complete) {
    if (image.naturalWidth) background.append(field(tile, image));
    return background;
  }

  // Keep the last visible colors while loading. A late result belongs only
  // to its own scene, even after another navigation or a cancelled swipe.
  if (previous?.lastElementChild)
    background.append(previous.lastElementChild.cloneNode(true));
  image.addEventListener(
    "load",
    () => {
      if (!background.isConnected) return;
      const layer = field(tile, image);
      const old = background.firstElementChild;
      background.append(layer);
      if (
        !old ||
        !matchMedia("(prefers-reduced-motion: no-preference)").matches
      ) {
        old?.remove();
        return;
      }
      old.animate([{}, { opacity: 0 }], 320).onfinish = () => old.remove();
      layer.animate([{ opacity: 0 }, {}], 320);
    },
    { once: true },
  );
  image.addEventListener("error", () => background.replaceChildren(), {
    once: true,
  });
  return background;
}
