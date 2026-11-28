import { describe, expect, it } from "vitest";
import {
  Tile,
  type GameMap,
  type GameState,
  type PaintBoard,
  type Player,
} from "./game-engine/index.js";
import { choosePaintDirection, planFrame } from "./paintBots.js";

const E = Tile.Empty;
const W = Tile.Wall;

/** Une salle vide de `size` cases de côté, murs au bord. */
function room(size: number, walls: [number, number][] = []): GameMap {
  const tiles = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) =>
      x === 0 || y === 0 || x === size - 1 || y === size - 1 ? W : E,
    ),
  );
  for (const [x, y] of walls) tiles[y]![x] = W;
  return { width: size, height: size, tiles };
}

function player(id: string, x: number, y: number): Player {
  return {
    id,
    name: id,
    color: "",
    outfit: [],
    x,
    y,
    spawnX: x,
    spawnY: y,
    score: 0,
    immuneUntil: 0,
  };
}

describe("planFrame", () => {
  it("finds a frame worth more than painting next door in an open room", () => {
    const map = room(14);
    const state: GameState = { id: "g", map, players: [player("bot", 6, 6)] };
    const loop = planFrame(state, new Map(), state.players[0]!, 7);
    expect(loop).toBeDefined();
    // Un vrai tour : au moins 4×4, chaque case voisine de la suivante.
    expect(loop!.length).toBeGreaterThanOrEqual(12);
    loop!.forEach((p, i) => {
      const next = loop![(i + 1) % loop!.length]!;
      expect(Math.abs(p.x - next.x) + Math.abs(p.y - next.y)).toBe(1);
    });
  });

  it("never plans a frame whose ring crosses a wall or another player's cell", () => {
    const map = room(14, [[6, 3]]);
    const state: GameState = { id: "g", map, players: [player("bot", 6, 6)] };
    const board: PaintBoard = new Map([["6,9", { owner: "other", count: 3 }]]);
    const loop = planFrame(state, board, state.players[0]!, 7) ?? [];
    for (const p of loop) {
      expect(map.tiles[p.y]![p.x]).not.toBe(W);
      expect(board.get(`${p.x},${p.y}`)?.owner).not.toBe("other");
    }
  });
});

describe("choosePaintDirection", () => {
  // Le cadre de "other" autour de 3×3 cases n'attend plus que (4,2), à 2/3.
  function almostClosed(): PaintBoard {
    const board: PaintBoard = new Map();
    for (let i = 2; i <= 6; i++) {
      for (const [x, y] of [
        [i, 2],
        [i, 6],
        [2, i],
        [6, i],
      ] as const) {
        board.set(`${x},${y}`, { owner: "other", count: 3 });
      }
    }
    board.set("4,2", { by: "other", count: 2 });
    return board;
  }

  it("cuts the cell that would close an opponent's frame", () => {
    const state: GameState = {
      id: "g",
      map: room(10),
      players: [player("bot", 4, 1), player("other", 8, 8)],
    };
    expect(choosePaintDirection(state, almostClosed(), "bot", "expert", () => 0)).toBe("DOWN");
  });

  it("leaves the board as it found it while weighing a cut", () => {
    const state: GameState = {
      id: "g",
      map: room(10),
      players: [player("bot", 4, 1), player("other", 8, 8)],
    };
    const board = almostClosed();
    const before = JSON.stringify([...board]);
    choosePaintDirection(state, board, "bot", "impossible", () => 0);
    expect(JSON.stringify([...board])).toBe(before);
  });
});
