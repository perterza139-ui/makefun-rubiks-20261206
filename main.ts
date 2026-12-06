import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const faces = 'URFDLB';
const corners = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const edges = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
type Cubies = { cp: Uint8Array; co: Uint8Array; ep: Uint8Array; eo: Uint8Array };
type Vector = readonly [number, number, number];

const normal: Vector[] = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const right: Vector[] = [normal[1], normal[5], normal[1], normal[1], normal[2], normal[4]];
const down: Vector[] = [normal[2], normal[3], normal[3], normal[5], normal[3], normal[3]];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const faceId = (v: Vector) => normal.findIndex(n => dot(n, v) === 1);
const facelet = (p: Vector, face: number) =>
  face * 9 + 3 * (1 + dot(p, down[face])) + 1 + dot(p, right[face]);

const positions: Vector[] = [...corners, ...edges].map(name => {
  const axes = [...name].map(f => normal[faces.indexOf(f)]);
  return [axes.reduce((sum, v) => sum + v[0], 0),
          axes.reduce((sum, v) => sum + v[1], 0),
          axes.reduce((sum, v) => sum + v[2], 0)];
});
const stickers = [...corners, ...edges].map((name, i) =>
  [...name].map(f => facelet(positions[i], faces.indexOf(f))));

function decode(colors: ArrayLike<string>): Cubies {
  function readPieces(names: string[], offset: number) {
    const permutation = new Uint8Array(names.length);
    const orientation = new Uint8Array(names.length);
    for (let slot = 0; slot < names.length; slot++) {
      const seen = stickers[slot + offset].map(index => colors[index]);
      const piece = names.findIndex(name => seen.every(f => name.includes(f)));
      permutation[slot] = piece;
      orientation[slot] = seen.indexOf(names[piece][0]);
    }
    return [permutation, orientation];
  }
  const [cp, co] = readPieces(corners, 0);
  const [ep, eo] = readPieces(edges, 8);
  return { cp, co, ep, eo };
}

const solved = [...faces].map(f => f.repeat(9)).join('');
const faceletPositions: Vector[] = [];
for (let f = 0; f < 6; f++) {
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      const n = normal[f];
      const r = right[f];
      const d = down[f];
      faceletPositions.push([n[0] + col * r[0] + row * d[0],
        n[1] + col * r[1] + row * d[1], n[2] + col * r[2] + row * d[2]]);
    }
  }
}

function clockwise(v: Vector, axis: Vector): Vector {
  const axial = dot(v, axis);
  return [axial * axis[0] + axis[2] * v[1] - axis[1] * v[2],
    axial * axis[1] + axis[0] * v[2] - axis[2] * v[0],
    axial * axis[2] + axis[1] * v[0] - axis[0] * v[1]];
}

const moves: Cubies[] = [];
for (const axis of normal) {
  const destinations = faceletPositions.map((p, i) => {
    if (dot(p, axis) !== 1) return i;
    const f = faceId(clockwise(normal[(i / 9) | 0], axis));
    return facelet(clockwise(p, axis), f);
  });
  let colors = [...solved];
  for (let turn = 0; turn < 3; turn++) {
    const next = colors.slice();
    destinations.forEach((to, from) => { next[to] = colors[from]; });
    moves.push(decode(next));
    colors = next;
  }
}

const allMoves = moves.map((_, i) => i);
const subgroupMoves = allMoves.filter(m => m < 3 || (m >= 9 && m < 12) || m % 3 === 1);
const moveFace = Uint8Array.from(allMoves, m => (m / 3) | 0);

const bitCount = new Uint8Array(4096);
for (let i = 1; i < bitCount.length; i++) bitCount[i] = bitCount[i >> 1] + (i & 1);
const sliceMasks = [0xf00];
for (let mask = 0; mask < 0xf00; mask++) {
  if (bitCount[mask] === 4) sliceMasks.push(mask);
}
const sliceIndex = new Uint16Array(4096);
sliceMasks.forEach((mask, index) => { sliceIndex[mask] = index; });

function encodeOrientation(values: Uint8Array, base: number) {
  let result = 0;
  for (let i = 0; i < values.length - 1; i++) result = result * base + values[i];
  return result;
}

function orientationTable(length: number, base: number) {
  const count = base ** (length - 1);
  const table = new Uint16Array(count * 18);
  const state = new Uint8Array(length);
  for (let coordinate = 0; coordinate < count; coordinate++) {
    let sum = 0;
    let code = coordinate;
    for (let i = length - 2; i >= 0; i--) {
      state[i] = code % base;
      sum += state[i];
      code = (code / base) | 0;
    }
    state[length - 1] = (base - sum % base) % base;
    for (let m = 0; m < moves.length; m++) {
      const perm = length === 8 ? moves[m].cp : moves[m].ep;
      const delta = length === 8 ? moves[m].co : moves[m].eo;
      let dest = 0;
      for (let i = 0; i < length - 1; i++) {
        dest = dest * base + (state[perm[i]] + delta[i]) % base;
      }
      table[coordinate * 18 + m] = dest;
    }
  }
  return table;
}

function sliceTable() {
  const table = new Uint16Array(495 * 18);
  for (let i = 0; i < sliceMasks.length; i++) {
    for (let m = 0; m < 18; m++) {
      let mask = 0;
      for (let j = 0; j < 12; j++) mask |= ((sliceMasks[i] >> moves[m].ep[j]) & 1) << j;
      table[i * 18 + m] = sliceIndex[mask];
    }
  }
  return table;
}

function rankPermutation(p: Uint8Array, start: number, length: number) {
  let used = 0;
  let rank = 0;
  for (let i = 0; i < length - 1; i++) {
    const digit = p[start + i] - start;
    const bit = 1 << digit;
    rank = rank * (length - i) + digit - bitCount[used & (bit - 1)];
    used |= bit;
  }
  return rank;
}

function permutationTable(kind: 'corners' | 'outer' | 'slice') {
  const start = kind === 'slice' ? 8 : 0;
  const length = kind === 'slice' ? 4 : 8;
  const count = length === 4 ? 24 : 40320;
  const table = new Uint16Array(count * 10);
  const state = new Uint8Array(12);
  const next = new Uint8Array(12);
  const digits = new Uint8Array(length);
  for (let coordinate = 0; coordinate < count; coordinate++) {
    let code = coordinate;
    for (let radix = 1; radix <= length; radix++) {
      digits[length - radix] = code % radix;
      code = (code / radix) | 0;
    }
    let available = (1 << length) - 1;
    for (let i = 0; i < length; i++) {
      let choices = available;
      for (let j = 0; j < digits[i]; j++) choices &= choices - 1;
      const bit = choices & -choices;
      state[start + i] = start + bitCount[bit - 1];
      available ^= bit;
    }
    for (let j = 0; j < 10; j++) {
      const move = moves[subgroupMoves[j]];
      const perm = kind === 'corners' ? move.cp : move.ep;
      for (let i = start; i < start + length; i++) next[i] = state[perm[i]];
      table[coordinate * 10 + j] = rankPermutation(next, start, length);
    }
  }
  return table;
}

// Both coordinates share the same move. Every edge is reversible, so BFS from
// the solved pair gives a lower bound on the distance back to that pair.
function distances(first: Uint16Array, second: Uint16Array, degree: number) {
  const width = second.length / degree;
  const distance = new Uint8Array(first.length / degree * width).fill(255);
  const queue = new Uint32Array(distance.length);
  let tail = 1;
  distance[0] = 0;
  for (let head = 0; head < tail; head++) {
    const pair = queue[head];
    const row = (pair / width) | 0;
    const a = row * degree;
    const b = (pair - row * width) * degree;
    const depth = distance[pair] + 1;
    for (let m = 0; m < degree; m++) {
      const next = first[a + m] * width + second[b + m];
      if (distance[next] !== 255) continue;
      distance[next] = depth;
      queue[tail++] = next;
    }
  }
  return distance;
}

const twistMove = orientationTable(8, 3);
const flipMove = orientationTable(12, 2);
const sliceMove = sliceTable();
const cornerMove = permutationTable('corners');
const outerMove = permutationTable('outer');
const middleMove = permutationTable('slice');
const twistSlice = distances(twistMove, sliceMove, 18);
const flipSlice = distances(flipMove, sliceMove, 18);
const twistFlip = distances(twistMove, flipMove, 18);
const cornerMiddle = distances(cornerMove, middleMove, 10);
const outerMiddle = distances(outerMove, middleMove, 10);

// Full subgroup states close to solved tighten the two projection bounds
// where the remaining search would otherwise branch most often.
const subgroupRadius = 6;
const subgroupDistance = new Map<number, number>([[0, 0]]);
function buildSubgroupDistances() {
  let frontier = [0];
  for (let depth = 1; depth <= subgroupRadius; depth++) {
    const next: number[] = [];
    for (const code of frontier) {
      const pair = Math.floor(code / 24);
      const c = ((pair / 40320) | 0) * 10;
      const e = (pair % 40320) * 10;
      const s = (code % 24) * 10;
      for (let m = 0; m < 10; m++) {
        const key = (cornerMove[c + m] * 40320 + outerMove[e + m]) * 24 + middleMove[s + m];
        if (subgroupDistance.has(key)) continue;
        subgroupDistance.set(key, depth);
        if (depth < subgroupRadius) next.push(key);
      }
    }
    frontier = next;
  }
}
buildSubgroupDistances();

// A sparse BFS of the complete phase-one coordinate supplies exact short
// distances. Absence from the table means the distance exceeds its radius.
const phaseOneRadius = 7;
const tripleKeys = new Uint32Array(1 << 25);
const tripleDepths = new Uint8Array(tripleKeys.length);
const tripleMask = tripleKeys.length - 1;

function tripleBucket(key: number) {
  let hash = Math.imul(key ^ key >>> 16, 0x45d9f3b);
  hash = Math.imul(hash ^ hash >>> 16, 0x45d9f3b);
  let bucket = (hash ^ hash >>> 16) & tripleMask;
  while (tripleKeys[bucket] !== 0 && tripleKeys[bucket] !== key) {
    bucket = (bucket + 1) & tripleMask;
  }
  return bucket;
}

function buildTripleDistances() {
  // The queue holds only layers that need expansion.
  const queue = new Uint32Array(1 << 21);
  let layerStart = 0;
  let tail = 1;
  tripleKeys[tripleBucket(1)] = 1;
  for (let depth = 1; depth <= phaseOneRadius; depth++) {
    const layerEnd = tail;
    for (let head = layerStart; head < layerEnd; head++) {
      const code = queue[head];
      const tf = (code / 495) | 0;
      const t = (tf >>> 11) * 18;
      const f = (tf & 2047) * 18;
      const s = (code - tf * 495) * 18;
      for (let m = 0; m < 18; m++) {
        const next = (twistMove[t + m] * 2048 + flipMove[f + m]) * 495 + sliceMove[s + m];
        const bucket = tripleBucket(next + 1);
        if (tripleKeys[bucket] !== 0) continue;
        tripleKeys[bucket] = next + 1;
        tripleDepths[bucket] = depth;
        if (depth < phaseOneRadius) queue[tail++] = next;
      }
    }
    layerStart = layerEnd;
  }
}
buildTripleDistances();

// Opposite faces commute; give them one canonical order.
const allowed = Array.from({ length: 7 }, (_, last) =>
  allMoves.filter(m => moveFace[m] !== last && (last === 6 || moveFace[m] !== last - 3)));
const allowedSubgroup = allowed.map(list =>
  subgroupMoves.map((m, index) => list.includes(m) ? index : -1).filter(i => i >= 0));

const invertMove = (m: number) => m - m % 3 + 2 - m % 3;
function inverseCube(cube: Cubies): Cubies {
  const cp = new Uint8Array(8), co = new Uint8Array(8);
  const ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    cp[cube.cp[i]] = i;
    co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[cube.ep[i]] = i;
    eo[cube.ep[i]] = cube.eo[i];
  }
  return { cp, co, ep, eo };
}

function frame(power: number) {
  function rotate(v: Vector): Vector {
    if (power === 1) return [v[1], v[2], v[0]];
    if (power === 2) return [v[2], v[0], v[1]];
    return v;
  }
  const faceMap = normal.map(n => faceId(rotate(n)));
  return {
    faceMap,
    fromFace: normal.map((_, i) => faceMap.indexOf(i)),
    destinations: faceletPositions.map((p, i) => facelet(rotate(p), faceMap[(i / 9) | 0])),
  };
}
const frames = [frame(0), frame(1), frame(2)];

function phaseOneBound(t: number, f: number, s: number) {
  return Math.max(twistSlice[t * 495 + s], flipSlice[f * 495 + s], twistFlip[t * 2048 + f]);
}

function solve(input: string) {
  const roots = frames.flatMap(({ faceMap, fromFace, destinations }) => {
    const colors = Array<string>(54);
    destinations.forEach((to, from) => { colors[to] = faces[faceMap[faces.indexOf(input[from])]]; });
    const cube = decode(colors);
    return [cube, inverseCube(cube)].map((state, reversed) => {
      let mask = 0;
      for (let i = 0; i < 12; i++) if (state.ep[i] >= 8) mask |= 1 << i;
      const twist = encodeOrientation(state.co, 3);
      const flip = encodeOrientation(state.eo, 2);
      const slice = sliceIndex[mask];
      return { state, fromFace, reversed, twist, flip, slice, bound: phaseOneBound(twist, flip, slice) };
    });
  });
  const prefix = new Uint8Array(32);
  const suffix = new Uint8Array(32);
  const cachedMoves = new Uint8Array(32);
  const cp = Array.from({ length: 33 }, () => new Uint8Array(8));
  const ep = Array.from({ length: 33 }, () => new Uint8Array(12));
  let root = roots[0];
  let cachedDepth = 0;
  let best: number[] | undefined;
  let limit = 22;
  let stopOnSolution = true;
  let nodes = 0;
  let stopAt = 200_000;

  function phaseTwo(c: number, e: number, s: number, remaining: number, last: number, depth: number): boolean {
    if (++nodes >= stopAt) return false;
    if (cornerMiddle[c * 24 + s] > remaining || outerMiddle[e * 24 + s] > remaining) return false;
    if ((c | e | s) === 0) return true;
    if (remaining <= subgroupRadius &&
        (subgroupDistance.get((c * 40320 + e) * 24 + s) ?? subgroupRadius + 1) > remaining) return false;
    const options = allowedSubgroup[last];
    for (let i = 0; i < options.length; i++) {
      const m = options[i];
      suffix[depth] = subgroupMoves[m];
      if (phaseTwo(cornerMove[c * 10 + m], outerMove[e * 10 + m], middleMove[s * 10 + m],
        remaining - 1, moveFace[subgroupMoves[m]], depth + 1)) return true;
      if (nodes >= stopAt) return false;
    }
    return false;
  }

  function finish(depth: number, last: number): boolean {
    // Reconstruct permutations only for subgroup hits, retaining the common
    // prefix with the previous hit.
    let shared = 0;
    while (shared < depth && shared < cachedDepth && prefix[shared] === cachedMoves[shared]) shared++;
    for (let i = shared; i < depth; i++) {
      const m = prefix[i];
      cachedMoves[i] = m;
      const move = moves[m];
      for (let j = 0; j < 8; j++) cp[i + 1][j] = cp[i][move.cp[j]];
      for (let j = 0; j < 12; j++) ep[i + 1][j] = ep[i][move.ep[j]];
    }
    cachedDepth = depth;
    const c = rankPermutation(cp[depth], 0, 8);
    const e = rankPermutation(ep[depth], 0, 8);
    const s = rankPermutation(ep[depth], 8, 4);
    let lower = Math.max(cornerMiddle[c * 24 + s], outerMiddle[e * 24 + s]);
    if (lower <= subgroupRadius) {
      lower = subgroupDistance.get((c * 40320 + e) * 24 + s) ?? subgroupRadius + 1;
    }
    for (let length = lower; depth + length <= limit && nodes < stopAt; length++) {
      if (!phaseTwo(c, e, s, length, last, 0)) continue;
      const solution = [...prefix.subarray(0, depth), ...suffix.subarray(0, length)];
      if (root.reversed) solution.reverse().forEach((m, i) => { solution[i] = invertMove(m); });
      best = solution.map(m => root.fromFace[moveFace[m]] * 3 + m % 3);
      limit = best.length - 1;
      return true;
    }
    return false;
  }

  function phaseOne(t: number, f: number, s: number, remaining: number, last: number, depth: number): boolean {
    if (++nodes >= stopAt || depth + remaining > limit || phaseOneBound(t, f, s) > remaining) return false;
    if (remaining === 0) return finish(depth, last) && stopOnSolution;
    if (remaining <= phaseOneRadius) {
      const bucket = tripleBucket((t * 2048 + f) * 495 + s + 1);
      if (tripleKeys[bucket] === 0 || tripleDepths[bucket] > remaining) return false;
    }
    const options = allowed[last];
    for (let i = 0; i < options.length; i++) {
      const m = options[i];
      // A phase-one prefix need not end with a move of the subgroup.
      if (remaining === 1 && (m % 3 === 1 || moveFace[m] % 3 === 0)) continue;
      prefix[depth] = m;
      if (phaseOne(twistMove[t * 18 + m], flipMove[f * 18 + m], sliceMove[s * 18 + m],
        remaining - 1, moveFace[m], depth + 1)) return true;
      if (nodes >= stopAt) return false;
    }
    return false;
  }

  function searchRoot(index: number, depth: number) {
    root = roots[index];
    cachedDepth = 0;
    cp[0].set(root.state.cp);
    ep[0].set(root.state.ep);
    return phaseOne(root.twist, root.flip, root.slice, depth, 6, 0);
  }

  for (let depth = roots[0].bound; depth <= 12 && !best && nodes < stopAt; depth++) searchRoot(0, depth);
  stopOnSolution = false;
  // This includes the first-solution attempt. The ten normal searches
  // together use at most 300 million visits.
  const budget = 30_000_000;
  for (let depth = Math.min(...roots.map(r => r.bound)); depth <= 15 && depth <= limit && nodes < budget; depth++) {
    for (let i = 0; i < roots.length && depth <= limit && nodes < budget; i++) {
      if (roots[i].bound > depth) continue;
      stopAt = Math.min(budget, nodes + 3_000_000);
      searchRoot(i, depth);
    }
  }
  if (!best) {
    // The subgroup diameter is 18. Leave enough room for a shortest prefix
    // and a subgroup solution even when the initial length cap was too tight.
    stopOnSolution = true;
    limit = 30;
    stopAt = nodes + 4_000_000;
    for (let depth = roots[0].bound; depth <= 12 && !best && nodes < stopAt; depth++) searchRoot(0, depth);
  }
  if (!best) throw new Error('Search budget exhausted before finding a solution');
  return best.map(m => faces[moveFace[m]] + ['', '2', "'"][m % 3]).join(' ');
}

const inputDirectory = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDirectory = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (let i = 1; i <= 10; i++) {
  const id = 'i' + String(i).padStart(3, '0');
  const result = solve(readFileSync(join(inputDirectory, id, 'cube.txt'), 'utf8').trim());
  const target = join(outputDirectory, id);
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, 'solution.txt'), result + '\n', 'utf8');
}
