import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";
import { closeInput, confirm, formatSize, when } from "./backup-common.mjs";
import {
  localStatus,
  planBackup,
  verifyPlan,
  removeCopy,
} from "./backup-local.mjs";
import {
  snapshots,
  confirmed,
  status,
  verifyFiles,
  tagVerified,
  pruneExpired,
} from "./backup-history.mjs";
import { restore } from "./backup-restore.mjs";

const help = `Usage:
  photo backup          Back up Originals and the latest Capture One catalog backup
  photo backup status   Show local files, verified backups and retention status
  photo backup restore  Restore to a new folder under ~/Photography/Restore

Close Capture One and create a catalog backup less than 24 hours old.
After verification, the command removes listed local catalog backups, including
older copies that were never uploaded. It asks separately before removing
expired remote backups.

Install restic. Set PHOTOGRAPHY_RESTIC_PASSWORD, PHOTOGRAPHY_RESTIC_REPOSITORY_ID,
PHOTOGRAPHY_R2_ENDPOINT, PHOTOGRAPHY_R2_ACCESS_KEY_ID and PHOTOGRAPHY_R2_SECRET_ACCESS_KEY.`;

function required(name) {
  if (!process.env[name])
    throw new Error("Set " + name + " before running photo backup.");
  return process.env[name];
}

function repository() {
  const env = {
    HOME: homedir(),
    PATH: process.env.PATH,
    RESTIC_PASSWORD: required("PHOTOGRAPHY_RESTIC_PASSWORD"),
  };
  if (process.env.LOCAL_TEST === "yes") {
    env.RESTIC_REPOSITORY = required("PHOTO_TEST_REPOSITORY");
    if (!isAbsolute(env.RESTIC_REPOSITORY))
      throw new Error("PHOTO_TEST_REPOSITORY must be an absolute path.");
  } else {
    const endpoint = required("PHOTOGRAPHY_R2_ENDPOINT").replace(/\/$/, "");
    if (
      !/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|us|fedramp))?\.r2\.cloudflarestorage\.com$/.test(
        endpoint,
      )
    )
      throw new Error(
        "Set PHOTOGRAPHY_R2_ENDPOINT to the HTTPS R2 endpoint without a bucket name.",
      );
    env.RESTIC_REPOSITORY = "s3:" + endpoint + "/photography-backup/photo";
    env.AWS_DEFAULT_REGION = "auto";
    env.AWS_ACCESS_KEY_ID = required("PHOTOGRAPHY_R2_ACCESS_KEY_ID");
    env.AWS_SECRET_ACCESS_KEY = required("PHOTOGRAPHY_R2_SECRET_ACCESS_KEY");
  }

  async function run(args, { capture = false, onRow } = {}) {
    const progress = args[0] === "backup";
    const child = spawn("restic", args, {
      env: progress ? { ...env, RESTIC_PROGRESS_FPS: "2" } : env,
      stdio: ["ignore", capture || onRow ? "pipe" : "inherit", "inherit"],
    });
    const exit = new Promise((resolve) => {
      child.once("error", resolve);
      child.once("close", (code, signal) => {
        if (code === 0) resolve();
        else
          resolve(new Error(`Restic ${args[0]} failed (${signal ?? code}).`));
      });
    });

    child.stdout?.setEncoding("utf8");
    let result = "";
    let failure;
    if (onRow) {
      // Keep reading after a malformed entry so restic can release its lock.
      const lines = createInterface({
        input: child.stdout,
        crlfDelay: Infinity,
      });
      for await (const line of lines) {
        if (failure || !line.trim()) continue;
        try {
          onRow(JSON.parse(line));
        } catch (error) {
          failure = error;
        }
      }
    } else if (child.stdout) {
      for await (const chunk of child.stdout) result += chunk;
    }
    const error = await exit;
    if (error) throw error;
    if (failure) throw failure;
    return result;
  }
  function list(args, onRow) {
    return run(["ls", "--json", ...args], { onRow });
  }
  return { location: env.RESTIC_REPOSITORY, run, list };
}

async function upload(repo, paths, total) {
  const summaries = [];
  let previous = "";
  function show(done, final = false) {
    const percent = Math.floor((100 * done) / total);
    let line = `Processed: ${String(percent).padStart(3)}%  ${formatSize(done)} / ${formatSize(total)}`;
    if (done === total && !final) line += "  Finalizing...";
    if (line === previous) return;
    if (process.stdout.isTTY)
      process.stdout.write("\r" + line.padEnd(previous.length));
    else console.log(line);
    previous = line;
  }
  show(0);
  try {
    await repo.run(
      [
        "backup",
        "--json",
        "--group-by",
        "host",
        "--tag",
        "photo",
        "--exclude",
        ".DS_Store",
        "--",
        ...paths,
      ],
      {
        onRow(row) {
          if (row.message_type === "status") show(row.bytes_done ?? 0);
          if (row.message_type === "summary") {
            show(row.total_bytes_processed, true);
            summaries.push(row);
          }
        },
      },
    );
  } finally {
    if (process.stdout.isTTY) console.log();
  }
  return summaries;
}

async function backup(repo, items) {
  status(items);
  const plan = planBackup();
  if (!(await confirm("Start backup?", true)))
    return console.log("Backup cancelled.");
  verifyPlan(plan);
  console.log("Backing up photos and catalog...");
  let total = 0;
  for (const size of plan.filesizes.values()) total += size;
  const summaries = await upload(repo, plan.paths, total);
  const summary = summaries[0];
  const id = summary?.snapshot_id;
  if (
    summaries.length !== 1 ||
    typeof id !== "string" ||
    !/^[a-f0-9]{64}$/.test(id) ||
    items.some((s) => s.id === id)
  )
    throw new Error(
      "Restic could not identify the new snapshot. Local copies kept.",
    );
  if (summary.data_added_packed !== undefined)
    console.log(
      "Added to repository: " + formatSize(summary.data_added_packed),
    );
  console.log("Verifying backup...");
  await repo.run(["check", "--quiet"]);
  const saved = await snapshots(repo, id);
  if (
    saved.length !== 1 ||
    saved[0].id !== id ||
    !isDeepStrictEqual(saved[0].tags, ["photo"]) ||
    !isDeepStrictEqual(new Set(saved[0].paths), new Set(plan.paths))
  )
    throw new Error(
      "Restic could not confirm the new snapshot and its sources. Local copies kept.",
    );
  await verifyFiles(repo, saved[0], plan);
  verifyPlan(plan);
  const tagged = await tagVerified(
    repo,
    saved[0],
    Math.floor(Date.now() / 1000),
  );
  for (const s of confirmed(items)) {
    if (s.tags.length === 1) await tagVerified(repo, s, s.completed);
  }
  console.log(
    `Backup verified: ${when(tagged.completed)}  ${tagged.id.slice(0, 8)}`,
  );
  const current = await snapshots(repo);
  if (!current.some((s) => isDeepStrictEqual(tagged, s)))
    throw new Error("The verified snapshot changed. Local copies kept.");
  verifyPlan(plan);
  for (const copy of plan.copies) {
    removeCopy(copy);
    console.log("Removed local catalog backup: " + copy.folder);
  }
  await pruneExpired(repo, current);
}

export async function runBackup(args) {
  if (args.some((arg) => arg === "--help" || arg === "-h"))
    return console.log(help);
  const [action] = args;
  if (args.length > 1 || ![undefined, "status", "restore"].includes(action))
    throw new Error(help);
  process.umask(0o077);
  const repo = repository();
  const expected = required("PHOTOGRAPHY_RESTIC_REPOSITORY_ID");
  const config = JSON.parse(
    await repo.run(["cat", "config"], { capture: true }),
  );
  if (config?.id !== expected)
    throw new Error(
      "Repository ID mismatch. Check PHOTOGRAPHY_RESTIC_REPOSITORY_ID and the R2 endpoint.",
    );
  console.log("Repository: " + repo.location);
  const items = await snapshots(repo);
  try {
    if (action === "status") {
      status(items);
      return localStatus();
    }
    if (action === "restore") return await restore(repo, confirmed(items));
    await backup(repo, items);
  } finally {
    closeInput();
  }
}
