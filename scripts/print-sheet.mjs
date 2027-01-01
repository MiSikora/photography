import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const usage = `photo sheet -i DIRECTORY -o OUTPUT.tif [--profile adobe|srgb]

  -i, --input DIR       Six flattened TIFF or JPEG files with embedded ICC profiles.
  -o, --output FILE     New 16-bit TIFF. Existing files are protected.
  --profile adobe|srgb  Require Adobe RGB (1998) by default or choose sRGB.

Every embedded ICC profile must match the macOS profile byte for byte.
No color conversion is performed.

Example
  photo sheet -i ~/Desktop/photos -o ~/Desktop/proof.tif

Requires macOS and ImageMagick 7 Q16 with LCMS. Files fill rows left to right
in natural filename order (2 before 10). Prefix names with 01 through 06 to
control placement. Hidden files and subfolders are ignored.

Each photo fits a 120 mm square without cropping. Export at least 1417 pixels
on the long edge. Print at 400 × 300 mm (300 ppi) without automatic corrections.

The strip includes 11 gray steps, shadows (0–24), highlights (231–255) and RGB
and CMY patches. The four 16-bit gradients show black to white, black through
each RGB primary to white, mid-gray to each primary and a full hue cycle.`;
const profiles = {
  srgb: "/System/Library/ColorSync/Profiles/sRGB Profile.icc",
  adobe: "/System/Library/ColorSync/Profiles/AdobeRGB1998.icc",
};

export function runSheet(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      input: { type: "string", short: "i" },
      output: { type: "string", short: "o" },
      profile: { type: "string", default: "adobe" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return console.log(usage);
  let [output, ...files] = positionals;
  if (values.input !== undefined || values.output !== undefined) {
    if (!values.input || !values.output || positionals.length)
      throw new Error(usage);
    output = values.output;
    const order = new Intl.Collator("en", { numeric: true });
    files = readdirSync(values.input, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isFile() &&
          !entry.name.startsWith(".") &&
          /\.(tiff?|jpe?g)$/i.test(entry.name),
      )
      .map((entry) => entry.name)
      .sort(order.compare)
      .map((name) => resolve(values.input, name))
      .filter((file) => file !== resolve(output));
    if (files.length !== 6)
      throw new Error(
        "Expected 6 TIFF or JPEG files in " +
          values.input +
          ", found " +
          files.length,
      );
  }
  if (
    files.length !== 6 ||
    !/\.tiff?$/i.test(output) ||
    !Object.hasOwn(profiles, values.profile)
  )
    throw new Error(usage);
  const profile = profiles[values.profile];
  const expected = readFileSync(profile);
  const errors = [];
  const px = (mm) => Math.round((mm * 300) / 25.4);
  const width = px(400),
    height = px(300);
  const cell = px(120);
  // Skip redundant EXIF dimensions. TIFF orientation and ICC use separate tags.
  const readOptions = ["-define", "tiff:exif-properties=false"];
  const args = [
    ...readOptions,
    "-size",
    width + "x" + height,
    "xc:white",
    "+size",
    "-depth",
    "16",
  ];
  for (const [i, file] of files.entries()) {
    const source = resolve(file) + "[0]";
    const info = execFileSync(
      "magick",
      [
        "identify",
        "-quiet",
        "-format",
        "%m|%[colorspace]|%[profiles]|%[icc:description]",
        source,
      ],
      { encoding: "utf8" },
    );
    const [format, space, tags, description] = info.split("|");
    if (
      !["TIFF", "JPEG"].includes(format) ||
      !["sRGB", "RGB"].includes(space)
    ) {
      errors.push(
        `${file}: expected RGB TIFF or JPEG, found ${space} ${format}`,
      );
    } else if (!/\bicc\b/i.test(tags)) {
      errors.push(`${file}: missing ICC profile`);
    } else {
      const embedded = execFileSync(
        "magick",
        [...readOptions, source, "icc:-"],
        {
          maxBuffer: 32 * 1024 * 1024,
        },
      );
      if (!embedded.equals(expected)) {
        errors.push(
          `${file}: ${description || "unknown ICC profile"} (different ICC data)`,
        );
      }
    }
    const x = px(10 + 130 * (i % 3)),
      y = px(10 + 130 * Math.floor(i / 3));
    args.push(
      "(",
      source,
      "-auto-orient",
      "+repage",
      "-strip",
      "-resize",
      cell + "x" + cell,
      "-gravity",
      "center",
      "-background",
      "white",
      "-extent",
      cell + "x" + cell,
      ")",
      "-gravity",
      "NorthWest",
      "-geometry",
      "+" + x + "+" + y,
      "-composite",
    );
  }

  if (errors.length) {
    throw new Error(
      [`Expected the exact ICC profile at ${profile}`, ...errors].join("\n"),
    );
  }

  // Control patches use numeric RGB values in the destination space.
  const gray = (v) => [v, v, v];
  const patches = [
    ...Array.from({ length: 11 }, (_, i) => gray(Math.round(i * 25.5))),
    ...[0, 4, 8, 12, 16, 20, 24, 231, 235, 239, 243, 247, 251, 255].map(gray),
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [0, 255, 255],
    [255, 0, 255],
    [255, 255, 0],
  ];
  // PPM stores 16-bit samples in network byte order. Repeat each scanline
  // vertically so every row has the same values across its full height.
  const stripWidth = px(380);
  const rows = [];
  function band(mm, sample) {
    const row = Buffer.alloc(stripWidth * 6);
    for (let x = 0; x < stripWidth; x++) {
      const rgb = sample(x);
      rgb.forEach((value, channel) =>
        row.writeUInt16BE(Math.round(value * 257), x * 6 + channel * 2),
      );
    }
    for (let y = 0; y < px(mm); y++) rows.push(row);
  }
  const ramp = (stops, t) => {
    const pos = t * (stops.length - 1);
    const i = Math.min(Math.floor(pos), stops.length - 2);
    return stops[i].map((v, c) => v + (stops[i + 1][c] - v) * (pos - i));
  };
  const black = gray(0),
    white = gray(255);
  const [red, green, blue, cyan, magenta, yellow] = patches.slice(-6);
  function primaries(stops) {
    const colors = [red, green, blue].map(stops);
    band(4, (x) => {
      const col = Math.floor(x / px(130));
      const local = x - col * px(130);
      return local >= cell ? white : ramp(colors[col], local / (cell - 1));
    });
  }
  band(6, (x) => patches[Math.floor((x * patches.length) / stripWidth)]);
  band(1, () => white);
  band(4, (x) => ramp([black, white], x / (stripWidth - 1)));
  band(1, () => white);
  primaries((color) => [black, color, white]);
  band(1, () => white);
  primaries((color) => [gray(127.5), color]);
  band(1, () => white);
  const spectrum = [red, yellow, green, cyan, blue, magenta, red];
  band(4, (x) => ramp(spectrum, x / (stripWidth - 1)));
  const input = Buffer.concat([
    Buffer.from(`P6\n${stripWidth} ${rows.length}\n65535\n`),
    ...rows,
  ]);
  args.push(
    "ppm:-",
    "-geometry",
    "+" + px(10) + "+" + (height - px(10) - rows.length),
    "-composite",
    "-strip",
    "-profile",
    profile,
    "-units",
    "PixelsPerInch",
    "-density",
    "300",
    "-alpha",
    "off",
    "-type",
    "TrueColor",
    "-depth",
    "16",
    "-compress",
    "Zip",
    "tiff:-",
  );
  const result = execFileSync("magick", args, {
    input,
    maxBuffer: 128 * 1024 * 1024,
  });
  writeFileSync(output, result, { flag: "wx" });
  console.log(output, width + "×" + height, "300 ppi", values.profile);
}
