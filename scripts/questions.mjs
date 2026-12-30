import { confirm, search } from "@inquirer/prompts";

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
