import { eyeFrames } from "../public/eye.js";
import translations from "../public/translations.json" with { type: "json" };
import { slugify } from "./catalog.mjs";
import { localeUrls } from "./locales.mjs";
import { base } from "./config.mjs";

const faviconLink = `<link rel="icon" type="image/svg+xml" sizes="any" href="${base}/favicon.svg">`;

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

function label(key, withTitle = false) {
  const text = escapeHtml(translations[key].en);
  const title = withTitle
    ? ` data-localize-title="${key}" title="${text}"`
    : "";
  return `data-localize-label="${key}" aria-label="${text}"${title}`;
}

// Custom Lightroom keywords can be shown before a translation is added.
function themeText(prefix, slug, name) {
  const key = prefix + "_" + slug.replaceAll("-", "_");
  return {
    attribute: translations[key] ? ` data-localize="${key}"` : "",
    text: escapeHtml(translations[key]?.en ?? name),
  };
}

function svg(content, size) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
}

function icon(path) {
  return svg(`<path d="${path}"/>`, 21);
}

const close = icon("m6 6 12 12M6 18 18 6");
const previous = icon("M20 12H4m6-6-6 6 6 6");
const next = icon("M4 12h16m-6-6 6 6-6 6");

function renderBackdrop({ mini, miniUrl }) {
  if (!miniUrl) return "";
  const { brightness, saturation, accent } = mini;
  const params = [brightness, saturation];
  if (accent)
    params.push(
      accent.opacity,
      accent.radius,
      ...accent.color,
      accent.x,
      accent.y,
    );
  return ` data-mini="${escapeHtml(miniUrl)}" data-auto="${JSON.stringify(params)}"`;
}

function renderTile(photo, index, total) {
  const { variants } = photo;
  const { url, width, height } = variants.at(-1);
  const src = escapeHtml(url);
  const verse = photo.verse?.trim()
    ? ` data-verse="${escapeHtml(photo.verse)}"`
    : "";
  const alt =
    photo.alt ||
    translations.photo_number.en
      .replace("{index}", index + 1)
      .replace("{total}", total);
  const srcset = variants
    .map((variant) => `${variant.url} ${variant.width}w`)
    .join(", ");
  return `<a class="tile" data-photo="${escapeHtml(photo.id)}"${verse}${renderBackdrop(photo)} href="${base}/${photo.id}" style="--ratio:${width} / ${height}">
      <img src="${src}" srcset="${escapeHtml(srcset)}"
        sizes="(max-width: 540px) 92vw, 35vw" width="${width}" height="${height}"
        alt="${escapeHtml(alt)}"${photo.alt ? "" : " data-numbered"} loading="${index < 3 ? "eager" : "lazy"}" decoding="async">
    </a>`;
}

function renderLinks(items) {
  return items
    .map(({ name, slug, ids }) => {
      const { attribute, text } = themeText("theme", slug, name);
      return `<a href="${base}/?theme=${slug}" data-theme="${slug}" data-photos="${ids.join(" ")}"${attribute}>${text}</a>`;
    })
    .join("\n");
}

function renderThemes(themes, hasVerse) {
  if (!themes.length && !hasVerse) return "";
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
      const { attribute, text } = themeText("group", slugify(name), name);
      buttons.push(
        `<button aria-expanded="false" aria-controls="${id}"${attribute}>${text}<span></span></button>`,
      );
      panels.push(
        `<div class="theme-panel" id="${id}" hidden>${renderLinks(items)}</div>`,
      );
    }
    rail = buttons.join("\n");
  }

  return `<nav class="themes" ${label("gallery_themes")}>
 <a data-localize="gallery_all" class="all" href="${base}/" aria-current="page">${escapeHtml(translations.gallery_all.en)}</a>
 <div class="theme-rail">${rail}</div>
 ${panels.join("\n")}
 ${hasVerse ? `<button class="verse-entry" title="Posy" aria-label="Posy" aria-haspopup="dialog">${svg(eyeFrames.at(-1), 25)}</button>` : ""}
 </nav>`;
}

function renderTitle(key) {
  return `<title data-localize="${key}">${escapeHtml(translations[key].en)}</title>
  <script type="application/json" id="locales">${JSON.stringify(localeUrls)}</script>
  ${faviconLink}`;
}

export function renderPage(
  body,
  {
    style = "style.css",
    layout = "layout.js",
    gallery = "gallery.js",
    reader,
  } = {},
) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${renderTitle("gallery_title")}
  <link rel="stylesheet" href="${base}/${style}">
  <link rel="modulepreload" href="${base}/${gallery}">
  <link rel="modulepreload" href="${base}/${layout}">
  ${reader ? `<link rel="modulepreload" href="${base}/${reader}">` : ""}
  <script>
    // Keep the fallback grid out of the first frame while the modules load.
    document.documentElement.classList.add("preparing");
  </script>
  <script type="module">
    try {
      await import("${base}/${gallery}");
    } finally {
      document.documentElement.classList.remove("preparing");
    }
  </script>
</head>
<body>
${body}
</body>
</html>
`;
}

function renderReader() {
  return `<dialog class="reader" aria-label="Posy" closedby="none">
    <button class="turn" autofocus aria-describedby="reading"></button>
    <span id="reading" class="visually-hidden" aria-live="polite" aria-atomic="true"></span>
    <div class="epilogue leaf" inert>
      <div>
        <button data-localize="posy_next">${escapeHtml(translations.posy_next.en)}</button>
        <button data-localize="posy_end">${escapeHtml(translations.posy_end.en)}</button>
      </div>
    </div>
    <button class="leave" ${label("posy_close")}>${close}</button>
    <nav ${label("posy_poems")}>
      <button ${label("posy_previous_poem")}>${previous}</button>
      <button ${label("posy_next_poem")}>${next}</button>
    </nav>
  </dialog>`;
}

export function renderGallery({ photos, themes }, hasVerse) {
  const tiles = photos
    .map((photo, i) => renderTile(photo, i, photos.length))
    .join("\n");

  return `  ${renderThemes(themes, hasVerse)}
  <main class="frame">
    <h1 data-localize="gallery_title" class="visually-hidden">${escapeHtml(translations.gallery_title.en)}</h1>
    ${tiles ? `<div class="gallery">${tiles}</div>` : `<p data-localize="gallery_empty" class="empty">${escapeHtml(translations.gallery_empty.en)}</p>`}
  </main>
  ${
    tiles
      ? `<dialog class="viewer" ${label("viewer_title")}>
    <button class="copy" type="button" ${label("viewer_copy_link", true)}>
      ${icon("M10 7l3-3a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8")}
    </button>
    <span class="copy-status" role="status"></span>
    <button class="close" type="button" ${label("viewer_close")} autofocus>${close}</button>
    <button class="previous" type="button" ${label("viewer_previous")}>${previous}</button>
    <button class="read-poem" type="button" ${label("viewer_read_poem")} disabled>${svg(eyeFrames[0], 25)}</button>
    <button class="next" type="button" ${label("viewer_next")}>${next}</button>
  </dialog>
  ${hasVerse ? renderReader() : ""}`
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
  ${renderTitle("gallery_title")}
  <link rel="canonical" href="https://mehow.io${base}/${photo.id}">
  <meta property="og:image" content="${src}">
  <link rel="stylesheet" href="${base}/${style}">
  <link rel="preload" as="fetch" crossorigin href="${base}/${fragment}">
  <script type="module" src="${base}/${gallery}"></script>
</head>
<body>
  <a class="photo-entry" data-gallery="${base}/${fragment}" href="${base}/">
    <img src="${src}" alt="${escapeHtml(photo.alt || translations.gallery_title.en)}"${photo.alt ? "" : " data-entry-alt"} fetchpriority="high">
  </a>
</body>
</html>
`;
}

export function renderRedirect({ slug, language } = {}) {
  const url = slug ? `${base}/?theme=${slug}` : `${base}/`;
  const linkKey = slug ? "gallery_title" : "gallery_all";
  const redirect = `const url = new URL(document.querySelector("a").href);
      const lang = new URLSearchParams(location.search).get("lang");
      if (lang) url.searchParams.set("lang", lang);
      location.replace(url);`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${renderTitle(slug ? "gallery_title" : "not_found_title")}
  ${slug ? `<noscript><meta http-equiv="refresh" content="0;url=${url}"></noscript>` : ""}
</head>
<body>
  ${slug ? "" : `<h1 data-localize="not_found_heading">${escapeHtml(translations.not_found_heading.en)}</h1>`}
  <a data-localize="${linkKey}" href="${url}">${escapeHtml(translations[linkKey].en)}</a>
  ${
    slug
      ? `<script>${redirect}</script>`
      : `<script type="module">
    const path = location.pathname;
    if (path.startsWith("${base}/themes/") && /^[a-z0-9-]+[/]?$/.test(path.slice("${base}/themes/".length))) {
      ${redirect}
    } else {
      document.body.hidden = true;
      try {
        const { localizePage } = await import("${base}/${language}");
        localizePage(document);
      } finally {
        document.body.hidden = false;
      }
    }
  </script>`
  }
</body>
</html>`;
}
