import { describe, expect, it } from "vitest";
import { LobbyRegistry, type LobbyGameOptions, type LobbyPlayer } from "./lobby.js";
import type { LobbyAction, LobbyState, ServerMessage } from "./protocol.js";

function player(name: string, accountId = name) {
  const inbox: ServerMessage[] = [];
  const member: LobbyPlayer = {
    playerId: `p-${name}`,
    accountId,
    username: name,
    tag: name.toUpperCase(),
    outfit: [],
    send: (message) => inbox.push(message),
  };
  const state = (): LobbyState =>
    inbox.flatMap((m) => (m.type === "LOBBY" ? [m.lobby] : [])).at(-1)!;
  return { ...member, inbox, state };
}

function registry() {
  const started: LobbyGameOptions[] = [];
  const left: string[] = [];
  const lobbies = new LobbyRegistry((options) => {
    started.push(options);
    return { leave: (id) => left.push(id) };
  });
  return { lobbies, started, left };
}

const arrange = (
  lobbies: LobbyRegistry,
  who: { playerId: string },
  kind: LobbyAction["kind"],
  index?: number,
  team?: number,
) => lobbies.arrange(who.playerId, { kind, index, team });

describe("salons", () => {
  it("réunit les joueurs par le code, quelle que soit sa casse, jusqu'à la dernière place", () => {
    const { lobbies } = registry();
    const [host, guest, third] = [player("ana"), player("bo"), player("cy")];
    const code = lobbies.create(host);

    expect(lobbies.join(guest, code.toLowerCase())).toBeUndefined();
    expect(host.state().players.map((p) => p.username)).toEqual(["ana", "bo"]);
    expect(lobbies.join(third, code)).toContain("complet");
    expect(lobbies.join(third, "ZZZZZZ")).toContain("n'existe plus");
  });

  it("ajoute et retire des places dans une équipe, entre 2 et 8, sans retirer celle d'un joueur", () => {
    const { lobbies } = registry();
    const host = player("ana");
    lobbies.create(host);
    expect(host.state().teams).toEqual([0, 1]);
    for (let i = 0; i < 10; i++) arrange(lobbies, host, "add", undefined, 1);
    expect(host.state().capacity).toBe(8);
    expect(host.state().seats.filter((s) => s.team === 1)).toHaveLength(7);
    // Une équipe qui n'existe pas dans le salon ne reçoit rien.
    arrange(lobbies, host, "remove", 7);
    arrange(lobbies, host, "add", undefined, 5);
    expect(host.state().seats.some((s) => s.team === 5)).toBe(false);

    arrange(lobbies, host, "remove", 0);
    expect(host.state().seats[0]!.player?.username).toBe("ana");
    for (let i = 0; i < 10; i++) arrange(lobbies, host, "remove", 1);
    expect(host.state().capacity).toBe(2);
  });

  it("crée des équipes, y déplace les places, et compose un 1 contre 4", () => {
    const { lobbies } = registry();
    const host = player("ana");
    lobbies.create(host);
    for (let i = 0; i < 3; i++) arrange(lobbies, host, "add", undefined, 1);
    expect(host.state().seats.map((s) => s.team)).toEqual([0, 1, 1, 1, 1]);

    arrange(lobbies, host, "addTeam");
    expect(host.state().teams).toEqual([0, 1, 2]);
    expect(host.state().seats.at(-1)!.team).toBe(2);
    arrange(lobbies, host, "team", 5, 0);
    expect(host.state().seats[5]!.team).toBe(0);
    arrange(lobbies, host, "team", 5, 1);
    arrange(lobbies, host, "removeTeam", undefined, 2);
    expect(host.state().teams).toEqual([0, 1]);
  });

  it("supprime une équipe sans perdre ses joueurs", () => {
    const { lobbies } = registry();
    const [host, guest] = [player("ana"), player("bo")];
    const code = lobbies.create(host);
    lobbies.join(guest, code);
    arrange(lobbies, host, "add", undefined, 1);
    arrange(lobbies, host, "removeTeam", undefined, 1);
    expect(host.state().teams).toEqual([0]);
    expect(host.state().seats.map((s) => s.player?.username)).toEqual(["ana", "bo"]);
    expect(host.state().seats.every((s) => s.team === 0)).toBe(true);
    expect(host.state().ready).toBe(false);
  });

  it("donne à chaque bot son propre niveau, et le dernier choisi au bot suivant", () => {
    const { lobbies, started } = registry();
    const host = player("ana");
    lobbies.create(host);
    arrange(lobbies, host, "add", undefined, 1);
    arrange(lobbies, host, "bot", 1);
    lobbies.arrange(host.playerId, { kind: "level", index: 1, level: "expert" });
    arrange(lobbies, host, "bot", 2);
    lobbies.arrange(host.playerId, { kind: "level", index: 2, level: "debutant" });
    expect(host.state().seats.map((s) => s.botLevel)).toEqual([
      "intermediaire",
      "expert",
      "debutant",
    ]);
    expect(host.state().seats[1]!.botLabel).toBe("Expert");

    lobbies.start(host.playerId);
    expect(started[0]!.seats.slice(1).map((s) => s.botLevel)).toEqual(["expert", "debutant"]);
  });

  it("met chacun pour soi d'un raccourci", () => {
    const { lobbies } = registry();
    const host = player("ana");
    lobbies.create(host);
    arrange(lobbies, host, "add", undefined, 1);
    arrange(lobbies, host, "solo");
    expect(host.state().seats.map((s) => s.team)).toEqual([0, 1, 2]);
    expect(host.state().teams).toEqual([0, 1, 2]);
  });

  it("réserve les réglages et le départ à l'hôte, et attend que toutes les places soient prises", () => {
    const { lobbies, started } = registry();
    const [host, guest] = [player("ana"), player("bo")];
    const code = lobbies.create(host);
    arrange(lobbies, host, "add", undefined, 1);
    lobbies.join(guest, code);

    arrange(lobbies, guest, "bot", 2);
    expect(host.state().seats[2]!.bot).toBe(false);
    lobbies.start(host.playerId);
    expect(started).toHaveLength(0);

    arrange(lobbies, host, "bot", 2);
    expect(host.state().ready).toBe(true);
    lobbies.start(guest.playerId);
    expect(started).toHaveLength(0);
    lobbies.start(host.playerId);

    expect(started[0]!.seats.map((s) => (s.player ? s.player.username : "bot"))).toEqual([
      "ana",
      "bo",
      "bot",
    ]);
    expect(guest.state().playing).toBe(true);
  });

  it("ne lance pas une partie où tout le monde est dans la même équipe", () => {
    const { lobbies, started } = registry();
    const host = player("ana");
    lobbies.create(host);
    arrange(lobbies, host, "bot", 1);
    arrange(lobbies, host, "team", 1, 0);
    expect(host.state().ready).toBe(false);
    lobbies.start(host.playerId);
    expect(started).toHaveLength(0);
  });

  it("donne une place libre à qui arrive, ou celle d'un bot s'il n'y en a plus", () => {
    const { lobbies } = registry();
    const [host, a] = [player("ana"), player("bo")];
    const code = lobbies.create(host);
    arrange(lobbies, host, "bot", 1);

    lobbies.join(a, code);
    expect(host.state().seats[1]).toMatchObject({ bot: false, player: { username: "bo" } });
  });

  it("rouvre le salon à la fin de la partie", () => {
    const { lobbies, started } = registry();
    const host = player("ana");
    lobbies.create(host);
    arrange(lobbies, host, "bot", 1);
    lobbies.start(host.playerId);

    started[0]!.onEnd();

    expect(host.state().playing).toBe(false);
  });

  it("passe la main quand l'hôte part, et ferme le salon vide", () => {
    const { lobbies } = registry();
    const [host, guest, late] = [player("ana"), player("bo"), player("cy")];
    const code = lobbies.create(host);
    lobbies.join(guest, code);

    lobbies.leave(host.playerId);
    expect(guest.state().players.map((p) => p.username)).toEqual(["bo"]);
    expect(guest.state().host).toBe("BO");
    lobbies.leave(guest.playerId);

    expect(lobbies.join(late, code)).toContain("n'existe plus");
  });

  it("met fin à la partie quand il ne reste plus d'adversaire", () => {
    const { lobbies, left } = registry();
    const [host, guest] = [player("ana"), player("bo")];
    const code = lobbies.create(host);
    lobbies.join(guest, code);
    lobbies.start(host.playerId);

    lobbies.leave(guest.playerId);

    expect(left).toEqual([guest.playerId]);
    expect(host.state().playing).toBe(false);
  });

  it("ne donne pas deux places au même compte ouvert deux fois", () => {
    const { lobbies } = registry();
    const [host, again] = [player("ana"), { ...player("ana2", "ana"), username: "ana" }];
    const code = lobbies.create(host);

    expect(lobbies.join(again, code)).toBeUndefined();
    expect(host.inbox.at(-1)?.type).toBe("LOBBY_CLOSED");
  });

  it("montre l'invitation à l'ami invité, avec le format, puis la retire quand il entre ou refuse", () => {
    const { lobbies } = registry();
    const [host, friend] = [player("ana"), player("bo")];
    const code = lobbies.create(host);

    lobbies.invite(host.playerId, { accountId: friend.accountId, tag: friend.tag });
    expect(lobbies.invitesFor(friend.accountId)).toEqual([
      { code, mode: "coloriage", teamSizes: [1, 1], from: "ana" },
    ]);
    lobbies.decline(friend.accountId, code);
    expect(lobbies.invitesFor(friend.accountId)).toEqual([]);

    lobbies.invite(host.playerId, { accountId: friend.accountId, tag: friend.tag });
    lobbies.join(friend, code);
    expect(lobbies.invitesFor(friend.accountId)).toEqual([]);
    expect(host.state().invited).toEqual([]);
  });
});
