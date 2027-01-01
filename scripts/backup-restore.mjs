import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import {
  local,
  when,
  photographyRoot,
  confirm,
  ask,
} from "./backup-common.mjs";

function indexOfChoice(value, count) {
  if (!/^\+?\d+$/.test(value)) return;
  const number = Number(value);
  if (number >= 1 && number <= count) return number - 1;
}

function choose(prompt, count, fallback = "") {
  return ask(
    prompt,
    (value) => indexOfChoice(value || fallback, count),
    `Enter a number from 1 to ${count}.`,
  );
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function searchTerm(value) {
  if (!value) return;
  if (datePattern.test(value)) {
    const date = new Date(value);
    if (!date.getUTCFullYear() || date.toISOString().slice(0, 10) !== value)
      return;
  }
  return value;
}

async function searchPhotos(repo, history) {
  const term = await ask(
    "Enter a shoot date (YYYY-MM-DD) or part of a filename:",
    searchTerm,
    "Enter a valid date or part of a filename.",
  );
  const byDate = datePattern.test(term);
  const matches = new Map();
  for (const snapshot of history) {
    const { id, originals } = snapshot;
    await repo.list(["--recursive", id, originals], (row) => {
      if (row.type !== "file") return;
      if (
        !row.path.startsWith(originals + "/") ||
        row.path.split("/").includes("..")
      ) {
        throw new Error("Restic returned a file outside Originals.");
      }
      const path = relative(originals, row.path);
      const name = basename(path);
      const matched = byDate
        ? name.startsWith(term.replaceAll("-", "")) ||
          dirname(path)
            .split("/")
            .some((part) => part.startsWith(term))
        : name.toLowerCase().includes(term.toLowerCase());
      const key = join("Originals", path);
      if (matched && !matches.has(key)) matches.set(key, snapshot);
    });
  }

  const groups = new Map();
  if (!matches.size) {
    console.log("No matching photos found.");
    return groups;
  }
  const paths = [...matches.keys()].sort();
  paths.forEach((path, i) => {
    console.log(
      `  ${i + 1}. ${path}  (backup ${when(matches.get(path).completed)})`,
    );
  });
  const selected = await ask(
    "Choose photos by number, separated by commas, or enter all:",
    (value) => {
      if (value.toLowerCase() === "all") return paths.keys();
      const indices = value
        .split(",")
        .map((n) => indexOfChoice(n.trim(), paths.length));
      if (!indices.includes(undefined)) return new Set(indices);
    },
    "Enter listed numbers separated by commas, or all.",
  );
  for (const index of selected) {
    const path = paths[index];
    const snapshot = matches.get(path);
    if (!groups.has(snapshot)) groups.set(snapshot, []);
    groups.get(snapshot).push(path);
  }
  return groups;
}

function restoreName() {
  const stamp = when(Date.now() / 1000)
    .replace(" ", "_")
    .replaceAll(":", "-");
  return `${stamp}_${randomUUID().slice(0, 8)}`;
}

export async function restore(repo, history) {
  if (!history.length) {
    console.log("No verified backups are available to restore.");
    return;
  }
  console.log(
    "1. Entire Photography library (Originals, catalog and adjustments)\n2. Catalog and adjustments\n3. Originals\n4. Selected photos",
  );
  const scope = await choose("What would you like to restore? [1-4]", 4);
  let groups;
  if (scope === 3) {
    groups = await searchPhotos(repo, history);
    if (!groups.size) return;
  } else {
    console.log("Verified backups, newest first:");
    history.forEach(({ completed, host, id }, i) => {
      console.log(`  ${i + 1}. ${when(completed)}  ${host}  ${id.slice(0, 8)}`);
    });
    const snapshot =
      history[await choose("Choose a backup [1]:", history.length, "1")];
    const paths = snapshot.paths
      .filter((path) => path.startsWith(snapshot.root + "/"))
      .filter(
        (path) =>
          scope === 0 || (scope === 2) === (path === snapshot.originals),
      )
      .map((path) => relative(snapshot.root, path));
    groups = new Map([[snapshot, paths]]);
  }

  const base = join(photographyRoot(), "Restore");
  if (!local(base)) {
    throw new Error(
      `Use a local restore directory without symbolic links: ${base}`,
    );
  }
  const target = join(base, restoreName());
  console.log(`Restore into a new folder: ${target}`);
  if (!(await confirm("Start restore?", true))) {
    console.log("Restore cancelled.");
    return;
  }
  if (!local(base)) {
    throw new Error(`The restore directory changed: ${base}`);
  }
  await mkdir(base, { recursive: true });
  await mkdir(target);
  console.log(`Restoring to ${target}`);
  for (const [snapshot, paths] of groups) {
    // Anchor literal Go glob patterns and bound argument size for large shoots.
    let flags = [];
    let size = 0;
    for (const [index, path] of paths.entries()) {
      const literal = "/" + path.replace(/[\\*?\[]/g, "\\$&");
      flags.push("--include", literal);
      size += Buffer.byteLength(literal) + 32;
      if (size < 60000 && index + 1 < paths.length) continue;
      await repo.run(
        [
          "restore",
          `${snapshot.id}:${snapshot.root}`,
          "--target",
          target,
          "--verify",
          "--overwrite",
          "never",
          ...flags,
        ],
        { capture: true },
      );
      flags = [];
      size = 0;
    }
  }
  console.log(`Restore verified. Your files are in ${target}`);
}
