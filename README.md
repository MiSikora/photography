# Photography

Street photography at [mehow.io/photography](https://mehow.io/photography/).

## Preview

Use Node.js 24 or later.

```sh
npm ci
npm run preview
```

Open the [local preview](http://127.0.0.1:4173/photography/). If there are no photos, the gallery shows sample images.

## Formatting

Run `git config --local core.hooksPath .githooks` once per checkout after `npm ci`. The pre-commit hook formats staged files that Prettier supports. If a staged file needs formatting and also has unstaged edits, the hook stops so you can format and stage the intended changes yourself.

Use `npm run format` to format the project. Photo records use sorted keys and Prettier's `json-stringify` layout so imports and Sync produce the same formatting.

## Photos

Install ImageMagick 7 and ExifTool, then run `npm run install:cli`.

For Cloudflare R2, set `PHOTOGRAPHY_R2_ENDPOINT`, `PHOTOGRAPHY_R2_ACCESS_KEY_ID` and `PHOTOGRAPHY_R2_SECRET_ACCESS_KEY`.

| Command                                  | Action                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| `photo add /path/to/photo.jpg --dry-run` | Preview the import without uploading.                                       |
| `photo add /path/to/photo.jpg`           | Archive the original privately and upload public copies immediately.        |
| `photo add /path/to/folder --dry-run`    | Preview all JPEGs in a folder and see which ones would be skipped.          |
| `photo add /path/to/folder`              | Import all JPEGs in the folder.                                             |
| `photo edit`                             | Open Photography to edit stars and alt text.                                |
| `photo remove`                           | Remove a photo from the gallery. Public copies remain accessible.           |
| `photo publish --dry-run`                | Check pending changes without publishing.                                   |
| `photo publish`                          | Update the gallery and publish all photo keywords to the public repository. |

Use a local JPEG, an `r2://bucket/key.jpg` or `s3://bucket/key.jpg` URL, or a local folder. Folders skip hidden files and subfolders. Use `--id` to override the filename-based ID for one JPEG.

Matching IDs update automatically. Imports refresh keywords and preserve the original import date, featured status, and alt text. New photos start unfeatured without alt text.

Each distinct original goes into the private archive. Imports upload only missing public copies. If a folder import stops, fix the reported file and run the same command again. Deleting `.photo-cache` makes the next import compare the photos again.

Use `--dry-run` to preview archive, public upload, and catalog changes. It needs R2 credentials to check storage for new or uncertain exports. It leaves the catalog, cache, and storage unchanged.

New public JPEGs have a maximum long edge of 1800 px. Older panoramas and tall photos can reach 2400 px.

Edit [gallery.config.json](gallery.config.json) to choose gallery themes. A theme appears once three photos share it.

## Edit on Mac

Use macOS 15 or later and the Swift 6 command line tools. From the checkout you want to edit, run `make -C app install`. Run `photo edit` or open Photography in `~/Applications`. Launching it again brings the same window forward with drafts intact. If you move the checkout, select its new location when prompted.

- Select a photo or use the arrow keys. Press **F** to toggle its star and **E** to edit alt text. **Return** adds a line, **Command-Return** advances, and **Escape** returns to the grid.
- Choose **Featured** to inspect the current stars. Edits keep photos in place. Select the tab or a filter again to refresh its results. **Done** refreshes a changed visit when there is nothing to save.
- Choose **Review & Sync** to check all stars, removals, and descriptions, including hidden photos. Sync saves to the local catalog. Clearing a description restores the numbered gallery fallback.
- Wait for imports to finish before syncing. If Sync stops, fix the reported file and retry. Completed edits stay saved. **Command-R** reloads the catalog and asks what to do with unsaved edits.

Photography downloads missing previews from `images.mehow.io` to `.photo-cache`. It needs no R2 credentials. Run `photo publish` separately when the changes are ready to go public.

## Gallery

All photos and each theme have their own order. A featured photo leads, followed by two ordinary photos. The pattern repeats until one group runs out. Each group favors the newest UTC import day and shuffles ties by photo ID. After two photos with the same orientation, the next slot favors a different orientation even if the photo is older.

The viewer follows the same order at every screen size. Featured photos use the same size rules as other photos. Each row shows uncropped photos up to 900 px wide. Rows fill the gallery and stay within 540 px and 80% of the viewport height. The last row stays at or below the previous row's height and aligns left if it cannot fill the width.

## Licenses

- Code and technical documentation — [Apache License 2.0](LICENSE-CODE.md)
- Photographs and demo images — [CC BY-NC-ND 4.0](LICENSE-CONTENT.md)
