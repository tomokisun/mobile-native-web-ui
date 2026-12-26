/** Matches shorter than this cost about as much as the bytes themselves. */
const MIN_MATCH = 12;
const SEED = 8;
/** Positions tried for one seed. More finds longer matches in repetitive files, slowly. */
const MAX_CANDIDATES = 64;

/**
 * Describes `target` as pieces of `base` and new bytes. Repeats, with every number a LEB128 varint:
 *
 *     new bytes: length, bytes
 *     copy from base: length, zigzag distance from the end of the previous copy
 *
 * The shells rebuild the file in `applyDelta` (Swift) and `Delta.kt` (Kotlin).
 */
export function encodeDelta(base: Uint8Array, target: Uint8Array): Buffer {
  const seeds = new Map<string, number[]>();
  const latin = Buffer.from(base).toString('latin1');
  for (let i = 0; i + SEED <= base.length; i++) {
    const seed = latin.slice(i, i + SEED);
    const positions = seeds.get(seed);
    if (!positions) seeds.set(seed, [i]);
    else if (positions.length < MAX_CANDIDATES) positions.push(i);
  }
  const wanted = Buffer.from(target).toString('latin1');
  const matchLength = (from: number, at: number) => {
    let length = 0;
    while (from + length < base.length && at + length < target.length && base[from + length] === target[at + length]) length++;
    return length;
  };

  const out: Uint8Array[] = [];
  let written = 0;
  let expected = 0;
  const emit = (until: number, from: number, length: number) => {
    out.push(varint(until - written), target.subarray(written, until), varint(length), varint(zigzag(from - expected)));
    written = until + length;
    expected = from + length;
  };
  for (let at = 0; at < target.length;) {
    // Edits mostly replace a few bytes, so the text after one tends to go on where the last copy ended.
    let from = expected + (at - written);
    let length = from < base.length ? matchLength(from, at) : 0;
    for (const candidate of seeds.get(wanted.slice(at, at + SEED)) ?? []) {
      const found = matchLength(candidate, at);
      if (found > length) [from, length] = [candidate, found];
    }
    if (length < MIN_MATCH) {
      at++;
      continue;
    }
    let start = at;
    while (start > written && from > 0 && base[from - 1] === target[start - 1]) {
      start--;
      from--;
      length++;
    }
    emit(start, from, length);
    at = written;
  }
  if (written < target.length) emit(target.length, expected, 0);
  return Buffer.concat(out);
}

/** The reference for the shells' decoders. */
export function applyDelta(base: Uint8Array, delta: Uint8Array): Buffer {
  const out: Uint8Array[] = [];
  let at = 0;
  let position = 0;
  const read = () => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = delta[at++]!;
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
  };
  while (at < delta.length) {
    const added = read();
    out.push(delta.subarray(at, at += added));
    const length = read();
    const distance = read();
    position += distance % 2 ? -(distance + 1) / 2 : distance / 2;
    out.push(base.subarray(position, position += length));
  }
  return Buffer.concat(out);
}

const zigzag = (value: number) => (value < 0 ? -value * 2 - 1 : value * 2);

function varint(value: number): Uint8Array {
  const bytes: number[] = [];
  for (; value >= 0x80; value = Math.floor(value / 128)) bytes.push((value % 128) | 0x80);
  return Uint8Array.from([...bytes, value]);
}
