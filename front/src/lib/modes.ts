import type { GameMode } from "../types.js";

/**
 * Modes proposés aujourd'hui (voir back/src/shared.ts#ENABLED_MODES, à garder égal). Duel et FFA
 * restent dans le code, mis de côté le temps de mettre au point le Coloriage : le serveur refuse de
 * les lancer, l'interface ne les montre plus.
 */
export const ENABLED_MODES: readonly GameMode[] = ["coloriage", "coloriage4"];

export function isModeEnabled(mode: GameMode): boolean {
  return ENABLED_MODES.includes(mode);
}

export function isPaintMode(mode: GameMode | undefined): boolean {
  return mode === "coloriage" || mode === "coloriage4";
}

/** Nom affiché d'un mode (salon, file d'attente). */
export const MODE_LABELS: Record<GameMode, string> = {
  duel: "Duel",
  ffa4: "FFA 4 joueurs",
  coloriage: "Coloriage",
  coloriage4: "Coloriage à 4",
};
