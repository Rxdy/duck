import type { Direction } from "../protocol.js";
import { DIRECTION_DELTA, type GameState } from "./game.js";
import { type GameMap, Tile, isWalkable, isWithinBounds, tileAt } from "./tile.js";

/**
 * Mode Coloriage (voir docs/14-coloriage.md).
 *
 * - Une case se colorie en y ENTRANT trois fois : 1/3, 2/3, puis 3/3. Rester dessus ne compte pas.
 * - Une case à 3/3 est acquise pour toute la partie : personne ne l'efface.
 * - Entrer sur une case qu'un autre est en train de colorier (1/3 ou 2/3) efface son avancée et
 *   démarre la sienne à 1/3. C'est la seule façon de gêner un adversaire.
 * - Une zone entourée de ses propres cases se colorie d'un coup, sauf les cases déjà acquises par
 *   un autre. Les murs ne ferment rien : ils font partie de la zone, et une zone qui touche le bord
 *   de la carte reste ouverte. Tirer un trait d'un mur à l'autre ne donne donc rien ; un bloc de
 *   murs à l'intérieur d'un cadre, lui, ne l'empêche pas de se fermer.
 * - Un canard dans la zone ne l'empêche pas de se fermer : elle prend la couleur de celui qui l'a
 *   entourée. Une zone qui contient un point de départ ne se ferme jamais.
 * - La zone se colorie `FILL_DELAY_MS` après la case qui la ferme (voir room.ts) : le joueur voit
 *   son cadre fini avant que l'intérieur ne change.
 * - On ne traverse personne : un canard occupe sa case.
 * - Les points de départ ne se colorient pas.
 */
export const PASSES_TO_PAINT = 3;

/** Délai entre la case qui ferme une zone et son remplissage (appliqué par la salle). */
export const FILL_DELAY_MS = 500;

/** Durée d'une partie de coloriage, décompte de départ non compris. */
export const PAINT_DURATION_MS = 5 * 60_000;

export interface PaintCell {
  /** Propriétaire de la case acquise (3/3). */
  owner?: string;
  /** Qui est en train de la colorier, tant qu'elle n'est pas acquise. */
  by?: string;
  /** Passages de `by` : 1 ou 2 (3 = acquise, voir `owner`). */
  count: number;
}

/** Cases peintes ou entamées, indexées "x,y" : une case absente est grise. */
export type PaintBoard = Map<string, PaintCell>;

export interface PaintChange {
  x: number;
  y: number;
  cell: PaintCell | null;
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Pour qui un canard peint : son équipe s'il en a une, sinon lui-même. Les cases, les passages et
 * les zones appartiennent à ce « peintre » : deux coéquipiers additionnent leurs passages sur une
 * case, ferment un cadre ensemble, et n'effacent jamais le travail l'un de l'autre.
 */
export function painterOf(player: { id: string; team?: string }): string {
  return player.team ?? player.id;
}

/** Une case qui peut prendre une couleur : ni mur, ni point de départ. */
export function isPaintable(map: GameMap, x: number, y: number): boolean {
  // Les départs aussi (décision du 28/11) : repérés par un liseré, ils se colorient comme le reste.
  return isWalkable(map, x, y);
}

/**
 * Les départs que `painter` ne peut pas enfermer : ceux de ses adversaires. Une zone qui en contient
 * un ne se ferme pas, sinon il suffirait d'encercler une base pour la prendre ; son propre départ
 * (ou celui d'un coéquipier) peut, lui, être dans son cadre.
 */
export function foreignSpawns(
  players: readonly { id: string; team?: string; spawnX: number; spawnY: number }[],
  painter: string,
): Set<string> {
  return new Set(
    players.filter((p) => painterOf(p) !== painter).map((p) => key(p.spawnX, p.spawnY)),
  );
}

/** Nombre de cases à colorier sur la carte : la surface qui fait 100 %. */
export function paintableCount(map: GameMap): number {
  let count = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) if (isPaintable(map, x, y)) count++;
  }
  return count;
}

/** Cases acquises par joueur. */
export function ownedCounts(board: PaintBoard): Map<string, number> {
  const counts = new Map<string, number>();
  for (const cell of board.values()) {
    if (cell.owner) counts.set(cell.owner, (counts.get(cell.owner) ?? 0) + 1);
  }
  return counts;
}

/** Plus aucune case grise ni entamée : la partie n'a plus rien à se disputer. */
export function isFullyPainted(map: GameMap, board: PaintBoard): boolean {
  let owned = 0;
  for (const cell of board.values()) if (cell.owner) owned++;
  return owned >= paintableCount(map);
}

/** Effet d'une entrée de `playerId` sur la case (x, y). Modifie `board`, rend ce qui a changé. */
export function enterCell(
  map: GameMap,
  board: PaintBoard,
  playerId: string,
  x: number,
  y: number,
): PaintChange[] {
  if (!isPaintable(map, x, y)) return [];
  const current = board.get(key(x, y));
  if (current?.owner) return [];

  const cell: PaintCell =
    current?.by === playerId
      ? current.count + 1 >= PASSES_TO_PAINT
        ? { owner: playerId, count: PASSES_TO_PAINT }
        : { by: playerId, count: current.count + 1 }
      : { by: playerId, count: 1 };
  board.set(key(x, y), cell);
  return [{ x, y, cell }];
}

/**
 * Les zones que `playerId` a fermées : leurs cases à colorier (grises ou entamées). Une zone est un
 * ensemble de cases voisines qui ne sont pas à lui, MURS COMPRIS ; elle est fermée si elle ne touche
 * pas le bord de la carte et ne contient aucun départ adverse (`protectedSpawns`, voir
 * foreignSpawns ; à défaut, aucun départ du tout). Les canards n'y changent rien.
 */
export function findEnclosures(
  map: GameMap,
  board: PaintBoard,
  playerId: string,
  protectedSpawns?: ReadonlySet<string>,
): { x: number; y: number }[] {
  const isProtected = (x: number, y: number) =>
    protectedSpawns ? protectedSpawns.has(key(x, y)) : tileAt(map, x, y) === Tile.Spawn;
  const isMine = (x: number, y: number) => board.get(key(x, y))?.owner === playerId;
  let ownsAny = false;
  for (const cell of board.values()) {
    if (cell.owner === playerId) {
      ownsAny = true;
      break;
    }
  }
  if (!ownsAny) return [];

  const onEdge = (x: number, y: number) =>
    x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1;
  const seen = new Set<string>();
  const toPaint: { x: number; y: number }[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (seen.has(key(x, y)) || isMine(x, y)) continue;

      const zone: { x: number; y: number }[] = [];
      let open = false;
      const queue = [{ x, y }];
      seen.add(key(x, y));
      while (queue.length > 0) {
        const at = queue.pop()!;
        zone.push(at);
        if (onEdge(at.x, at.y) || isProtected(at.x, at.y)) open = true;
        for (const { dx, dy } of Object.values(DIRECTION_DELTA)) {
          const nx = at.x + dx;
          const ny = at.y + dy;
          const k = key(nx, ny);
          if (seen.has(k) || !isWithinBounds(map, nx, ny) || isMine(nx, ny)) continue;
          seen.add(k);
          queue.push({ x: nx, y: ny });
        }
      }
      if (open) continue;
      for (const at of zone) {
        if (isPaintable(map, at.x, at.y) && !board.get(key(at.x, at.y))?.owner) toPaint.push(at);
      }
    }
  }
  return toPaint;
}

/** Colorie les zones que `playerId` a fermées (voir findEnclosures). Modifie `board`. */
export function fillEnclosures(
  map: GameMap,
  board: PaintBoard,
  playerId: string,
  protectedSpawns?: ReadonlySet<string>,
): PaintChange[] {
  return findEnclosures(map, board, playerId, protectedSpawns).map(({ x, y }) => {
    const owned: PaintCell = { owner: playerId, count: PASSES_TO_PAINT };
    board.set(key(x, y), owned);
    return { x, y, cell: owned };
  });
}

/** Remplit les zones fermées par `painter` (voir painterOf) et remet les scores à jour. */
export function applyFill(
  state: GameState,
  board: PaintBoard,
  painter: string,
): { state: GameState; changes: PaintChange[] } {
  const changes = fillEnclosures(state.map, board, painter, foreignSpawns(state.players, painter));
  if (changes.length === 0) return { state, changes };
  const counts = ownedCounts(board);
  const players = state.players.map((p) => ({ ...p, score: counts.get(painterOf(p)) ?? 0 }));
  return { state: { ...state, players }, changes };
}

/**
 * Un pas en mode Coloriage. Le canard se tourne toujours ; il avance si la case est libre (ni mur
 * ni canard), puis la case reçoit son passage. `closes` : la case vient d'être acquise et ferme au
 * moins une zone, à remplir avec applyFill (la salle le fait après FILL_DELAY_MS). Une zone ne se
 * ferme que quand sa dernière case est acquise : seul celui qui bouge peut en fermer une.
 */
export function applyPaintMove(
  state: GameState,
  board: PaintBoard,
  playerId: string,
  direction: Direction,
): { state: GameState; changes: PaintChange[]; closes: boolean } {
  const current = state.players.find((p) => p.id === playerId);
  const delta = DIRECTION_DELTA[direction];
  if (!current || !delta) return { state, changes: [], closes: false };

  const turned = { ...current, facing: direction };
  const x = current.x + delta.dx;
  const y = current.y + delta.dy;
  const blocked =
    !isWalkable(state.map, x, y) ||
    state.players.some((p) => p.id !== playerId && p.x === x && p.y === y);
  const mover = blocked ? turned : { ...turned, x, y };
  let players = state.players.map((p) => (p.id === playerId ? mover : p));
  if (blocked) return { state: { ...state, players }, changes: [], closes: false };

  const painter = painterOf(current);
  const changes = enterCell(state.map, board, painter, x, y);
  const closes =
    changes.some((c) => c.cell?.owner === painter) &&
    findEnclosures(state.map, board, painter, foreignSpawns(state.players, painter)).length > 0;

  const counts = ownedCounts(board);
  players = players.map((p) => ({ ...p, score: counts.get(painterOf(p)) ?? 0 }));
  return { state: { ...state, players }, changes, closes };
}
