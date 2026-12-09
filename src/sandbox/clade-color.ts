import { DIET_CARNIVORE, DIET_HERBIVORE, type DietType } from '../engine/index.ts';

export function cladeHue(dietCode: number, cladeId: number): number {
  const hash = (cladeId * 47) % 100;
  if (dietCode === DIET_CARNIVORE) {
    return 10 + (hash / 100) * 32; // coral -> amber
  }
  return 140 + (hash / 100) * 46; // emerald -> cyan-teal
}

export function cladeCssColor(
  diet: DietType,
  cladeId: number,
  lightness = 62,
  alpha = 1,
): string {
  const hue = cladeHue(diet === 'carnivore' ? DIET_CARNIVORE : DIET_HERBIVORE, cladeId);
  return `hsla(${hue.toFixed(1)}, 82%, ${lightness}%, ${alpha})`;
}
