import { randomUUID } from "node:crypto";
import {
  readFile,
  readdir,
  mkdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

export const maxLongEdge = 1800;
export const cache = ".photo-cache";
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(text) {
  return text
    .toLowerCase()
    .replaceAll("ł", "l")
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function mediaKey(photo, variant) {
  return `${photo.id}/${photo.revision}/${variant.width}.jpg`;
}

export function miniKey(photo) {
  return `${photo.id}/${photo.revision}/mini-v1.webp`;
}

export function glowKey(photo) {
  return `${photo.id}/${photo.revision}/glow-v1.webp`;
}

async function readPhoto(directory, file) {
  const path = join(directory, file);
  const photo = JSON.parse(await readFile(path, "utf8"));
  if (
    typeof photo?.id !== "string" ||
    !slugPattern.test(photo.id) ||
    file !== `${photo.id}.json`
  ) {
    throw new Error(`Invalid photo ID in ${path}`);
  }
  if (
    typeof photo.revision !== "string" ||
    !/^[a-f0-9]{24}$/.test(photo.revision)
  ) {
    throw new Error(`Invalid revision in ${path}`);
  }
  if (
    photo.addedAt !== undefined &&
    (typeof photo.addedAt !== "string" ||
      !Number.isFinite(Date.parse(photo.addedAt)))
  ) {
    throw new Error(`Invalid import date in ${path}`);
  }
  if (photo.featured !== undefined && typeof photo.featured !== "boolean")
    throw new Error(`Invalid featured flag in ${path}`);
  if (photo.alt !== undefined && typeof photo.alt !== "string")
    throw new Error(`Invalid alt text in ${path}`);
  if (photo.verse !== undefined && typeof photo.verse !== "string")
    throw new Error(`Invalid verse in ${path}`);
  for (const field of ["topics", "hierarchicalSubject"]) {
    const values = photo[field];
    if (field === "hierarchicalSubject" && values === undefined) continue;
    if (
      !Array.isArray(values) ||
      values.some((name) => typeof name !== "string" || !name.trim())
    )
      throw new Error(`Invalid ${field} in ${path}`);
  }

  if (photo.mini !== undefined && !validMini(photo.mini))
    throw new Error(`Invalid background parameters in ${path}`);
  validateDimensions(photo.variants, path);
  return photo;
}

function validMini(mini) {
  const within = (value, max) =>
    Number.isFinite(value) && value >= 0 && value <= max;
  if (!within(mini?.brightness, 100) || !within(mini.saturation, 140))
    return false;
  const { accent } = mini;
  if (accent === undefined) return true;
  return (
    Array.isArray(accent?.color) &&
    accent.color.length === 3 &&
    accent.color.every((channel) => within(channel, 255)) &&
    [accent.opacity, accent.radius, accent.x, accent.y].every((value) =>
      within(value, 100),
    )
  );
}

function validateDimensions(variants, path) {
  if (!Array.isArray(variants) || variants.length < 1 || variants.length > 3)
    throw new Error(`Expected one to three image sizes in ${path}`);
  let previousWidth = 0;
  for (const variant of variants) {
    const { width, height } = variant;
    // Older imports used a larger size for panoramas and tall photos.
    const longEdge = Math.max(width, height);
    const limit = longEdge >= 2 * Math.min(width, height) ? 2400 : maxLongEdge;
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width <= previousWidth ||
      height < 1 ||
      longEdge > limit
    ) {
      throw new Error(`Invalid image dimensions in ${path}`);
    }
    previousWidth = width;
  }
}

export async function readCatalog(directory = "photos") {
  const photos = [];
  const files = (
    await readdir(directory).catch((error) => {
      if (directory === "photos" && error.code === "ENOENT") return [];
      throw error;
    })
  )
    .filter((name) => name.endsWith(".json"))
    .sort();
  for (const file of files) photos.push(await readPhoto(directory, file));
  return { photos };
}

function sortedKeys(key, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((name) => [name, value[name]]),
  );
}

export async function savePhoto(photo) {
  await mkdir("photos", { recursive: true });
  await mkdir(cache, { recursive: true });
  const temp = join(cache, randomUUID() + ".json");
  try {
    await writeFile(temp, JSON.stringify(photo, sortedKeys, 2) + "\n");
    await rename(temp, join("photos", photo.id + ".json"));
  } finally {
    await rm(temp, { force: true });
  }
}
