import { PLAYER_COLORS } from "../theme.js";

/**
 * Palette Okabe-Ito (sans rouge/vert adjacents), utilisée en mode daltonien à
 * la place de PLAYER_COLORS : ses teintes restent distinguables en
 * deutéranopie/protanopie/tritanopie, contrairement à la palette par défaut
 * (rouge/cyan notamment, difficiles à différencier en deutéranopie).
 */
export const COLORBLIND_PLAYER_COLORS = [
  "#E69F00",
  "#56B4E9",
  "#F0E442",
  "#D55E00",
  // Le reste de la palette Okabe-Ito, pour 8 joueurs (son noir remplacé par un gris clair : un
  // canard noir disparaîtrait sur le sol sombre).
  "#009E73",
  "#0072B2",
  "#CC79A7",
  "#BBBBBB",
] as const;

/**
 * Remappe une couleur de joueur reçue du serveur (une des 4 valeurs de
 * PLAYER_COLORS, voir back/src/shared.ts) vers son équivalent daltonien à la
 * même position. Une couleur inconnue est renvoyée telle quelle plutôt que de
 * planter — le rendu reste correct même si les palettes venaient à diverger.
 */
export function resolvePlayerColor(color: string, colorblindMode: boolean): string {
  if (!colorblindMode) return color;
  const index = PLAYER_COLORS.indexOf(color as (typeof PLAYER_COLORS)[number]);
  return index >= 0 ? COLORBLIND_PLAYER_COLORS[index]! : color;
}
