/** Faces from here on are the flowers, then the seasons. */
export const FIRST_FLOWER = 34;
export const FIRST_SEASON = 38;

/** Faces of one kind match each other: every face is its own kind, but all flowers are kind 34 and all seasons kind 35. */
export function kindOf(face: number): number {
  if (face < FIRST_FLOWER) return face;
  return face < FIRST_SEASON ? 34 : 35;
}

export const matches = (a: number, b: number): boolean => kindOf(a) === kindOf(b);
