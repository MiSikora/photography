function planRows(ratios, width, gap, viewportHeight) {
  const phone = width < 600;
  const compact = width < 970;
  const limit = phone ? 3 : compact ? 5 : 7;
  const defaultHeight = Math.min(
    viewportHeight * 0.7,
    width / (phone ? 1.53 : compact ? 2.45 : 3.1),
  );

  function scoreRow(row, isLast) {
    const count = row.length;
    const wide = row.some((ratio) => ratio >= 2);
    const tall = row.some((ratio) => ratio <= 0.5);
    if (wide && phone && count > 1) return null;
    if (compact && wide && row.some((ratio) => ratio > 1 && ratio < 2))
      return null;
    if (row.filter((ratio) => ratio >= 2 || ratio <= 0.5).length > 1)
      return null;

    // On phones, only a tall frame at one end can share a row with two neighbors.
    let stackedColumn = -1;
    const columns = row.slice();
    if (phone && count === 3) {
      if (row[0] <= 0.5) stackedColumn = 1;
      else if (row[2] <= 0.5) stackedColumn = 0;
      else return null;
      const stackRatio =
        1 / (1 / row[stackedColumn] + 1 / row[stackedColumn + 1]);
      columns.splice(stackedColumn, 2, stackRatio);
    }

    const sum = columns.reduce((total, ratio) => total + ratio, 0);
    const gaps = gap * (columns.length - 1);
    const stackGap = stackedColumn === -1 ? 0 : gap * columns[stackedColumn];
    const ideal = (width - gaps + stackGap) / sum;
    const maxHeight = Math.min(
      540,
      viewportHeight * 0.8,
      tall ? Infinity : defaultHeight * 1.6,
    );
    const height = Math.min(ideal, maxHeight);
    const used = sum * height + gaps - stackGap;
    let targetHeight = defaultHeight;
    if (wide) {
      targetHeight = width / (phone ? row[0] : compact ? 3.1 : 3.5);
    } else if (tall) {
      targetHeight = Math.min(
        viewportHeight * 0.76,
        width / (phone ? 0.77 : 2.25),
      );
    }

    // Balance row height and unused space. Favor neighbors for long frames
    // unless they would make a tall photo too narrow.
    let cost =
      Math.log(height / targetHeight) ** 2 +
      1.4 * (1 - used / width) ** 2 +
      0.04;

    if (!phone && !isLast && width - used > 1) cost += 1;
    if ((wide || tall) && count === 1 && !phone) cost += 0.55;
    if (tall && count === 1 && phone) cost += 1.3;
    if (
      tall &&
      count > 1 &&
      height * Math.min(...row) < Math.min(138, width * 0.31)
    )
      cost += 0.55;
    return { cost, height, stackedColumn, columns };
  }

  // Work backwards so each candidate includes the cost of all following rows.
  const best = Array(ratios.length + 1);
  best[ratios.length] = { cost: 0 };
  for (let start = ratios.length - 1; start >= 0; start--) {
    let winner = { cost: Infinity };
    const lastEnd = Math.min(start + limit, ratios.length);
    for (let end = start + 1; end <= lastEnd; end++) {
      const candidate = scoreRow(
        ratios.slice(start, end),
        end === ratios.length,
      );
      if (!candidate) continue;

      const cost = candidate.cost + best[end].cost;
      if (cost < winner.cost) winner = { ...candidate, cost };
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
      const stacked = column === row.stackedColumn;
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
