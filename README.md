# Photography

Street photography at [mehow.io/photography](https://mehow.io/photography/).

## Preview

Use Node.js 24 or later.

```sh
npm ci
npm run preview
```

Open the [local preview](http://127.0.0.1:4173/photography/). If there are no photos, the gallery shows sample images.

## Photos

Install ImageMagick 7 and ExifTool, then run `npm run install:cli`.

For Cloudflare R2, set `PHOTOGRAPHY_R2_ENDPOINT`, `PHOTOGRAPHY_R2_ACCESS_KEY_ID` and `PHOTOGRAPHY_R2_SECRET_ACCESS_KEY`.

| Command                                  | Action                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| `photo add /path/to/photo.jpg --dry-run` | Preview the import without uploading.                                       |
| `photo add /path/to/photo.jpg`           | Archive the original privately and upload public copies immediately.        |
| `photo add /path/to/folder --dry-run`    | Preview all JPEGs in a folder and see which ones would be skipped.          |
| `photo add /path/to/folder`              | Choose featured photos, then upload all new JPEGs to R2.                    |
| `photo edit`                             | Change whether a photo is featured.                                         |
| `photo remove`                           | Remove a photo from the gallery. Public copies remain accessible.           |
| `photo publish --dry-run`                | Check pending changes without publishing.                                   |
| `photo publish`                          | Update the gallery and publish all photo keywords to the public repository. |

Folder imports skip hidden files, subfolders, and existing photo IDs. Use `--replace` to update existing photos too.
Press Space to toggle featured photos and Enter to start the upload.

Public JPEGs have a maximum long edge of 1800 px. For panoramas and tall photos where one side is at least twice as long as the other, the limit is 2400 px.

Edit [gallery.config.json](gallery.config.json) to choose gallery themes. A theme appears once three photos share it.

## Gallery

All photos and each theme have their own order. A featured photo leads, followed by two ordinary photos. The pattern repeats until one group runs out. Each group favors the newest UTC import day and shuffles ties by photo ID. After two photos with the same orientation, the next slot favors a different orientation even if the photo is older.

The viewer follows the same order at every screen size. Featured photos use the same size rules as other photos. Each row shows uncropped photos up to 900 px wide. Rows fill the gallery and stay within 540 px and 80% of the viewport height. The last row stays at or below the previous row's height and aligns left if it cannot fill the width.

## Licenses

- Code and technical documentation — [Apache License 2.0](LICENSE-CODE.md)
- Photographs and demo images — [CC BY-NC-ND 4.0](LICENSE-CONTENT.md)
