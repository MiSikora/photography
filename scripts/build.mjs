import {
  copyFile,
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { base, mediaOrigin } from "./config.mjs";
import { cache, mediaKey, readCatalog } from "./catalog.mjs";
import { orderPhotos } from "./order.mjs";
import { readThemeMap, selectGallery } from "./themes.mjs";
import { faviconLink, renderPage } from "./render.mjs";

export const previewDirectory = ".preview";

async function loadGallery(preview, demo) {
  const { photos } = await readCatalog(demo ? "demo/photos" : "photos");
  if (preview && (demo || !photos.length)) {
    const sample = demo ? photos : (await readCatalog("demo/photos")).photos;
    return {
      ...selectGallery(sample, await readThemeMap("demo/gallery.config.json")),
      localMedia: "demo/media",
    };
  }
  return {
    ...selectGallery(photos, await readThemeMap()),
    localMedia: preview ? cache : null,
  };
}

async function imageUrl(key, localMedia, staging) {
  const remote = `${mediaOrigin}/${key}`;
  if (!localMedia) return remote;

  const target = join(staging, "media", key);
  await mkdir(dirname(target), { recursive: true });
  try {
    await copyFile(join(localMedia, key), target);
  } catch (error) {
    if (error.code === "ENOENT" && localMedia === cache) return remote;
    throw error;
  }
  return `${base}/media/${key}`;
}

async function writePages(staging, photos, themes) {
  await writeFile(join(staging, "index.html"), renderPage({ photos, themes }));
  for (const { slug } of themes) {
    const directory = join(staging, "themes", slug);
    const url = base + "/?theme=" + slug;
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, "index.html"),
      `<!doctype html><meta charset="utf-8"><title>Photography</title>
${faviconLink}
<meta http-equiv="refresh" content="0;url=${url}"><a href="${url}">Photography</a>`,
    );
  }
  await writeFile(
    join(staging, "404.html"),
    `<!doctype html><meta charset="utf-8"><title>Not found</title>
${faviconLink}
<script>
const path=location.pathname;
if(path.startsWith("${base}/themes/") && /^[a-z0-9-]+[/]?$/.test(path.slice("${base}/themes/".length)))location.replace("${base}/");
</script>
<h1>Page not found</h1><a href="${base}/">All photos</a>`,
  );
}

export async function build({
  preview = false,
  demo = false,
  dryRun = false,
} = {}) {
  const { photos, themes, localMedia } = await loadGallery(preview, demo);
  const output = preview ? previewDirectory : "dist";
  const staging = await mkdtemp(".site-");
  try {
    const assets = [
      "style.css",
      "gallery.js",
      "layout.js",
      "navigation.js",
      "favicon.svg",
    ];
    for (const file of assets) {
      await copyFile(join("public", file), join(staging, file));
    }

    for (const photo of photos) {
      for (const variant of photo.variants) {
        variant.url = await imageUrl(
          mediaKey(photo, variant),
          localMedia,
          staging,
        );
      }
    }
    await writePages(staging, orderPhotos(photos), themes);
    await writeFile(join(staging, ".nojekyll"), "");
    if (dryRun) return photos;
    await rm(output, { recursive: true, force: true });
    await rename(staging, output);
    console.log(
      `Built ${photos.length} ${localMedia === "demo/media" ? "demo photos" : "photos"} and ${themes.length} themes in ${output}/.`,
    );
    return photos;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] === import.meta.filename) await build();
