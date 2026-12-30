#!/usr/bin/env node
import { unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { confirm, input } from "@inquirer/prompts";
import { readCatalog, savePhoto } from "./catalog.mjs";
import { choosePhoto, chooseFeatured } from "./questions.mjs";
import { isRemoteSource } from "./storage.mjs";
import { addPhotos } from "./add.mjs";
import { publish } from "./publish.mjs";

const usage = `Usage:
  photo add [path]              Upload a JPEG or the JPEGs in a folder to R2
  photo add path --dry-run      Preview uploads and catalog changes
  photo edit [id]               Edit featured status
  photo remove [id]             Remove a photo from the gallery
  photo publish [--dry-run]     Build, commit metadata and push trunk

Matching photo IDs update automatically. Folders skip hidden files and subfolders.
Use --id with a single JPEG only.
Edit gallery.config.json to choose gallery themes.`;

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "-h" || command === "--help") {
    console.log(usage);
    return;
  }

  const cwd = process.cwd();
  process.chdir(resolve(import.meta.dirname, ".."));

  switch (command) {
    case "publish":
      return runPublish(args);
    case "add":
      return runAdd(args, cwd);
    case "edit":
    case "remove":
      return updatePhoto(command, args);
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

async function updatePhoto(command, args) {
  if (args.length > 1) throw new Error(usage);
  const catalog = await readCatalog();
  const photo = await choosePhoto(
    catalog.photos,
    args[0],
    command === "edit" ? "Edit photo" : "Remove photo",
  );
  if (command === "edit") {
    const featured = await chooseFeatured(photo);
    await savePhoto({ ...photo, featured });
  } else {
    const confirmed = await confirm({
      message: `Remove "${photo.id}" from the gallery? R2 files will be retained.`,
      default: false,
    });
    if (!confirmed) return;
    await unlink(`photos/${photo.id}.json`);
  }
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
