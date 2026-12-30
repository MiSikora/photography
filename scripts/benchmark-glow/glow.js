// The server appends this to the real glow module, renamed to cornerMasks.
const variant = new URLSearchParams(location.search).get("glow") || "current";

// Two separable box blurs. CanvasRenderingContext2D.filter is missing in WebKit.
function soften(canvas) {
  const size = canvas.width;
  const radius = Math.max(1, Math.round(size / 12));
  const context = canvas.getContext("2d");
  const frame = context.getImageData(0, 0, size, size);
  const buffer = new Uint8ClampedArray(frame.data.length);
  for (let pass = 0; pass < 4; pass++) {
    const [src, dest] = pass % 2 ? [buffer, frame.data] : [frame.data, buffer];
    for (let y = 0; y < size; y++) {
      for (let channel = 0; channel < 3; channel++) {
        const offset = y * size * 4 + channel;
        let sum = src[offset] * radius;
        for (let k = 0; k <= radius; k++) sum += src[offset + k * 4];
        for (let x = 0; x < size; x++) {
          dest[(x * size + y) * 4 + channel] = sum / (2 * radius + 1);
          sum +=
            src[offset + Math.min(size - 1, x + radius + 1) * 4] -
            src[offset + Math.max(0, x - radius) * 4];
        }
      }
    }
  }
  context.putImageData(frame, 0, 0);
}

export function paint(image, size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#141414";
  ctx.fillRect(0, 0, size, size);
  // Draw the full source so responsive image density cannot shift the crops.
  const sample = document.createElement("canvas");
  sample.width = sample.height = 4;
  const pixels = sample.getContext("2d");
  pixels.imageSmoothingQuality = "high";
  pixels.drawImage(image, 0, 0, 4, 4);
  const rgba = pixels.getImageData(0, 0, 4, 4).data;
  for (const [i, offset] of [0, 48, 12, 60].entries()) {
    const [r, g, b] = rgba.subarray(offset, offset + 3);
    const luma = 0.213 * r + 0.715 * g + 0.072 * b;
    const rgb = [r, g, b].map((c) => luma + 1.35 * (c - luma)).join(",");
    const x = (i < 2 ? 0.004 : 0.996) * size;
    const y = (i % 2 ? 0.996 : 0.004) * size;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, 1.01 * size);
    gradient.addColorStop(0, "rgba(" + rgb + ",.46)");
    gradient.addColorStop(1, "rgba(" + rgb + ",0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  soften(canvas);
  return canvas;
}

export function glow(image, imported) {
  if (variant === "production") return cornerMasks(image, imported);
  if (variant === "original" || variant === "current" || !image.naturalWidth)
    return cornerMasks(image);
  const background = document.createElement("div");
  background.className = "glow";
  let layer;
  if (variant === "canvas") layer = paint(image, 96);
  else {
    layer = new Image();
    layer.src = "/webp/" + variant + "/" + image.src.split("/").at(-3);
  }
  layer.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;filter:none;opacity:1";
  background.append(layer);
  return background;
}
