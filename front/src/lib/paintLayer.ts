import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { BOARD_PALETTE, mixHexColors, TILE_SIZE } from "./board.js";

/**
 * La peinture du Coloriage, posée sur le sol (voir back/src/game-engine/paint.ts). Rendu « hachures
 * sur fondu », choisi le 28/11/2026 :
 *
 * - 1/3 : la case prend une teinte pâle du joueur, barrée de hachures espacées ;
 * - 2/3 : la même teinte, hachures serrées ;
 * - 3/3 : aplat, la case est acquise.
 *
 * Le nombre de passages se lit à la densité des traits, pas seulement à la couleur : lisible pour un
 * daltonien. La couleur reste fondue dans le sol, seuls les canards brillent (interface « Ardoise »).
 */
export interface PaintSquare {
  x: number;
  y: number;
  /** Passages : 1, 2, ou 3 (case acquise). */
  count: number;
  color: string;
  /** Taille pendant l'apparition d'une zone remplie : 0 (invisible) à 1 (case entière), dépassable. */
  scale?: number;
}

/** Apparition d'une case : elle grandit depuis son centre et dépasse un peu avant de se poser. */
export function revealScale(progress: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const overshoot = 1.7;
  const t = progress - 1;
  return 1 + (overshoot + 1) * t * t * t + overshoot * t * t;
}

const OWNED_MIX = 0.72;
const HATCH_MIX = 0.85;
const TINT_MIX = 0.18;
/** Écart entre deux hachures (en case) et demi-épaisseur d'une hachure, selon les passages. */
const HATCH_GAP = [0, 0.24, 0.14];
const HATCH_HALF_WIDTH = 0.043;
/** Juste au-dessus du sol (dont le dessus est à 0) ; les hachures un cran au-dessus de la teinte. */
const LIFT = 0.006;
const HATCH_LIFT = 0.011;

export function paintSquareColor(color: string, count: number): string {
  return mixHexColors(BOARD_PALETTE.floorDark, color, count >= 3 ? OWNED_MIX : TINT_MIX);
}

export function hatchColor(color: string): string {
  return mixHexColors(BOARD_PALETTE.floorDark, color, HATCH_MIX);
}

type Point = [number, number];

/** Garde la partie du polygone (convexe) où `side(p) >= 0`, `side` étant affine. */
function clip(polygon: Point[], side: (p: Point) => number): Point[] {
  const out: Point[] = [];
  polygon.forEach((current, i) => {
    const next = polygon[(i + 1) % polygon.length]!;
    const a = side(current);
    const b = side(next);
    if (a >= 0) out.push(current);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      out.push([current[0] + (next[0] - current[0]) * t, current[1] + (next[1] - current[1]) * t]);
    }
  });
  return out;
}

/**
 * Hachures d'une case, dans ses coordonnées propres [0,1]² : des bandes parallèles à la diagonale,
 * découpées au bord de la case. Pures et sans WebGL, pour être testées.
 */
export function hatchStripes(count: number): Point[][] {
  // Toujours les mêmes pour un nombre de passages donné : calculées une fois.
  const known = stripeCache.get(count);
  if (known) return known;
  const stripes = computeStripes(count);
  stripeCache.set(count, stripes);
  return stripes;
}
const stripeCache = new Map<number, Point[][]>();

function computeStripes(count: number): Point[][] {
  const gap = HATCH_GAP[count];
  if (!gap) return [];
  const lo = (1 - TILE_SIZE) / 2;
  const hi = 1 - lo;
  const square: Point[] = [
    [lo, lo],
    [hi, lo],
    [hi, hi],
    [lo, hi],
  ];
  // Une bande : |x - y - k| <= demi-épaisseur (mesurée perpendiculairement à la diagonale).
  const half = HATCH_HALF_WIDTH * Math.SQRT2;
  const stripes: Point[][] = [];
  for (let k = -1 + gap / 2; k < 1; k += gap) {
    const band = clip(
      clip(square, ([x, y]) => x - y - (k - half)),
      ([x, y]) => k + half - (x - y),
    );
    if (band.length >= 3) stripes.push(band);
  }
  return stripes;
}

/** Toutes les cases peintes en une géométrie : un seul appel de dessin, refait à chaque changement. */
/** Couleurs prêtes pour le GPU (r, g, b), une fois par couleur de joueur et par teinte. */
const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let known = rgbCache.get(hex);
  if (!known) {
    const c = new Color(hex);
    known = [c.r, c.g, c.b];
    rgbCache.set(hex, known);
  }
  return known;
}
const tintCache = new Map<
  string,
  { fill: [number, number, number]; stripe: [number, number, number] }
>();
function tints(color: string, count: number) {
  const key = `${color}|${count >= 3 ? 3 : 1}`;
  let known = tintCache.get(key);
  if (!known) {
    known = { fill: rgb(paintSquareColor(color, count)), stripe: rgb(hatchColor(color)) };
    tintCache.set(key, known);
  }
  return known;
}

const TILE_LO = (1 - TILE_SIZE) / 2;
const TILE_SQUARE: Point[] = [
  [TILE_LO, TILE_LO],
  [1 - TILE_LO, TILE_LO],
  [1 - TILE_LO, 1 - TILE_LO],
  [TILE_LO, 1 - TILE_LO],
];
/** Sommets d'un polygone convexe découpé en éventail. */
const fanVertices = (polygon: Point[]) => Math.max(0, polygon.length - 2) * 3;

/**
 * Toutes les cases peintes en une géométrie : un seul appel de dessin. Refaite à chaque changement
 * de case, elle doit rester rapide même à mille cases : les tableaux sont alloués une fois à la
 * bonne taille, les couleurs et les hachures viennent de caches, et la normale est la même partout
 * (tout est posé à plat), sans calcul.
 */
export function buildPaintGeometry(squares: readonly PaintSquare[]): BufferGeometry {
  let total = 0;
  for (const cell of squares) {
    if (cell.scale === 0) continue;
    total += fanVertices(TILE_SQUARE);
    if (cell.count < 3) for (const band of hatchStripes(cell.count)) total += fanVertices(band);
  }
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  let at = 0;

  // Un polygone convexe en éventail de triangles, tournés vers le haut.
  const fan = (cell: PaintSquare, polygon: Point[], [r, g, b]: number[], lift: number) => {
    const scale = cell.scale ?? 1;
    const ox = cell.x + 0.5;
    const oz = cell.y + 0.5;
    for (let i = 1; i < polygon.length - 1; i++) {
      for (const [u, v] of [polygon[0]!, polygon[i + 1]!, polygon[i]!]) {
        positions[at] = ox + (u - 0.5) * scale;
        positions[at + 1] = lift;
        positions[at + 2] = oz + (v - 0.5) * scale;
        colors[at] = r!;
        colors[at + 1] = g!;
        colors[at + 2] = b!;
        normals[at + 1] = 1;
        at += 3;
      }
    }
  };

  for (const cell of squares) {
    if (cell.scale === 0) continue;
    const { fill, stripe } = tints(cell.color, cell.count);
    fan(cell, TILE_SQUARE, fill, LIFT);
    if (cell.count >= 3) continue;
    for (const band of hatchStripes(cell.count)) fan(cell, band, stripe, HATCH_LIFT);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return geometry;
}

/** Épaisseur du liseré d'un départ, et sa hauteur : au-dessus de la peinture, toujours visible. */
const OUTLINE_WIDTH = 0.09;
const OUTLINE_LIFT = 0.016;

/**
 * Le liseré des départs au Coloriage : un cadre fin à la couleur du joueur, posé sur la case. Il
 * dit où chacun commence sans prendre la case, qui se colorie comme les autres.
 */
export function buildSpawnOutlines(spawns: readonly { x: number; y: number; color: string }[]) {
  const squares: { cell: PaintSquare; polygon: Point[]; rgb: [number, number, number] }[] = [];
  const lo = TILE_LO;
  const hi = 1 - TILE_LO;
  const w = OUTLINE_WIDTH;
  for (const spawn of spawns) {
    const cell: PaintSquare = { x: spawn.x, y: spawn.y, count: 3, color: spawn.color };
    const color = rgb(mixHexColors(BOARD_PALETTE.floorDark, spawn.color, 0.95));
    for (const polygon of [
      [
        [lo, lo],
        [hi, lo],
        [hi, lo + w],
        [lo, lo + w],
      ],
      [
        [lo, hi - w],
        [hi, hi - w],
        [hi, hi],
        [lo, hi],
      ],
      [
        [lo, lo + w],
        [lo + w, lo + w],
        [lo + w, hi - w],
        [lo, hi - w],
      ],
      [
        [hi - w, lo + w],
        [hi, lo + w],
        [hi, hi - w],
        [hi - w, hi - w],
      ],
    ] as Point[][]) {
      squares.push({ cell, polygon, rgb: color });
    }
  }
  const total = squares.reduce((sum, s) => sum + fanVertices(s.polygon), 0);
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  let at = 0;
  for (const {
    cell,
    polygon,
    rgb: [r, g, b],
  } of squares) {
    for (let i = 1; i < polygon.length - 1; i++) {
      for (const [u, v] of [polygon[0]!, polygon[i + 1]!, polygon[i]!]) {
        positions.set([cell.x + u, OUTLINE_LIFT, cell.y + v], at);
        colors.set([r, g, b], at);
        normals[at + 1] = 1;
        at += 3;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return geometry;
}
