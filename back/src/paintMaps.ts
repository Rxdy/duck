import { Tile, type GameMap } from "./game-engine/index.js";
import { createRng, type Rng } from "./map-generator/rng.js";
import type { WireSpawn } from "./protocol.js";

/**
 * Cartes du mode Coloriage, générées à chaque partie (voir docs/14-coloriage.md).
 *
 * - La surface suit le nombre de joueurs : environ `CELLS_PER_PLAYER` cases à colorier chacun. Dix
 *   canards sur vingt cases ne colorient rien, deux canards sur mille ne se croisent jamais.
 * - Équité par construction : tout ce qui est posé dans un quart (ou une moitié) de la carte est
 *   recopié par rotation, points de départ compris. Chacun voit exactement la même carte depuis
 *   chez lui, sans critère d'équilibre à vérifier après coup.
 * - Les murs sont de petits blocs épars, jamais collés au départ, et toutes les cases restent
 *   reliées : une case inatteignable fausserait le pourcentage.
 */
export const CELLS_PER_PLAYER = 250;
const WALL_SHARE = 0.12;
const SPAWN_CLEARANCE = 2;

const BLOCKS: [number, number][][] = [
  [[0, 0]],
  [
    [0, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
];

export interface PaintMap {
  map: GameMap;
  spawns: WireSpawn[];
  name: string;
}

/** Côtés (intérieur compris des murs du bord) pour `players` joueurs, toujours impairs. */
export function paintMapSize(players: number): { width: number; height: number } {
  const odd = (n: number) => (n % 2 === 0 ? n + 1 : n);
  const inner = (players * CELLS_PER_PLAYER) / (1 - WALL_SHARE);
  if (players >= 3) {
    const side = odd(Math.round(Math.sqrt(inner)) + 2);
    return { width: side, height: side };
  }
  // Duel : plus large que haut, comme les plateaux de duel.
  const height = odd(Math.round(Math.sqrt(inner * 0.7)) + 2);
  const width = odd(Math.round(inner / (height - 2)) + 2);
  return { width, height };
}

/**
 * Les départs, un par place (`seatTeams[i]` : l'équipe de la place i). À deux, les deux bouts d'un
 * plateau en longueur. Au-delà, un anneau de huit positions autour d'une carte carrée (les coins
 * et les milieux de bord, dans le sens des aiguilles) : on en prend autant que de places, espacées
 * régulièrement, et les membres d'une équipe y reçoivent des positions qui se suivent. Les cartes
 * à 4 et 8 places réparties en équipes égales sont ainsi exactement équitables par rotation ; les
 * autres compositions (3 places, 3 contre 5...) le sont au mieux.
 */
function spawnsFor(
  players: number,
  width: number,
  height: number,
  seatTeams: readonly number[] = [],
): { spawns: WireSpawn[]; reserved: { x: number; y: number }[] } {
  if (players === 2) {
    const midY = Math.floor(height / 2);
    const spawns = [
      { x: 2, y: midY, color: 0 },
      { x: width - 3, y: height - 1 - midY, color: 1 },
    ];
    return { spawns, reserved: spawns };
  }
  const mid = Math.floor(width / 2);
  const ring = [
    { x: 2, y: 2 },
    { x: mid, y: 2 },
    { x: width - 3, y: 2 },
    { x: width - 3, y: mid },
    { x: width - 3, y: height - 3 },
    { x: mid, y: height - 3 },
    { x: 2, y: height - 3 },
    { x: 2, y: mid },
  ];
  const positions = Array.from(
    { length: players },
    (_, k) => Math.round((k * ring.length) / players) % ring.length,
  );
  // Places rangées par équipe (puis dans l'ordre du salon) : une équipe occupe un arc de l'anneau.
  const order = Array.from({ length: players }, (_, seat) => seat).sort(
    (a, b) => (seatTeams[a] ?? a) - (seatTeams[b] ?? b) || a - b,
  );
  const spawns: WireSpawn[] = new Array(players);
  order.forEach(
    (seat, k) => (spawns[seat] = { ...ring[positions[k]!]!, color: seatTeams[seat] ?? seat }),
  );
  return { spawns, reserved: ring };
}

/** Toutes les images d'une case par la symétrie de la carte. */
function images(players: number, width: number, height: number, x: number, y: number) {
  const half = [
    { x, y },
    { x: width - 1 - x, y: height - 1 - y },
  ];
  if (players < 3) return half;
  return [...half, { x: width - 1 - y, y: x }, { x: y, y: height - 1 - x }];
}

function isConnected(tiles: Tile[][], width: number, height: number): boolean {
  let total = 0;
  let start: { x: number; y: number } | undefined;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (tiles[y]![x] === Tile.Wall) continue;
      total++;
      start ??= { x, y };
    }
  }
  if (!start) return false;
  const seen = new Set([`${start.x},${start.y}`]);
  const queue = [start];
  while (queue.length > 0) {
    const at = queue.pop()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = at.x + dx;
      const ny = at.y + dy;
      const k = `${nx},${ny}`;
      if (seen.has(k) || tiles[ny]?.[nx] === undefined || tiles[ny]![nx] === Tile.Wall) continue;
      seen.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen.size === total;
}

function tryGenerate(
  players: number,
  rng: Rng,
  seatTeams?: readonly number[],
): PaintMap | undefined {
  const { width, height } = paintMapSize(players);
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || y === 0 || x === width - 1 || y === height - 1 ? Tile.Wall : Tile.Empty,
    ),
  );
  const { spawns, reserved } = spawnsFor(players, width, height, seatTeams);
  // Les murs évitent toutes les positions de départ possibles, utilisées ou non : la carte reste
  // symétrique quelle que soit la composition des équipes.
  const nearSpawn = (x: number, y: number) =>
    reserved.some((s) => Math.abs(s.x - x) + Math.abs(s.y - y) <= SPAWN_CLEARANCE);

  const target = Math.round((width - 2) * (height - 2) * WALL_SHARE);
  let walls = 0;
  for (let attempt = 0; attempt < 400 && walls < target; attempt++) {
    const block = BLOCKS[Math.floor(rng() * BLOCKS.length)]!;
    const ox = 1 + Math.floor(rng() * (width - 2));
    const oy = 1 + Math.floor(rng() * (height - 2));
    const cells = block
      .map(([dx, dy]) => ({ x: ox + dx, y: oy + dy }))
      .flatMap((c) => images(players, width, height, c.x, c.y));
    const fits = cells.every(
      (c) =>
        c.x > 0 &&
        c.y > 0 &&
        c.x < width - 1 &&
        c.y < height - 1 &&
        tiles[c.y]![c.x] === Tile.Empty &&
        !nearSpawn(c.x, c.y),
    );
    if (!fits) continue;
    for (const c of cells) tiles[c.y]![c.x] = Tile.Wall;
    if (!isConnected(tiles, width, height)) {
      for (const c of cells) tiles[c.y]![c.x] = Tile.Empty;
      continue;
    }
    walls += new Set(cells.map((c) => `${c.x},${c.y}`)).size;
  }
  for (const s of spawns) tiles[s.y]![s.x] = Tile.Spawn;
  return { map: { width, height, tiles }, spawns, name: `Coloriage ${width}×${height}` };
}

/**
 * Une carte de coloriage pour `players` places (2 à 8). `seed` la rend reproductible ;
 * `seatTeams` (équipe de chaque place, parties perso) met les coéquipiers côte à côte.
 */
export function generatePaintMap(
  players: number,
  seed: number = Math.floor(Math.random() * 2 ** 31),
  seatTeams?: readonly number[],
): PaintMap {
  const rng = createRng(seed);
  for (let i = 0; i < 20; i++) {
    const generated = tryGenerate(players, rng, seatTeams);
    if (generated) return generated;
  }
  // Inatteignable en pratique (un essai sans aucun mur est toujours valable), mais on ne lance
  // jamais une partie sans carte.
  return tryGenerate(players, () => 0.999, seatTeams)!;
}
