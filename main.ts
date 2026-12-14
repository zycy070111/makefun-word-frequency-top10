import fs from 'node:fs';
import path from 'node:path';

// Lexicographic byte comparison of two words inside buf, used
// only for the final top-10 ordering and boundary ties.
// Returns <0 if a < b, >0 if a > b, 0 if equal.
function cmpWord(buf, aStart, aLen, bStart, bLen) {
  const m = aLen < bLen ? aLen : bLen;
  for (let k = 0; k < m; k++) {
    const d = buf[aStart + k] - buf[bStart + k];
    if (d !== 0) return d;
  }
  return aLen - bLen;
}

function solveBuffer(buf) {
  // Custom open-addressing hash table keyed directly on the raw
  // bytes: each slot remembers the offset/length of the first
  // occurrence of a word, so counting never allocates a string
  // per occurrence (the Map version did, which dominated on
  // large inputs). Strings are materialised only for the top 10.
  // Size the table to the input so large corpora skip the early
  // rehashes; small inputs keep the cheap default.
  let cap = buf.length > 1048576 ? 65536 : 8192;
  let mask = cap - 1;
  let starts = new Int32Array(cap).fill(-1);
  let lens = new Int32Array(cap);
  let counts = new Int32Array(cap);
  let hashes = new Uint32Array(cap);
  let distinct = 0;

  const n = buf.length;
  let start = -1;
  let h = 0;
  for (let i = 0; i <= n; i++) {
    const c = i < n ? buf[i] : 0;
    if (c >= 97 && c <= 122) {
      if (start < 0) {
        start = i;
        h = 5381;
      }
      h = Math.imul(h, 33) ^ c;
    } else if (start >= 0) {
      const len = i - start;
      const hash = h >>> 0;

      if (distinct * 10 > cap * 7) {
        // Grow x2 and rehash by stored hash.
        const oStarts = starts, oLens = lens, oCounts = counts, oHashes = hashes;
        cap <<= 1;
        mask = cap - 1;
        starts = new Int32Array(cap).fill(-1);
        lens = new Int32Array(cap);
        counts = new Int32Array(cap);
        hashes = new Uint32Array(cap);
        for (let s = 0; s < oStarts.length; s++) {
          if (oStarts[s] < 0) continue;
          let idx = (oHashes[s] ^ (oHashes[s] >>> 16)) & mask;
          while (starts[idx] >= 0) idx = (idx + 1) & mask;
          starts[idx] = oStarts[s];
          lens[idx] = oLens[s];
          counts[idx] = oCounts[s];
          hashes[idx] = oHashes[s];
        }
      }

      let idx = (hash ^ (hash >>> 16)) & mask;
      for (;;) {
        const s = starts[idx];
        if (s < 0) {
          starts[idx] = start;
          lens[idx] = len;
          counts[idx] = 1;
          hashes[idx] = hash;
          distinct++;
          break;
        }
        if (hashes[idx] === hash && lens[idx] === len &&
            cmpWord(buf, s, len, start, len) === 0) {
          counts[idx]++;
          break;
        }
        idx = (idx + 1) & mask;
      }
      start = -1;
    }
  }

  // Partial selection: keep a sorted top-10 of slot indices
  // (count desc, word asc). A candidate enters iff it is strictly
  // better than the current worst under that total order, so ties
  // at the boundary are resolved lexicographically regardless of
  // hash-table iteration order.
  const top = new Int32Array(10);
  let topLen = 0;
  for (let s = 0; s < cap; s++) {
    if (starts[s] < 0) continue;
    const count = counts[s];
    if (topLen === 10) {
      const worst = top[9];
      if (count < counts[worst]) continue;
      if (count === counts[worst] &&
          cmpWord(buf, starts[s], lens[s], starts[worst], lens[worst]) > 0) continue;
    }
    let pos = topLen < 10 ? topLen : 9;
    while (pos > 0) {
      const prev = top[pos - 1];
      if (counts[prev] > count) break;
      if (counts[prev] === count &&
          cmpWord(buf, starts[prev], lens[prev], starts[s], lens[s]) < 0) break;
      top[pos] = prev;
      pos--;
    }
    top[pos] = s;
    if (topLen < 10) topLen++;
  }

  let out = '';
  for (let i = 0; i < topLen; i++) {
    const s = top[i];
    out += buf.toString('ascii', starts[s], starts[s] + lens[s]) + ' ' + counts[s] + '\n';
  }
  return out;
}

let files = [];
try {
  files = fs.readdirSync('/input').filter((f) => f.endsWith('.in')).sort();
} catch {
  files = [];
}

if (files.length > 0) {
  fs.mkdirSync('/output', { recursive: true });
  for (const file of files) {
    const buf = fs.readFileSync(path.join('/input', file));
    const outName = file.slice(0, -3) + '.out';
    fs.writeFileSync(path.join('/output', outName), solveBuffer(buf));
  }
} else {
  const buf = fs.readFileSync(0);
  process.stdout.write(solveBuffer(buf));
}
