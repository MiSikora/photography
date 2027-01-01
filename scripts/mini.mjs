import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const size = 48;
const area = size * size;

function chroma(rgb) {
  return Math.max(...rgb) - Math.min(...rgb);
}

function parameters(pixels) {
  // Average light over a 4 × 4 grid so a point of light won't dim a night scene.
  const patches = Array(16).fill(0);
  const side = size / 4;
  const bins = new Map();
  let colorfulness = 0;
  for (let i = 0; i < area; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const rgb = pixels.subarray(i * 3, i * 3 + 3);
    const [r, g, b] = rgb;
    const patch = Math.floor(x / side) + 4 * Math.floor(y / side);
    patches[patch] += (0.213 * r + 0.715 * g + 0.072 * b) / (side * side);
    colorfulness += chroma(rgb) / area;

    // Group similar colors and track where each group occurs in the frame.
    const key = (r >> 6) * 16 + (g >> 6) * 4 + (b >> 6);
    if (!bins.has(key))
      bins.set(key, { count: 0, color: [0, 0, 0], x: 0, y: 0 });
    const bin = bins.get(key);
    bin.count++;
    bin.x += x;
    bin.y += y;
    rgb.forEach((value, channel) => (bin.color[channel] += value));
  }

  const mean = patches.reduce((sum, value) => sum + value) / patches.length;
  const peak = Math.max(...patches);
  const brightness = Math.round(
    Math.max(
      32,
      48 - Math.max(0, mean - 120) * 0.1 - Math.max(0, peak - 200) * 0.06,
    ),
  );

  // Favor vivid accents over large muted regions, ignoring isolated pixels.
  const [accent] = [...bins.values()]
    .filter(({ count }) => count > 4)
    .map(({ color, count, x, y }) => ({
      color: color.map((value) => Math.round(value / count)),
      count,
      x,
      y,
    }))
    .filter(({ color }) => chroma(color) > 24)
    .map((bin) => ({ ...bin, score: chroma(bin.color) * bin.count ** 0.18 }))
    .sort((a, b) => b.score - a.score || b.count - a.count);
  if (!accent) return { brightness, saturation: 100 };

  const darkEdges = [0, 3, 4, 7, 8, 11, 12, 15].every((i) => patches[i] < 35);
  const coverage = accent.count / area;
  const position = (sum) => Math.round((sum / accent.count / size) * 1000) / 10;
  return {
    accent: {
      color: accent.color,
      opacity: darkEdges
        ? 54
        : Math.round(22 + 23 * Math.min(1, coverage / 0.06)),
      radius: darkEdges ? 82 : 65.75,
      x: position(accent.x),
      y: position(accent.y),
    },
    brightness,
    saturation: Math.round(
      Math.max(105, Math.min(140, 145 - colorfulness * 0.52)),
    ),
  };
}

export async function generateMini(input, output) {
  const dimensions = size + "x" + size;
  const { stdout } = await run(
    "magick",
    [
      "jpeg:" + input,
      "-colorspace",
      "sRGB",
      "-filter",
      "Box",
      "-resize",
      dimensions + "!",
      "-depth",
      "8",
      "rgb:-",
    ],
    { encoding: "buffer" },
  );
  const temp = output + "." + randomUUID();
  try {
    const encode = run("magick", [
      "-size",
      dimensions,
      "-depth",
      "8",
      "rgb:-",
      "-quality",
      "90",
      "webp:" + temp,
    ]);
    encode.child.stdin.end(stdout);
    await encode;
    await rename(temp, output);
    return parameters(stdout);
  } finally {
    await rm(temp, { force: true });
  }
}
