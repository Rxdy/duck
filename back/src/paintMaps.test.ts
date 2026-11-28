import { describe, expect, it } from "vitest";
import { Tile } from "./game-engine/index.js";
import { generatePaintMap } from "./paintMaps.js";

describe("generatePaintMap", () => {
  it("gives every seat its own spawn, from 2 to 8 seats", () => {
    for (let seats = 2; seats <= 8; seats++) {
      const { map, spawns } = generatePaintMap(seats, 7);
      expect(spawns).toHaveLength(seats);
      expect(new Set(spawns.map((s) => `${s.x},${s.y}`)).size).toBe(seats);
      for (const s of spawns) expect(map.tiles[s.y]![s.x]).toBe(Tile.Spawn);
    }
  });

  it("keeps the walls the same seen from every side, whatever the teams", () => {
    const { map } = generatePaintMap(6, 3, [0, 0, 0, 1, 1, 1]);
    const side = map.width;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const wall = map.tiles[y]![x] === Tile.Wall;
        expect(map.tiles[x]![side - 1 - y] === Tile.Wall, `${x},${y}`).toBe(wall);
      }
    }
  });

  it("puts teammates next to each other around the board", () => {
    // 2v2v2v2 : les deux membres de chaque équipe sont à un demi-côté l'un de l'autre.
    const teams = [0, 1, 2, 3, 0, 1, 2, 3];
    const { map, spawns } = generatePaintMap(8, 5, teams);
    const half = Math.floor(map.width / 2);
    for (let team = 0; team < 4; team++) {
      const [a, b] = spawns.filter((_, seat) => teams[seat] === team);
      expect(Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(half);
      expect(a!.color).toBe(team);
    }
  });
});
