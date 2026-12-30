import { hash } from "node:crypto";

function orientation(photo) {
  const { width, height } = photo.variants.at(-1);
  if (width > height * 1.15) return "landscape";
  if (height > width * 1.15) return "portrait";
  return "square";
}

function importDay(timestamp) {
  if (!timestamp) return -Infinity;
  // A local ISO timestamp must sort the same on the Mac and the build server.
  const utc = /T[\d:.]+$/i.test(timestamp) ? timestamp + "Z" : timestamp;
  return Math.floor(Date.parse(utc) / 86_400_000);
}

export function orderPhotos(photos) {
  const featured = [];
  const ordinary = [];
  for (const photo of photos) {
    const group = photo.featured ? featured : ordinary;
    group.push({
      photo,
      orientation: orientation(photo),
      day: importDay(photo.addedAt),
      shuffle: hash("sha256", photo.id),
    });
  }
  for (const group of [featured, ordinary]) {
    group.sort((a, b) => b.day - a.day || a.shuffle.localeCompare(b.shuffle));
  }

  const ordered = [];
  let previous;
  let run = 0;
  while (ordered.length < photos.length) {
    const wantFeatured = ordered.length % 3 === 0;
    const group =
      featured.length && (wantFeatured || !ordinary.length)
        ? featured
        : ordinary;
    const index =
      run >= 2 ? group.findIndex((item) => item.orientation !== previous) : 0;
    const [next] = group.splice(Math.max(0, index), 1);
    ordered.push(next.photo);
    run = next.orientation === previous ? run + 1 : 1;
    previous = next.orientation;
  }
  return ordered;
}
