export type Level = 'easy' | 'medium' | 'hard' | 'extreme';

/** Number of slots in the holder. */
export const HOLDER_SLOTS = 4;

/**
 * [z, x, y]. z is the layer, 0 at the bottom. x and y are in half stones:
 * a stone covers x..x+2 and y..y+2. Normalised so the smallest x and y are 0,
 * therefore x is 0..8 (5 stones wide) and y is 0..12 (7 stones tall).
 */
export type Position = readonly [z: number, x: number, y: number];

/** Stones are identified everywhere by their index into these arrays. Never mutated. */
export interface Deal {
  readonly level: Level;
  readonly positions: readonly Position[];
  /** Face per stone, 0..33. Order: Man 1-9, Pin 1-9, Sou 1-9, Ton, Nan, Shaa, Pei, Haku, Hatsu, Chun. */
  readonly faces: readonly number[];
  /** Whether each stone lies upside-down at the start. */
  readonly upsideDown: readonly boolean[];
  /** A winning path: moving the stones off the board in this order clears the board and the holder. */
  readonly solution: readonly number[];
}

/** Plain JSON data, never mutated. */
export interface GameState {
  readonly deal: Deal;
  /** Per stone: true once it left the board (into the holder or removed). */
  readonly gone: readonly boolean[];
  /** Stones in the holder, oldest first. */
  readonly holder: readonly number[];
  /** The one flipped stone, or null. */
  readonly flipped: number | null;
  /** Per stone: true once an upside-down stone has been flipped face up. */
  readonly seen: readonly boolean[];
  /** The upside-down stone that turned back when the flipped stone was flipped. Null whenever there is no flipped stone. */
  readonly previous: number | null;
  readonly status: 'playing' | 'won' | 'lost';
}

/** What a move did, in order, so that the display can animate it. */
export type GameEvent =
  | { readonly type: 'flip'; readonly stone: number }
  | { readonly type: 'turnBack'; readonly stone: number }
  | { readonly type: 'toHolder'; readonly stone: number }
  /** Both stones vanish from wherever they are: board or holder. */
  | { readonly type: 'pair'; readonly stones: readonly [number, number] };

export interface MoveResult {
  readonly state: GameState;
  /** Empty when the tap did nothing. */
  readonly events: readonly GameEvent[];
}
