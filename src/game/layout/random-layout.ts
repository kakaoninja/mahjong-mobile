// Ported from ffalt/mah src/app/model/random-layout/random-layout.ts at f3b213158d299639e4bbf1bc6cbe79a3380de2bd, with docs/reference/generator-5wide.patch applied.
import type { Mapping } from './types';
import { type RandomBaseLayerMode, type RandomSymmetry, TARGET_COUNT } from './consts';
import { hasMultipleLevels } from './utilities';
import { generateBaseLayer } from './base-layer';
import { fillLayout } from './upper-layers';
import { optimizeMapping } from './optimize';

// Random Mahjong layout generator that produces a mapping of exactly TARGET_COUNT places
// abiding by the following constraints:
// - Bounds: x in [0..X_MAX], y in [0..Y_MAX], z in [0..Z_MAX]
// - Uniqueness: each [z,x,y] at most once
// - Support: for z>0, supported by same (x,y) at z-1 or orthogonal neighbor at distance 1
// - Uses a 1-step grid for x and y

const maxMappingPasses = 100;
// Fewer than in the original: a base layer that cannot be filled in some tries hardly ever can, and each try is slow.
const maxFillPasses = 15;

function generateRandomMappingRaw(mirrorX: boolean, mirrorY: boolean, mode: string): Mapping {
	const mapping = generateBaseLayer(mirrorX, mirrorY, mode);
	for (let index = 0; index < maxFillPasses; index++) {
		const filled = fillLayout(mapping, mirrorX, mirrorY);
		if (filled.length === TARGET_COUNT) {
			return filled;
		}
	}
	return [];
}

/** Returns [] when no layout was found; otherwise a layout normalised to start at 0, 0, 0. */
export function generateRandomMapping(
	mirrorX: RandomSymmetry,
	mirrorY: RandomSymmetry,
	mode: RandomBaseLayerMode
): Mapping {
	const symmetricX = mirrorX === 'true';
	const symmetricY = mirrorY === 'true';
	let mapping: Mapping = [];
	let passes = 0;
	while (mapping.length !== TARGET_COUNT || !hasMultipleLevels(mapping)) {
		mapping = generateRandomMappingRaw(symmetricX, symmetricY, mode);
		passes++;
		if (passes > maxMappingPasses) {
			return [];
		}
	}
	return optimizeMapping(mapping);
}
