import { checkbox, confirm, search } from "@inquirer/prompts";
import { basename } from "node:path";

export async function choosePhoto(photos, id, message) {
  if (!photos.length) throw new Error("The gallery is empty.");
  if (id) {
    const photo = photos.find((photo) => photo.id === id);
    if (!photo) throw new Error(`Unknown photo: ${id}`);
    return photo;
  }
  return search({
    message,
    source(term = "") {
      return photos
        .map((photo) => ({
          name: [photo.id, ...photo.topics].join(" · "),
          value: photo,
        }))
        .filter((choice) =>
          choice.name.toLowerCase().includes(term.toLowerCase()),
        );
    },
  });
}

export function chooseFeatured(photo) {
  return confirm({
    message: "Feature this photo?",
    default: photo?.featured ?? false,
  });
}

export async function chooseFeaturedPhotos(photos) {
  const ids = await checkbox({
    message: `Select featured photos. Press Enter to upload all ${photos.length} JPEGs to R2.`,
    choices: photos.map(({ id, source, existing }) => ({
      name: basename(source),
      value: id,
      checked: existing?.featured ?? false,
    })),
  });
  return new Set(ids);
}
