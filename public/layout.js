function planRows(ratios, width, gap, viewportHeight) {
  const phone = width < 600;
  const tablet = width < 970;
  const limit = phone ? 3 : tablet ? 5 : 7;
  const aim = Math.min(
    viewportHeight * 0.7,
    width / (phone ? 1.53 : tablet ? 2.45 : 3.1),
  );

  // Work backwards so each candidate includes the cost of all following rows.
  const best = Array(ratios.length + 1);
  best[ratios.length] = { cost: 0 };
  for (let start = ratios.length - 1; start >= 0; start--) {
    let winner = { cost: Infinity };
    const maxCount = Math.min(limit, ratios.length - start);
    for (let count = 1; count <= maxCount; count++) {
      const row = ratios.slice(start, start + count);
      const wide = row.some((ratio) => ratio >= 2);
      const tall = row.some((ratio) => ratio <= 0.5);
      if (wide && phone && count > 1) continue;
      if (tablet && wide && row.some((ratio) => ratio > 1 && ratio < 2))
        continue;
      if (row.filter((ratio) => ratio >= 2 || ratio <= 0.5).length > 1)
        continue;

      // On phones, only a tall frame at one end can share a row with two neighbors.
      let pair = -1;
      const columns = row.slice();
      if (phone && count === 3) {
        if (row[0] <= 0.5) pair = 1;
        else if (row[2] <= 0.5) pair = 0;
        else continue;
        columns.splice(pair, 2, 1 / (1 / row[pair] + 1 / row[pair + 1]));
      }

      const sum = columns.reduce((total, ratio) => total + ratio, 0);
      const gaps = gap * (columns.length - 1);
      const stackGap = pair === -1 ? 0 : gap * columns[pair];
      const ideal = (width - gaps + stackGap) / sum;
      const maxHeight = Math.min(
        540,
        viewportHeight * 0.8,
        tall ? Infinity : aim * 1.6,
      );
      const height = Math.min(ideal, maxHeight);
      const used = sum * height + gaps - stackGap;
      const target = wide
        ? width / (phone ? row[0] : tablet ? 3.1 : 3.5)
        : tall
          ? Math.min(viewportHeight * 0.76, width / (phone ? 0.77 : 2.25))
          : aim;

      // Balance row height and unused space. Favor neighbors for long frames
      // unless they would make a tall photo too narrow.
      let cost =
        Math.log(height / target) ** 2 + 1.4 * (1 - used / width) ** 2 + 0.04;
      // Prefer filling the earlier rows and leave spare room at the end.
      if (!phone && start + count < ratios.length && width - used > 1)
        cost += 1;
      if ((wide || tall) && count === 1 && !phone) cost += 0.55;
      if (tall && count === 1 && phone) cost += 1.3;
      if (
        tall &&
        count > 1 &&
        height * Math.min(...row) < Math.min(138, width * 0.31)
      )
        cost += 0.55;
      cost += best[start + count].cost;
      if (cost < winner.cost) winner = { cost, height, pair, columns };
    }
    best[start] = winner;
  }
  return best;
}

export function layoutPhotos(ratios, width, gap, viewportHeight) {
  const rows = planRows(ratios, width, gap, viewportHeight);
  const tiles = [];
  let rowTop = 0;
  while (tiles.length < ratios.length) {
    const row = rows[tiles.length];
    let left = 0;
    for (const [column, ratio] of row.columns.entries()) {
      const stacked = column === row.pair;
      const tileWidth = ratio * (stacked ? row.height - gap : row.height);
      let top = rowTop;
      for (let i = 0; i < (stacked ? 2 : 1); i++) {
        const height = tileWidth / ratios[tiles.length];
        tiles.push({ left, top, width: tileWidth, height });
        top += height + gap;
      }
      left += tileWidth + gap;
    }
    rowTop += row.height + gap;
  }
  return { tiles, height: Math.max(0, rowTop - gap) };
}
