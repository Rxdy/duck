import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";
import { Tile, type GameMap } from "./game-engine/index.js";
import { GameRoom } from "./room.js";
import { STEP_MS } from "./shared.js";

function fakeSocket() {
  return { send: vi.fn() } as unknown as WebSocket;
}

function messages(socket: WebSocket): { type: string; [key: string]: unknown }[] {
  return (socket.send as ReturnType<typeof vi.fn>).mock.calls.map(
    ([raw]) => JSON.parse(raw as string) as { type: string },
  );
}

// Un couloir : deux départs aux bouts, trois cases à colorier entre eux.
const corridor: GameMap = {
  width: 5,
  height: 1,
  tiles: [[Tile.Spawn, Tile.Empty, Tile.Empty, Tile.Empty, Tile.Spawn]],
};
const spawns = [
  { x: 0, y: 0, color: 0 },
  { x: 4, y: 0, color: 1 },
];

afterEach(() => vi.useRealTimers());

describe("GameRoom en Coloriage", () => {
  it("sends the painted cells, then ends on time with the most cells winning", () => {
    vi.useFakeTimers();
    const room = new GameRoom("paint", corridor, spawns, undefined, undefined, 2, {
      durationMs: 10_000,
    });
    const a = fakeSocket();
    const b = fakeSocket();
    room.join("a", "A", a);
    room.join("b", "B", b);
    room.startCountdown(0);

    expect(room.getMapMessage().paint).toEqual({ durationMs: 10_000, paintable: 5, cells: [] });
    // a : aller-retour sur la case 1 (entrées 1, 2, 3).
    for (const direction of ["RIGHT", "LEFT", "RIGHT", "LEFT", "RIGHT"] as const) {
      room.handle("a", { type: "MOVE", direction });
      vi.advanceTimersByTime(STEP_MS);
    }
    const paints = messages(b).filter((m) => m.type === "PAINT");
    expect(paints.at(-1)).toEqual({ type: "PAINT", cells: [{ x: 1, y: 0, owner: "a", count: 3 }] });

    vi.advanceTimersByTime(10_000);
    expect(messages(b).at(-1)).toEqual({ type: "END", winnerId: "a" });
  });

  it("ends without a winner on a tie", () => {
    vi.useFakeTimers();
    const room = new GameRoom("paint-tie", corridor, spawns, undefined, undefined, 2, {
      durationMs: 1_000,
    });
    const a = fakeSocket();
    room.join("a", "A", a);
    room.join("b", "B", fakeSocket());
    room.startCountdown(0);
    vi.advanceTimersByTime(1_000);
    expect(messages(a).at(-1)).toEqual({ type: "END", winnerId: null });
  });
});

describe("Coloriage en équipe", () => {
  it("puts teammates side by side, in one color, adding up their passes", () => {
    vi.useFakeTimers();
    // Deux départs en haut (équipe 0), deux en bas (équipe 1), comme les cartes à 4.
    const map: GameMap = {
      width: 3,
      height: 3,
      tiles: [
        [Tile.Spawn, Tile.Empty, Tile.Spawn],
        [Tile.Empty, Tile.Empty, Tile.Empty],
        [Tile.Spawn, Tile.Empty, Tile.Spawn],
      ],
    };
    const spawns = [
      { x: 0, y: 0, color: 0 },
      { x: 2, y: 0, color: 1 },
      { x: 0, y: 2, color: 2 },
      { x: 2, y: 2, color: 3 },
    ];
    const room = new GameRoom("equipes", map, spawns, undefined, undefined, 4, {
      durationMs: 60_000,
      teams: [0, 0, 1, 1],
    });
    const socket = fakeSocket();
    for (const id of ["a", "b", "c", "d"]) room.join(id, id, id === "a" ? socket : fakeSocket());
    room.startCountdown(0);

    const state = messages(socket)
      .filter((m) => m.type === "STATE")
      .at(-1) as unknown as {
      players: { id: string; team?: string; color: string }[];
    };
    const [a, b, c] = state.players;
    expect(a!.team).toBe(b!.team);
    expect(a!.color).toBe(b!.color);
    expect(c!.team).not.toBe(a!.team);

    // a entre une fois sur (1,0), b y entre ensuite : leurs passages s'additionnent.
    room.handle("a", { type: "MOVE", direction: "RIGHT" });
    vi.advanceTimersByTime(STEP_MS);
    room.handle("a", { type: "MOVE", direction: "DOWN" });
    vi.advanceTimersByTime(STEP_MS);
    room.handle("b", { type: "MOVE", direction: "LEFT" });
    const paint = messages(socket)
      .filter((m) => m.type === "PAINT")
      .at(-1);
    expect(paint).toEqual({ type: "PAINT", cells: [{ x: 1, y: 0, by: a!.team, count: 2 }] });
  });
});
