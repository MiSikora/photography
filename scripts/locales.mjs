import { hash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import translations from "../public/translations.json" with { type: "json" };
import { base } from "./config.mjs";

const languages = new Set([
  "en",
  "pl",
  ...Object.values(translations).flatMap(Object.keys),
]);
const locales = {};

function placeholders(value) {
  return (value.match(/\{\w+\}/g) ?? []).sort().join();
}

for (const language of languages) {
  if (!/^[a-z]{2,3}$/.test(language))
    throw new Error(`Invalid language: ${language}`);
  const messages = {};
  for (const [key, entry] of Object.entries(translations)) {
    const text = entry[language];
    if (typeof text !== "string" || !text.trim())
      throw new Error(`Missing translation: ${key} (${language})`);
    if (placeholders(text) !== placeholders(entry.en))
      throw new Error(`Mismatched placeholders: ${key} (${language})`);
    messages[key] = text;
  }
  const content = JSON.stringify(messages);
  const id = hash("sha256", content).slice(0, 16);
  locales[language] = { file: `${language}.${id}.json`, content };
}

export const localeUrls = Object.fromEntries(
  Object.entries(locales).map(([language, { file }]) => [
    language,
    `${base}/locales/${file}`,
  ]),
);

export async function writeLocales(staging) {
  const directory = join(staging, "locales");
  await mkdir(directory);
  for (const { file, content } of Object.values(locales))
    await writeFile(join(directory, file), content);
}
