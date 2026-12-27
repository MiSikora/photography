import { chmod, mkdir, readlink, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

const bin = process.env.XDG_BIN_HOME || join(homedir(), ".local", "bin");
if (!isAbsolute(bin)) throw new Error("XDG_BIN_HOME must be an absolute path.");

const target = join(import.meta.dirname, "photography.mjs");
const command = join(bin, "photo");
await mkdir(bin, { recursive: true });
await chmod(target, 0o755);
try {
  await symlink(target, command);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  const current = await readlink(command).catch(() => null);
  if (current !== target)
    throw new Error(`Another command exists at ${command}`);
}
console.log(`Installed ${command} → ${target}`);
