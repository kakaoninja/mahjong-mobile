// Ported from ffalt/mah src/app/model/random-layout/consts.ts at f3b213158d299639e4bbf1bc6cbe79a3380de2bd, with docs/reference/generator-5wide.patch applied.
// Set per generation call by setLimits(); generation is synchronous.
export let X_MAX = 8;
export let Y_MAX = 12;
export let Z_MAX = 0;
export let TARGET_COUNT = 0;
/** Range of the base layer's stone count before mirroring, see splitArea() in base-layer.ts. */
export let BASE_MIN = 18;
export let BASE_MAX = 32;
export type RandomBaseLayerMode = 'checker' | 'lines' | 'rings' | 'areas' | 'cross' | 'diamond' | 'triangle' | 'shapes';
export type RandomSymmetry = 'true' | 'false';
export interface BaseLayerOptions {
	minTarget: number;
	maxTarget: number;
	xMax: number;
	yMax: number;
}

/** Board size in stones (wide x tall) and the base layer range. */
export interface BoardSize {
	readonly width: number;
	readonly height: number;
	readonly baseMin: number;
	readonly baseMax: number;
}

/** Stone count, highest layer index (0 is the bottom) and board for the next generation. */
export function setLimits(stones: number, maxLayer: number, board: BoardSize): void {
	TARGET_COUNT = stones;
	Z_MAX = maxLayer;
	// A stone covers two half-stone steps, so a board of w stones spans x 0..2w-2.
	X_MAX = 2 * board.width - 2;
	Y_MAX = 2 * board.height - 2;
	BASE_MIN = board.baseMin;
	BASE_MAX = board.baseMax;
}
