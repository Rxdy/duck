import type { BotLevel } from "./bots.js";
import type { GameId, GameMode, PlayerId } from "./shared.js";

export type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT";

export interface PlayerState {
  id: PlayerId;
  name: string;
  color: string;
  // Accessoires portés (voir back/src/wardrobe.ts) : vide pour un bot ou un
  // joueur non connecté.
  outfit: string[];
  x: number;
  y: number;
  // Position du spawn/base du joueur (constante pour la manche) : transmise
  // au client pour qu'il puisse afficher le territoire autour de chaque base
  // (voir front/src/lib/board.ts#applyTerritoryTint), indépendamment de sa
  // position actuelle sur le plateau.
  spawnX: number;
  spawnY: number;
  score: number;
  // Millisecondes d'intouchabilité restantes au moment de l'envoi (0 = aucune),
  // pour que le client signale l'état (voir front/src/components/organisms/
  // DuckSprite.vue). Une DURÉE plutôt qu'un instant : l'horloge du navigateur
  // n'est pas celle du serveur, comparer deux dates donnerait n'importe quoi.
  immuneForMs: number;
}

export interface JoinMessage {
  type: "JOIN";
  gameId: GameId;
  name: string;
  // Identifiant anonyme persistant côté navigateur (voir
  // front/src/lib/anonId.ts) : pas encore de comptes, sert à associer une
  // partie enregistrée (back/src/db.ts) à "quelqu'un" plutôt qu'à personne,
  // en vue d'une fusion vers un vrai compte plus tard.
  anonId: string;
  // Token de session (voir front/src/store/authStore.ts), si connecté :
  // permet de retrouver la tenue du compte (back/src/wardrobe.ts) pour
  // l'afficher sur le canard en partie. Absent si non connecté.
  token?: string;
  // Mode choisi (voir shared.ts#GAME_MODES) : décide du nombre de joueurs, et
  // donc de la carte et du nombre de bots. Absent -> duel, pour qu'un client
  // plus ancien continue de fonctionner.
  mode?: GameMode;
  // Niveau imposé aux bots de la partie (voir bots.ts#BOT_LEVELS). Sert à
  // essayer et régler la difficulté ; le jour où le classement existera,
  // c'est le serveur qui le choisira d'après l'Elo du joueur, et ce champ
  // n'aura plus à être écouté.
  botLevel?: BotLevel;
}

export interface MoveMessage {
  type: "MOVE";
  direction: Direction;
}

export interface StateMessage {
  type: "STATE";
  // Temps restant du décompte de départ (0 une fois la partie lancée). Une
  // durée, l'horloge du navigateur n'étant pas celle du serveur.
  countdownMs?: number;
  players: PlayerState[];
  // Coloriage : temps restant avant la fin de la partie (durée, même raison que countdownMs).
  endsInMs?: number;
}

/**
 * Une case du Coloriage (voir game-engine/paint.ts). `count` : passages de `by` (1 ou 2), 3 quand
 * la case est acquise par `owner`, 0 quand elle redevient grise.
 */
export interface PaintCellWire {
  x: number;
  y: number;
  owner?: PlayerId;
  by?: PlayerId;
  count: number;
}

/** Cases qui viennent de changer, envoyées juste avant le STATE du même pas. */
export interface PaintMessage {
  type: "PAINT";
  cells: PaintCellWire[];
  // Remplissage d'une zone fermée : la case d'où part la vague de couleur.
  from?: { x: number; y: number };
}

/**
 * Envoyé une fois à la connexion (voir back/src/room.ts#getMapMessage),
 * juste après le JOIN : la carte est fixe pour toute la durée de la manche,
 * inutile de la répéter dans chaque STATE. `tiles` contient les valeurs de
 * l'enum Tile (game-engine/tile.ts) sous forme de chaînes.
 */
export interface MapMessage {
  type: "MAP";
  // Identifiant du destinataire : lui seul permet au client de savoir quel
  // canard est le sien, pour que la caméra zoomée le suive.
  you?: PlayerId;
  width: number;
  height: number;
  tiles: string[][];
  // Coloriage seulement : de quoi afficher le plateau peint et les pourcentages.
  paint?: { durationMs: number; paintable: number; cells: PaintCellWire[] };
}

export interface ScoreMessage {
  type: "SCORE";
  playerId: PlayerId;
  score: number;
}

export interface EndMessage {
  type: "END";
  winnerId: PlayerId | null;
}

/**
 * Au seul vainqueur d'une partie publique, juste après END : le coffre gagné, ou pourquoi il n'y en a
 * pas (places pleines, plafond du jour atteint). Voir back/src/chests.ts.
 */
export type ChestMessage =
  | { type: "CHEST"; outcome: "won"; rarity: "cuivre" | "argent" | "or" }
  | { type: "CHEST"; outcome: "full" | "limit" | "complete" };

export interface PingMessage {
  type: "PING";
}

/**
 * Lance une partie d'entraînement solo sur une carte custom (éditeur), au
 * lieu de rejoindre une carte générée procéduralement. `tiles` contient les
 * valeurs de l'enum Tile (voir game-engine/tile.ts) sous forme de chaînes.
 * `spawns` liste la position de chaque spawn et l'indice de sa couleur dans
 * PLAYER_COLORS (voir front/src/lib/mapEditor.ts#toWireSpawns), pour que
 * chaque joueur apparaisse avec la couleur du spawn sur lequel il est posé —
 * l'indice est nécessaire, une carte peut n'utiliser qu'une partie des
 * couleurs et la position dans la liste ne dit alors rien de la couleur.
 */
export interface JoinTestMessage {
  type: "JOIN_TEST";
  /** Session du compte : le créatif n'est pas ouvert aux invités. */
  token?: string;
  map: {
    width: number;
    height: number;
    tiles: string[][];
    spawns: WireSpawn[];
  };
}

/** Spawn tel qu'il circule sur le fil : position + indice de couleur. */
export interface WireSpawn {
  x: number;
  y: number;
  color: number;
}

/**
 * Le serveur ne peut pas honorer la demande (aucune carte pour le mode
 * choisi, par exemple). Distinct de END : la partie n'a jamais commencé, et
 * le client doit le DIRE plutôt que d'afficher un plateau vide et laisser le
 * joueur attendre un adversaire qui n'arrivera pas.
 */
export interface ErrorMessage {
  type: "ERROR";
  message: string;
}

/**
 * La salle réunit encore ses joueurs (voir back/src/matchmaking.ts) : la
 * partie n'est pas partie, et le serveur refuse les coups (voir
 * room.ts#handle). Distinct de STATE, qui signifie « à toi de jouer » : sans
 * ce message le client afficherait un plateau jouable dont les touches ne
 * répondent pas, ce qui se lit comme un bug et non comme une attente.
 *
 * `startsInMs` est le temps restant AU PLUS : la partie part avant si la
 * salle se remplit. Une durée plutôt qu'une date, pour la même raison que
 * PlayerState#immuneForMs.
 */
export interface WaitingMessage {
  type: "WAITING";
  players: PlayerState[];
  capacity: number;
  startsInMs: number;
}

/**
 * Réglage du salon, réservé à l'hôte (voir lobby.ts#arrange) : créer ou supprimer une équipe,
 * y ajouter une place (`team`), retirer une place, y mettre un bot ou la libérer, la déplacer dans
 * une équipe (`index`, `team`) ; et un raccourci, chacun pour soi.
 */
export interface LobbyAction {
  kind: "addTeam" | "removeTeam" | "add" | "remove" | "bot" | "open" | "team" | "solo" | "level";
  index?: number;
  team?: number;
  /** `level` : le niveau du bot de la place `index`. */
  level?: BotLevel;
}

/** Tout ce qu'on fait dans un salon de partie personnalisée (voir lobby.ts). */
export type LobbyMessage =
  | { type: "LOBBY_CREATE"; token: string }
  | { type: "LOBBY_JOIN"; token: string; code: string }
  | ({ type: "LOBBY_ARRANGE" } & LobbyAction)
  | { type: "LOBBY_INVITE"; tag: string }
  | { type: "LOBBY_START" };

export interface LobbySeatState {
  player?: { username: string; tag: string };
  bot: boolean;
  /** Niveau du bot de la place (chacun le sien) et son nom affiché. */
  botLevel: BotLevel;
  botLabel: string;
  /** Équipe de la place : aussi l'indice de sa couleur (shared.ts#PLAYER_COLORS). */
  team: number;
}

export interface LobbyState {
  code: string;
  mode: GameMode;
  /** Nombre de places, et ses limites. */
  capacity: number;
  minSlots: number;
  maxSlots: number;
  /** Les équipes (sections), dans l'ordre ; une équipe peut être vide. */
  teams: number[];
  maxTeams: number;
  /** Les places, dans l'ordre (l'ordre des départs en partie). */
  seats: LobbySeatState[];
  /** Code joueur de l'hôte : le premier joueur dans l'ordre des places. */
  host: string;
  /** Toutes les places prises et au moins deux équipes : l'hôte peut lancer. */
  ready: boolean;
  playing: boolean;
  /** Les joueurs présents, dans l'ordre des places. */
  players: { username: string; tag: string }[];
  /** Codes des amis invités, pas encore entrés. */
  invited: string[];
}

export type LobbyServerMessage =
  { type: "LOBBY"; lobby: LobbyState; you: string } | { type: "LOBBY_CLOSED"; reason: string };

export type ClientMessage =
  JoinMessage | MoveMessage | PingMessage | JoinTestMessage | LobbyMessage;
export type ServerMessage =
  | StateMessage
  | PaintMessage
  | ScoreMessage
  | EndMessage
  | ChestMessage
  | MapMessage
  | ErrorMessage
  | WaitingMessage
  | LobbyServerMessage;
