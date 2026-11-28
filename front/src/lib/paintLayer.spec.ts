import { describe, expect, it } from "vitest";
import { TILE_SIZE } from "./board.js";
import { buildPaintGeometry, hatchStripes, paintSquareColor, revealScale } from "./paintLayer.js";

describe("paintLayer", () => {
  it("draws more hatches on the second pass, none once the tile is owned", () => {
    expect(hatchStripes(2).length).toBeGreaterThan(hatchStripes(1).length);
    expect(hatchStripes(1).length).toBeGreaterThan(0);
    expect(hatchStripes(3)).toEqual([]);
  });

  it("keeps every hatch inside the tile", () => {
    const lo = (1 - TILE_SIZE) / 2;
    for (const band of hatchStripes(2)) {
      for (const [x, y] of band) {
        expect(x).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(y).toBeLessThanOrEqual(1 - lo + 1e-9);
      }
    }
  });

  it("tints a tile in progress lighter than an owned one", () => {
    expect(paintSquareColor("#ff4d6d", 1)).not.toBe(paintSquareColor("#ff4d6d", 3));
  });

  it("draws an owned tile as one flat square, a tile in progress with its hatches on top", () => {
    const owned = buildPaintGeometry([{ x: 0, y: 0, count: 3, color: "#ff4d6d" }]);
    expect(owned.getAttribute("position").count).toBe(6);
    const started = buildPaintGeometry([{ x: 0, y: 0, count: 1, color: "#ff4d6d" }]);
    expect(started.getAttribute("position").count).toBeGreaterThan(6);
  });

  it("grows a filled tile from nothing, overshoots a little, then settles", () => {
    expect(revealScale(0)).toBe(0);
    expect(Math.max(...[0.6, 0.7, 0.8].map(revealScale))).toBeGreaterThan(1);
    expect(revealScale(1)).toBe(1);
    const hidden = buildPaintGeometry([{ x: 0, y: 0, count: 3, color: "#ff4d6d", scale: 0 }]);
    expect(hidden.getAttribute("position").count).toBe(0);
  });
});
