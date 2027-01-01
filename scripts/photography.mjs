#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { confirm, input, search } from "@inquirer/prompts";
import { readCatalog } from "./catalog.mjs";
import { isRemoteSource } from "./storage.mjs";
import { addPhotos } from "./add.mjs";
import { publish } from "./publish.mjs";
import { runSheet } from "./print-sheet.mjs";

const usage = `Usage:
  photo backup [status|restore] Back up or restore photos and the Capture One catalog
  photo sheet -i dir -o out.tif Create a print sheet from six images
  photo add [path]              Upload a JPEG or the JPEGs in a folder to R2
  photo add path --dry-run      Preview uploads and catalog changes
  photo edit                    Open Photography to edit stars, alt text and verses
  photo remove [id]             Remove a photo from the gallery
  photo publish [--dry-run]     Build, commit metadata and push trunk

Run photo <command> --help for details.`;

const commandHelp = {
  add: `photo add [path] [--id ID] [--dry-run]

Import a JPEG or folder. Originals are private on R2. Public copies become
available immediately. Folders skip hidden files and subfolders.
Matching IDs update automatically and preserve stars, alt text and verses.

  --id ID    Set the ID for a single JPEG.
  --dry-run  Preview uploads and catalog changes.`,
  edit: `photo edit

Open Photography to edit stars, alt text and verses. Review & Sync saves locally.
In Before You See, filter by With verse or Without verse. Enter a short Polish
text in Verse. Sync preserves line breaks. Clear the field to remove the photo
from the reader. The gallery shows the eye when any photo has a verse.`,
  remove: `photo remove [id]

Choose a photo or specify its ID. Confirm to remove it from the local catalog.
Public copies remain accessible on R2. Run photo publish to update the gallery.`,
  publish: `photo publish [--dry-run]

Build the gallery, commit metadata and push trunk. All photo keywords are public.
Use --dry-run to preview changes.`,
};

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "-h" || command === "--help") {
    console.log(usage);
    return;
  }

  if (command === "backup") {
    const { runBackup } = await import("./backup.mjs");
    return runBackup(args);
  }
  if (command === "sheet") return runSheet(args);
  if (Object.hasOwn(commandHelp, command)) {
    for (const arg of args) {
      if (arg === "--") break;
      if (arg === "-h" || arg === "--help")
        return console.log(commandHelp[command]);
    }
  }
  const cwd = process.cwd();
  process.chdir(resolve(import.meta.dirname, ".."));

  switch (command) {
    case "publish":
      return runPublish(args);
    case "add":
      return runAdd(args, cwd);
    case "edit":
      return runEdit(args);
    case "remove":
      return runRemove(args);
    default:
      throw new Error(usage);
  }
}

function runPublish(args) {
  const { values } = parseArgs({
    args,
    options: { "dry-run": { type: "boolean" } },
  });
  return publish(values["dry-run"] ?? false);
}

async function runAdd(args, cwd) {
  for (const arg of args) {
    if (arg === "--") break;
    if (/^--(alt|replace)(=|$)/.test(arg))
      throw new Error(
        "Remove --replace and --alt. Updates are automatic. Edit alt text in the Mac app.",
      );
  }
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      id: { type: "string" },
      "dry-run": { type: "boolean" },
    },
  });
  if (positionals.length > 1) throw new Error(usage);
  const path =
    positionals[0] ??
    (await input({ message: "JPEG or folder path", required: true }));
  const source = isRemoteSource(path)
    ? path
    : resolve(cwd, path.replace(/^~\//, homedir() + "/"));
  return addPhotos(source, values);
}

function runEdit(args) {
  if (args.length) throw new Error("Usage: photo edit");
  const app = resolve(homedir(), "Applications/Photography.app");
  if (!existsSync(app))
    throw new Error(
      "Install Photography from the checkout with: make -C app install",
    );
  execFileSync("/usr/bin/open", [app]);
}

async function choosePhoto(photos, id) {
  if (!photos.length) throw new Error("The gallery is empty.");
  if (id) {
    const photo = photos.find((photo) => photo.id === id);
    if (!photo) throw new Error(`Unknown photo: ${id}`);
    return photo;
  }
  return search({
    message: "Remove photo",
    source(term = "") {
      return photos
        .map((photo) => ({
          name: [photo.id, ...photo.topics].join(" · "),
          value: photo,
        }))
        .filter((choice) =>
          choice.name.toLowerCase().includes(term.toLowerCase()),
        );
    },
  });
}

async function runRemove(args) {
  if (args.length > 1) throw new Error(usage);
  const { photos } = await readCatalog();
  const photo = await choosePhoto(photos, args[0]);
  const confirmed = await confirm({
    message: `Remove "${photo.id}" from the gallery? R2 files will be retained.`,
    default: false,
  });
  if (!confirmed) return;
  await unlink(`photos/${photo.id}.json`);
  console.log("Run photo publish to update the gallery.");
}

try {
  await main();
} catch (error) {
  if (error.name === "ExitPromptError") {
    process.exitCode = 130;
  } else {
    console.error(error.message);
    process.exitCode = 1;
  }
}
