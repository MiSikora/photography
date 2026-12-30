function planRows(ratios, width, gap, viewportHeight) {
  const target = Math.min(
    viewportHeight * 0.7,
    width / (width < 600 ? 1.53 : width < 970 ? 2.45 : 3.1),
  );
  const limit = Math.min(540, viewportHeight * 0.8);
  const cost = (height) => Math.log(height / target) ** 2 + 0.04;

  function heightLimit(start, end, previous = limit) {
    if (width < 600 && end === start + 1) return Infinity;
    return Math.min(limit, previous);
  }

  const tails = [];
  let sum = 0;
  let widest = 0;
  for (let start = ratios.length - 1; start >= 0; start--) {
    sum += ratios[start];
    widest = Math.max(widest, ratios[start]);
    const space = width - gap * (ratios.length - start - 1);
    if (space <= 0) break;
    tails[start] = {
      sum,
      space,
      height: Math.min(space / sum, 900 / widest),
    };
  }

  let winner;
  function finish(row) {
    const tail = tails[row.end];
    if (!tail) return;
    const height = Math.min(
      tail.height,
      heightLimit(row.end, ratios.length, row.height),
    );
    const unused = (tail.space - tail.sum * height) / width;
    const total = row.cost + cost(height) + 1.4 * unused ** 2;
    if (!winner || total < winner.cost)
      winner = { previous: row, end: ratios.length, height, cost: total };
  }

  const best = [{ end: 0, cost: 0, height: limit }];
  finish(best[0]);
  for (let start = 0; start < ratios.length; start++) {
    const previous = best[start];
    if (!previous) continue;
    let sum = 0;
    let widest = 0;
    for (let end = start + 1; end < ratios.length; end++) {
      sum += ratios[end - 1];
      widest = Math.max(widest, ratios[end - 1]);
      const height = (width - gap * (end - start - 1)) / sum;
      if (height <= 0) break;
      if (height > heightLimit(start, end) || height * widest > 900) continue;
      const row = { previous, end, height, cost: previous.cost + cost(height) };
      // A taller row can win by allowing a larger last row.
      finish(row);
      if (!best[end] || row.cost < best[end].cost) best[end] = row;
    }
  }

  const rows = [];
  for (let row = winner; row?.previous; row = row.previous) rows.push(row);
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
