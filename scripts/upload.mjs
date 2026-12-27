import { parseArgs } from "node:util";
import { readCatalog } from "./catalog.mjs";
import { syncPhotos } from "./storage.mjs";

const { values } = parseArgs({ options: { "dry-run": { type: "boolean" } } });
const { photos } = await readCatalog();
await syncPhotos(photos, { dryRun: values["dry-run"] });
