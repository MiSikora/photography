import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { createRequire } from "node:module";
import { previewDirectory } from "../build.mjs";
import { base } from "../config.mjs";

export const { chromium, webkit } = createRequire(import.meta.url)(
  "playwright",
);
const root = resolve(previewDirectory);
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};
const here = (name) => readFile(new URL(name, import.meta.url), "utf8");

export async function serve(port) {
  const assets = new Map();
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      let type = "text/html",
        body;
      if (path === "/") body = await here("preview.html");
      else if (assets.has(path)) {
        type = "image/webp";
        body = assets.get(path);
      } else {
        if (!path.startsWith(base + "/")) throw Error();
        const file = resolve(
          root,
          "." +
            path.slice(base.length) +
            (path.endsWith("/") ? "index.html" : ""),
        );
        type = types[extname(file)];
        if (!file.startsWith(root + sep) || !type) throw Error();
        body = await readFile(file);
        if (type === "text/html") {
          body = body.toString().replace(/, https:[^,"]+/g, "");
          if (url.searchParams.get("glow") === "original")
            body = body.replace(
              "</head>",
              "<style>.glow canvas{filter:blur(55px) saturate(1.35)!important}</style></head>",
            );
        }
        if (type === "text/css")
          body = body
            .toString()
            .replaceAll("(pointer: coarse)", "(min-width: 0px)");
        if (/\/glow(\.[a-f0-9]+)?\.js$/.test(path))
          body =
            body
              .toString()
              .replace(
                'matchMedia("(pointer: coarse)").matches',
                '(variant === "production")',
              )
              .replace("export function glow", "function cornerMasks") +
            "\n" +
            (await here("glow.js"));
      }
      res
        .writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  const origin = "http://127.0.0.1:" + server.address().port;
  const home = origin + base + "/";
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(home);
    await page.waitForSelector(".mosaic");
    const photos = await page
      .locator(".tile img")
      .evaluateAll((images) => images.map((img) => img.src));
    for (const src of photos) {
      const versions = await page.evaluate(async (src) => {
        const { paint } = await import("./glow.js");
        const image = new Image();
        image.src = src;
        await image.decode();
        return [48, 96, 192].map((size) => [
          size,
          paint(image, size).toDataURL("image/webp", 0.7),
        ]);
      }, src);
      for (const [size, data] of versions) {
        if (!data.startsWith("data:image/webp;"))
          throw Error("WebP unavailable");
        assets.set(
          "/webp/" + size + "/" + src.split("/").at(-3),
          Buffer.from(data.split(",")[1], "base64"),
        );
      }
    }
  } catch (error) {
    server.close();
    throw error;
  } finally {
    await browser.close();
  }
  return { server, home, origin, assets };
}
