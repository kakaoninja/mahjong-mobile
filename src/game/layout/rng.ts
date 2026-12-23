// Ported from ffalt/mah src/app/model/rng.ts at f3b213158d299639e4bbf1bc6cbe79a3380de2bd. Only the unseeded generator is kept.
export function rng(): number {
	return Math.random();
}
