// Ported from ffalt/mah src/app/model/random-layout/consts.ts at f3b213158d299639e4bbf1bc6cbe79a3380de2bd, with docs/reference/generator-5wide.patch applied.
export const X_MAX = 8;
export const Y_MAX = 12;
// Set per generation call by setLimits(); generation is synchronous.
export let Z_MAX = 0;
export let TARGET_COUNT = 0;
export type RandomBaseLayerMode = 'checker' | 'lines' | 'rings' | 'areas' | 'cross' | 'diamond' | 'triangle' | 'shapes';
export type RandomSymmetry = 'true' | 'false';
export interface BaseLayerOptions {
	minTarget: number;
	maxTarget: number;
	xMax: number;
	yMax: number;
}

/** Stone count and highest layer index (0 is the bottom) for the next generation. */
export function setLimits(stones: number, maxLayer: number): void {
	TARGET_COUNT = stones;
	Z_MAX = maxLayer;
}
