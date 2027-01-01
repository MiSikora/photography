import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

export const DATABASE = "Photography.cocatalogdb";
export const DATED = /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}$/;

export function local(path) {
  for (;;) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
      return false;
    const parent = dirname(path);
    if (parent === path) return true;
    path = parent;
  }
}

export function photographyRoot() {
  const root = join(homedir(), "Photography");
  if (!local(root))
    throw new Error("Use a local folder without symbolic links: " + root);
  return root;
}

export function when(seconds) {
  const date = new Date(seconds * 1000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

export function formatSize(bytes) {
  let size = Number(bytes);
  if (size < 1024) return size + " B";
  for (const unit of ["KiB", "MiB", "GiB", "TiB"]) {
    size /= 1024;
    if (size < 1024 || unit === "TiB") return size.toFixed(2) + " " + unit;
  }
}

// Keep a single iterator so piped answers survive between prompts.
let input, lines;
export async function ask(prompt, parse, guidance) {
  input ??= createInterface({
    input: process.stdin,
    terminal: false,
    crlfDelay: Infinity,
  });
  lines ??= input[Symbol.asyncIterator]();
  while (true) {
    process.stdout.write(prompt + " ");
    const { value, done } = await lines.next();
    if (done) throw new Error("Cancelled. No further changes.");
    const result = parse(value.trim());
    if (result !== undefined) return result;
    console.log(guidance);
  }
}

export function closeInput() {
  input?.close();
}

export function confirm(question, fallback) {
  const choices = new Map([
    ["y", true],
    ["yes", true],
    ["n", false],
    ["no", false],
    ["", fallback],
  ]);
  return ask(
    question + (fallback ? " [Y/n]" : " [y/N]"),
    (value) => choices.get(value.toLowerCase()),
    "Enter Y or N.",
  );
}
