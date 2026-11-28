import { beforeEach, describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import MatchSearch from "./MatchSearch.vue";
import { useGameStore } from "../../store/gameStore.js";
import type { PlayerState } from "../../types.js";

function player(id: string, name: string): PlayerState {
  return {
    id,
    name,
    color: "#FF4D6D",
    outfit: [],
    x: 0,
    y: 0,
    spawnX: 0,
    spawnY: 0,
    score: 0,
    immuneForMs: 0,
  };
}

describe("MatchSearch", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows one seat per place, taken ones with the player's name", () => {
    const store = useGameStore();
    store.setQueue({ mode: "coloriage4" });
    store.setPlayerId("me");
    store.setWaiting({ capacity: 4, startsInMs: 3000 });
    store.setPlayers([player("me", "Rudy"), player("b", "PlumeVif")]);

    const wrapper = mount(MatchSearch);
    expect(wrapper.findAll("[data-seat=pris]")).toHaveLength(2);
    expect(wrapper.findAll("[data-seat=libre]")).toHaveLength(2);
    expect(wrapper.text()).toContain("Toi");
    expect(wrapper.text()).toContain("PlumeVif");
    expect(wrapper.text()).toContain("2/4 joueurs");
  });

  it("says when the room is full, and lets the player cancel", async () => {
    const store = useGameStore();
    store.setQueue({ mode: "coloriage" });
    store.setWaiting({ capacity: 2, startsInMs: 0 });
    store.setPlayers([player("a", "A"), player("b", "B")]);

    const wrapper = mount(MatchSearch);
    expect(wrapper.text()).toContain("Partie complète");
    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("cancel")).toHaveLength(1);
  });
});
