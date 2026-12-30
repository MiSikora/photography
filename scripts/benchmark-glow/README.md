# Compare mobile photo backgrounds

The comparison uses the gallery in `.preview`. It serves modified assets on the loopback interface and keeps the generated WebPs in memory. The production build and the photo import script stay unchanged.

## Run locally

Build the preview with locally cached photos. Run these commands from the repository root. Skip the Playwright install steps if the package and its browsers are already available.

```sh
npm install --prefix .site-glow-tools playwright@1.66.1
.site-glow-tools/node_modules/.bin/playwright install chromium webkit
export NODE_PATH="$PWD/.site-glow-tools/node_modules"
node --input-type=module -e 'import {build} from "./scripts/build.mjs"; await build({preview:true})'
node scripts/benchmark-glow/run.mjs --preview
```

Open [the comparison](http://127.0.0.1:4199/). Choose a background on each side. The top arrows change both photos. Rotate switches the viewport orientation. Replay zoom closes and reopens the two viewers.

## Measure

```sh
node scripts/benchmark-glow/run.mjs .site-glow-results
node scripts/benchmark-glow/report.mjs .site-glow-results/results.json
```

The runner rotates the order of six variants. Each variant opens and closes three photos in portrait and landscape in a fresh mobile browser context per trial. Each engine produces six trials per variant. The output directory holds the raw frame intervals, WebP byte counts, and screenshots of the first photo.

The report shows the median and range. Each trial records the longest gap between animation callbacks during the first 550 ms after each click, including the wait for the first callback. First ready measures the wait for a callback with a canvas or a loaded background image. The browser can still take time to display that frame. These timings depend on local hardware and exclude mobile network latency.

The original filter and the current mobile masks use the site's existing corner sampling. Both new options sample a 4 × 4 copy of the complete photo and blur the corner gradients. Canvas runs at 96 × 96 on each open. The server generates WebP files in advance with Chromium at quality 0.70. Each WebP needs a separate request. File sizes exclude headers.
