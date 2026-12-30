import { base } from "./config.mjs";

const title = "Photography";
export const faviconLink = `<link rel="icon" type="image/svg+xml" sizes="any" href="${base}/favicon.svg">`;

const entities = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => entities[char]);
}

function icon(path) {
  return `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

const close = icon("m6 6 12 12M6 18 18 6");
const previous = icon("M20 12H4m6-6-6 6 6 6");
const next = icon("M4 12h16m-6-6 6 6-6 6");

function renderTile(photo, index, total) {
  const { variants } = photo;
  const { url, width, height } = variants.at(-1);
  const src = escapeHtml(url);
  const alt = photo.alt || `Photo ${index + 1} of ${total}`;
  const srcset = variants
    .map((variant) => `${variant.url} ${variant.width}w`)
    .join(", ");
  return `<a class="tile" data-photo="${escapeHtml(photo.id)}" href="${base}/${photo.id}" style="--ratio:${width} / ${height}">
      <img src="${src}" srcset="${escapeHtml(srcset)}"
        sizes="(max-width: 540px) 92vw, 35vw" width="${width}" height="${height}"
        alt="${escapeHtml(alt)}" loading="${index < 3 ? "eager" : "lazy"}" decoding="async">
    </a>`;
}

function renderLinks(items) {
  return items
    .map(
      ({ name, slug, ids }) =>
        `<a href="${base}/?theme=${slug}" data-theme="${slug}" data-photos="${ids.join(" ")}">${escapeHtml(name)}</a>`,
    )
    .join("\n");
}

function renderThemes(themes) {
  if (!themes.length) return "";
  const groups = Map.groupBy(themes, (theme) => theme.group);
  const panels = [];
  let rail;
  if (themes.length <= 6 || groups.size === 1) {
    const sorted = themes.toSorted((a, b) =>
      a.name.localeCompare(b.name, "en"),
    );
    rail = renderLinks(sorted);
  } else {
    const buttons = [];
    for (const [name, items] of groups) {
      const id = "themes-" + buttons.length;
      buttons.push(
        `<button aria-expanded="false" aria-controls="${id}">${escapeHtml(name)}<span></span></button>`,
      );
      panels.push(
        `<div class="theme-panel" id="${id}" hidden>${renderLinks(items)}</div>`,
      );
    }
    rail = buttons.join("\n");
  }

  return `<nav class="themes" aria-label="Themes">
 <a class="all" href="${base}/" aria-current="page">All photos</a>
 <div class="theme-rail">${rail}</div>
 ${panels.join("\n")}
 </nav>`;
}

export function renderPage(
  body,
  { style = "style.css", layout = "layout.js", gallery = "gallery.js" } = {},
) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  ${faviconLink}
  <link rel="stylesheet" href="${base}/${style}">
  <link rel="modulepreload" href="${base}/${layout}">
  <script>
    // Keep the fallback grid out of the first frame while the modules load.
    document.documentElement.classList.add("preparing");
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.classList.remove("preparing");
    });
  </script>
  <script type="module" src="${base}/${gallery}"></script>
</head>
<body>
${body}
</body>
</html>
`;
}

export function renderGallery({ photos, themes }) {
  const tiles = photos
    .map((photo, i) => renderTile(photo, i, photos.length))
    .join("\n");

  return `  ${renderThemes(themes)}
  <main class="frame">
    <h1 class="visually-hidden">${title}</h1>
    ${tiles ? `<div class="gallery">${tiles}</div>` : '<p class="empty">No photos yet.</p>'}
  </main>
  ${
    tiles
      ? `<dialog class="viewer" aria-label="Photo viewer">
    <button class="copy" type="button" aria-label="Copy photo link" title="Copy photo link">
      ${icon("M10 7l3-3a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8")}
    </button>
    <span class="copy-status" role="status"></span>
    <button class="close" type="button" aria-label="Close viewer" autofocus>${close}</button>
    <button class="previous" type="button" aria-label="Previous photo">${previous}</button>
    <button class="next" type="button" aria-label="Next photo">${next}</button>
  </dialog>`
      : ""
  }`;
}

export function renderPhotoPage(photo, { style, gallery }, fragment) {
  const src = escapeHtml(photo.variants.at(-1).url);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  ${faviconLink}
  <link rel="canonical" href="https://mehow.io${base}/${photo.id}">
  <meta property="og:image" content="${src}">
  <link rel="stylesheet" href="${base}/${style}">
  <link rel="preload" as="fetch" crossorigin href="${base}/${fragment}">
  <script type="module" src="${base}/${gallery}"></script>
</head>
<body>
  <a class="photo-entry" data-gallery="${base}/${fragment}" href="${base}/">
    <img src="${src}" alt="${escapeHtml(photo.alt || title)}" fetchpriority="high">
  </a>
</body>
</html>
`;
}
