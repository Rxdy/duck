import { defineStore } from "pinia";
import type { BotLevel, ChestMessage, GameMode, PaintCellWire, PlayerState } from "../types.js";

export interface GameMapInfo {
  width: number;
  height: number;
  tiles: string[][];
}

/** Apparition d'une case remplie, écart entre deux anneaux de la vague, durée maximale de la vague. */
export const REVEAL_MS = 320;
const REVEAL_STEP_MS = 45;
const REVEAL_SPREAD_MS = 700;

export const useGameStore = defineStore("game", {
  state: () => ({
    players: [] as PlayerState[],
    // Ce qu'on cherche ou joue en ligne (voir lib/matchSession.ts). Nul hors file.
    queue: null as { mode: GameMode; botLevel?: BotLevel } | null,
    map: null as GameMapInfo | null,
    // Défini quand le serveur envoie END (voir useGameSocket.ts) : la partie
    // est terminée, plus aucun coup n'est accepté côté serveur.
    winnerId: null as string | null,
    // Partie terminée (END reçu), y compris sans vainqueur : une égalité au Coloriage.
    ended: false,
    // Coloriage : cases peintes ou entamées ("x,y" -> case), et surface totale à colorier.
    paint: null as { paintable: number; cells: Record<string, PaintCellWire> } | null,
    // Coloriage : fin de la partie, sur l'horloge du navigateur.
    endsAt: null as number | null,
    // Coloriage : cases d'une zone qui vient de se remplir -> instant (performance.now) où elles
    // commencent à apparaître, en vague depuis la case qui a fermé la zone.
    reveals: {} as Record<string, number>,
    /** Ce que la victoire a rapporté (coffre, places pleines...), si on a gagné avec un compte. */
    chest: null as ChestMessage | null,
    // Fin du décompte de départ, sur l'horloge du navigateur. Nul tant que le
    // plateau n'est pas montré.
    playableAt: null as number | null,
    // Son propre joueur (message MAP). Inconnu en entraînement, où l'on est le premier.
    playerId: null as string | null,
    // Défini quand le serveur refuse la demande (message ERROR) : la partie
    // n'a jamais commencé.
    error: null as string | null,
    // Non nul tant que la salle réunit ses joueurs (message WAITING, voir
    // back/src/matchmaking.ts) : le serveur refuse les coups pendant ce
    // temps-là, l'interface doit le dire plutôt que de laisser croire à des
    // commandes cassées. Repasse à null au premier STATE, définitivement.
    waiting: null as { capacity: number; startsInMs: number } | null,
  }),
  actions: {
    setQueue(queue: { mode: GameMode; botLevel?: BotLevel } | null) {
      this.queue = queue;
    },
    setPlayers(players: PlayerState[]) {
      this.players = players;
    },
    setWaiting(waiting: { capacity: number; startsInMs: number } | null) {
      this.waiting = waiting;
    },
    setMap(map: GameMapInfo) {
      this.map = map;
    },
    setPlayerId(playerId: string | null) {
      this.playerId = playerId;
    },
    setPlayableAt(playableAt: number | null) {
      this.playableAt = playableAt;
    },
    setChest(chest: ChestMessage | null) {
      this.chest = chest;
    },
    setWinner(winnerId: string | null) {
      this.winnerId = winnerId;
      this.ended = true;
    },
    setPaint(paintable: number, cells: PaintCellWire[]) {
      this.paint = { paintable, cells: {} };
      this.applyPaint(cells);
    },
    applyPaint(cells: PaintCellWire[]) {
      if (!this.paint) return;
      for (const cell of cells) {
        const key = `${cell.x},${cell.y}`;
        if (cell.count === 0) delete this.paint.cells[key];
        else this.paint.cells[key] = cell;
      }
    },
    /** Une zone vient de se remplir : ses cases apparaissent l'une après l'autre depuis `from`. */
    revealFill(cells: PaintCellWire[], from: { x: number; y: number }, now: number) {
      const distance = (c: PaintCellWire) => Math.abs(c.x - from.x) + Math.abs(c.y - from.y);
      const farthest = Math.max(1, ...cells.map(distance));
      // La vague dure au plus REVEAL_SPREAD_MS, quelle que soit la taille de la zone.
      const step = Math.min(REVEAL_STEP_MS, REVEAL_SPREAD_MS / farthest);
      const reveals = Object.fromEntries(
        Object.entries(this.reveals).filter(([, at]) => at + REVEAL_MS > now),
      );
      for (const cell of cells) reveals[`${cell.x},${cell.y}`] = now + distance(cell) * step;
      this.reveals = reveals;
    },
    setEndsAt(endsAt: number | null) {
      this.endsAt = endsAt;
    },
    setError(message: string | null) {
      this.error = message;
    },
    /**
     * Remet la salle à zéro avant de rejouer (voir composables/useGameSocket.ts
     * #restart). La carte est effacée aussi : la partie suivante peut tomber
     * sur une autre, et garder l'ancienne afficherait un plateau qui n'est
     * plus celui qu'on joue.
     */
    reset() {
      this.players = [];
      this.queue = null;
      this.map = null;
      this.winnerId = null;
      this.ended = false;
      this.paint = null;
      this.endsAt = null;
      this.reveals = {};
      this.chest = null;
      this.playerId = null;
      this.playableAt = null;
      this.error = null;
      this.waiting = null;
    },
  },
});
