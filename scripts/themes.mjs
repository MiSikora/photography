import { readFile } from "node:fs/promises";
import { slugify } from "./catalog.mjs";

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
  const ids = new Map();
  const selected = photos.map((photo) => {
    const matches = matchThemes(photo.topics, map);
    for (const theme of matches) {
      if (!ids.has(theme)) ids.set(theme, new Set());
      ids.get(theme).add(photo.id);
    }
    // Even a rare theme can distinguish consecutive photographs.
    return { ...photo, themeSlugs: matches.map((theme) => theme.slug) };
  });
  const themes = [...map.values()].filter((theme) => ids.get(theme)?.size >= 3);
  return { photos: selected, themes };
}
