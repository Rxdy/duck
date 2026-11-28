<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import DuckPortrait from "../atoms/DuckPortrait.vue";
import AppButton from "../atoms/AppButton.vue";
import { MODE_LABELS } from "../../lib/modes.js";
import { resolvePlayerColor } from "../../lib/colorblind.js";
import { useGameStore } from "../../store/gameStore.js";
import { useSettingsStore } from "../../store/settingsStore.js";

/**
 * L'écran de recherche : toute la page, les places de la partie, et chacun qui vient s'y asseoir.
 * Le serveur complète avec des bots au bout de quelques secondes (voir back/src/matchmaking.ts) ;
 * on les voit arriver un par un, comme des joueurs.
 */
defineEmits<{ cancel: [] }>();

const store = useGameStore();
const settings = useSettingsStore();

const capacity = computed(
  () => store.waiting?.capacity ?? (store.queue?.mode.endsWith("4") ? 4 : 2),
);
const seats = computed(() =>
  Array.from({ length: capacity.value }, (_, i) => {
    const player = store.players[i];
    return player
      ? {
          key: player.id,
          name: player.id === store.playerId ? "Toi" : player.name,
          me: player.id === store.playerId,
          color: resolvePlayerColor(player.color, settings.colorblindMode),
          outfit: player.outfit ?? [],
        }
      : { key: `libre-${i}`, name: null, me: false, color: "", outfit: [] };
  }),
);
const filled = computed(() => Math.min(store.players.length, capacity.value));
const full = computed(() => filled.value >= capacity.value);

// Le serveur n'envoie WAITING qu'aux arrivées : le décompte s'égrène ici.
const msLeft = ref(0);
let ticker: ReturnType<typeof setInterval> | undefined;
watch(
  () => store.waiting,
  (waiting) => {
    clearInterval(ticker);
    msLeft.value = waiting?.startsInMs ?? 0;
    if (waiting) ticker = setInterval(() => (msLeft.value = Math.max(0, msLeft.value - 250)), 250);
  },
  { immediate: true },
);
onUnmounted(() => clearInterval(ticker));

const status = computed(() => {
  if (store.error) return store.error;
  if (full.value) return "Partie complète, c'est parti !";
  if (!store.waiting) return "Connexion…";
  const seconds = Math.ceil(msLeft.value / 1000);
  return seconds > 0 ? `Départ dans ${seconds} s au plus` : "Des adversaires arrivent…";
});
</script>

<template>
  <div
    class="flex h-full flex-col items-center justify-center gap-6 overflow-y-auto px-4 py-6 text-center short:gap-3 short:py-3"
    style="
      padding-top: max(1.5rem, env(safe-area-inset-top));
      padding-bottom: max(1.5rem, env(safe-area-inset-bottom));
      padding-left: max(1rem, env(safe-area-inset-left));
      padding-right: max(1rem, env(safe-area-inset-right));
    "
    role="status"
    aria-live="polite"
  >
    <div class="flex flex-col gap-1">
      <p class="text-xs font-semibold uppercase tracking-widest text-ink/50">Recherche</p>
      <h1 class="text-2xl font-bold short:text-xl">
        {{ store.queue ? MODE_LABELS[store.queue.mode] : "Partie" }}
      </h1>
      <p class="text-sm tabular-nums" :class="store.error ? 'text-amber-300' : 'text-ink/60'">
        {{ status }}
      </p>
    </div>

    <ul
      class="grid w-full max-w-md gap-3 short:max-w-2xl"
      :class="capacity === 4 ? 'grid-cols-2 short:grid-cols-4' : 'grid-cols-2'"
    >
      <li
        v-for="seat in seats"
        :key="seat.key"
        :data-seat="seat.name ? 'pris' : 'libre'"
        class="flex aspect-[4/5] flex-col items-center justify-end gap-2 rounded-2xl p-3 short:aspect-auto short:h-36"
        :class="
          seat.name
            ? 'panel seat-in'
            : 'border-2 border-dashed border-ink/15 bg-transparent text-ink/30'
        "
        :style="seat.me ? { borderColor: seat.color } : undefined"
      >
        <template v-if="seat.name">
          <!-- Le cadre des portraits est décalé de 8 % vers la droite (place des ailes et objets
               tenus, voir lib/portraitFrame.ts#PORTRAIT_CENTER) : on le compense pour centrer le
               canard dans sa place. -->
          <div class="flex min-h-0 w-full flex-1 items-center justify-center">
            <DuckPortrait
              :outfit="seat.outfit"
              :color="seat.color"
              data-portrait
              class="aspect-square h-full max-h-full max-w-full translate-x-[8%] short:max-h-20"
            />
          </div>
          <span class="flex max-w-full items-center gap-1.5 text-sm font-semibold">
            <span
              class="h-2.5 w-2.5 shrink-0 rounded-full"
              :style="{ backgroundColor: seat.color }"
            />
            <span class="truncate">{{ seat.name }}</span>
          </span>
        </template>
        <template v-else>
          <i
            class="ri-user-search-line seat-wait flex flex-1 items-center text-4xl"
            aria-hidden="true"
          />
          <span class="text-xs font-semibold">Place libre</span>
        </template>
      </li>
    </ul>

    <p class="text-xs tabular-nums text-ink/50">{{ filled }}/{{ capacity }} joueurs</p>

    <AppButton class="w-full max-w-xs" @click="$emit('cancel')">
      {{ store.error ? "Retour" : "Annuler" }}
    </AppButton>
  </div>
</template>

<style scoped>
.seat-in {
  animation: seat-in 260ms ease-out;
}
.seat-wait {
  animation: seat-wait 1.6s ease-in-out infinite;
}
@keyframes seat-in {
  from {
    opacity: 0;
    transform: scale(0.9);
  }
}
@keyframes seat-wait {
  50% {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .seat-in,
  .seat-wait {
    animation: none;
  }
}
</style>
