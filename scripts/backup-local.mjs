import {
  lstatSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { local, photographyRoot, DATABASE, DATED } from "./backup-common.mjs";

const temporary = new Set(["cache", "caches", "exports", "temp", "tmp"]);
const optional = { throwIfNoEntry: false };

function datedCopies(folder) {
  return readdirSync(folder)
    .filter((name) => DATED.test(name))
    .sort();
}

export function localStatus() {
  const root = photographyRoot();
  if (!statSync(root, optional)?.isDirectory()) {
    console.log(
      "No local Photography folder. Run photo backup restore to recover files.",
    );
    return;
  }
  const originals = join(root, "Originals");
  if (statSync(originals, optional)?.isDirectory()) {
    console.log(`Originals: ${scanFolder(originals, true)} non-empty files`);
  } else {
    console.log("Originals not found.");
  }
  const live = join(root, "Catalog/Photography.cocatalog");
  if (statSync(join(live, DATABASE), optional)?.isFile()) {
    const locked = lstatSync(join(live, "writelock"), optional);
    console.log(`Working catalog: ${locked ? "open or locked" : "present"}`);
  } else {
    console.log("Working catalog not found.");
  }
  const folder = join(root, "Backups/Photography");
  if (!local(folder))
    throw new Error(
      `Use a local backup folder without symbolic links: ${folder}`,
    );
  const copies = statSync(folder, optional)?.isDirectory()
    ? datedCopies(folder)
    : [];
  console.log(`Local catalog backups: ${copies.length}`);
  if (copies.length) {
    console.log(
      `Latest local copy: ${copies.at(-1)}. Check that it includes your last edits.`,
    );
  } else {
    console.log("Create a Capture One catalog backup before the next upload.");
  }
}

function checkClosed(live) {
  const database = join(live, DATABASE);
  if (!local(database) || !statSync(database, optional)?.isFile()) {
    throw new Error(`Expected a local Capture One catalog at ${live}.`);
  }
  if (lstatSync(join(live, "writelock"), optional)) {
    throw new Error(
      "Close Capture One and check the catalog lock before backing up.",
    );
  }
}

function scanFolder(folder, originals, filesizes) {
  if (!local(folder) || !statSync(folder, optional)?.isDirectory()) {
    throw new Error(`Expected a local directory: ${folder}`);
  }
  let count = 0;
  const pending = [folder];
  while (pending.length) {
    const parent = pending.pop();
    for (const name of readdirSync(parent)) {
      const path = join(parent, name);
      const info = lstatSync(path);
      if (info.isDirectory()) {
        if (originals && temporary.has(name.toLowerCase())) {
          throw new Error(
            `Keep temporary files outside Originals. Check ${path}.`,
          );
        }
        pending.push(path);
      } else {
        if (info.isSymbolicLink() && statSync(path, optional)?.isDirectory()) {
          throw new Error(`Symbolic link in backup source: ${path}`);
        }
        if (!info.isFile())
          throw new Error(`Expected a regular file in backup source: ${path}`);
        if (name !== ".DS_Store") filesizes?.set(path, info.size);
        if (!name.startsWith(".") && info.size) count++;
      }
    }
  }
  return count;
}

function createdAt(name) {
  if (!DATED.test(name)) return NaN;
  const [year, month, day, hour, minute, second] = name
    .split(/[- .]/)
    .map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(hour, minute, second, 0);
  if (
    !year ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  )
    return NaN;
  return date.getTime();
}

function fingerprint({ dev, ino, mode, size, mtimeNs, ctimeNs, nlink }) {
  return { dev, ino, mode, size, mtimeNs, ctimeNs, nlink };
}

function inspectCopy(folder) {
  try {
    if (!local(folder) || !Number.isFinite(createdAt(basename(folder))))
      return null;
    const root = lstatSync(folder, { bigint: true });
    if (!root.isDirectory()) return null;
    const entries = new Map([[".", fingerprint(root)]]);
    const pending = ["."];
    while (pending.length) {
      const here = pending.pop();
      for (const name of readdirSync(join(folder, here))) {
        const relative = join(here, name);
        const info = lstatSync(join(folder, relative), { bigint: true });
        if (info.dev !== root.dev) return null;
        if (info.isDirectory()) {
          if (here === "." && name !== "Adjustments") return null;
          pending.push(relative);
        } else {
          if (!info.isFile() || info.nlink !== 1n) return null;
          if (here === "." && name !== DATABASE && name !== ".DS_Store")
            return null;
        }
        entries.set(relative, fingerprint(info));
      }
    }
    return entries.get(DATABASE)?.size ? { folder, entries } : null;
  } catch (error) {
    if (error.code) return null;
    throw error;
  }
}

export function planBackup() {
  const root = photographyRoot();
  const live = join(root, "Catalog/Photography.cocatalog");
  checkClosed(live);
  const catalog = join(root, "Backups/Photography");
  if (!local(catalog) || !statSync(catalog, optional)?.isDirectory()) {
    throw new Error(
      `Create a dated Capture One catalog backup under ${catalog}.`,
    );
  }
  const dated = datedCopies(catalog);
  if (!dated.length)
    throw new Error(`No dated Capture One backup found in ${catalog}.`);
  const latest = join(catalog, dated.at(-1));
  const age = Date.now() - createdAt(dated.at(-1));
  if (!(age >= 0 && age < 86400000)) {
    throw new Error(
      "Create a fresh catalog backup. The newest copy must be less than 24 hours old.",
    );
  }
  const database = join(latest, DATABASE);
  const info = local(database) && statSync(database, optional);
  if (!info || !info.isFile() || !info.size) {
    throw new Error(
      `Expected a non-empty local catalog database at ${database}.`,
    );
  }
  const originals = join(root, "Originals");
  const filesizes = new Map([[database, info.size]]);
  const count = scanFolder(originals, true, filesizes);
  if (!count) throw new Error("Originals contains no non-empty files.");
  const paths = [originals, database];
  console.log(
    `Originals: ${count} non-empty files, including sidecars\n  ${originals}`,
  );
  console.log(`Catalog database: ${database}`);
  const adjustments = join(latest, "Adjustments");
  if (lstatSync(adjustments, optional)) {
    const adjusted = scanFolder(adjustments, false, filesizes);
    paths.push(adjustments);
    console.log(`Adjustments: ${adjusted} non-empty files\n  ${adjustments}`);
  } else if (lstatSync(join(live, "Adjustments"), optional)) {
    throw new Error(
      `Missing Adjustments in ${latest}. Create a fresh catalog backup.`,
    );
  } else {
    console.log("Adjustments: none");
  }
  const copies = [];
  for (const name of dated) {
    const folder = join(catalog, name);
    const copy = inspectCopy(folder);
    if (copy) copies.push(copy);
    else if (folder === latest) {
      throw new Error(
        `Cannot safely track the latest catalog backup. Check its contents: ${folder}`,
      );
    } else {
      console.log(
        `Keep local folder with unrecognized or unsafe contents: ${folder}`,
      );
    }
  }
  console.log(
    `After verification, remove ${copies.length} local dated catalog backup folder(s).`,
  );
  console.log(
    "Only the newest catalog backup will be uploaded. Older local copies will be removed,",
  );
  console.log(
    "even if they were never uploaded. Your live catalog and Originals stay in place.",
  );
  for (const copy of copies) console.log(`  ${copy.folder}`);
  return { live, paths, copies, filesizes };
}

export function verifyPlan(plan) {
  checkClosed(plan.live);
  const current = new Map();
  const [originals] = plan.paths;
  scanFolder(originals, true, current);
  const expected = new Map(
    [...plan.filesizes].filter(([path]) => path.startsWith(originals + sep)),
  );
  if (!isDeepStrictEqual(current, expected)) {
    throw new Error(
      "Originals changed. Local copies kept. Review the files and retry.",
    );
  }
  if (
    plan.copies.some(
      (copy) => !isDeepStrictEqual(inspectCopy(copy.folder), copy),
    )
  ) {
    throw new Error(
      "The local backup set changed. Local copies kept. Retry with Capture One closed.",
    );
  }
}

function sameDirectory(actual, expected) {
  return (
    expected &&
    actual.dev === expected.dev &&
    actual.ino === expected.ino &&
    actual.mode === expected.mode
  );
}

// Node has no unlinkat. Pin the current directory and use only single-component
// names for deletion. This section must stay synchronous while cwd is changed.
function unlinkStaged({ folder, entries }, stagingInfo) {
  const cwd = process.cwd();
  function removeDirectory(name, relative, parent) {
    const expected = entries.get(relative);
    if (!sameDirectory(lstatSync(name, { bigint: true }), expected))
      return false;
    process.chdir(name);
    if (!sameDirectory(lstatSync(".", { bigint: true }), expected))
      return false;
    for (const child of readdirSync(".")) {
      const key = join(relative, child);
      const info = lstatSync(child, { bigint: true });
      if (info.isDirectory()) {
        if (!removeDirectory(child, key, expected)) return false;
      } else {
        if (
          !info.isFile() ||
          !isDeepStrictEqual(fingerprint(info), entries.get(key))
        )
          return false;
        unlinkSync(child);
      }
    }
    process.chdir("..");
    if (
      !sameDirectory(lstatSync(".", { bigint: true }), parent) ||
      !sameDirectory(lstatSync(name, { bigint: true }), expected)
    )
      return false;
    rmdirSync(name);
    return true;
  }
  try {
    process.chdir(dirname(folder));
    return (
      sameDirectory(lstatSync(".", { bigint: true }), stagingInfo) &&
      removeDirectory(basename(folder), ".", stagingInfo)
    );
  } catch (error) {
    if (error.code) return false;
    throw error;
  } finally {
    process.chdir(cwd);
  }
}

export function removeCopy(copy) {
  if (!isDeepStrictEqual(inspectCopy(copy.folder), copy)) {
    throw new Error(`Local copy changed. Cleanup stopped at ${copy.folder}.`);
  }
  const staging = mkdtempSync(join(dirname(copy.folder), ".photo-backup-"));
  const target = join(staging, basename(copy.folder));
  try {
    const stagingInfo = lstatSync(staging, { bigint: true });
    renameSync(copy.folder, target);
    const staged = inspectCopy(target);
    if (!staged)
      throw new Error(`Unexpected contents. Cleanup stopped. Check ${target}.`);
    const expected = new Map(copy.entries);
    const root = staged.entries.get(".");
    if (!sameDirectory(root, expected.get("."))) {
      throw new Error(
        `Local copy was replaced. Cleanup stopped. Check ${target}.`,
      );
    }
    // Renaming can change directory ctime. Every child must still match.
    expected.set(".", root);
    if (
      !isDeepStrictEqual(expected, staged.entries) ||
      !unlinkStaged(staged, stagingInfo)
    ) {
      throw new Error(
        `Cleanup incomplete. Check remaining files in ${target}. R2 cleanup skipped.`,
      );
    }
    rmdirSync(staging);
  } catch (error) {
    if (error.code)
      console.error(
        `Cleanup interrupted. Check ${copy.folder} and ${staging}.`,
      );
    throw error;
  }
}
