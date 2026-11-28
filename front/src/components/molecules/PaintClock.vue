<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";

/**
 * Chrono et surface encore grise du Coloriage. Le gris dit ce qui reste à prendre : à 0 %, la
 * partie s'arrête avant la fin du temps.
 */
const props = defineProps<{ endsAt: number | null; grayPercent: number }>();

const now = ref(Date.now());
const timer = setInterval(() => (now.value = Date.now()), 250);
onUnmounted(() => clearInterval(timer));

const remaining = computed(() =>
  props.endsAt === null ? null : Math.max(0, Math.ceil((props.endsAt - now.value) / 1000)),
);
const label = computed(() => {
  if (remaining.value === null) return "–:––";
  const minutes = Math.floor(remaining.value / 60);
  return `${minutes}:${String(remaining.value % 60).padStart(2, "0")}`;
});
</script>

<template>
  <div
    class="panel flex items-center justify-between gap-4 rounded-xl px-3 py-2 short:py-1"
    data-paint-clock
  >
    <span
      class="text-base font-bold tabular-nums"
      :class="remaining !== null && remaining <= 30 ? 'text-amber-300' : 'text-ink'"
      >{{ label }}</span
    >
    <span class="flex items-center gap-1.5 text-xs font-semibold text-ink/60">
      <span class="h-2.5 w-2.5 rounded-sm bg-slate-500" />
      Gris
      <span class="text-base font-bold tabular-nums text-ink/80">{{ grayPercent }} %</span>
    </span>
  </div>
</template>
