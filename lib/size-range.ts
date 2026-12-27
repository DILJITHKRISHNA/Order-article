/** Children's sizes run up to 13 and then start again at 1 (adult sizes). */
const LAST_CHILD_SIZE = 13;

function countUp(start: number, end: number): number[] {
  const sizes: number[] = [];
  for (let value = start; value <= end; value += 1) {
    sizes.push(value);
  }
  return sizes;
}

/** Sizes in wearing order, e.g. "11X1" is 11, 12, 13, 1. */
export function parseSizeRange(range: string): number[] {
  const normalized = range.trim().toUpperCase().replace(",", ".");

  const rangeMatch = normalized.match(/^(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)$/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);

    if (Number.isNaN(start) || Number.isNaN(end)) return [];

    if (start <= end) return countUp(start, end);
    if (start > LAST_CHILD_SIZE) return [start];

    return [...countUp(start, LAST_CHILD_SIZE), ...countUp(1, end)];
  }

  const single = Number(normalized);
  if (!Number.isNaN(single)) return [single];

  return [];
}

export function sizeMatchesRange(size: string, sizeRange: string): boolean {
  const numericSize = Number(size);
  if (Number.isNaN(numericSize)) return false;

  return parseSizeRange(sizeRange).includes(numericSize);
}
