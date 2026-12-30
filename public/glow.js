export function loadGlow(tile) {
  const url = tile.dataset.glow;
  if (!url || !matchMedia("(pointer: coarse)").matches) return;
  const layer = new Image();
  layer.alt = "";
  layer.fetchPriority = "low";
  layer.src = url;
  return layer;
}

// Keep the same background behind the dialog if it repaints late on rotation.
export function setGalleryGlow(layer) {
  const { style } = document.documentElement;
  if (layer) style.setProperty("--viewer-glow", `url("${layer.src}")`);
  else style.removeProperty("--viewer-glow");
}

export function setGalleryHidden(hidden) {
  document.documentElement.classList.toggle("gallery-hidden", hidden);
  if (!hidden) setGalleryGlow(null);
}

export function glow(image, layer) {
  const background = document.createElement("div");
  background.className = "glow";
  if (layer && (!layer.complete || layer.naturalWidth)) {
    if (layer.isConnected) layer = layer.cloneNode();
    layer.onerror = () => {
      layer.remove();
      drawCorners(background, image);
    };
    background.append(layer);
  } else drawCorners(background, image);
  return background;
}

function drawCorners(background, image) {
  if (!image.naturalWidth) return;
  const width = image.naturalWidth / 4;
  const height = image.naturalHeight / 4;
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      const corner = document.createElement("canvas");
      corner.width = corner.height = 1;
      const context = corner.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(
        image,
        3 * x * width,
        3 * y * height,
        width,
        height,
        0,
        0,
        1,
        1,
      );
      corner.style.maskImage = `radial-gradient(ellipse at ${x ? 90 : 10}% ${y ? 90 : 10}%, black, transparent 64%)`;
      background.append(corner);
    }
  }
}
