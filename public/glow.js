export function glow(image) {
  const background = document.createElement("div");
  background.className = "glow";
  if (!image.naturalWidth) return background;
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
  return background;
}
