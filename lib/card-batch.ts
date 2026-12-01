// Which cards the filter grid should ask the server for next.
//
// Pure, and in a file of its own, because getting it wrong shows up as the same
// product printed twice in a row. The grid asks for cards in batches while the
// shopper scrolls, and a batch can still be on its way when the window grows
// again. The old guard compared the whole request with the one in flight, so a
// window that had grown asked for a list that merely OVERLAPPED the pending one -
// a different list, so not caught - and both answers landed in the grid. It hit
// hardest on a sorted page (Price: low to high), where almost none of the
// server-rendered first page is in the opening window, the grid starts short,
// the scroll trigger fires straight away, and the cheapest products at the top
// were the ones fetched twice.
//
// So an id is "spoken for" from the moment it is asked for, not only once it has
// arrived: anything loaded or in flight is never asked for again.

/** The next ids to fetch: the window's ids that are neither on the page nor
 *  already asked for, in window order, at most `size` of them. */
export function nextCardBatch(
  windowIds: readonly string[],
  loaded: ReadonlySet<string>,
  inFlight: ReadonlySet<string>,
  size: number,
): string[] {
  const cap = Math.max(1, Math.floor(size) || 1)
  const out: string[] = []
  for (const id of windowIds) {
    if (loaded.has(id) || inFlight.has(id)) continue
    out.push(id)
    if (out.length === cap) break
  }
  return out
}
