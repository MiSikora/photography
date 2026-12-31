const html = document.documentElement;
const locales = JSON.parse(document.getElementById("locales").textContent);
const requested = new URLSearchParams(location.search).get("lang");
const preferred = navigator.language.toLowerCase().split("-")[0];
if (Object.hasOwn(locales, requested)) html.dataset.language = requested;
html.lang =
  html.dataset.language ||
  (Object.hasOwn(locales, preferred) ? preferred : "en");

async function load(language) {
  const response = await fetch(locales[language]);
  if (!response.ok) throw new Error(`Cannot load locale: ${language}`);
  return response.json();
}

const translations = await load(html.lang).catch((error) => {
  if (html.lang === "en") throw error;
  html.lang = "en";
  return load("en");
});

export function localize(key, values = {}) {
  if (!Object.hasOwn(translations, key))
    throw new Error(`Missing translation for "${key}"`);
  return translations[key].replace(
    /\{(\w+)\}/g,
    (placeholder, name) => values[name] ?? placeholder,
  );
}

export function localizePage(root) {
  const override = html.dataset.language;
  if (override) {
    for (const link of root.querySelectorAll("a[href]")) {
      const url = new URL(link.getAttribute("href"), document.baseURI);
      url.searchParams.set("lang", override);
      link.href = url.href;
    }
  }

  const entry = root.querySelector("[data-entry-alt]");
  if (entry) entry.alt = localize("gallery_title");
  for (const element of root.querySelectorAll("[data-localize]")) {
    // Group buttons keep their nested span for the selected theme.
    element.firstChild.data = localize(element.dataset.localize);
  }
  for (const element of root.querySelectorAll("[data-localize-label]")) {
    element.setAttribute("aria-label", localize(element.dataset.localizeLabel));
  }
  for (const element of root.querySelectorAll("[data-localize-title]")) {
    element.title = localize(element.dataset.localizeTitle);
  }
  const tiles = root.querySelectorAll(".tile");
  tiles.forEach((tile, index) => {
    const image = tile.querySelector("img[data-numbered]");
    if (image)
      image.alt = localize("photo_number", {
        index: index + 1,
        total: tiles.length,
      });
  });
}
