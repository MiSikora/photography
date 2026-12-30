import { readFile } from "node:fs/promises";
import { slugify } from "./catalog.mjs";
import { orderPhotos } from "./order.mjs";

export const themeMapPath = "gallery.config.json";

export function parseThemeMap(config) {
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error("Expected an object mapping theme groups to keyword lists");

  const groups = new Set();
  const themes = new Map();
  const slugs = new Map();
  for (const [heading, names] of Object.entries(config)) {
    const group = heading.trim();
    if (!group || groups.has(group.toLowerCase()) || !Array.isArray(names))
      throw new Error(`Invalid or repeated theme group "${heading}"`);
    groups.add(group.toLowerCase());

    for (const value of names) {
      const name = typeof value === "string" ? value.trim() : "";
      const slug = slugify(name);
      if (!slug) throw new Error(`Invalid theme "${value}" in "${group}"`);
      const other = slugs.get(slug);
      if (other)
        throw new Error(
          `Ambiguous themes "${other.group} | ${other.name}" and "${group} | ${name}"`,
        );
      const theme = { group, name, slug };
      themes.set(name.toLowerCase(), theme);
      slugs.set(slug, theme);
    }
  }
  return themes;
}

export async function readThemeMap(path = themeMapPath) {
  const text = await readFile(path, "utf8");
  return parseThemeMap(JSON.parse(text));
}

export function matchThemes(topics, map) {
  return [
    ...new Set(
      topics.map((name) => map.get(name.trim().toLowerCase())).filter(Boolean),
    ),
  ];
}

export function selectGallery(photos, map) {
  const members = new Map([...map.values()].map((theme) => [theme, []]));
  for (const photo of photos) {
    for (const theme of matchThemes(photo.topics, map)) {
      members.get(theme).push(photo);
    }
  }

  const themes = [];
  for (const [theme, group] of members) {
    if (group.length >= 3)
      themes.push({
        ...theme,
        ids: orderPhotos(group).map((photo) => photo.id),
      });
  }
  return { photos: orderPhotos(photos), themes };
}
