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

Use `photo` to import photos and publish the gallery. In the Mac app, edit stars, alt text and verses, then choose **Review & Sync** to save changes locally.

**Importing makes web copies public immediately.** Originals stay private. Publishing updates the gallery with your saved changes.

To install the CLI and Mac app, run these commands from the repository root.

```sh
npm run install:cli
make -C app install
```

Run `photo --help` to explore the available commands.

## Licenses

- Source code, technical documentation, and Mac app icon — [Apache License 2.0](LICENSE-CODE.md)
- Photographs and demo images — [CC BY-NC-ND 4.0](LICENSE-CONTENT.md)
