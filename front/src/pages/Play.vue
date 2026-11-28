<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { fetchOfficialMaps, type OfficialMap } from "../lib/mapsApi.js";
import ModeCard from "../components/molecules/ModeCard.vue";
import ModalDialog from "../components/molecules/ModalDialog.vue";
import RuleList from "../components/molecules/RuleList.vue";
import { DUCK_IMAGES } from "../lib/ducks.js";
import { isModeAllowed, signUpFor } from "../lib/access.js";
import { isModeEnabled } from "../lib/modes.js";
import { PAINT_RULES } from "../lib/rules.js";
import { useAuthStore } from "../store/authStore.js";
import type { GameMode } from "../types.js";
import MapPreviewList from "../components/molecules/MapPreviewList.vue";

/**
 * Les deux modes de la V1 (voir docs/02-gameplay.md#modes-de-jeu). Ils
 * partagent exactement les mêmes règles — seul le nombre de joueurs, donc de
 * bases à éviter et à atteindre, change.
 *
 * Pas de FFA à 3 : les plateaux ont quatre côtés, un format à trois laisserait
 * un joueur mieux placé que les autres.
 *
 * Le 2v2 et la partie privée ne sont volontairement PAS listés : annoncer
 * "Bientôt" sur la moitié de l'écran donne l'impression d'un jeu vide, et
 * ils reviendront quand ils existeront.
 */
const auth = useAuthStore();
const locked = (mode: string) => !isModeAllowed(mode as GameMode, auth.isLoggedIn);

// Duel et FFA sont mis de côté (voir lib/modes.ts) : gardés ici, mais plus affichés.
const allModes = [
  {
    key: "coloriage",
    label: "Coloriage",
    desc: "1v1 : colorie plus de terrain que l'autre.",
    players: 2,
    ducks: [DUCK_IMAGES.rouge, DUCK_IMAGES.cyan],
    focus: "Une carte à se partager",
    paint: true,
  },
  {
    key: "coloriage4",
    label: "Coloriage à 4",
    desc: "1v1v1v1 : chacun pour soi, la plus grande part gagne.",
    players: 4,
    ducks: [DUCK_IMAGES.rouge, DUCK_IMAGES.cyan, DUCK_IMAGES.jaune, DUCK_IMAGES.vert],
    focus: "Une carte plus grande",
    paint: true,
  },
  {
    key: "duel",
    label: "Duel",
    desc: "1v1 : toi contre un seul adversaire.",
    players: 2,
    ducks: [DUCK_IMAGES.rouge, DUCK_IMAGES.cyan],
    focus: "Une base à attaquer",
  },
  {
    key: "ffa4",
    label: "FFA 4 joueurs",
    desc: "1v1v1v1 : la mêlée générale.",
    players: 4,
    ducks: [DUCK_IMAGES.rouge, DUCK_IMAGES.cyan, DUCK_IMAGES.jaune, DUCK_IMAGES.vert],
    focus: "Trois bases à attaquer",
  },
];
const modes = allModes.filter((mode) => isModeEnabled(mode.key as GameMode));

const officialMaps = ref<OfficialMap[]>([]);
onMounted(async () => {
  officialMaps.value = await fetchOfficialMaps();
});

const mapsByMode = computed(() => {
  const grouped = new Map<number, OfficialMap[]>();
  for (const map of officialMaps.value) {
    grouped.set(map.players, [...(grouped.get(map.players) ?? []), map]);
  }
  return grouped;
});

function details(mode: (typeof modes)[number]) {
  const count = mapsByMode.value.get(mode.players)?.length ?? 0;
  return [
    { icon: "ri-group-fill", text: `${mode.players} joueurs` },
    { icon: "ri-flag-fill", text: mode.focus },
    { icon: "ri-trophy-fill", text: "paint" in mode ? "5 minutes" : "15 points" },
    ...("paint" in mode ? [{ icon: "ri-map-2-fill", text: "Carte nouvelle à chaque partie" }] : []),
    ...(count > 0 && !("paint" in mode)
      ? [{ icon: "ri-map-2-fill", text: `${count} carte${count > 1 ? "s" : ""}` }]
      : []),
  ];
}

/**
 * Une seule fenêtre à la fois, et une seule carte affichée dedans : chaque aperçu
 * ouvre un contexte WebGL (voir MapPreviewList.vue).
 */
const dialog = ref<{ kind: "maps" | "rules"; mode: (typeof modes)[number] } | null>(null);
</script>

<template>
  <div
    class="mx-auto flex h-full max-w-md flex-col gap-3 overflow-y-auto px-3 py-3 tiny:gap-2 tiny:py-2 short:max-w-4xl short:gap-2 short:py-2 lg:max-w-3xl lg:justify-center"
  >
    <div class="flex items-center justify-between gap-3">
      <h1 class="text-2xl font-bold">Jouer</h1>
      <div class="flex gap-2">
        <RouterLink
          to="/salon"
          class="panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
          :class="auth.isLoggedIn ? '' : 'opacity-50 grayscale'"
        >
          <i class="accent-icon ri-group-fill" aria-hidden="true" />
          Partie perso
        </RouterLink>
        <RouterLink
          to="/entrainement"
          class="panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
        >
          <i class="accent-icon ri-graduation-cap-fill" aria-hidden="true" />
          Entraînement
        </RouterLink>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-3 tiny:gap-2 short:grid-cols-2 short:gap-2 lg:grid-cols-2">
      <ModeCard
        v-for="mode in modes"
        :key="mode.key"
        :label="mode.label"
        :description="mode.desc"
        :ready="true"
        :to="locked(mode.key) ? signUpFor(mode.key) : `/jeu?mode=${mode.key}`"
        :locked="locked(mode.key)"
        :ducks="mode.ducks"
        :details="details(mode)"
        :has-maps="!('paint' in mode)"
        class="lg:min-h-64"
        @maps="dialog = { kind: 'maps', mode }"
        @rules="dialog = { kind: 'rules', mode }"
      />
    </div>

    <ModalDialog
      v-if="dialog"
      :title="`${dialog.mode.label} · ${dialog.kind === 'maps' ? 'cartes' : 'règles'}`"
      @close="dialog = null"
    >
      <MapPreviewList
        v-if="dialog.kind === 'maps'"
        :maps="mapsByMode.get(dialog.mode.players) ?? []"
      />
      <RuleList v-else :rules="'paint' in dialog.mode ? PAINT_RULES : undefined" />
    </ModalDialog>
  </div>
</template>
