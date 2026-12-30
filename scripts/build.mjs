import { hash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { base, mediaOrigin } from "./config.mjs";
import { cache, glowKey, mediaKey, readCatalog } from "./catalog.mjs";
import { readThemeMap, selectGallery } from "./themes.mjs";
import {
  faviconLink,
  renderPage,
  renderGallery,
  renderPhotoPage,
} from "./render.mjs";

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

async function readerStyles(staging) {
  const fonts = "node_modules/@fontsource/source-serif-4";
  await copyFile(join(fonts, "LICENSE"), join(staging, "font-LICENSE.txt"));
  let css = await readFile("public/reader.css", "utf8");
  for (const font of [
    "latin-400-italic",
    "latin-ext-400-italic",
    "latin-600-italic",
  ]) {
    const file = `source-serif-4-${font}.woff2`;
    const data = await readFile(join(fonts, "files", file), "base64");
    css = css.replace(`./${font}.woff2`, `data:font/woff2;base64,${data}`);
  }
  return css;
}

async function writeAssets(staging, hasVerse) {
  async function asset(file, imports = []) {
    let text = await readFile(join("public", file), "utf8");
    if (file === "style.css" && hasVerse) text += await readerStyles(staging);
    await writeFile(join(staging, file), text);
    for (const [source, target] of imports) {
      text = text.replaceAll(`"./${source}"`, `"./${target}"`);
    }
    const ext = extname(file);
    const id = hash("sha256", text).slice(0, 16);
    const name = `${file.slice(0, -ext.length)}.${id}${ext}`;
    await writeFile(join(staging, name), text);
    return name;
  }

  await copyFile(join("public", "favicon.svg"), join(staging, "favicon.svg"));
  const style = await asset("style.css");
  const layout = await asset("layout.js");
  const navigation = await asset("navigation.js");
  const glow = await asset("glow.js");
  const eye = await asset("eye.js");
  const reader = await asset("reader.js", [
    ["navigation.js", navigation],
    ["glow.js", glow],
    ["eye.js", eye],
  ]);
  const gallery = await asset("gallery.js", [
    ["glow.js", glow],
    ["reader.js", reader],
    ["eye.js", eye],
    ["layout.js", layout],
    ["navigation.js", navigation],
  ]);
  return { style, layout, gallery, hasVerse, reader: hasVerse && reader };
}

async function writePages(staging, photos, themes, assets) {
  const markup = renderGallery({ photos, themes }, assets.hasVerse);
  await writeFile(join(staging, "index.html"), renderPage(markup, assets));
  const fragment = `gallery.${hash("sha256", markup).slice(0, 16)}.html`;
  await writeFile(join(staging, fragment), markup);
  for (const photo of photos) {
    const directory = join(staging, photo.id);
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, "index.html"),
      renderPhotoPage(photo, assets, fragment),
    );
  }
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
    const assets = await writeAssets(
      staging,
      photos.some((photo) => photo.verse?.trim()),
    );

    for (const photo of photos) {
      if (localMedia !== "demo/media")
        photo.glowUrl = await imageUrl(glowKey(photo), localMedia, staging);
      for (const variant of photo.variants) {
        variant.url = await imageUrl(
          mediaKey(photo, variant),
          localMedia,
          staging,
        );
      }
    }
    await writePages(staging, photos, themes, assets);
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
