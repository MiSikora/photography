# Photography

Street photography at [mehow.io/photography](https://mehow.io/photography/).

## Preview

Use Node.js 24 or later.

```sh
npm ci
npm run preview
```

Open the [local gallery](http://127.0.0.1:4173/photography/). Choose themes in [gallery.config.json](gallery.config.json).

## Manage photos

Install ImageMagick 7 with WebP support and ExifTool. The Mac editor requires macOS 15 or later and Swift 6.

```sh
npm run install:cli
make -C app install
git config --local core.hooksPath .githooks
```

For R2 access, set `PHOTOGRAPHY_R2_ENDPOINT`, `PHOTOGRAPHY_R2_ACCESS_KEY_ID`, and `PHOTOGRAPHY_R2_SECRET_ACCESS_KEY`.

| Command             | Action                                                                             |
| ------------------- | ---------------------------------------------------------------------------------- |
| `photo add <path>`  | Import a JPEG or folder. Upload originals privately and public copies immediately. |
| `photo edit`        | Edit stars, alt text and verses. **Review & Sync** saves locally.                  |
| `photo remove [id]` | Remove a photo from the gallery. Public copies remain accessible.                  |
| `photo publish`     | Publish the gallery and all photo keywords.                                        |

In **Before You See**, filter photos by **With verse** or **Without verse**. Write a short Polish text in **Verse**. Sync saves it in the photo’s optional `verse` field and preserves line breaks. Clear the field to remove the photo from the reader. The eye appears in the gallery when at least one photo has a verse.

Each new photo revision includes a 96 × 96 WebP background for the mobile viewer and Posy. `npm run photo:upload` restores missing backgrounds from the largest cached JPEG.

Repeat imports preserve stars, alt text and verses. Use `--dry-run` with `add` or `publish` to preview changes.

## Licenses

- Source code, technical documentation, and Mac app icon — [Apache License 2.0](LICENSE-CODE.md)
- Photographs and demo images — [CC BY-NC-ND 4.0](LICENSE-CONTENT.md)
