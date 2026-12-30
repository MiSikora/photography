// Run from the repo root after npm run preview, with Playwright available on NODE_PATH.
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve, chromium, webkit } from "./server.mjs";

const preview = process.argv.includes("--preview");
const { server, home, origin, assets } = await serve(preview ? 4199 : 0);
if (preview) console.log(origin);
else
  try {
    const out = process.argv[2] || ".site-glow-results";
    await mkdir(out, { recursive: true });
    const rows = [];
    const save = () =>
      writeFile(
        out + "/results.json",
        JSON.stringify(
          {
            bytes: Object.fromEntries(
              [...assets].map(([key, data]) => [key, data.length]),
            ),
            rows,
          },
          null,
          2,
        ),
      );
    const modes = ["original", "current", "canvas", "96", "48", "192"];
    for (const engine of [webkit, chromium]) {
      const browser = await engine.launch();
      try {
        for (let round = 0; round < 6; round++) {
          for (let i = 0; i < modes.length; i++) {
            const mode = modes[(round + i) % modes.length];
            const viewport =
              round % 2
                ? { width: 844, height: 390 }
                : { width: 390, height: 844 };
            const page = await browser.newPage({
              viewport,
              deviceScaleFactor: 2,
              isMobile: true,
              hasTouch: true,
            });
            page.setDefaultTimeout(5000);
            const errors = [];
            page.on("pageerror", (error) => errors.push(String(error)));
            page.on("response", (response) => {
              if (response.status() >= 400) errors.push(response.url());
            });
            await page.goto(home + "?glow=" + mode);
            await page.waitForSelector(".mosaic");
            const tile = page.locator(".tile").nth(Math.floor(round / 2));
            const photo = await tile.getAttribute("data-photo");
            await tile.scrollIntoViewIfNeeded();
            await tile.locator("img").evaluate((img) => img.decode());
            await page.waitForTimeout(380);
            await page.evaluate(() => {
              document.addEventListener(
                "click",
                () => {
                  const start = performance.now();
                  let last = start;
                  const gaps = [];
                  let ready = null;
                  window.sample = new Promise((resolve) => {
                    function frame() {
                      const now = performance.now();
                      gaps.push(now - last);
                      last = now;
                      const layer = document.querySelector(
                        ".viewer .glow > :first-child",
                      );
                      if (
                        ready === null &&
                        layer &&
                        (layer.tagName === "CANVAS" || layer.naturalWidth)
                      )
                        ready = now - start;
                      if (now - start < 550) requestAnimationFrame(frame);
                      else resolve({ gaps, ready });
                    }
                    requestAnimationFrame(frame);
                  });
                },
                true,
              );
            });
            await tile.tap();
            const open = await page.evaluate(() => window.sample);
            assert(open.ready !== null);
            const info = await page.evaluate(() => {
              const image = document.querySelector(".picture img");
              const layer = document.querySelector(
                ".viewer .glow > :first-child",
              );
              return {
                photo: image?.naturalWidth,
                layer: layer?.tagName,
                width: layer?.naturalWidth || layer?.width,
                filter: getComputedStyle(layer).filter,
              };
            });
            assert(info.photo > 0);
            assert.equal(
              info.width,
              Number(mode) || (mode === "canvas" ? 96 : 1),
            );
            assert.equal(info.filter !== "none", mode === "original");
            if (round === 0)
              await page.screenshot({
                path: out + "/" + engine.name() + "-" + mode + ".png",
                scale: "css",
              });
            await page.locator(".viewer .close").tap();
            const close = await page.evaluate(() => window.sample);
            assert.equal(await page.locator(".viewer[open]").count(), 0);
            assert.deepEqual(errors, []);
            const row = {
              engine: engine.name(),
              version: browser.version(),
              round,
              photo,
              viewport,
              mode,
              open,
              close,
              info,
            };
            rows.push(row);
            await save();
            console.log(
              engine.name(),
              round,
              mode,
              Math.round(Math.max(...open.gaps, ...close.gaps)),
              Math.round(open.ready),
            );
            await page.close();
          }
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
