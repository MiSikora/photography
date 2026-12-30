import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const size = 96;

// Match the viewer's four saturated corner gradients over #141414.
function gradients(sample) {
  const pixels = Buffer.alloc(size * size * 3, 20);
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      const offset = (3 * y * 4 + 3 * x) * 3;
      const [r, g, b] = sample.subarray(offset, offset + 3);
      const luma = 0.213 * r + 0.715 * g + 0.072 * b;
      const color = [r, g, b].map((c) =>
        Math.max(0, Math.min(255, luma + 1.35 * (c - luma))),
      );
      for (let i = 0; i < size * size; i++) {
        const dx = (i % size) + 0.5 - x * size;
        const dy = Math.floor(i / size) + 0.5 - y * size;
        const alpha = 0.46 * Math.max(0, 1 - Math.hypot(dx, dy) / size);
        for (let c = 0; c < 3; c++) {
          const index = i * 3 + c;
          pixels[index] = Math.round(
            pixels[index] * (1 - alpha) + color[c] * alpha,
          );
        }
      }
    }
  }
  return pixels;
}

export async function generateGlow(input, output) {
  const { stdout } = await run(
    "magick",
    [
      "jpeg:" + input,
      "-colorspace",
      "sRGB",
      "-scale",
      "4x4!",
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
      size + "x" + size,
      "-depth",
      "8",
      "rgb:-",
      "-blur",
      "0x7",
      "-quality",
      "70",
      "webp:" + temp,
    ]);
    encode.child.stdin.end(gradients(stdout));
    await encode;
    await rename(temp, output);
  } finally {
    await rm(temp, { force: true });
  }
}
