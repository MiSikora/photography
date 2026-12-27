function orientation(photo) {
  const { width, height } = photo.variants.at(-1);
  if (width > height * 1.15) return "landscape";
  if (height > width * 1.15) return "portrait";
  return "square";
}

function recencyScores(photos) {
  const dates = photos.map((photo) => Date.parse(photo.addedAt));
  const newestFirst = [...new Set(dates.filter(Number.isFinite))].sort(
    (a, b) => b - a,
  );
  return new Map(
    newestFirst.map((date, rank) => [
      date,
      4 * (1 - rank / newestFirst.length),
    ]),
  );
}

function score(candidate, previous, featuredRun) {
  let points = candidate.recency;
  if (candidate.photo.featured) points += 5 / (1 + featuredRun);
  if (!previous) return points;
  if (candidate.orientation === previous.orientation) points -= 2;
  const repeatsTheme = candidate.photo.themeSlugs.some((slug) =>
    previous.photo.themeSlugs.includes(slug),
  );
  if (repeatsTheme) points -= 1;
  return points;
}

export function orderPhotos(photos) {
  const recency = recencyScores(photos);
  const remaining = photos.map((photo) => ({
    photo,
    orientation: orientation(photo),
    recency: recency.get(Date.parse(photo.addedAt)) ?? 0,
  }));
  const ordered = [];
  let previous;
  let featuredRun = 0;
  while (remaining.length) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (const [index, candidate] of remaining.entries()) {
      const points = score(candidate, previous, featuredRun);
      if (points > bestScore) {
        bestIndex = index;
        bestScore = points;
      }
    }
    previous = remaining.splice(bestIndex, 1)[0];
    ordered.push(previous.photo);
    featuredRun = previous.photo.featured ? featuredRun + 1 : 0;
  }
  return ordered;
}
