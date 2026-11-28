import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter, RouterLink } from "vue-router";
import AppHeader from "./AppHeader.vue";

const empty = { template: "<div/>" };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    "/",
    "/profil",
    "/compte",
    "/canard",
    "/amis",
    "/options",
    "/credits",
    "/inscription",
    "/connexion",
  ].map((path) => ({ path, component: empty })),
});

function mountHeader(props: { username?: string; friendRequests?: number } = {}) {
  return mount(AppHeader, { props, global: { plugins: [router] } });
}

const destinations = (wrapper: ReturnType<typeof mountHeader>) =>
  wrapper.findAllComponents(RouterLink).map((link) => link.props("to"));

describe("AppHeader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sur téléphone, n'a que la marque et le profil, qui mène à sa page", async () => {
    const wrapper = mountHeader({ username: "deeps" });

    expect(destinations(wrapper)).toEqual(["/", "/profil"]);
    await wrapper.get("[data-profile]").trigger("click");
    expect(wrapper.find("nav").exists()).toBe(false);
  });

  it("mène à la page du profil sur ordinateur aussi, sans menu déroulant", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const wrapper = mountHeader({ username: "deeps" });
    expect(destinations(wrapper)).toEqual(["/", "/profil"]);
    expect(wrapper.find("nav").exists()).toBe(false);
  });

  it("montre le canard en entier sur le bouton, avec le pseudo", () => {
    const wrapper = mountHeader({ username: "deeps" });
    expect(wrapper.get("[data-profile] img").attributes("src")).toBe("/ducks/rouge.png");
    expect(wrapper.text()).toContain("deeps");
  });

  it("signale les demandes d'ami reçues", () => {
    expect(mountHeader({ username: "deeps", friendRequests: 2 }).get("[data-badge]").text()).toBe(
      "2",
    );
    expect(mountHeader({ username: "deeps" }).find("[data-badge]").exists()).toBe(false);
  });
});
