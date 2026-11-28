export type PlayerId = string;
export type GameId = string;

export interface Vector2 {
  x: number;
  y: number;
}

/**
 * Palette des couleurs joueurs (jusqu'à 4 joueurs en FFA), assignées dans
 * l'ordre d'arrivée dans la partie. Volontairement différente des palettes
 * par défaut Google/Microsoft (bleu/rouge/jaune/vert).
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

/**
 * Les trois modes de la V1 (voir docs/02-gameplay.md#modes-de-jeu). La valeur
 * est le nombre de joueurs : les règles sont IDENTIQUES d'un mode à l'autre,
 * seul ce nombre change. Il détermine à lui seul la carte à choisir (autant
 * de bases que de joueurs) et le nombre de bots à ajouter — d'où un simple
 * nombre plutôt qu'une configuration par mode.
 */
export const GAME_MODES = { duel: 2, ffa4: 4, coloriage: 2, coloriage4: 4 } as const;

export type GameMode = keyof typeof GAME_MODES;

/**
 * Durée d'un pas : le temps que met la glissade à l'écran (GLIDE_MS dans front/src/lib/coincoin.ts,
 * à garder égal). Personne n'avance plus vite : ni en martelant, ni avec un client modifié.
 */
export const STEP_MS = 180;

/**
 * Modes Coloriage (voir game-engine/paint.ts) : mêmes déplacements, autre règle. On colorie des cases
 * au lieu d'atteindre des bases.
 */
const PAINT_MODES: readonly GameMode[] = ["coloriage", "coloriage4"];

export function isPaintMode(mode: GameMode): boolean {
  return PAINT_MODES.includes(mode);
}

/**
 * Modes proposés aujourd'hui. Duel et FFA restent dans le code mais sont mis de côté le temps de
 * mettre au point le Coloriage : le serveur refuse de les lancer et le client ne les montre plus.
 * Les remettre, c'est les rajouter ici (et dans front/src/lib/modes.ts).
 */
export const ENABLED_MODES: readonly GameMode[] = ["coloriage", "coloriage4"];

export function isModeEnabled(mode: GameMode): boolean {
  return ENABLED_MODES.includes(mode);
}

/** Mode par défaut quand le client n'en transmet aucun (client plus ancien). */
export const DEFAULT_GAME_MODE: GameMode = "coloriage";

export function isGameMode(value: unknown): value is GameMode {
  return typeof value === "string" && value in GAME_MODES;
}

export function playerCountFor(mode: GameMode): number {
  return GAME_MODES[mode];
}
