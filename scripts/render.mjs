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

function renderTile(photo, index, total, slugs) {
  const { variants } = photo;
  const { url, width, height } = variants.at(-1);
  const src = escapeHtml(url);
  const alt = photo.alt || `Photo ${index + 1} of ${total}`;
  const srcset = variants
    .map((variant) => `${variant.url} ${variant.width}w`)
    .join(", ");
  const tags = photo.themeSlugs.filter((slug) => slugs.has(slug));
  return `<a class="tile" data-photo="${escapeHtml(photo.id)}" data-themes="${tags.join(" ")}" href="${src}" style="--ratio:${width} / ${height}">
      <img src="${src}" srcset="${escapeHtml(srcset)}"
        sizes="(max-width: 540px) 92vw, 35vw" width="${width}" height="${height}"
        alt="${escapeHtml(alt)}" loading="${index < 3 ? "eager" : "lazy"}" decoding="async">
    </a>`;
}

function renderLinks(items) {
  return items
    .map(
      ({ name, slug }) =>
        `<a href="${base}/?theme=${slug}" data-theme="${slug}">${escapeHtml(name)}</a>`,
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

export function renderPage({ photos, themes }) {
  const slugs = new Set(themes.map((t) => t.slug));
  const tiles = photos
    .map((photo, i) => renderTile(photo, i, photos.length, slugs))
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  ${faviconLink}
  <link rel="stylesheet" href="${base}/style.css">
  <link rel="modulepreload" href="${base}/layout.js">
  <script>
    // Keep the fallback grid out of the first frame while the modules load.
    document.documentElement.classList.add("preparing");
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.classList.remove("preparing");
    });
  </script>
  <script type="module" src="${base}/gallery.js"></script>
</head>
<body>
  ${renderThemes(themes)}
  <main class="frame">
    <h1 class="visually-hidden">${title}</h1>
    ${tiles ? `<div class="gallery">${tiles}</div>` : '<p class="empty">No photos yet.</p>'}
  </main>
  ${
    tiles
      ? `<dialog class="viewer" aria-label="Photo viewer">
    <button class="copy" type="button" aria-label="Copy photo link" title="Copy photo link">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M10 7l3-3a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8"/>
      </svg>
    </button>
    <span class="copy-status" role="status"></span>
    <button class="close" type="button" aria-label="Close viewer" autofocus>×</button>
    <button class="previous" type="button" aria-label="Previous photo">←</button>
    <img alt="">
    <button class="next" type="button" aria-label="Next photo">→</button>
  </dialog>`
      : ""
  }
</body>
</html>
`;
}
