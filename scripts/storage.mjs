import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { archive, gallery } from "./config.mjs";
import { cache, mediaKey } from "./catalog.mjs";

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

export async function archiveOriginal(id, path) {
  const body = await readFile(path);
  const digest = createHash("sha256").update(body).digest("hex");
  const key = `${id}/${digest}.jpg`;
  try {
    await r2().send(
      new PutObjectCommand({
        Bucket: archive,
        Key: key,
        CacheControl: "private, no-store",
        Body: body,
        ContentType: "image/jpeg",
        IfNoneMatch: "*",
      }),
    );
  } catch (error) {
    const alreadyArchived = error.$metadata?.httpStatusCode === 412;
    if (!alreadyArchived) throw error;
  }
  console.log(`Archived original in r2://${archive}/${key}`);
}

async function variantExists(target) {
  try {
    await r2().send(new HeadObjectCommand(target));
    return true;
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) return false;
    throw error;
  }
}

async function uploadMissingVariant(key, dryRun) {
  const target = { Bucket: gallery, Key: key };
  if (await variantExists(target)) return;
  const body = await readFile(join(cache, key));
  if (dryRun) {
    console.log(`Would upload ${key}`);
    return;
  }
  await r2().send(
    new PutObjectCommand({
      ...target,
      Body: body,
      ContentType: "image/jpeg",
      CacheControl: "public,max-age=31536000,immutable",
    }),
  );
  console.log(`Uploaded ${key}`);
}

export async function syncPhotos(photos, { dryRun = false } = {}) {
  for (const photo of photos) {
    await Promise.all(
      photo.variants.map((variant) =>
        uploadMissingVariant(mediaKey(photo, variant), dryRun),
      ),
    );
  }
}
