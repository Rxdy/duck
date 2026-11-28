import { describe, expect, it } from "vitest";
import { installStatus } from "./install.js";

describe("installStatus", () => {
  it("says the app is installed before anything else", () => {
    expect(installStatus({ installed: true, hasPrompt: true, ios: false })).toBe("installed");
  });

  it("offers the browser's install window when there is one", () => {
    expect(installStatus({ installed: false, hasPrompt: true, ios: false })).toBe("prompt");
  });

  it("explains the steps on iPhone and iPad, and elsewhere through the browser menu", () => {
    expect(installStatus({ installed: false, hasPrompt: false, ios: true })).toBe("ios");
    expect(installStatus({ installed: false, hasPrompt: false, ios: false })).toBe("manual");
  });
});
