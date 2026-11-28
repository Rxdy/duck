import { describe, expect, it } from "vitest";
import { teamFormat } from "./teams.js";

describe("teams", () => {
  it("names each format the way players say it", () => {
    expect(teamFormat([1, 1, 1])).toBe("Chacun pour soi");
    expect(teamFormat([2, 2])).toBe("2v2");
    expect(teamFormat([2, 2, 2, 2])).toBe("2v2v2v2");
    expect(teamFormat([1, 4])).toBe("1v4");
    expect(teamFormat([1, 2, 1])).toBe("1v2v1");
  });
});
