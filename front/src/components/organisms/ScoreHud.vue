<script setup lang="ts">
import { computed } from "vue";
/** Une ligne de score : un joueur, ou une équipe (`label` : ses membres). */
export interface HudEntry {
  id: string;
  name: string;
  label?: string;
  color: string;
  score: number;
}

// `meId` : son propre score s'intitule « Toi », repérable d'un coup d'œil.
// `percentOf` : au Coloriage, le score est un nombre de cases ; on l'affiche en part de la carte.
const props = defineProps<{ players: HudEntry[]; meId?: string; percentOf?: number }>();

/**
 * Jusqu'à 4 joueurs, tout le monde, dans l'ordre d'arrivée (un tableau qui se réordonne à chaque
 * point empêche de suivre son score du coin de l'œil). Au-delà (Coloriage à 8), les 3 meilleurs et
 * soi-même, avec le rang : quatre places, comme d'habitude.
 */
const MAX_SHOWN = 4;
const entries = computed((): { player: HudEntry; rank?: number }[] => {
  if (props.players.length <= MAX_SHOWN) return props.players.map((player) => ({ player }));
  const ranked = [...props.players].sort((a, b) => b.score - a.score);
  const rankOf = (p: HudEntry) => ranked.findIndex((r) => r.score === p.score) + 1;
  const top = ranked.slice(0, MAX_SHOWN - 1);
  const me = ranked.find((p) => p.id === props.meId);
  const rest = me && !top.includes(me) ? me : ranked[MAX_SHOWN - 1]!;
  return [...top, rest].map((player) => ({ player, rank: rankOf(player) }));
});

function shown(score: number): string {
  return props.percentOf ? `${Math.round((score * 100) / props.percentOf)} %` : String(score);
}

// Ordre d'arrivée -> coin d'écran : 4 joueurs max (Duel/FFA), un par coin.
const CORNERS = [
  {
    name: "top-left",
    classes: "corners:left-3 corners:top-3",
  },
  {
    name: "top-right",
    classes: "corners:right-3 corners:top-3",
  },
  {
    name: "bottom-left",
    classes: "corners:bottom-3 corners:left-3",
  },
  {
    name: "bottom-right",
    classes: "corners:bottom-3 corners:right-3",
  },
] as const;
</script>

<template>
  <!-- Sur téléphone, les scores sont en haut, sur deux colonnes : en bas, les
       doigts qui jouent les cachaient. Sur grand écran, un par coin. -->
  <div
    class="pointer-events-none absolute inset-x-3 top-[calc(0.75rem+var(--hud-top,0px))] z-10 grid grid-cols-2 gap-2 short:top-[calc(0.25rem+var(--hud-top,0px))] short:grid-cols-4 corners:contents"
    :style="{
      left: 'calc(0.75rem + var(--hud-left, 0px))',
      right: 'calc(0.75rem + var(--hud-right, 0px))',
    }"
  >
    <div
      v-for="({ player, rank }, index) in entries"
      :key="player.id"
      :data-corner="CORNERS[index]!.name"
      class="panel flex min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-2 short:py-1 corners:absolute corners:z-10 corners:min-w-40"
      :class="CORNERS[index]!.classes"
    >
      <span
        class="flex min-w-0 items-center gap-1.5 text-xs font-semibold"
        :style="{ color: player.color }"
      >
        <span
          class="h-2.5 w-2.5 shrink-0 rounded-full"
          :style="{ backgroundColor: player.color }"
        />
        <span v-if="rank" data-rank class="shrink-0 tabular-nums text-ink/60">{{ rank }}.</span>
        <span class="truncate">{{
          player.label ?? (player.id === meId ? "Toi" : player.name)
        }}</span>
      </span>
      <span class="shrink-0 whitespace-nowrap text-base font-bold tabular-nums text-ink">{{
        shown(player.score)
      }}</span>
    </div>
    <!-- Ce qui accompagne les scores (le chrono du Coloriage) : sous eux sur téléphone. -->
    <slot />
  </div>
</template>
