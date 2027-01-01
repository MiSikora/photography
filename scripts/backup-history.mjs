import { readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { when, DATABASE, DATED, confirm } from "./backup-common.mjs";

const SNAPSHOT_ID = /^[a-f0-9]{64}$/;
const DAY = 86400;

function photoRoot(paths) {
  if (paths.some((path) => !isAbsolute(path) || path.split("/").includes("..")))
    return null;
  const originals = paths.filter((path) =>
    path.endsWith("/Photography/Originals"),
  );
  if (originals.length !== 1) return null;
  const root = dirname(originals[0]);
  const copies = join(root, "Backups/Photography");
  const databases = paths.filter(
    (path) =>
      basename(path) === DATABASE &&
      dirname(dirname(path)) === copies &&
      DATED.test(basename(dirname(path))),
  );
  if (databases.length !== 1) return null;
  const allowed = new Set([
    originals[0],
    databases[0],
    join(dirname(databases[0]), "Adjustments"),
  ]);
  // Earlier versions also backed up these Capture One settings.
  const library = join(
    dirname(root),
    "Library/Application Support/Capture One",
  );
  for (const path of paths) {
    if (allowed.has(path)) continue;
    if (
      dirname(path) !== library ||
      !/^(Styles|Style Brushes|Presets[0-9]*)$/.test(basename(path))
    ) {
      return null;
    }
  }
  return root;
}

function completion(id, tags, now) {
  if (!tags.includes("photo")) return null;
  if (tags.length === 1) {
    const path = join(homedir(), ".local/state/photo-backup", id);
    try {
      if (!statSync(path).isFile() || realpathSync(path) !== path) return null;
      const text = readFileSync(path, "utf8").trim();
      if (!/^[+]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[+-]?[0-9]+)?$/i.test(text))
        return null;
      const value = Number(text);
      return value >= 1 && value <= now ? Math.floor(value) : null;
    } catch {
      return null;
    }
  }
  if (tags.length !== 2) return null;
  const marker = tags.find((tag) => /^completed-[0-9]{1,12}$/.test(tag));
  if (!marker) return null;
  const value = Number(marker.slice("completed-".length));
  return value > 0 && value <= now ? value : null;
}

export async function snapshots(repo, ...ids) {
  const items = JSON.parse(
    await repo.run(["snapshots", "--json", ...ids], { capture: true }),
  );
  const now = Date.now() / 1000;
  return items.map(({ id, time, hostname, paths, tags, tree }) => {
    if (typeof id !== "string" || !SNAPSHOT_ID.test(id)) {
      throw new Error("Restic returned an invalid snapshot ID.");
    }
    const root = photoRoot(paths);
    return {
      id,
      time,
      host: hostname,
      paths,
      tags: tags ?? [],
      tree,
      root,
      originals: root ? join(root, "Originals") : null,
      completed: root && tags ? completion(id, tags, now) : null,
    };
  });
}

export function confirmed(items) {
  return items
    .filter((item) => item.completed !== null)
    .sort((a, b) => {
      if (a.completed !== b.completed) return b.completed - a.completed;
      if (a.time !== b.time) return a.time < b.time ? 1 : -1;
      return b.id.localeCompare(a.id);
    });
}

function expired(items, now) {
  const older = confirmed(items).filter(
    (item) => item.completed < now - 90 * DAY,
  );
  // Keep every snapshot tied for the most recent completion before the cutoff.
  return older.filter((item) => item.completed < older[0].completed);
}

export function status(items) {
  const verified = confirmed(items);
  console.log(
    "Last successful backup:",
    verified.length ? when(verified[0].completed) : "none confirmed",
  );
  console.log(`Verified backups: ${verified.length}`);
  if (verified.length !== items.length) {
    console.log(
      `Unconfirmed or unrelated snapshots left untouched: ${items.length - verified.length}`,
    );
  }
  console.log(
    `Expired backups eligible for removal: ${expired(items, Date.now() / 1000).length}`,
  );
}

export async function verifyFiles(repo, snapshot, plan) {
  const remaining = new Map(plan.filesizes);
  await repo.list([snapshot.id], (row) => {
    if (row.type === "file") {
      if (remaining.get(row.path) !== row.size || !remaining.delete(row.path)) {
        throw new Error(
          `Unexpected file or size in backup: ${row.path}. Local copies kept.`,
        );
      }
    } else if (row.type != null && row.type !== "dir") {
      throw new Error("Unexpected entry in backup. Local copies kept.");
    }
  });
  if (remaining.size) {
    throw new Error(
      `Missing file in backup: ${remaining.keys().next().value}. Local copies kept.`,
    );
  }
}

export async function tagVerified(repo, snapshot, timestamp) {
  const marker = `completed-${timestamp}`;
  const output = await repo.run(
    ["tag", "--json", "--add", marker, snapshot.id],
    { capture: true },
  );
  const changes = output
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  const ids = changes
    .filter(
      (row) =>
        row.message_type === "changed" && row.old_snapshot_id === snapshot.id,
    )
    .map((row) => row.new_snapshot_id);
  if (
    ids.length !== 1 ||
    typeof ids[0] !== "string" ||
    !SNAPSHOT_ID.test(ids[0])
  ) {
    throw new Error(
      "Restic could not confirm the tagged snapshot. Local copies kept.",
    );
  }
  const found = await snapshots(repo, ids[0]);
  if (found.length !== 1) {
    throw new Error(
      "Restic could not find the tagged snapshot. Local copies kept.",
    );
  }
  const tagged = found[0];
  if (
    tagged.id !== ids[0] ||
    tagged.tree !== snapshot.tree ||
    !isDeepStrictEqual(tagged.paths, snapshot.paths) ||
    tagged.completed !== timestamp ||
    !isDeepStrictEqual(new Set(tagged.tags), new Set(["photo", marker]))
  ) {
    throw new Error(
      "Restic could not verify the completion tag. Local copies kept.",
    );
  }
  return tagged;
}

export async function pruneExpired(repo, items) {
  const now = Date.now() / 1000;
  const selected = expired(items, now);
  if (!selected.length) return;
  console.log(
    `Expired R2 backups: ${selected.length}. The last backup before the 90-day cutoff stays.`,
  );
  for (const item of selected) {
    console.log(
      `  ${when(item.completed)}  ${item.host}  ${item.id.slice(0, 8)}`,
    );
  }
  if (!(await confirm("Remove expired backups from R2?", false))) {
    console.log("Expired backups kept.");
    return;
  }
  await repo.run(["check", "--quiet"]);
  const current = await snapshots(repo);
  const ids = (list) => new Set(list.map((item) => item.id));
  if (
    !isDeepStrictEqual(ids(current), ids(items)) ||
    !isDeepStrictEqual(expired(current, now), selected)
  ) {
    throw new Error("The snapshot list changed. Expired backups kept.");
  }
  await repo.run(["forget", "--quiet", ...selected.map((item) => item.id)]);
  await repo.run(["prune", "--quiet"]);
  await repo.run(["check", "--quiet"]);
  console.log("Expired backups removed. Repository check passed.");
}
