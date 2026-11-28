/**
 * Banc des bots du Coloriage : `npx tsx src/paintBots.bench.ts [parties par paire]`.
 *
 * Ce n'est pas un test (rien n'échoue) : c'est ce qui produit les classements de départ des bots au
 * Coloriage (bots.ts#BOT_LEVELS, `paintRating`). Chaque niveau affronte chaque autre en duel sur
 * des cartes générées, comme en partie (pas de 180 ms au plus, remplissage des zones 0,5 s après la
 * fermeture). On en tire la matrice des victoires, puis le classement Elo qui explique le mieux ces
 * résultats, ancré sur le débutant.
 */
import { BOT_LEVELS, type BotLevel } from "./bots.js";
import {
  applyFill,
  applyPaintMove,
  FILL_DELAY_MS,
  isFullyPainted,
  PAINT_DURATION_MS,
  type GameState,
  type PaintBoard,
  type Player,
} from "./game-engine/index.js";
import { generatePaintMap } from "./paintMaps.js";
import { choosePaintDirection, type PaintBotMemory } from "./paintBots.js";
import { STEP_MS } from "./shared.js";

const LEVELS = Object.keys(BOT_LEVELS) as BotLevel[];
/** Classement donné au débutant : l'ancre de l'échelle (un nouveau joueur part de 0). */
const ANCHOR = 150;
/** Écarts retenus entre deux niveaux voisins (voir la fin du banc). */
const MIN_GAP = 100;
const MAX_GAP = 300;

export function playPaintGame(levels: BotLevel[], seed: number): { scores: number[]; ms: number } {
  const { map, spawns } = generatePaintMap(levels.length, seed);
  let state: GameState = {
    id: "banc",
    map,
    players: levels.map((level, i): Player => ({
      id: `p${i}`,
      name: level,
      color: "",
      outfit: [],
      x: spawns[i]!.x,
      y: spawns[i]!.y,
      spawnX: spawns[i]!.x,
      spawnY: spawns[i]!.y,
      score: 0,
      immuneUntil: 0,
    })),
  };
  const board: PaintBoard = new Map();
  const memories = levels.map((): PaintBotMemory => ({}));
  const next = levels.map((level) => Math.random() * BOT_LEVELS[level].paintIntervalMs);
  const fills: { at: number; id: string }[] = [];
  let t = 0;
  for (; t < PAINT_DURATION_MS && !isFullyPainted(map, board); t += 10) {
    for (let f = fills.length - 1; f >= 0; f--) {
      if (fills[f]!.at > t) continue;
      state = applyFill(state, board, fills[f]!.id).state;
      fills.splice(f, 1);
    }
    levels.forEach((level, i) => {
      if (t < next[i]!) return;
      next[i] = t + Math.max(STEP_MS, BOT_LEVELS[level].paintIntervalMs);
      const id = `p${i}`;
      const direction = choosePaintDirection(state, board, id, level, Math.random, memories[i]);
      const step = applyPaintMove(state, board, id, direction);
      state = step.state;
      if (step.closes) fills.push({ at: t + FILL_DELAY_MS, id });
    });
  }
  return { scores: state.players.map((p) => p.score), ms: t };
}

/** Classements qui expliquent le mieux les résultats (ajustement itératif, ancré sur le premier). */
function fitRatings(wins: number[][], games: number[][]): number[] {
  const r = LEVELS.map(() => 0);
  for (let iter = 0; iter < 4000; iter++) {
    for (let i = 0; i < LEVELS.length; i++) {
      let gradient = 0;
      for (let j = 0; j < LEVELS.length; j++) {
        if (i === j || !games[i]![j]) continue;
        const expected = 1 / (1 + 10 ** ((r[j]! - r[i]!) / 400));
        gradient += wins[i]![j]! - games[i]![j]! * expected;
      }
      r[i]! += gradient * 2;
    }
    // Les écarts infinis (16 sur 16) sont bornés : au-delà de 800 points, l'Elo ne dit plus rien.
    for (let i = 0; i < r.length; i++) r[i] = Math.max(-2000, Math.min(4000, r[i]!));
  }
  const shift = ANCHOR - r[0]!;
  return r.map((v) => Math.round(v + shift));
}

if (process.argv[1]?.endsWith("paintBots.bench.ts")) {
  const perPair = Number(process.argv[2]) || 12;
  const wins = LEVELS.map(() => LEVELS.map(() => 0));
  const games = LEVELS.map(() => LEVELS.map(() => 0));
  const durations: number[] = [];
  let seed = 1;
  for (let i = 0; i < LEVELS.length; i++) {
    for (let j = i + 1; j < LEVELS.length; j++) {
      for (let g = 0; g < perPair; g++) {
        // Chacun joue autant de fois de chaque côté de la carte.
        const order = g % 2 === 0 ? [i, j] : [j, i];
        const { scores, ms } = playPaintGame(
          order.map((k) => LEVELS[k]!),
          seed++,
        );
        durations.push(ms);
        const [a, b] = order as [number, number];
        const [sa, sb] = scores as [number, number];
        games[a]![b]!++;
        games[b]![a]!++;
        if (sa > sb) wins[a]![b]!++;
        else if (sb > sa) wins[b]![a]!++;
        else {
          wins[a]![b]! += 0.5;
          wins[b]![a]! += 0.5;
        }
      }
    }
  }
  console.log("Victoires (ligne contre colonne) :");
  console.log(["".padEnd(14), ...LEVELS.map((l) => l.slice(0, 6).padStart(7))].join(""));
  LEVELS.forEach((level, i) =>
    console.log(
      [
        level.padEnd(14),
        ...LEVELS.map((_, j) => (i === j ? "-" : `${wins[i]![j]}`).padStart(7)),
      ].join(""),
    ),
  );
  const ratings = fitRatings(wins, games);
  console.log("\nClassement ajusté (débutant ancré à", ANCHOR, ") :");
  LEVELS.forEach((level, i) => console.log(`  ${level.padEnd(14)} ${ratings[i]}`));
  // Entre bots, le niveau du dessus gagne presque toujours : l'ajustement donne alors des écarts
  // démesurés, qui ne disent que l'ORDRE. On borne chaque écart à MAX_GAP (85 % de victoires
  // attendues) ; les parties contre des humains affineront ensuite (voir rating.ts).
  const advised = [ANCHOR];
  for (let i = 1; i < LEVELS.length; i++) {
    const gap = Math.max(MIN_GAP, Math.min(MAX_GAP, ratings[i]! - ratings[i - 1]!));
    advised.push(advised[i - 1]! + Math.round(gap / 50) * 50);
  }
  console.log("\nClassements conseillés (écarts bornés entre", MIN_GAP, "et", MAX_GAP, ") :");
  LEVELS.forEach((level, i) => console.log(`  ${level.padEnd(14)} ${advised[i]}`));
  durations.sort((a, b) => a - b);
  console.log(
    `\nDurée médiane d'une partie : ${(durations[durations.length >> 1]! / 1000).toFixed(0)} s`,
  );
}
