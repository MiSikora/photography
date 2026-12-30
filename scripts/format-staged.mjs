import { execFileSync } from "node:child_process";
import { lstat, readFile, writeFile } from "node:fs/promises";
import * as prettier from "prettier";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

const files = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z")
  .split("\0")
  .filter(Boolean);

const changed = [];
for (const filepath of files) {
  if (!(await lstat(filepath)).isFile()) continue;
  const { ignored, inferredParser } = await prettier.getFileInfo(filepath, {
    ignorePath: [".gitignore", ".prettierignore"],
  });
  if (ignored || !inferredParser) continue;

  const staged = git("show", `:${filepath}`);
  const config = await prettier.resolveConfig(filepath);
  const formatted = await prettier.format(staged, { ...config, filepath });
  if (formatted === staged) continue;
  if (staged !== (await readFile(filepath, "utf8"))) {
    console.error(
      `Format ${filepath} and stage the intended changes again. It has unstaged edits.`,
    );
    process.exit(1);
  }
  changed.push({ filepath, formatted });
}

for (const { filepath, formatted } of changed) {
  await writeFile(filepath, formatted);
}
if (changed.length) {
  // Git uses a temporary index for commits with a pathspec.
  if (process.env.GIT_INDEX_FILE?.includes("next-index-")) {
    console.error("Prettier updated the selected files. Repeat the commit.");
    process.exit(1);
  }
  git("add", "--", ...changed.map(({ filepath }) => filepath));
}
