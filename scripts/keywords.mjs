import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

function values(field) {
  return [field]
    .flat()
    .filter((value) => typeof value === "string" && value.trim());
}

export function extractKeywords(tags) {
  const hierarchicalSubject = values(tags.HierarchicalSubject);
  const paths = [
    ...hierarchicalSubject,
    ...values(tags.Subject),
    ...values(tags.Keywords),
  ]
    .map((value) =>
      value
        .split("|")
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .filter((parts) => parts.length);
  const parents = new Set();
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      parents.add(path.slice(0, i).join("|").toLowerCase());
      parents.add(path[i - 1].toLowerCase());
    }
  }

  // Capture One can repeat each parent and its leaf in all three fields.
  const topics = new Map();
  for (const path of paths) {
    if (parents.has(path.join("|").toLowerCase())) continue;
    const name = path.at(-1);
    const key = name.toLowerCase();
    if (!topics.has(key)) topics.set(key, name);
  }
  return { topics: [...topics.values()], hierarchicalSubject };
}

export async function readJpegMetadata(file) {
  const { stdout } = await run("exiftool", [
    "-json",
    "-FileType",
    "-File:ImageWidth",
    "-File:ImageHeight",
    "-Warning",
    "-XMP-dc:Subject",
    "-XMP-lr:HierarchicalSubject",
    "-IPTC:Keywords",
    file,
  ]);
  const [tags] = JSON.parse(stdout);
  if (tags.Error || tags.Warning) throw new Error(tags.Error || tags.Warning);
  if (tags.FileType !== "JPEG") throw new Error("Expected JPEG image data");
  return {
    width: tags.ImageWidth,
    height: tags.ImageHeight,
    keywords: extractKeywords(tags),
  };
}
