function planRows(ratios, width, gap, viewportHeight) {
  const target = Math.min(
    viewportHeight * 0.7,
    width / (width < 600 ? 1.53 : width < 970 ? 2.45 : 3.1),
  );
  const limit = Math.min(540, viewportHeight * 0.8);
  const cost = (height) => Math.log(height / target) ** 2 + 0.04;

  const best = [{ end: 0, cost: 0 }];
  for (let start = 0; start < ratios.length; start++) {
    const previous = best[start];
    if (!previous) continue;
    let sum = 0;
    for (let end = start + 1; end <= ratios.length; end++) {
      sum += ratios[end - 1];
      const space = width - gap * (end - start - 1);
      if (space <= 0) break;

      const last = end === ratios.length;
      const singleOnPhone = width < 600 && end === start + 1;
      let height = space / sum;
      if (!singleOnPhone && height > limit) {
        if (!last) continue;
        height = limit;
      }

      const unused = last ? (space - sum * height) / width : 0;
      const total = previous.cost + cost(height) + 1.4 * unused ** 2;
      if (!best[end] || total < best[end].cost)
        best[end] = { previous, end, height, cost: total };
    }
  }

  const rows = [];
  for (let row = best[ratios.length]; row?.previous; row = row.previous)
    rows.push(row);
  return rows.reverse();
}

export function layoutPhotos(ratios, width, gap, viewportHeight) {
  const rows = planRows(ratios, width, gap, viewportHeight);
  const tiles = [];
  let top = 0;
  for (const { end, height } of rows) {
    let left = 0;
    while (tiles.length < end) {
      const tileWidth = ratios[tiles.length] * height;
      tiles.push({ left, top, width: tileWidth, height });
      left += tileWidth + gap;
    }
    top += height + gap;
  }
  return { tiles, height: Math.max(0, top - gap) };
}
