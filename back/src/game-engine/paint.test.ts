import { describe, expect, it } from "vitest";
import { Tile, type GameMap } from "./tile.js";
import type { Player } from "./player.js";
import type { GameState } from "./game.js";
import {
  applyFill,
  applyPaintMove,
  enterCell,
  fillEnclosures,
  isFullyPainted,
  paintableCount,
  type PaintBoard,
} from "./paint.js";

const E = Tile.Empty;
const W = Tile.Wall;
const S = Tile.Spawn;

function mapOf(rows: Tile[][]): GameMap {
  return { width: rows[0]!.length, height: rows.length, tiles: rows };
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

describe("enterCell", () => {
  const map = mapOf([[E, E, S]]);

  it("colors a cell after three entries, then keeps it", () => {
    const board: PaintBoard = new Map();
    enterCell(map, board, "a", 0, 0);
    expect(board.get("0,0")).toEqual({ by: "a", count: 1 });
    enterCell(map, board, "a", 0, 0);
    expect(board.get("0,0")).toEqual({ by: "a", count: 2 });
    enterCell(map, board, "a", 0, 0);
    expect(board.get("0,0")).toEqual({ owner: "a", count: 3 });
    // Acquise : personne ne l'efface, pas même en y passant.
    expect(enterCell(map, board, "b", 0, 0)).toEqual([]);
    expect(board.get("0,0")?.owner).toBe("a");
  });

  it("lets an opponent reset a cell in progress to 1/3 of his own color", () => {
    const board: PaintBoard = new Map([["0,0", { by: "a", count: 2 }]]);
    enterCell(map, board, "b", 0, 0);
    expect(board.get("0,0")).toEqual({ by: "b", count: 1 });
  });

  it("colors a spawn like any other cell", () => {
    const board: PaintBoard = new Map();
    expect(enterCell(map, board, "a", 2, 0)).toEqual([{ x: 2, y: 0, cell: { by: "a", count: 1 } }]);
    expect(paintableCount(map)).toBe(3);
  });
});

describe("fillEnclosures", () => {
  // Un anneau de "a" autour de la case centrale, dans un coin fermé par les murs.
  const map = mapOf([
    [W, W, W, W, W, W],
    [W, E, E, E, E, W],
    [W, E, E, E, E, W],
    [W, E, E, E, S, W],
    [W, W, W, W, W, W],
  ]);
  const ring = ["1,1", "2,1", "3,1", "1,2", "3,2", "1,3", "2,3", "3,3"];

  it("colors the cells a player has closed off", () => {
    const board: PaintBoard = new Map(ring.map((k) => [k, { owner: "a", count: 3 }]));
    board.set("2,2", { by: "b", count: 2 });
    const changes = fillEnclosures(map, board, "a");
    expect(changes.map((c) => `${c.x},${c.y}`)).toEqual(["2,2"]);
    expect(board.get("2,2")?.owner).toBe("a");
  });

  it("does not let walls close a zone: a line from wall to wall gives nothing", () => {
    // La colonne x = 3 coupe la carte en deux, mais chaque moitié touche le bord.
    const board: PaintBoard = new Map(
      ["3,1", "3,2", "3,3"].map((k) => [k, { owner: "a", count: 3 }]),
    );
    expect(fillEnclosures(map, board, "a")).toEqual([]);
  });

  it("closes a frame around a block of walls, the walls staying walls", () => {
    const walled = mapOf([
      [W, W, W, W, W, W, W],
      [W, E, E, E, E, E, W],
      [W, E, W, E, E, E, W],
      [W, E, E, E, E, S, W],
      [W, W, W, W, W, W, W],
    ]);
    const frame = ["1,1", "2,1", "3,1", "4,1", "1,2", "4,2", "1,3", "2,3", "3,3", "4,3"];
    const board: PaintBoard = new Map(frame.map((k) => [k, { owner: "a", count: 3 }]));
    expect(fillEnclosures(walled, board, "a").map((c) => `${c.x},${c.y}`)).toEqual(["3,2"]);
  });

  it("never closes a zone holding a spawn", () => {
    // La poche de droite (4,2 et le départ en 4,3) est bordée par "a" et des murs, mais contient
    // un départ ; elle touche d'ailleurs le bord.
    const board: PaintBoard = new Map(
      ["3,1", "4,1", "3,2", "3,3"].map((k) => [k, { owner: "a", count: 3 }]),
    );
    expect(fillEnclosures(map, board, "a")).toEqual([]);
  });

  it("keeps another player's colored cells inside the zone", () => {
    const board: PaintBoard = new Map(ring.map((k) => [k, { owner: "a", count: 3 }]));
    board.set("2,2", { owner: "b", count: 3 });
    expect(fillEnclosures(map, board, "a")).toEqual([]);
    expect(board.get("2,2")?.owner).toBe("b");
  });
});

describe("applyPaintMove", () => {
  const map = mapOf([[S, E, E, S]]);

  it("paints the entered cell and counts owned cells as score", () => {
    const state: GameState = { id: "g", map, players: [player("a", 0, 0), player("b", 3, 0)] };
    const board: PaintBoard = new Map([["1,0", { by: "a", count: 2 }]]);
    const next = applyPaintMove(state, board, "a", "RIGHT");
    expect(next.state.players[0]).toMatchObject({ x: 1, y: 0, score: 1, facing: "RIGHT" });
  });

  it("does not walk through another duck", () => {
    const state: GameState = { id: "g", map, players: [player("a", 1, 0), player("b", 2, 0)] };
    const board: PaintBoard = new Map();
    const next = applyPaintMove(state, board, "a", "RIGHT");
    expect(next.state.players[0]).toMatchObject({ x: 1, facing: "RIGHT" });
    expect(board.size).toBe(0);
  });

  it("announces a closed zone without filling it: the room fills it a moment later", () => {
    const square = mapOf([
      [W, W, W, W, W],
      [W, E, E, E, W],
      [W, E, E, E, W],
      [W, E, E, E, W],
      [W, S, W, W, W],
    ]);
    const frame = ["1,1", "2,1", "3,1", "1,2", "3,2", "2,3", "3,3"];
    const board: PaintBoard = new Map(frame.map((k) => [k, { owner: "a", count: 3 }]));
    board.set("1,3", { by: "a", count: 2 });
    const state: GameState = { id: "g", map: square, players: [player("a", 1, 4)] };

    const step = applyPaintMove(state, board, "a", "UP");
    expect(step.closes).toBe(true);
    expect(board.get("2,2")).toBeUndefined();

    const filled = applyFill(step.state, board, "a");
    expect(filled.changes.map((c) => `${c.x},${c.y}`)).toEqual(["2,2"]);
    expect(filled.state.players[0]!.score).toBe(9);
  });

  it("knows when nothing is left to color", () => {
    const board: PaintBoard = new Map([
      ["1,0", { owner: "a", count: 3 }],
      ["2,0", { owner: "b", count: 3 }],
    ]);
    // Les départs se colorient aussi : tant qu'ils sont gris, il reste à prendre.
    expect(isFullyPainted(map, board)).toBe(false);
    board.set("0,0", { owner: "a", count: 3 });
    board.set("3,0", { owner: "b", count: 3 });
    expect(isFullyPainted(map, board)).toBe(true);
  });
});
