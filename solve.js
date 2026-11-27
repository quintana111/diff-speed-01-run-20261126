// Compact-anchor-free exact Myers line diff: a faster drop-in for makefun-diff 1.0.0.
//
// Strategy: intern every distinct line (content + newline-presence) to a small
// integer id, strip the common prefix/suffix on ids, then run Myers's greedy
// search on Int32Arrays with a compact per-d trace (one small array per d,
// indexed by (k+d)/2, so a diagonal's two predecessors are neighbours in the
// previous array). The search follows makefun-diff's rule exactly: on each
// diagonal the furthest reach wins, a deletion wins a tie over an insertion,
// a step never moves past either text's end, no edge diagonal is pruned, and
// every run of equal lines is followed as far as it goes; the first path to
// reach both ends is the script. Backtracking through the trace rebuilds that
// same path, and the patch is rendered from its runs with 3 lines of context.

/** Kept / deleted / inserted run kinds. */
const KEEP = 0;
const DEL = 1;
const INS = 2;

/**
 * Split a text into line ids. A line is its text up to and including its
 * "\n"; a final line without one is a line too. Lines are equal only when
 * they are the same code units with the same newline presence, so lines
 * with a newline and the one bare final line live in separate intern tables.
 */
function tokenize(text, withNl, bare, byId) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const ids = new Int32Array(parts.length);
  let count = 0;
  for (let i = 0; i < last; i++) {
    const s = parts[i];
    let id = withNl.get(s);
    if (id === undefined) {
      id = byId.length;
      byId.push(s + '\n');
      withNl.set(s, id);
    }
    ids[count++] = id;
  }
  if (parts[last] !== '') {
    const s = parts[last];
    let id = bare.get(s);
    if (id === undefined) {
      id = byId.length;
      byId.push(s);
      bare.set(s, id);
    }
    ids[count++] = id;
  }
  return ids.subarray(0, count);
}

/** The edit runs of old ids into new ids, as [kind, count] in order. */
function editRuns(a, b) {
  const n = a.length;
  const m = b.length;
  const runs = [];
  const push = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  };
  if (n === 0 && m === 0) return runs;

  // Forward search. snaps[d] holds, for every diagonal k = -d..d step 2, the
  // furthest old-line count reached on k after d edits and its snake, at
  // index (k + d) / 2. A value of -1 marks a diagonal no path reached.
  const snaps = [];
  let x = 0;
  let y = 0;
  while (x < n && y < m && a[x] === b[y]) { x++; y++; }
  let prev = Int32Array.from([x]);
  snaps.push(prev);
  let dFinal = 0;
  let kFinal = 0;
  if (x < n || y < m) {
    outer: for (let d = 1; d <= n + m; d++) {
      const cur = new Int32Array(d + 1);
      for (let i = 0; i <= d; i++) {
        const k = -d + 2 * i;
        // Predecessors on d - 1: diagonal k - 1 sits at i - 1, k + 1 at i.
        const rem = i > 0 ? prev[i - 1] : -1;
        const add = i < d ? prev[i] : -1;
        const canDel = rem >= 0 && rem < n;
        const canIns = add >= 0 && add - k <= m;
        if (!canDel && !canIns) { cur[i] = -1; continue; }
        // Deletion's reach is rem + 1, insertion's is add; deletion wins ties.
        let xx;
        if (canDel && (!canIns || rem >= add - 1)) xx = rem + 1;
        else xx = add;
        let yy = xx - k;
        while (xx < n && yy < m && a[xx] === b[yy]) { xx++; yy++; }
        cur[i] = xx;
        if (xx >= n && yy >= m) { dFinal = d; kFinal = k; snaps.push(cur); break outer; }
      }
      snaps.push(cur);
      prev = cur;
    }
  }

  // Backtrack from the end, undoing each edit and its snake, in reverse.
  const segs = [];
  let cx = n;
  let ck = kFinal;
  for (let d = dFinal; d >= 1; d--) {
    const before = snaps[d - 1];
    const ri = (ck - 1 + (d - 1)) / 2;
    const ai = (ck + 1 + (d - 1)) / 2;
    const rem = ri >= 0 && ri < before.length ? before[ri] : -1;
    const add = ai >= 0 && ai < before.length ? before[ai] : -1;
    const canDel = rem >= 0 && rem < n;
    const canIns = add >= 0 && add - ck <= m;
    const isDel = canDel && (!canIns || rem >= add - 1);
    const xMid = isDel ? rem + 1 : add;
    const keep = cx - xMid;
    if (keep > 0) segs.push([KEEP, keep]);
    segs.push([isDel ? DEL : INS, 1]);
    if (isDel) { cx = rem; ck--; }
    else { cx = add; ck++; }
  }
  if (cx > 0) segs.push([KEEP, cx]);
  segs.reverse();
  for (const seg of segs) push(seg[0], seg[1]);
  return runs;
}

/** makefun-diff 1.0.0's patch of input { old, new }, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' ||
      typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const byId = [];
  const withNl = new Map();
  const bare = new Map();
  const oldIds = tokenize(input.old, withNl, bare, byId);
  const newIds = tokenize(input.new, withNl, bare, byId);
  const n = oldIds.length;
  const m = newIds.length;

  // Common prefix, then common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && oldIds[prefix] === newIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix &&
         oldIds[n - 1 - suffix] === newIds[m - 1 - suffix]) suffix++;
  const runs = [];
  const push = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  };
  push(KEEP, prefix);
  for (const r of editRuns(oldIds.subarray(prefix, n - suffix),
                            newIds.subarray(prefix, m - suffix))) push(r[0], r[1]);
  push(KEEP, suffix);

  // Change runs: each a stretch of deletions/insertions between kept lines.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r[0] === KEEP) { o += r[1]; p += r[1]; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r[0] === DEL) { c.dels += r[1]; o += r[1]; deleted += r[1]; }
    else { c.ins += r[1]; p += r[1]; inserted += r[1]; }
  }

  // Hunks: runs at most 6 kept lines apart share one, with 3 lines context.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  // A patch line: op, the line itself, and a "%" line when it had no newline.
  const emit = (op, line) => {
    out.push(op, line);
    if (line.charCodeAt(line.length - 1) !== 10) out.push('\n%\n');
  };
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) emit('=', byId[oldIds[at]]);
      for (let i = 0; i < c.dels; i++) emit('-', byId[oldIds[c.o + i]]);
      for (let i = 0; i < c.ins; i++) emit('+', byId[newIds[c.p + i]]);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) emit('=', byId[oldIds[at]]);
  }
  return out.join('');
}
