import { BOT_LEVELS, type BotLevel } from "./bots.js";
import {
  DIRECTION_DELTA,
  findEnclosures,
  foreignSpawns,
  isPaintable,
  painterOf,
  isWalkable,
  type GameState,
  type PaintBoard,
  type Player,
} from "./game-engine/index.js";
import type { Direction } from "./protocol.js";

/**
 * Bots du mode Coloriage (voir game-engine/paint.ts). Trois façons de jouer, de la plus simple à la
 * plus forte, choisies par le niveau (voir bots.ts#BOT_LEVELS, `paintFrame` et `paintErase`) :
 *
 * 1. **Colorier à côté** (tous) : allers-retours entre deux cases voisines (A, B, A, B, A, B colorie
 *    les deux en six pas), puis la case grise la plus proche. C'est trois pas par case.
 * 2. **Fermer des cadres** (confirmé et au-dessus) : le bot choisit un rectangle près de lui dont il
 *    peut posséder tout le tour, en réutilisant ses propres cases, et en fait trois fois le tour.
 *    L'intérieur se colorie d'un coup : un cadre de 6×6 donne 36 cases pour une soixantaine de pas.
 *    Le rectangle retenu est celui qui rapporte le plus de cases par pas, trajet compris, en
 *    évitant ceux qu'un adversaire pourrait défaire en passant.
 * 3. **Couper** (expert et impossible) : la case à 2/3 qui fermerait un cadre adverse, à portée,
 *    est effacée en passant dessus, juste avant que l'adversaire ne la termine.
 *
 * La mémoire (le cadre en cours) vit dans la salle, une par bot : la fonction reste pure.
 */
export interface PaintBotMemory {
  /** Les cases du tour du cadre en cours ("x,y"). */
  plan?: { cells: Set<string>; stuck: number };
}

const DIRECTIONS: Direction[] = ["UP", "DOWN", "LEFT", "RIGHT"];
/** En dessous, un cadre ne vaut pas mieux que colorier à côté (un tiers de case par pas). */
const MIN_FRAME_YIELD = 0.45;
/** Pas bloqués d'affilée (un canard sur le chemin) avant de renoncer au cadre. */
const MAX_STUCK = 6;
/** Une zone plus petite ne vaut pas le détour pour la couper. */
const MIN_CUT_ZONE = 3;
const key = (x: number, y: number) => `${x},${y}`;

type Point = { x: number; y: number };

function occupiedBy(state: GameState, botId: string) {
  return (x: number, y: number) =>
    state.players.some((p) => p.id !== botId && p.x === x && p.y === y);
}

/** Premier pas d'un plus court chemin vers une case qui satisfait `goal`, en contournant les canards. */
function stepToward(
  state: GameState,
  bot: Player,
  goal: (x: number, y: number) => boolean,
  maxDepth = Infinity,
): Direction | undefined {
  const blocked = occupiedBy(state, bot.id);
  const seen = new Set([key(bot.x, bot.y)]);
  const queue: { x: number; y: number; first?: Direction; depth: number }[] = [
    { x: bot.x, y: bot.y, depth: 0 },
  ];
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head]!;
    if (at.first && goal(at.x, at.y)) return at.first;
    if (at.depth >= maxDepth) continue;
    for (const direction of DIRECTIONS) {
      const { dx, dy } = DIRECTION_DELTA[direction];
      const nx = at.x + dx;
      const ny = at.y + dy;
      const k = key(nx, ny);
      if (seen.has(k) || !isWalkable(state.map, nx, ny) || blocked(nx, ny)) continue;
      seen.add(k);
      queue.push({ x: nx, y: ny, first: at.first ?? direction, depth: at.depth + 1 });
    }
  }
  return undefined;
}

/** Le tour d'un rectangle, dans l'ordre de la marche (sens horaire depuis le coin haut gauche). */
function perimeter(x0: number, y0: number, w: number, h: number): Point[] {
  const loop: Point[] = [];
  for (let i = 0; i < w - 1; i++) loop.push({ x: x0 + i, y: y0 });
  for (let j = 0; j < h - 1; j++) loop.push({ x: x0 + w - 1, y: y0 + j });
  for (let i = w - 1; i > 0; i--) loop.push({ x: x0 + i, y: y0 + h - 1 });
  for (let j = h - 1; j > 0; j--) loop.push({ x: x0, y: y0 + j });
  return loop;
}

/**
 * Le meilleur cadre à fermer près du bot, ou `undefined` si aucun ne rapporte plus que colorier à
 * côté. Rendement = cases gagnées (intérieur et tour) / pas nécessaires (entrées manquantes sur le
 * tour, plus le trajet jusqu'au tour, plus un malus si un adversaire rôde autour).
 */
export function planFrame(
  state: GameState,
  board: PaintBoard,
  bot: Player,
  maxSide: number,
): Point[] | undefined {
  const { map } = state;
  const cell = (x: number, y: number) => board.get(key(x, y));
  const me = painterOf(bot);
  const opponents = state.players.filter((p) => painterOf(p) !== me);
  // Un cadre autour d'un départ adverse ne se fermerait pas (voir paint.ts#foreignSpawns).
  const theirSpawns = foreignSpawns(state.players, me);
  let best: { loop: Point[]; yield: number } | undefined;

  for (let w = 4; w <= maxSide; w++) {
    for (let h = 4; h <= maxSide; h++) {
      for (
        let y0 = Math.max(1, bot.y - h - 1);
        y0 <= Math.min(map.height - 1 - h, bot.y + 2);
        y0++
      ) {
        for (
          let x0 = Math.max(1, bot.x - w - 1);
          x0 <= Math.min(map.width - 1 - w, bot.x + 2);
          x0++
        ) {
          const loop = perimeter(x0, y0, w, h);
          let cost = 0;
          let gain = 0;
          let valid = true;
          let travel = Infinity;
          for (const p of loop) {
            const c = cell(p.x, p.y);
            if (!isPaintable(map, p.x, p.y) || (c?.owner && c.owner !== me)) {
              valid = false;
              break;
            }
            if (c?.owner !== me) {
              gain++;
              cost += c?.by === me ? 3 - c.count : 3;
            }
            travel = Math.min(travel, Math.abs(p.x - bot.x) + Math.abs(p.y - bot.y));
          }
          if (!valid || cost === 0) continue;
          for (let y = y0 + 1; y < y0 + h - 1 && valid; y++) {
            for (let x = x0 + 1; x < x0 + w - 1; x++) {
              if (theirSpawns.has(key(x, y))) {
                valid = false;
                break;
              }
              if (isPaintable(map, x, y) && !cell(x, y)?.owner) gain++;
            }
          }
          if (!valid) continue;
          // Un adversaire près du cadre peut l'effacer en passant : on préfère les coins tranquilles.
          const threat = opponents.filter(
            (o) => o.x >= x0 - 3 && o.x <= x0 + w + 2 && o.y >= y0 - 3 && o.y <= y0 + h + 2,
          ).length;
          const score = gain / (cost + travel + threat * 12);
          if (!best || score > best.yield) {
            // On démarre la marche par la case du tour la plus proche.
            const start = loop.reduce(
              (bestIndex, p, i) =>
                Math.abs(p.x - bot.x) + Math.abs(p.y - bot.y) <
                Math.abs(loop[bestIndex]!.x - bot.x) + Math.abs(loop[bestIndex]!.y - bot.y)
                  ? i
                  : bestIndex,
              0,
            );
            best = { loop: [...loop.slice(start), ...loop.slice(0, start)], yield: score };
          }
        }
      }
    }
  }
  return best && best.yield >= MIN_FRAME_YIELD ? best.loop : undefined;
}

/** Acquérir (x, y) fermerait-il une zone d'au moins quelques cases pour `owner` ? */
function wouldClose(board: PaintBoard, state: GameState, owner: string, x: number, y: number) {
  const k = key(x, y);
  const before = board.get(k);
  board.set(k, { owner, count: 3 });
  const closed =
    findEnclosures(state.map, board, owner, foreignSpawns(state.players, owner)).length >=
    MIN_CUT_ZONE;
  if (before) board.set(k, before);
  else board.delete(k);
  return closed;
}

/** Le cadre est encore jouable (aucune case du tour prise par un autre) et pas encore fermé. */
function planStillGood(board: PaintBoard, painter: string, cells: Set<string>): boolean {
  let missing = false;
  for (const k of cells) {
    const owner = board.get(k)?.owner;
    if (owner && owner !== painter) return false;
    if (owner !== painter) missing = true;
  }
  return missing;
}

/**
 * Colorier à côté : finir ce qui est entamé, prolonger son territoire, sinon la case grise la plus
 * proche. Avec `focus`, seulement ces cases-là (le tour d'un cadre) : le bot ne travaille que ce qui
 * manque, par allers-retours, au lieu de refaire tout le tour.
 */
function paintNearby(
  state: GameState,
  board: PaintBoard,
  bot: Player,
  random: () => number,
  focus?: Set<string>,
): Direction | undefined {
  const blocked = occupiedBy(state, bot.id);
  const me = painterOf(bot);
  const cell = (x: number, y: number) => board.get(key(x, y));
  const worth = (x: number, y: number) =>
    isPaintable(state.map, x, y) && !cell(x, y)?.owner && (!focus || focus.has(key(x, y)));
  const touchesMine = (x: number, y: number) =>
    Object.values(DIRECTION_DELTA).some(({ dx, dy }) => cell(x + dx, y + dy)?.owner === me);

  let best: { direction: Direction; rank: number } | undefined;
  for (const direction of DIRECTIONS) {
    const { dx, dy } = DIRECTION_DELTA[direction];
    const x = bot.x + dx;
    const y = bot.y + dy;
    if (!isWalkable(state.map, x, y) || blocked(x, y) || !worth(x, y)) continue;
    const mine = cell(x, y)?.by === me ? cell(x, y)!.count : 0;
    const rank = mine * 10 + (touchesMine(x, y) ? 2 : 0) + random();
    if (!best || rank > best.rank) best = { direction, rank };
  }
  return best?.direction ?? stepToward(state, bot, worth);
}

export function choosePaintDirection(
  state: GameState,
  board: PaintBoard,
  botId: string,
  level: BotLevel,
  random: () => number = Math.random,
  memory: PaintBotMemory = {},
): Direction {
  const bot = state.players.find((p) => p.id === botId);
  if (!bot) return DIRECTIONS[0]!;
  const config = BOT_LEVELS[level];
  const blocked = occupiedBy(state, botId);
  // Le peintre : l'équipe du bot s'il en a une (ses coéquipiers ne sont pas des adversaires).
  const me = painterOf(bot);
  const randomStep = () => {
    const playable = DIRECTIONS.filter((d) => {
      const { dx, dy } = DIRECTION_DELTA[d];
      return isWalkable(state.map, bot.x + dx, bot.y + dy) && !blocked(bot.x + dx, bot.y + dy);
    });
    const pool = playable.length > 0 ? playable : DIRECTIONS;
    return pool[Math.floor(random() * pool.length)]!;
  };
  // L'hésitation du débutant : un pas au hasard de temps en temps.
  if (random() >= config.chaseChance) return randomStep();

  // Couper : la case à 2/3 qui fermerait un cadre adverse, si elle est à portée. Effacer n'importe
  // quelle case entamée ne vaut rien : l'autre la recommence, et la partie s'enlise en chassé-croisé.
  if (config.paintErase > 0) {
    const decisive = (x: number, y: number) => {
      const c = board.get(key(x, y));
      return (
        !!c &&
        !c.owner &&
        c.count === 2 &&
        !!c.by &&
        c.by !== me &&
        wouldClose(board, state, c.by, x, y)
      );
    };
    const cut = stepToward(state, bot, decisive, config.paintErase);
    if (cut) return cut;
  }

  // Fermer un cadre : poursuivre celui en cours, ou en choisir un.
  if (config.paintFrame > 0) {
    let plan = memory.plan;
    if (plan && (!planStillGood(board, me, plan.cells) || plan.stuck > MAX_STUCK)) {
      plan = memory.plan = undefined;
    }
    if (!plan) {
      const loop = planFrame(state, board, bot, config.paintFrame);
      if (loop) plan = memory.plan = { cells: new Set(loop.map((p) => key(p.x, p.y))), stuck: 0 };
    }
    if (plan) {
      const step = paintNearby(state, board, bot, random, plan.cells);
      if (step) {
        plan.stuck = 0;
        return step;
      }
      // Sur la dernière case qui manque, sans voisine à colorier : on en sort pour y revenir.
      plan.stuck++;
      return randomStep();
    }
  }

  return paintNearby(state, board, bot, random) ?? randomStep();
}
