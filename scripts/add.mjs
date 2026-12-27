import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
} from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  cache,
  maxLongEdge,
  mediaKey,
  readCatalog,
  savePhoto,
  slugify,
  slugPattern,
} from "./catalog.mjs";
import {
  archiveOriginal,
  download,
  isRemoteSource,
  syncPhotos,
} from "./storage.mjs";
import { readJpegMetadata } from "./keywords.mjs";
import { matchThemes, readThemeMap } from "./themes.mjs";
import { chooseFeatured, chooseFeaturedPhotos } from "./questions.mjs";

const run = promisify(execFile);

async function resizeJpeg(input, output, size) {
  const { stdout } = await run("magick", [
    `jpeg:${input}`,
    "-auto-orient",
    "-colorspace",
    "sRGB",
    "-strip",
    "-resize",
    `${size}x${size}>`,
    "-sampling-factor",
    "4:4:4",
    "-interlace",
    "Plane",
    "-quality",
    "86",
    "-write",
    output,
    "-format",
    "%w %h",
    "info:",
  ]);
  const [width, height] = stdout.trim().split(/\s+/).map(Number);
  return { width, height, output };
}

async function createVariants(input, staging, largestSize) {
  const byWidth = new Map();
  for (const size of [480, 960, largestSize]) {
    const variant = await resizeJpeg(input, join(staging, `${size}.jpg`), size);
    if (byWidth.get(variant.width)?.height === variant.height) break;
    byWidth.set(variant.width, variant);
  }
  return [...byWidth.values()];
}

async function cacheVariants(id, variants) {
  const hash = createHash("sha256");
  for (const variant of variants) hash.update(await readFile(variant.output));

  const revision = hash.digest("hex").slice(0, 24);
  await mkdir(join(cache, id, revision), { recursive: true });
  for (const variant of variants) {
    const key = mediaKey({ id, revision }, variant);
    await copyFile(variant.output, join(cache, key));
  }
  return {
    revision,
    variants: variants.map(({ width, height }) => ({ width, height })),
  };
}

const jpeg = /\.jpe?g$/i;

async function folderJpegs(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = entries
    .filter(
      (entry) =>
        entry.isFile() && !entry.name.startsWith(".") && jpeg.test(entry.name),
    )
    .map((entry) => join(folder, entry.name))
    .sort();
  if (!files.length) throw new Error(`No JPEG files in "${folder}".`);
  return files;
}

async function planImport(sources, customId) {
  const { photos } = await readCatalog();
  const catalog = new Map(photos.map((photo) => [photo.id, photo]));
  const seen = new Map();
  return sources.map((source) => {
    const id = customId ?? slugify(basename(source, extname(source)));
    if (!slugPattern.test(id))
      throw new Error(
        `Invalid photo ID for "${basename(source)}". Use lowercase ASCII letters, digits and single hyphens.`,
      );
    if (seen.has(id))
      throw new Error(
        `"${seen.get(id)}" and "${basename(source)}" both produce the ID "${id}". Rename one file before importing.`,
      );
    seen.set(id, basename(source));
    return { source, id, existing: catalog.get(id) };
  });
}

async function importPhoto(
  { source, id, existing },
  { alt, interactive, featured, themeMap },
) {
  const staging = await mkdtemp(join(cache, "import-"));
  try {
    const input = resolve(staging, "source.jpg");
    if (isRemoteSource(source)) await download(source, input);
    else await copyFile(source, input);

    const metadata = await readJpegMetadata(input);
    const details = {
      id,
      addedAt: existing ? existing.addedAt : new Date().toISOString(),
      featured: featured?.has(id) ?? existing?.featured,
      alt: alt?.trim() ?? existing?.alt,
      ...metadata.keywords,
    };
    if (themeMap) {
      const themes = matchThemes(details.topics, themeMap);
      return { ...details, mappedThemes: themes.map((theme) => theme.name) };
    }
    console.log("JPEG keywords:", details.topics.join(", ") || "none");
    if (interactive) details.featured = await chooseFeatured(existing);
    const variants = await createVariants(
      input,
      staging,
      maxLongEdge(metadata),
    );
    const cached = await cacheVariants(details.id, variants);
    const photo = { ...details, ...cached };
    await archiveOriginal(photo.id, input);
    await syncPhotos([photo]);
    await savePhoto(photo);
    console.log(`Saved photos/${photo.id}.json.`);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function addPhotos(source, values, interactive) {
  const folder = !isRemoteSource(source) && (await stat(source)).isDirectory();
  if (folder && (values.id !== undefined || values.alt !== undefined))
    throw new Error("Use --id and --alt with a single JPEG only.");
  if (!folder && !jpeg.test(source))
    throw new Error("Select a JPEG file or folder.");

  const sources = folder ? await folderJpegs(source) : [source];
  const jobs = await planImport(sources, values.id);
  const pending = jobs.filter((job) => values.replace || !job.existing);
  if (!folder && !pending.length)
    throw new Error(
      `Photo "${jobs[0].id}" already exists. Use --replace to replace it, or --id to create another entry.`,
    );

  const dryRun = values["dry-run"];
  const options = {
    alt: values.alt,
    interactive: interactive && !folder,
    themeMap: dryRun ? await readThemeMap() : undefined,
    featured:
      folder && interactive && !dryRun && pending.length
        ? await chooseFeaturedPhotos(pending)
        : undefined,
  };
  if (pending.length) await mkdir(cache, { recursive: true });
  const previews = [];
  for (const [index, job] of jobs.entries()) {
    const file = basename(job.source);
    if (job.existing && !values.replace) {
      if (dryRun) previews.push({ file, id: job.id, skipped: true });
      else console.log(`Skipping ${file} (already imported).`);
      continue;
    }
    if (folder && !dryRun) console.log(`[${index + 1}/${jobs.length}] ${file}`);
    try {
      const result = await importPhoto(job, options);
      if (dryRun) previews.push(folder ? { file, ...result } : result);
    } catch (error) {
      if (!folder || error.name === "ExitPromptError") throw error;
      throw new Error(`Import stopped at "${file}": ${error.message}`, {
        cause: error,
      });
    }
  }
  if (dryRun) {
    console.log(JSON.stringify(folder ? previews : previews[0], null, 2));
    return;
  }
  if (folder)
    console.log(
      `Imported ${pending.length}, skipped ${jobs.length - pending.length}.`,
    );
  if (pending.length) console.log("Run photo publish to update the gallery.");
}
