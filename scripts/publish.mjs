import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { themeMapPath } from "./themes.mjs";
import { build } from "./build.mjs";
import { syncPhotos } from "./storage.mjs";

const run = promisify(execFile);
const metadataPaths = [":(glob)photos/*.json", themeMapPath];

async function git(...args) {
  const { stdout } = await run("git", args);
  return stdout.trimEnd();
}

async function checkTrunk() {
  if ((await git("branch", "--show-current")) !== "trunk") {
    throw new Error("Switch to trunk before publishing.");
  }
  const remote = await git(
    "ls-remote",
    "--exit-code",
    "origin",
    "refs/heads/trunk",
  );
  const [base] = remote.split("\t");
  try {
    await git("merge-base", "--is-ancestor", base, "HEAD");
  } catch {
    throw new Error("Update your local trunk from origin before publishing.");
  }
  const head = await git("rev-parse", "HEAD");
  if (head !== base) {
    const codeCommits = await git(
      "log",
      "--format=%h",
      base + "..HEAD",
      "--",
      ".",
      ":(exclude,glob)photos/*.json",
      ":(exclude)" + themeMapPath,
    );
    if (codeCommits)
      throw new Error(
        "Push outstanding code commits separately before publishing photos.",
      );
  }

  return { head, base };
}

async function changedMetadata(revision) {
  const tracked = await git(
    "diff",
    "--no-renames",
    "--name-only",
    "-z",
    revision,
    "--",
    ...metadataPaths,
  );

  return tracked.split("\0").filter(Boolean);
}

async function untrackedMetadata() {
  const added = await git(
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    ...metadataPaths,
  );

  return added.split("\0").filter(Boolean);
}

async function commitMetadata(paths, newFiles, head) {
  if (
    (await git("rev-parse", "HEAD")) !== head ||
    (await git("branch", "--show-current")) !== "trunk"
  )
    throw new Error("Git changed while publishing. Run photo publish again.");

  if (!paths.length) return head;
  const files = paths.filter((path) => existsSync(path));
  if (files.length)
    await run("node_modules/.bin/prettier", ["--write", "--", ...files]);
  if (newFiles.length) await git("add", "--intent-to-add", "--", ...newFiles);
  await git(
    "commit",
    "--only",
    "-m",
    "Update gallery metadata",
    "--",
    ...paths,
  );

  return git("rev-parse", "HEAD");
}

export async function publish(dryRun) {
  const { head, base } = await checkTrunk();
  const newFiles = await untrackedMetadata();
  const paths = [...(await changedMetadata("HEAD")), ...newFiles];
  if (!paths.length && head === base) {
    console.log("No gallery changes to publish.");
    return;
  }
  const photos = await build({ dryRun });

  const changed = new Set(paths);
  if (head !== base) {
    for (const file of await changedMetadata(base)) changed.add(file);
  }
  console.log([...changed].join("\n"));
  await syncPhotos(
    photos.filter((photo) => changed.has(`photos/${photo.id}.json`)),
    { dryRun },
  );
  if (dryRun) {
    console.log("Dry run complete. No commit or push.");
    return;
  }

  const revision = await commitMetadata(paths, newFiles, head);
  await git("push", "origin", revision + ":refs/heads/trunk");
  console.log("Pushed trunk. GitHub Actions will deploy the gallery to Pages.");
}
