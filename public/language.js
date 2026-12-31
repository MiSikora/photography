export const polish = {
  Photography: "Fotografia",
  "All photos": "Wszystkie",
  Themes: "Tematy",
  Motifs: "Motywy",
  People: "Ludzie",
  Colors: "Kolory",
  Blur: "Rozmycie",
  Match: "Zbieżność",
  Dream: "Sen",
  Frame: "Rama",
  Geometry: "Geometria",
  Nightlife: "Nocne życie",
  Reflection: "Odbicie",
  Repetition: "Powtórzenie",
  Shadow: "Cień",
  Silhouette: "Sylwetka",
  Space: "Przestrzeń",
  Crowd: "Tłum",
  Gesture: "Gest",
  Glimpse: "Mgnienie",
  Group: "Grupa",
  Pair: "Para",
  Solo: "Solo",
  Trace: "Ślad",
  "B&W": "Czerń i biel",
  Black: "Czerń",
  Blue: "Błękit",
  Brown: "Brąz",
  Green: "Zieleń",
  Orange: "Pomarańcz",
  Pink: "Róż",
  Purple: "Fiolet",
  Red: "Czerwień",
  White: "Biel",
  Yellow: "Żółć",
  Color: "Kolor",
  Shape: "Kształt",
  Circles: "Koła",
  Lines: "Linie",
  Squares: "Kwadraty",
  "No photos yet.": "Nie ma jeszcze zdjęć.",
  "Photo viewer": "Przeglądarka zdjęć",
  "Copy photo link": "Kopiuj link do zdjęcia",
  "Link copied": "Skopiowano link",
  "Close viewer": "Zamknij przeglądarkę zdjęć",
  "Previous photo": "Poprzednie zdjęcie",
  "Next photo": "Następne zdjęcie",
  "Read poem": "Przeczytaj wiersz",
  Close: "Zamknij",
  Poems: "Wiersze",
  "Previous poem": "Poprzedni wiersz",
  "Next poem": "Następny wiersz",
  "Read again": "Przeczytaj ponownie",
  "Reveal photograph": "Pokaż zdjęcie",
  "Finish reading": "Zakończ czytanie",
  "touch me": "dotknij mnie",
  "another five": "kolejne pięć",
  "Retry photograph": "Spróbuj ponownie wczytać zdjęcie",
  "Photo unavailable. Tap to retry.":
    "Zdjęcie niedostępne. Dotknij, aby spróbować ponownie.",
  "Cannot load gallery": "Nie udało się wczytać galerii",
  "Not found": "Nie znaleziono",
  "Page not found": "Nie znaleziono strony",
};

export function translate(text) {
  return document.documentElement.lang === "pl" && Object.hasOwn(polish, text)
    ? polish[text]
    : text;
}

export function localize(root) {
  const override = document.documentElement.dataset.language;
  if (override) {
    for (const link of root.querySelectorAll("a[href]")) {
      const url = new URL(link.getAttribute("href"), document.baseURI);
      url.searchParams.set("lang", override);
      link.href = url.href;
    }
  }

  if (document.documentElement.lang !== "pl") return;
  for (const element of root.querySelectorAll("[data-translate]")) {
    // Group buttons keep their nested span for the selected theme.
    const text = element.firstChild;
    text.data = translate(text.data);
  }
  for (const attribute of ["aria-label", "title"]) {
    for (const element of root.querySelectorAll(`[${attribute}]`)) {
      element.setAttribute(
        attribute,
        translate(element.getAttribute(attribute)),
      );
    }
  }
  const tiles = root.querySelectorAll(".tile");
  tiles.forEach((tile, index) => {
    const image = tile.querySelector("[data-numbered]");
    if (image) image.alt = `Zdjęcie ${index + 1} z ${tiles.length}`;
  });
}
