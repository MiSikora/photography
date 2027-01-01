import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { archive, gallery } from "./config.mjs";
import { cache, mediaKey, miniKey } from "./catalog.mjs";
import { generateMini } from "./mini.mjs";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value)
    throw new Error(`Set ${name} in your environment to use Cloudflare R2.`);
  return value;
}

let client;
function r2() {
  if (client) return client;
  if (archive === gallery) {
    throw new Error(
      "Use separate R2 buckets for the private archive and public gallery.",
    );
  }
  const endpoint = new URL(required("PHOTOGRAPHY_R2_ENDPOINT"));
  if (
    endpoint.protocol !== "https:" ||
    !endpoint.hostname.endsWith(".r2.cloudflarestorage.com") ||
    endpoint.href !== endpoint.origin + "/" ||
    endpoint.port
  ) {
    throw new Error(
      "Set PHOTOGRAPHY_R2_ENDPOINT to the HTTPS S3 API endpoint from the R2 dashboard.",
    );
  }

  client = new S3Client({
    endpoint: endpoint.origin,
    region: "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: required("PHOTOGRAPHY_R2_ACCESS_KEY_ID"),
      secretAccessKey: required("PHOTOGRAPHY_R2_SECRET_ACCESS_KEY"),
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

export function isRemoteSource(source) {
  return /^(r2|s3):\/\//.test(source);
}

export async function download(source, path) {
  const match = /^(?:r2|s3):\/\/([^/]+)\/(.+)$/.exec(source);
  if (!match) throw new Error("Use r2://bucket/key.jpg for a remote JPEG.");
  const { Body } = await r2().send(
    new GetObjectCommand({ Bucket: match[1], Key: match[2] }),
  );
  await writeFile(path, Body);
}

async function objectExists(target) {
  try {
    await r2().send(new HeadObjectCommand(target));
    return true;
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) return false;
    throw error;
  }
}

async function putIfMissing(object) {
  try {
    await r2().send(new PutObjectCommand({ ...object, IfNoneMatch: "*" }));
    return true;
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 412) return false;
    throw error;
  }
}

export async function archiveOriginal(id, digest, path, dryRun) {
  const target = { Bucket: archive, Key: `${id}/${digest}.jpg` };
  if (await objectExists(target)) return false;
  if (dryRun) return true;
  const archived = await putIfMissing({
    ...target,
    CacheControl: "private, no-store",
    Body: await readFile(path),
    ContentType: "image/jpeg",
  });
  if (archived)
    console.log(`Archived original in r2://${archive}/${target.Key}`);
  return archived;
}

async function readVariant(photo, key, dryRun) {
  const path = join(cache, key);
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code !== "ENOENT" || key !== miniKey(photo)) throw error;
  }
  const source = join(cache, mediaKey(photo, photo.variants.at(-1)));
  if (dryRun) return readFile(source);
  await generateMini(source, path);
  return readFile(path);
}

async function uploadMissingVariant(photo, key, dryRun) {
  const target = { Bucket: gallery, Key: key };
  if (await objectExists(target)) return;
  if (dryRun) return key;
  const uploaded = await putIfMissing({
    ...target,
    Body: await readVariant(photo, key, false),
    ContentType: key === miniKey(photo) ? "image/webp" : "image/jpeg",
    CacheControl: "public,max-age=31536000,immutable",
  });
  if (!uploaded) return;
  console.log(`Uploaded ${key}`);
  return key;
}

export async function syncVariants(photo, dryRun) {
  const keys = photo.variants.map((variant) => mediaKey(photo, variant));
  if (photo.mini) keys.push(miniKey(photo));
  const uploaded = await Promise.all(
    keys.map((key) => uploadMissingVariant(photo, key, dryRun)),
  );
  return uploaded.filter(Boolean);
}

export async function syncPhotos(photos, { dryRun = false } = {}) {
  for (const photo of photos) {
    const missing = await syncVariants(photo, dryRun);
    if (dryRun) {
      for (const key of missing) {
        await readVariant(photo, key, dryRun);
        console.log(`Would upload ${key}`);
      }
    }
  }
}
