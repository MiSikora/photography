import { createServer } from "node:http";
import { createReadStream, watch } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { previewLink } from "./preview-link.mjs";
import { themeMapPath } from "./themes.mjs";
import { base } from "./config.mjs";
import { build, previewDirectory } from "./build.mjs";

const { values } = parseArgs({ options: { demo: { type: "boolean" } } });
const options = { preview: true, demo: values.demo };
const root = resolve(previewDirectory);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

await build(options);
let timer, showLink;
let rebuilding = Promise.resolve();
function rebuild() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    rebuilding = rebuilding
      .then(() => build(options))
      .catch((error) => console.error(error.message))
      .finally(() => showLink?.());
  }, 100);
}
watch(values.demo ? "demo/photos" : "photos", rebuild);
watch(values.demo ? "demo" : ".", (_, file) => {
  if (file === themeMapPath) rebuild();
});

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/" || pathname === base) {
      response.writeHead(302, { Location: `${base}/${url.search}` }).end();
      return;
    }
    if (!pathname.startsWith(`${base}/`)) throw new Error("Outside gallery");
    let file = resolve(root, `.${pathname.slice(base.length)}`);
    if (file !== root && !file.startsWith(`${root}${sep}`))
      throw new Error("Outside gallery");
    if ((await stat(file)).isDirectory()) {
      if (!pathname.endsWith("/")) {
        response
          .writeHead(301, { Location: `${url.pathname}/${url.search}` })
          .end();
        return;
      }
      file = join(file, "index.html");
      await stat(file);
    }
    response.writeHead(200, {
      "Content-Type": types[extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    if (request.method === "HEAD") response.end();
    else
      createReadStream(file)
        .on("error", () => response.destroy())
        .pipe(response);
  } catch {
    response.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    createReadStream(join(root, "404.html"))
      .on("error", () => response.end("Page not found."))
      .pipe(response);
  }
}).listen(Number(process.env.PORT ?? 4173), "127.0.0.1", function () {
  const url = `http://127.0.0.1:${this.address().port}${base}/`;
  showLink = previewLink(url);
});
