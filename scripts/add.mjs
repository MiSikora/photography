import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";
import {
  cache,
  maxLongEdge,
  mediaKey,
  miniKey,
  readCatalog,
  savePhoto,
  slugify,
  slugPattern,
} from "./catalog.mjs";
import {
  archiveOriginal,
  download,
  isRemoteSource,
  syncVariants,
} from "./storage.mjs";
import { generateMini } from "./mini.mjs";
import { readJpegKeywords } from "./keywords.mjs";
import { matchThemes, readThemeMap } from "./themes.mjs";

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

async function createVariants(input, staging) {
  const byWidth = new Map();
  for (const size of [480, 960, maxLongEdge]) {
    const variant = await resizeJpeg(input, join(staging, `${size}.jpg`), size);
    if (byWidth.get(variant.width)?.height === variant.height) break;
    byWidth.set(variant.width, variant);
  }
  return [...byWidth.values()];
}

async function revisionOf(variants) {
  const hash = createHash("sha256");
  for (const variant of variants) hash.update(await readFile(variant.output));

  return hash.digest("hex").slice(0, 24);
}

async function cacheVariants(photo, variants) {
  await mkdir(join(cache, photo.id, photo.revision), { recursive: true });
  for (const variant of variants) {
    await copyFile(variant.output, join(cache, mediaKey(photo, variant)));
  }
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

function fingerprint(
  { revision, mini, topics, hierarchicalSubject = [] },
  digest,
) {
  return JSON.stringify({
    digest,
    revision,
    mini,
    topics,
    hierarchicalSubject,
  });
}

async function importPhoto({ source, id, existing }, dryRun) {
  const staging = await mkdtemp(join(tmpdir(), "photo-import-"));
  try {
    const input = join(staging, "source.jpg");
    if (isRemoteSource(source)) await download(source, input);
    else await copyFile(source, input);

    const digest = createHash("sha256")
      .update(await readFile(input))
      .digest("hex");
    const record = join(cache, id, "import.json");
    if (existing) {
      const last = await readFile(record, "utf8").catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      if (
        existing.mini &&
        last === fingerprint(existing, digest) &&
        existsSync(join(cache, miniKey(existing)))
      )
        return {
          photo: existing,
          archive: "skip",
          uploads: [],
          catalog: "skip",
        };
    }

    const keywords = await readJpegKeywords(input);
    const variants = await createVariants(input, staging);
    const photo = {
      ...(existing ?? {
        id,
        addedAt: new Date().toISOString(),
        featured: false,
      }),
      ...keywords,
      revision: await revisionOf(variants),
      variants: variants.map(({ width, height }) => ({ width, height })),
    };
    if (!dryRun) await cacheVariants(photo, variants);
    photo.mini = await generateMini(
      variants.at(-1).output,
      dryRun ? join(staging, "mini.webp") : join(cache, miniKey(photo)),
    );
    const catalog = !existing
      ? "create"
      : fingerprint(photo) === fingerprint(existing)
        ? "skip"
        : "update";
    const archived = await archiveOriginal(id, digest, input, dryRun);
    const uploads = await syncVariants(photo, dryRun);
    if (!dryRun) {
      if (catalog !== "skip") await savePhoto(photo);
      await writeFile(record, fingerprint(photo, digest));
    }
    return { photo, archive: archived ? "upload" : "skip", uploads, catalog };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function addPhotos(source, { id, "dry-run": dryRun }) {
  const folder = !isRemoteSource(source) && (await stat(source)).isDirectory();
  if (folder && id !== undefined)
    throw new Error("Use --id with a single JPEG only.");
  if (!folder && !jpeg.test(source))
    throw new Error("Select a JPEG file or folder.");

  const sources = folder ? await folderJpegs(source) : [source];
  const jobs = await planImport(sources, id);
  const themeMap = dryRun && (await readThemeMap());
  const previews = [];
  let changed = 0;
  for (const [index, job] of jobs.entries()) {
    const file = basename(job.source);
    if (folder && !dryRun) console.log(`[${index + 1}/${jobs.length}] ${file}`);
    try {
      const { photo, ...actions } = await importPhoto(job, dryRun);
      if (dryRun) {
        const mappedThemes = matchThemes(photo.topics, themeMap).map(
          (theme) => theme.name,
        );
        previews.push({ file, ...photo, mappedThemes, ...actions });
      } else if (actions.catalog === "skip") {
        console.log(`Catalog unchanged for ${photo.id}.`);
      } else {
        changed++;
        console.log(`Saved photos/${photo.id}.json.`);
      }
    } catch (error) {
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
      `Catalog changes: ${changed}, unchanged: ${jobs.length - changed}.`,
    );
  if (changed) console.log("Run photo publish to update the gallery.");
}
