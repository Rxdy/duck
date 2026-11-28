/**
 * Les salons des parties personnalisées : on s'y retrouve entre comptes, par
 * invitation ou avec le code du salon, on règle les places, puis l'hôte lance.
 * Ces parties ne sont JAMAIS enregistrées ni classées : sans quoi des amis
 * pourraient se laisser gagner pour monter au classement.
 *
 * Tout se règle à la main (décision du 28/11) : l'hôte crée des équipes (des
 * sections : Alpha, Beta, Charlie...), y ajoute ou retire des places (de MIN_SLOTS
 * à MAX_SLOTS au total), met un bot ou laisse la place à un ami, et déplace les
 * places d'une équipe à l'autre. Pas de format imposé : chacun pour soi, 2v2v2v2
 * ou 1 contre 4, tout se compose. On joue au Coloriage.
 *
 * Les salons vivent en mémoire : un redémarrage du serveur les ferme. Ce module
 * ne connaît ni le réseau ni la base ; la salle de jeu lui est fournie.
 */
import { randomBytes } from "node:crypto";
import { BOT_LEVELS, DEFAULT_BOT_LEVEL, type BotLevel } from "./bots.js";
import type { LobbyAction, LobbyState, ServerMessage } from "./protocol.js";
import type { GameMode } from "./shared.js";

export const MIN_SLOTS = 2;
export const MAX_SLOTS = 8;
/** Une équipe par couleur de joueur (shared.ts#PLAYER_COLORS). */
export const MAX_TEAMS = 8;
/** Le jeu des parties perso. */
const LOBBY_MODE: GameMode = "coloriage";

export interface LobbyPlayer {
  /** Identité de la connexion, aussi celle du canard en partie. */
  playerId: string;
  accountId: string;
  username: string;
  tag: string;
  outfit: string[];
  send(message: ServerMessage): void;
}

/** Une partie lancée depuis un salon. */
export interface LobbyGame {
  leave(playerId: string): void;
}

/** Une place, dans l'ordre du salon : un joueur, un bot, ou personne encore. */
export interface LobbySeat {
  player?: LobbyPlayer;
  bot: boolean;
  /** Niveau du bot de cette place : chaque bot a le sien. */
  botLevel: BotLevel;
  team: number;
}

export interface LobbyGameOptions {
  /** Toutes prises (joueur ou bot), dans l'ordre du salon. */
  seats: LobbySeat[];
  /** À appeler quand la partie se termine : le salon rouvre. */
  onEnd: () => void;
}

/** `undefined` : impossible de lancer (aucune carte pour ce nombre de places). */
export type StartGame = (options: LobbyGameOptions) => LobbyGame | undefined;

interface Lobby {
  code: string;
  /** Le dernier niveau choisi : celui que prend un bot qu'on ajoute. */
  botLevel: BotLevel;
  /** Les équipes (sections du salon), dans l'ordre d'affichage ; une équipe peut être vide. */
  teams: number[];
  seats: LobbySeat[];
  /** Comptes invités qui ne sont pas encore entrés, avec leur code joueur. */
  invited: Map<string, string>;
  game?: LobbyGame;
}

export interface LobbyInvite {
  code: string;
  mode: GameMode;
  /** Taille de chaque équipe, pour dire le format dans l'invitation (« 2v2v2v2 »). */
  teamSizes: number[];
  from: string;
}

const MAX_INVITES = 20;

/** Une équipe qui n'existe pas encore dans le salon (sa couleur est libre). */
function freeTeam(teams: number[]): number | undefined {
  for (let team = 0; team < MAX_TEAMS; team++) if (!teams.includes(team)) return team;
  return undefined;
}

export class LobbyRegistry {
  private lobbies = new Map<string, Lobby>();

  constructor(private readonly startGame: StartGame) {}

  /** Un salon à deux équipes d'une place : l'hôte (Alpha) et une place libre (Beta). */
  create(player: LobbyPlayer): string {
    this.leave(player.playerId);
    let code: string;
    do code = randomBytes(3).toString("hex").toUpperCase();
    while (this.lobbies.has(code));
    const lobby: Lobby = {
      code,
      botLevel: DEFAULT_BOT_LEVEL,
      teams: [0, 1],
      seats: [
        { player, bot: false, botLevel: DEFAULT_BOT_LEVEL, team: 0 },
        { bot: false, botLevel: DEFAULT_BOT_LEVEL, team: 1 },
      ],
      invited: new Map(),
    };
    this.lobbies.set(code, lobby);
    this.broadcast(lobby);
    return code;
  }

  /** `undefined` en cas de succès, sinon la raison à dire au joueur. */
  join(player: LobbyPlayer, code: string): string | undefined {
    const lobby = this.lobbies.get(code.toUpperCase());
    if (!lobby) return "Ce salon n'existe plus.";
    if (lobby.seats.some((s) => s.player?.playerId === player.playerId)) {
      this.broadcast(lobby);
      return undefined;
    }
    // Le même compte depuis un autre onglet reprend sa place au lieu d'en prendre deux.
    const twin = lobby.seats.find((s) => s.player?.accountId === player.accountId);
    if (twin) {
      const before = twin.player!;
      this.leave(player.playerId);
      lobby.game?.leave(before.playerId);
      twin.player = player;
      before.send({ type: "LOBBY_CLOSED", reason: "Salon ouvert ailleurs avec ton compte." });
      this.broadcast(lobby);
      return undefined;
    }
    if (lobby.game) return "La partie est déjà lancée.";
    // Une place libre d'abord ; sinon, un humain prend la place d'un bot.
    const seat = lobby.seats.find((s) => !s.player && !s.bot) ?? lobby.seats.find((s) => !s.player);
    if (!seat) return "Le salon est complet.";

    this.leave(player.playerId);
    seat.player = player;
    seat.bot = false;
    lobby.invited.delete(player.accountId);
    this.broadcast(lobby);
    return undefined;
  }

  leave(playerId: string): void {
    const lobby = this.lobbyOf(playerId);
    if (!lobby) return;
    lobby.game?.leave(playerId);
    const seat = lobby.seats.find((s) => s.player?.playerId === playerId)!;
    seat.player = undefined;
    // L'hôte part : le premier joueur qui reste, dans l'ordre des places, devient l'hôte.
    if (!lobby.seats.some((s) => s.player)) {
      this.lobbies.delete(lobby.code);
      return;
    }
    // Plus personne à affronter : la partie n'a plus lieu d'être.
    if (lobby.game && lobby.seats.filter((s) => s.player || s.bot).length < 2) {
      lobby.game = undefined;
    }
    this.broadcast(lobby);
  }

  /**
   * Les réglages, réservés à l'hôte : créer ou supprimer une équipe, y ajouter une place, retirer
   * une place, y mettre un bot ou la libérer, la déplacer dans une autre équipe. Une action
   * impossible (place occupée par un joueur, limites, équipe inconnue) ne fait rien.
   */
  arrange(playerId: string, action: LobbyAction): void {
    const lobby = this.hostedBy(playerId);
    if (!lobby || lobby.game) return;
    const { seats, teams } = lobby;
    const seat = action.index === undefined ? undefined : seats[action.index];
    const known = action.team !== undefined && teams.includes(action.team);

    if (action.kind === "addTeam") {
      const team = freeTeam(teams);
      if (team === undefined) return;
      teams.push(team);
      // Une place dans la nouvelle équipe, s'il en reste : c'est ce qu'on vient y faire.
      if (seats.length < MAX_SLOTS) seats.push({ bot: false, botLevel: lobby.botLevel, team });
    } else if (action.kind === "removeTeam" && known && teams.length > 1) {
      const others = teams.filter((t) => t !== action.team);
      const kept = seats.filter((s) => s.team !== action.team || s.player);
      if (kept.length < MIN_SLOTS) return;
      // Ses joueurs ne disparaissent pas : ils passent dans la première autre équipe.
      for (const s of kept) if (s.team === action.team) s.team = others[0]!;
      lobby.seats = kept;
      lobby.teams = others;
    } else if (action.kind === "add" && known && seats.length < MAX_SLOTS) {
      seats.push({ bot: false, botLevel: lobby.botLevel, team: action.team! });
    } else if (action.kind === "remove" && seat && !seat.player && seats.length > MIN_SLOTS) {
      seats.splice(action.index!, 1);
    } else if (action.kind === "bot" && seat && !seat.player) {
      seat.bot = true;
      seat.botLevel = lobby.botLevel;
    } else if (action.kind === "level" && seat?.bot && action.level) {
      // Le niveau de CE bot ; le prochain bot ajouté le reprend.
      seat.botLevel = action.level;
      lobby.botLevel = action.level;
    } else if (action.kind === "open" && seat && !seat.player) {
      seat.bot = false;
    } else if (action.kind === "team" && seat && known) {
      seat.team = action.team!;
    } else if (action.kind === "solo") {
      // Raccourci : chacun pour soi, une équipe par place.
      seats.forEach((s, i) => (s.team = i));
      lobby.teams = seats.map((_, i) => i);
    } else {
      return;
    }
    this.broadcast(lobby);
  }

  /** L'appelant a déjà vérifié qu'il s'agit bien d'un ami. */
  invite(playerId: string, friend: { accountId: string; tag: string }): void {
    const lobby = this.lobbyOf(playerId);
    if (!lobby || lobby.invited.size >= MAX_INVITES) return;
    if (lobby.seats.some((s) => s.player?.accountId === friend.accountId)) return;
    lobby.invited.set(friend.accountId, friend.tag);
    this.broadcast(lobby);
  }

  /** Les salons ouverts où ce compte est attendu. */
  invitesFor(accountId: string): LobbyInvite[] {
    return [...this.lobbies.values()]
      .filter((l) => !l.game && l.invited.has(accountId) && l.seats.some((s) => !s.player))
      .map((l) => ({
        code: l.code,
        mode: LOBBY_MODE,
        teamSizes: l.teams
          .map((team) => l.seats.filter((s) => s.team === team).length)
          .filter((size) => size > 0),
        from: this.host(l)!.username,
      }));
  }

  decline(accountId: string, code: string): void {
    const lobby = this.lobbies.get(code.toUpperCase());
    if (lobby?.invited.delete(accountId)) this.broadcast(lobby);
  }

  /** L'hôte lance, une fois chaque place prise par un joueur ou un bot, et deux équipes au moins. */
  start(playerId: string): void {
    const lobby = this.hostedBy(playerId);
    if (!lobby || lobby.game || !this.ready(lobby)) return;

    let over = false;
    const game = this.startGame({
      seats: lobby.seats.map((s) => ({ ...s })),
      onEnd: () => {
        over = true;
        lobby.game = undefined;
        this.broadcast(lobby);
      },
    });
    if (!game) {
      this.host(lobby)!.send({ type: "ERROR", message: "Aucune carte pour ce nombre de places." });
      return;
    }
    if (!over) lobby.game = game;
    this.broadcast(lobby);
  }

  /** Toutes les places prises, et au moins deux équipes qui ne sont pas vides. */
  private ready(lobby: Lobby): boolean {
    return (
      lobby.seats.every((s) => s.player || s.bot) &&
      new Set(lobby.seats.map((s) => s.team)).size >= 2
    );
  }

  /** L'hôte : le premier joueur dans l'ordre des places. */
  private host(lobby: Lobby): LobbyPlayer | undefined {
    return lobby.seats.find((s) => s.player)?.player;
  }

  private lobbyOf(playerId: string): Lobby | undefined {
    return [...this.lobbies.values()].find((l) =>
      l.seats.some((s) => s.player?.playerId === playerId),
    );
  }

  private hostedBy(playerId: string): Lobby | undefined {
    const lobby = this.lobbyOf(playerId);
    return lobby && this.host(lobby)?.playerId === playerId ? lobby : undefined;
  }

  private broadcast(lobby: Lobby): void {
    const state: LobbyState = {
      code: lobby.code,
      mode: LOBBY_MODE,
      capacity: lobby.seats.length,
      minSlots: MIN_SLOTS,
      maxSlots: MAX_SLOTS,
      teams: [...lobby.teams],
      maxTeams: MAX_TEAMS,
      seats: lobby.seats.map((s) => ({
        player: s.player && { username: s.player.username, tag: s.player.tag },
        bot: s.bot,
        botLevel: s.botLevel,
        botLabel: BOT_LEVELS[s.botLevel].label,
        team: s.team,
      })),
      host: this.host(lobby)?.tag ?? "",
      ready: this.ready(lobby),
      playing: lobby.game !== undefined,
      players: lobby.seats.flatMap((s) =>
        s.player ? [{ username: s.player.username, tag: s.player.tag }] : [],
      ),
      invited: [...lobby.invited.values()],
    };
    for (const seat of lobby.seats) {
      seat.player?.send({ type: "LOBBY", lobby: state, you: seat.player.tag });
    }
  }
}
