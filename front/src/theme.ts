/**
 * Palette des couleurs joueurs (jusqu'à 4 joueurs en FFA). Doit rester
 * synchronisée à la main avec PLAYER_COLORS dans back/src/shared.ts —
 * front/ ne partage plus de code avec back/ (voir docs/06-architecture-technique.md).
 */
export const PLAYER_COLORS = [
  "#FF4D6D",
  "#00C2D1",
  "#FFB100",
  "#3FC46B",
  // Au-delà de 4 joueurs (Coloriage à 8, en partie perso).
  "#9B6BFF",
  "#3D6BFF",
  "#E9E4DA",
  "#E05BD8",
] as const;
