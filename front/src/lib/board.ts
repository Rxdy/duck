import { Vector3, type OrthographicCamera } from "three";
import { isSpawnKind, spawnColor } from "./mapEditor.js";
import type { TileKind } from "./mapEditor.js";
import type { Scenery } from "./scenery.js";

export interface BoardTile {
  x: number;
  y: number;
  shade: "light" | "dark";
}

export function buildBoardTiles(width: number, height: number): BoardTile[] {
  const tiles: BoardTile[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      tiles.push({ x, y, shade: (x + y) % 2 === 0 ? "light" : "dark" });
    }
  }
  return tiles;
}

/**
 * Couleurs du plateau. Le rendu 3D ne peut pas hériter des variables CSS : ses
 * couleurs partent dans des matériaux WebGL, pas dans du style.
 */
export const BOARD_PALETTE = {
  wall: "#6b7280",
  floorLight: "#38414f",
  floorDark: "#2e3643",
  // Le fond de page (--surface-deep) : le plateau flotte sur l'écran, sans cadre.
  background: "#0f1218",
} as const;

/** Sol en paysage : un vert sourd, pour que les canards restent ce qui brille. */
const GRASS_PALETTE = { light: "#3c6a3a", dark: "#355f34" } as const;

/** Couleur de fond du canvas, derrière le plateau. */
export function boardBackground(): string {
  return BOARD_PALETTE.background;
}

/**
 * Couleur d'une case : couleur pleine et distincte pour mur/spawn, sinon le
 * damier par défaut (cases "vides", ou aucune donnée d'éditeur fournie —
 * cas de l'aperçu pendant une partie en cours).
 *
 * Les couleurs de spawn sont celles des JOUEURS : elles restent reconnaissables
 * partout.
 */
export function tileColor(
  kind: TileKind | undefined,
  shade: "light" | "dark",
  scenery: Scenery = "tactique",
): string {
  const palette = BOARD_PALETTE;
  if (kind === "wall") return palette.wall;
  if (kind && isSpawnKind(kind)) return spawnColor(kind);
  if (scenery === "paysage") return shade === "light" ? GRASS_PALETTE.light : GRASS_PALETTE.dark;
  return shade === "light" ? palette.floorLight : palette.floorDark;
}

/**
 * Dimensions d'une case en 3D, partagées par tout ce qui dessine un plateau.
 *
 * Elles vivaient dans BoardPreview.vue, donc le rendu d'une partie était le
 * seul à les connaître. Depuis que les vignettes de « Mes cartes » dessinent
 * elles aussi un plateau (voir lib/mapThumbnail.ts), deux copies auraient
 * suffi à faire mentir la vignette : un aperçu qui ne ressemble pas au
 * plateau qu'on va jouer ne sert à rien.
 */
export const TILE_SIZE = 0.94;
export const FLOOR_HEIGHT = 0.25;
/**
 * Un mur qui dépasserait la hauteur du canard (1.05) cacherait le jeu derrière
 * lui en vue isométrique : on reste nettement en dessous.
 */
export const WALL_HEIGHT = 0.4;

/** Une case prête à être dessinée : position, couleur et volume. */
export interface BoardMesh {
  x: number;
  y: number;
  color: string;
  height: number;
  /** Centre vertical du bloc. Toutes les cases partagent la même base, donc un
   *  mur pousse vers le haut depuis le sol au lieu de flotter ou d'être enterré. */
  centerY: number;
  /** Case de sol libre (ni mur ni base) : la seule où le paysage pose de l'herbe. */
  plain: boolean;
}

/**
 * Les cases d'un plateau, prêtes à dessiner. Fonction pure : c'est toute la
 * lecture d'une carte (damier, murs, bases, territoires), et elle doit pouvoir
 * être testée sans WebGL, sans composant et sans navigateur.
 *
 * `tiles` porte les données de l'éditeur ; sans elles, damier par défaut (cas
 * d'une partie en cours, où le serveur n'envoie que les murs).
 */
export function buildBoardMeshes(options: {
  width: number;
  height: number;
  tiles?: { x: number; y: number; kind: TileKind }[];
  /** Bases des joueurs : teintent le sol alentour. Vide -> aucun territoire. */
  bases?: TerritoryBase[];
  scenery?: Scenery;
  /**
   * Teinte du sol autour des bases. Coupée au Coloriage : la couleur du sol y dit à qui est la
   * case, une teinte de territoire la ferait mentir. La case de départ garde sa couleur pleine.
   */
  territory?: boolean;
}): BoardMesh[] {
  const { width, height, tiles, bases = [], scenery = "tactique", territory = true } = options;
  const overrides = new Map(tiles?.map((t) => [`${t.x},${t.y}`, t.kind]));
  const isWallAt = (x: number, y: number) => overrides.get(`${x},${y}`) === "wall";

  return buildBoardTiles(width, height).map((tile) => {
    const kind = overrides.get(`${tile.x},${tile.y}`);
    const blockHeight = kind === "wall" ? WALL_HEIGHT : FLOOR_HEIGHT;
    const baseColor = tileColor(kind, tile.shade, scenery);
    // Le territoire ne recolore ni un mur ni une base : seules les cases
    // neutres en reçoivent la teinte.
    const isNeutralFloor = kind === undefined || kind === "empty";

    // En partie réelle, le serveur ne transmet qu'un « Spawn » générique sans
    // couleur (mapEditor.ts#wireTileToKind) : la case exacte à toucher pour
    // marquer serait invisible sans ça. On la peint dans la couleur pleine du
    // joueur, comme le fait déjà l'éditeur pour ses tuiles « spawn-N ».
    // Au Coloriage (territory = false), le départ reste du sol : il se colorie comme le reste et
    // se repère à son liseré (voir paintLayer.ts#buildSpawnOutlines).
    const exactBase =
      isNeutralFloor && territory ? bases.find((b) => b.x === tile.x && b.y === tile.y) : undefined;

    const color = exactBase
      ? exactBase.color
      : territory && isNeutralFloor && bases.length > 0
        ? applyTerritoryTint(baseColor, tile.x, tile.y, bases, isWallAt)
        : baseColor;

    return {
      x: tile.x,
      y: tile.y,
      color,
      height: blockHeight,
      centerY: -FLOOR_HEIGHT + blockHeight / 2,
      plain: isNeutralFloor && !exactBase,
    };
  });
}

/**
 * Les 4 directions de déplacement (voir directionFacing) nommées comme
 * elles se voient réellement à l'écran une fois passées par la caméra
 * isométrique (voir computeIsometricFrame) — RIGHT/DOWN/LEFT/UP en case de
 * plateau, mais SE/SW/NW/NE une fois affichées en diagonale à l'écran.
 */
export type Facing = "ne" | "nw" | "se" | "sw";

/**
 * Direction affichée par le canard (voir organisms/DuckSprite.vue) : le
 * déplacement se fait par téléportation case par case (pas d'interpolation
 * continue), donc pas besoin d'angle intermédiaire — seulement l'une des 4
 * poses fixes correspondant à la dernière case franchie. `undefined` si
 * `dx`/`dy` sont tous les deux nuls (ne devrait pas arriver pour un vrai
 * déplacement, mais évite de forcer une face par défaut arbitraire).
 */
export function directionFacing(dx: number, dy: number): Facing | undefined {
  if (dx > 0) return "se";
  if (dx < 0) return "nw";
  if (dy > 0) return "sw";
  if (dy < 0) return "ne";
  return undefined;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.replace("#", "");
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Mélange `tint` dans `base` : ratio 0 = base pure, 1 = tint pur. */
export function mixHexColors(base: string, tint: string, ratio: number): string {
  const [br, bg, bb] = hexToRgb(base);
  const [tr, tg, tb] = hexToRgb(tint);
  return rgbToHex(br + (tr - br) * ratio, bg + (tg - bg) * ratio, bb + (tb - bb) * ratio);
}

export interface TerritoryBase {
  x: number;
  y: number;
  color: string;
}

const TERRITORY_RADIUS = 3.5;
const TERRITORY_STRENGTH = 0.35;

/**
 * Vrai si un mur coupe la ligne droite entre les deux cases — un territoire
 * doit se comporter comme une lumière : il ne traverse pas les murs, même à
 * portée. Tracé de ligne de Bresenham (algorithme standard, entier) : visite
 * exactement les cases traversées par le segment, sans les approximations
 * d'un échantillonnage à pas fixe qui pouvait "sauter" une case selon
 * l'angle. Les deux extrémités ne sont jamais testées (la base elle-même
 * n'est jamais un mur, ni la case qu'on est en train de colorer).
 */
function isLineOfSightBlocked(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  isWall: (x: number, y: number) => boolean,
): boolean {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const stepX = x0 < x1 ? 1 : -1;
  const stepY = y0 < y1 ? 1 : -1;
  let error = dx + dy;

  while (x !== x1 || y !== y1) {
    const doubledError = 2 * error;
    if (doubledError >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubledError <= dx) {
      error += dx;
      y += stepY;
    }
    if ((x !== x1 || y !== y1) && isWall(x, y)) return true;
  }
  return false;
}

/**
 * Teinte une case de sol vers la couleur de la base la plus proche, si elle
 * est à portée (rayon ~3-4 cases) ET en vue directe (pas de mur entre les
 * deux, voir isLineOfSightBlocked) : donne un repère visuel de "territoire"
 * autour de chaque spawn, comme une lumière plutôt qu'un halo qui traverse
 * tout. Ne s'applique qu'aux cases neutres (mur/spawn gardent leur couleur
 * propre, voir tileColor) — à l'appelant de filtrer `bases`/la case fournie.
 */
export function applyTerritoryTint(
  floorColor: string,
  x: number,
  y: number,
  bases: TerritoryBase[],
  isWall: (x: number, y: number) => boolean = () => false,
): string {
  let nearest: { distance: number; color: string } | undefined;
  for (const base of bases) {
    const distance = Math.hypot(x - base.x, y - base.y);
    if (distance > TERRITORY_RADIUS) continue;
    if (nearest && distance >= nearest.distance) continue;
    if (isLineOfSightBlocked(base.x, base.y, x, y, isWall)) continue;
    nearest = { distance, color: base.color };
  }
  return nearest ? mixHexColors(floorColor, nearest.color, TERRITORY_STRENGTH) : floorColor;
}

export interface BoardPreset {
  id: string;
  label: string;
  category: "duel" | "equipe";
  width: number;
  height: number;
}

/**
 * Tailles de plateau proposées dans l'éditeur (voir docs/02-gameplay.md pour les modes).
 * 30x30+ est beaucoup trop grand pour commencer : on part sur des tailles jouables et
 * lisibles, plus petites pour le duel (plateau rectangulaire, façon "couloir" 2 joueurs)
 * que pour les modes à 4 joueurs (2v2, FFA4), qui restent proches du carré, 20x20 max
 * pour l'instant. Les cartes plus grandes viendront plus tard.
 */
/**
 * Bornes d'une taille jouable saisie à la main dans l'éditeur (hors murs du
 * contour, comme les presets ci-dessous). Le maximum n'est pas une limite du
 * moteur mais du RENDU : BoardPreview dessine un mesh par case (voir
 * organisms/BoardPreview.vue), donc 30x30 jouable = ~1000 objets à l'écran,
 * déjà lourd sur mobile. Aller au-delà demandera un rendu instancié, pas
 * seulement de changer ce nombre.
 */
export const MIN_PLAYABLE_SIZE = 5;
export const MAX_PLAYABLE_SIZE = 30;

/** Valeur du sélecteur de taille quand la carte ne correspond à aucun preset. */
export const CUSTOM_SIZE_ID = "custom";

/** Vrai si une taille jouable saisie à la main est acceptable. */
export function isPlayableSize(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_PLAYABLE_SIZE && value <= MAX_PLAYABLE_SIZE;
}

/** Ramène une taille saisie dans les bornes, pour un champ de saisie libre. */
export function clampPlayableSize(value: number): number {
  if (!Number.isFinite(value)) return MIN_PLAYABLE_SIZE;
  return Math.min(MAX_PLAYABLE_SIZE, Math.max(MIN_PLAYABLE_SIZE, Math.round(value)));
}

export const BOARD_PRESETS: BoardPreset[] = [
  { id: "duel-s", label: "S", category: "duel", width: 11, height: 7 },
  { id: "duel-m", label: "M", category: "duel", width: 15, height: 9 },
  { id: "duel-l", label: "L", category: "duel", width: 19, height: 11 },
  { id: "equipe-s", label: "S", category: "equipe", width: 15, height: 15 },
  { id: "equipe-m", label: "M", category: "equipe", width: 18, height: 18 },
  { id: "equipe-l", label: "L", category: "equipe", width: 20, height: 20 },
];

export interface CameraFrame {
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  viewSize: number;
}

/**
 * Cadrage isométrique (position caméra + cible + demi-hauteur de vue orthographique)
 * pour qu'un plateau width x height tienne entièrement dans le cadre, quelle que
 * soit sa taille. Utilisé pour le rendu d'une partie en cours.
 *
 * `fit` est cette demi-hauteur, relative à la diagonale du plateau : plus il
 * est petit, plus le plateau remplit le cadre. La valeur par défaut laisse de
 * la marge autour, nécessaire EN PARTIE (les canards dépassent des cases, et
 * on ne veut pas jouer collé aux bords) mais inutile pour un simple aperçu.
 *
 * C'est le seul levier : réduire la hauteur du conteneur ne change rien, la
 * caméra orthographique montre toujours la même tranche de monde en vertical
 * et n'ajuste que les marges horizontales.
 */
export function computeIsometricFrame(width: number, height: number, fit = 0.62): CameraFrame {
  const centerX = width / 2;
  const centerZ = height / 2;
  const diagonal = Math.sqrt(width * width + height * height);
  const offset = diagonal * 0.7;

  return {
    position: [centerX + offset, offset, centerZ + offset],
    target: [centerX, 0, centerZ],
    up: [0, 1, 0],
    viewSize: diagonal * fit,
  };
}

/**
 * Position du soleil, partagée par tout ce qui dessine un plateau. Une lumière
 * directionnelle n'a pas de position au sens propre : seule compte sa direction
 * vers l'origine, soit ici « en haut, à droite, devant ».
 *
 * Cet axe est aussi celui de la caméra isométrique (voir computeIsometricFrame,
 * même azimut en x et z, élévation plus basse). C'est un choix : les faces
 * tournées vers le joueur sont les mieux éclairées, et le relief se lit sans
 * qu'aucune case ne parte dans le noir.
 *
 * La conséquence est qu'il n'y a AUCUNE ombre portée à attendre de cet
 * éclairage, et qu'il ne sert à rien d'en activer une. Une ombre part à
 * l'opposé de la lumière, donc ici droit derrière son objet vu de la caméra ;
 * et comme le soleil est PLUS HAUT que la caméra (55° contre 35°), elle est
 * toujours plus courte que l'objet ne paraît haut. Elle est donc intégralement
 * masquée par ce qui la projette, quelle que soit la hauteur des murs.
 *
 * Mesuré, pas supposé : avec l'ombre activée et son tronc correctement cadré
 * sur le plateau, 0,1 % des pixels changent, d'un écart moyen de 4/255 — du
 * bruit d'anticrénelage sur les arêtes, aucune forme d'ombre. La retirer
 * laisse le plateau de l'éditeur pixel pour pixel identique. Ces captures se
 * refont avec `scripts/screenshot.mjs`.
 *
 * Pour qu'une ombre se voie un jour, c'est le soleil qu'il faut sortir de
 * l'axe de la caméra — un choix d'éclairage, pas un réglage d'ombre.
 */
export const SUN_POSITION: [number, number, number] = [10, 20, 10];

/**
 * Cadrage vue de dessus (caméra directement au-dessus du plateau, qui regarde
 * vers le bas). Utilisé pour l'éditeur de carte : plus précis pour placer les
 * éléments (murs, spawn, base...) qu'une vue en angle où les cases se
 * chevauchent visuellement.
 */
export function computeTopDownFrame(width: number, height: number): CameraFrame {
  const centerX = width / 2;
  const centerZ = height / 2;
  const maxSide = Math.max(width, height);

  return {
    position: [centerX, maxSide, centerZ],
    target: [centerX, 0, centerZ],
    // Regarder droit vers le bas rend le vecteur "up" par défaut (0,1,0) dégénéré
    // (parallèle à la direction de vue) : on force une orientation prévisible.
    up: [0, 0, -1],
    viewSize: maxSide * 0.55,
  };
}

/**
 * Certains navigateurs/webviews (environnements distants, sandbox sans GPU...)
 * ne peuvent créer aucun contexte WebGL, même logiciel. Le vérifier avant de
 * monter le renderer TresJS évite un crash silencieux de tout le composant.
 */
export function isWebglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Hauteur à garder visible au-dessus du sol : un canard, antennes comprises. */
const HEADROOM = 1.2;

/**
 * Ajuste une caméra déjà placée pour que le plateau remplisse son conteneur,
 * quel que soit son format : les huit coins du volume sont projetés dans le
 * repère de la caméra, puis le cadre est serré autour d'eux et recentré.
 * `margin` vaut 1 pour un cadrage au ras des bords.
 */
export function fitCameraToBoard(
  camera: OrthographicCamera,
  width: number,
  height: number,
  aspect: number,
  margin = 1.05,
): void {
  camera.updateMatrixWorld();
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [0, width]) {
    for (const y of [-FLOOR_HEIGHT, HEADROOM]) {
      for (const z of [0, height]) {
        const corner = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        xs.push(corner.x);
        ys.push(corner.y);
      }
    }
  }
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  const halfHeight = (Math.max(maxY - minY, (maxX - minX) / aspect) / 2) * margin;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  camera.left = centerX - halfHeight * aspect;
  camera.right = centerX + halfHeight * aspect;
  camera.top = centerY + halfHeight;
  camera.bottom = centerY - halfHeight;
  camera.updateProjectionMatrix();
}

export interface FrustumBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Cadre zoomé à l'intérieur du cadre complet, centré sur `focus` (repère de la
 * caméra) sans jamais sortir du cadre complet : près d'un bord, on ne montre pas
 * du vide pour garder le canard au centre.
 */
export function zoomBounds(
  full: FrustumBounds,
  zoom: number,
  focus: { x: number; y: number },
): FrustumBounds {
  const halfWidth = (full.right - full.left) / 2 / Math.max(1, zoom);
  const halfHeight = (full.top - full.bottom) / 2 / Math.max(1, zoom);
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const x = clamp(focus.x, full.left + halfWidth, full.right - halfWidth);
  const y = clamp(focus.y, full.bottom + halfHeight, full.top - halfHeight);
  return { left: x - halfWidth, right: x + halfWidth, top: y + halfHeight, bottom: y - halfHeight };
}

/**
 * Demi-étendue visible en gros plan, en unités du plateau, sur le petit côté de
 * l'écran. La même partout : le canard est vu d'aussi près sur téléphone que sur
 * ordinateur, et sur une petite carte que sur une grande.
 */
export const CLOSE_UP_HALF_VIEW = 3.2;

/**
 * Zoom affiché à l'avancement `progress` (0 : carte entière, 1 : gros plan).
 * Départ et arrivée en douceur ; l'interpolation est géométrique pour que le
 * rapprochement paraisse régulier à l'œil.
 */
export function zoomAt(progress: number, target: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return Math.pow(target, (1 - Math.cos(Math.PI * t)) / 2);
}

/** Le zoom fixe qui donne ce gros plan depuis le cadre montrant tout le plateau. */
export function closeUpZoom(full: FrustumBounds): number {
  const shortHalf = Math.min(full.right - full.left, full.top - full.bottom) / 2;
  return Math.max(1, shortHalf / CLOSE_UP_HALF_VIEW);
}
