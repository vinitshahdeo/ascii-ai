/**
 * Display width of a grapheme in a monospace grid.
 *
 * Box-drawing characters and arrows are East Asian "ambiguous" width; every
 * monospace font LLM output is viewed in renders them as 1 column, so we do too.
 * CJK, full-width forms and emoji take 2 columns.
 */

const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f], // Hangul Jamo initial consonants
  [0x2e80, 0x303e], // CJK radicals, Kangxi, CJK symbols and punctuation
  [0x3041, 0x33ff], // Hiragana, Katakana, Bopomofo, Hangul compat, Kanbun, CJK strokes, enclosed
  [0x3400, 0x4dbf], // CJK Extension A
  [0x4e00, 0x9fff], // CJK Unified Ideographs
  [0xa000, 0xa4cf], // Yi
  [0xa960, 0xa97f], // Hangul Jamo Extended-A
  [0xac00, 0xd7a3], // Hangul syllables
  [0xf900, 0xfaff], // CJK compatibility ideographs
  [0xfe10, 0xfe19], // Vertical forms
  [0xfe30, 0xfe6f], // CJK compatibility forms, small form variants
  [0xff00, 0xff60], // Full-width forms
  [0xffe0, 0xffe6], // Full-width signs
  [0x1f300, 0x1f64f], // Misc symbols and pictographs, emoticons
  [0x1f900, 0x1f9ff], // Supplemental symbols and pictographs
  [0x20000, 0x2fffd], // CJK Extension B..F
  [0x30000, 0x3fffd], // CJK Extension G..
];

const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;
const REGIONAL_INDICATOR = /\p{Regional_Indicator}/u;
const ZERO_WIDTH = /^[\p{Mn}\p{Me}\p{Cf}]+$/u;

function inWideRange(cp: number): boolean {
  let lo = 0;
  let hi = WIDE_RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b] = WIDE_RANGES[mid]!;
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return true;
  }
  return false;
}

export function graphemeWidth(g: string): 0 | 1 | 2 {
  if (g.length === 0) return 0;
  const cp = g.codePointAt(0)!;
  if (cp < 0x300) return cp < 0x20 ? 0 : 1; // fast path: ASCII and Latin
  if (cp >= 0x2500 && cp <= 0x259f) return 1; // box drawing, block elements
  if (ZERO_WIDTH.test(g)) return 0;
  if (g.includes('\uFE0F')) return 2; // emoji presentation selector
  if (g.includes('\uFE0E')) return 1; // text presentation selector
  if (EMOJI_PRESENTATION.test(g) || REGIONAL_INDICATOR.test(g)) return 2;
  return inWideRange(cp) ? 2 : 1;
}

type SegmenterLike = { segment(input: string): Iterable<{ segment: string; index: number }> };

let segmenter: SegmenterLike | null | undefined;

/** Splits a string into graphemes with their UTF-16 offsets. Falls back to code points. */
export function graphemes(s: string): { segment: string; index: number }[] {
  if (segmenter === undefined) {
    const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => SegmenterLike }).Segmenter;
    segmenter = Seg ? new Seg(undefined, { granularity: 'grapheme' }) : null;
  }
  if (segmenter) return Array.from(segmenter.segment(s), ({ segment, index }) => ({ segment, index }));
  const out: { segment: string; index: number }[] = [];
  let i = 0;
  for (const ch of s) {
    out.push({ segment: ch, index: i });
    i += ch.length;
  }
  return out;
}

export function displayWidth(s: string): number {
  let w = 0;
  for (const { segment } of graphemes(s)) w += graphemeWidth(segment);
  return w;
}
