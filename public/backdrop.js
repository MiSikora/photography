export function setGalleryHidden(hidden) {
  document.documentElement.classList.toggle("gallery-hidden", hidden);
}

// Full-screen CSS blur stalls the opening animation on touch WebKit.
const blurMini =
  CSS.supports("-webkit-touch-callout", "none") &&
  matchMedia("(pointer: coarse)").matches;
const prepared = new WeakMap();

export function loadMini(tile) {
  if (!tile?.dataset.mini) return;
  const image = new Image();
  image.alt = "";
  image.fetchPriority = "low";
  if (blurMini) {
    // Start on preload (including touch down), before the zoom needs the field.
    image.addEventListener(
      "load",
      () => {
        prepared.set(
          image,
          blurredMini(image, JSON.parse(tile.dataset.auto).slice(2)),
        );
      },
      { once: true },
    );
  }
  image.src = tile.dataset.mini;
  return image;
}

// Draw weighted copies instead of reading pixels, so cross-origin Minis work
// without CORS. Two one-dimensional passes keep the work on a 48px surface.
function blur(source, sigma, horizontal) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = source.width;
  const context = canvas.getContext("2d");
  const radius = Math.ceil(3 * sigma);
  let total = 0;
  for (let offset = -radius; offset <= radius; offset++) {
    const weight = Math.exp(-0.5 * (offset / sigma) ** 2);
    total += weight;
    context.globalAlpha = weight / total;
    context.drawImage(source, horizontal ? offset : 0, horizontal ? 0 : offset);
  }
  return canvas;
}

function blurredMini(image, accent) {
  const size = image.naturalWidth;
  const source = document.createElement("canvas");
  source.width = source.height = size;
  const context = source.getContext("2d");
  context.drawImage(image, 0, 0);
  const [opacity, radius, r, g, b, x, y] = accent;
  if (opacity) {
    const cx = (size * x) / 100;
    const cy = (size * y) / 100;
    const tint = context.createRadialGradient(
      cx,
      cy,
      0,
      cx,
      cy,
      (size * radius) / 100,
    );
    tint.addColorStop(0, `rgba(${r},${g},${b},${opacity / 100})`);
    tint.addColorStop(1, `rgba(${r},${g},${b},0)`);
    context.fillStyle = tint;
    context.fillRect(0, 0, size, size);
  }
  // Convert the 9.9vmin blur into Mini pixels on each stretched axis.
  const sigma = (size * 0.099 * Math.min(innerWidth, innerHeight)) / 1.3168;
  const canvas = blur(
    blur(source, sigma / innerWidth, true),
    sigma / innerHeight,
    false,
  );
  return { canvas, landscape: innerWidth > innerHeight };
}

matchMedia("(orientation: landscape)").addEventListener("change", () => {
  for (const canvas of document.querySelectorAll(".backdrop canvas")) {
    const layer = canvas.parentElement;
    const image = layer.querySelector("img");
    if (image.naturalWidth)
      canvas.replaceWith(
        blurredMini(image, JSON.parse(layer.dataset.tint)).canvas,
      );
  }
});

function field(tile, image) {
  const [brightness, saturation, ...accent] = JSON.parse(tile.dataset.auto);
  const layer = document.createElement("div");
  layer.style.opacity = brightness / 100;
  layer.style.setProperty("--saturation", saturation + "%");
  layer.append(image.isConnected ? image.cloneNode() : image);
  if (blurMini) {
    layer.dataset.tint = JSON.stringify(accent);
    const cached = prepared.get(image);
    prepared.delete(image);
    layer.append(
      cached?.landscape === innerWidth > innerHeight
        ? cached.canvas
        : blurredMini(image, accent).canvas,
    );
    return layer;
  }
  const [opacity, radius, r, g, b, x, y] = accent;
  if (opacity)
    layer.style.setProperty(
      "--backdrop-accent",
      `radial-gradient(ellipse ${radius}% ${radius}% at ${x}% ${y}%, rgba(${r},${g},${b},${opacity / 100}), transparent 100%)`,
    );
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
  if (previous?.lastElementChild) {
    const copy = previous.lastElementChild.cloneNode(true);
    const canvas = copy.querySelector("canvas");
    if (canvas)
      canvas
        .getContext("2d")
        .drawImage(previous.lastElementChild.lastElementChild, 0, 0);
    background.append(copy);
  }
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
