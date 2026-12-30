import { readFile } from "node:fs/promises";
const { bytes, rows } = JSON.parse(await readFile(process.argv[2], "utf8"));
function summary(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const lo = sorted[0],
    hi = sorted.at(-1),
    mid = sorted.length / 2;
  const median = (sorted[Math.ceil(mid) - 1] + sorted[Math.floor(mid)]) / 2;
  return median.toFixed(1) + " [" + lo.toFixed(1) + ", " + hi.toFixed(1) + "]";
}
const result = [];
for (const engine of new Set(rows.map((r) => r.engine))) {
  for (const mode of new Set(rows.map((r) => r.mode))) {
    const trials = rows.filter(
      (row) => row.engine === engine && row.mode === mode,
    );
    result.push({
      engine,
      mode,
      runs: trials.length,
      "worst gap (ms)": summary(
        trials.map((r) => Math.max(...r.open.gaps, ...r.close.gaps)),
      ),
      "first ready (ms)": summary(trials.map((r) => r.open.ready)),
      "open (ms)": summary(trials.map((r) => Math.max(...r.open.gaps))),
      "close (ms)": summary(trials.map((r) => Math.max(...r.close.gaps))),
    });
  }
}
console.table(result);
for (const size of [48, 96, 192]) {
  const lengths = Object.entries(bytes)
    .filter(([url]) => url.startsWith("/webp/" + size + "/"))
    .map(([, length]) => length);
  console.log(
    size + "px",
    lengths.length + " files",
    summary(lengths),
    "bytes",
  );
}
