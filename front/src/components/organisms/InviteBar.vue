<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { declineInvite, fetchInvites, type LobbyInvite } from "../../lib/lobbyApi.js";
import { useAuthStore } from "../../store/authStore.js";
import { useLobbyStore } from "../../store/lobbyStore.js";
import { useGameStore } from "../../store/gameStore.js";
import { MODE_LABELS } from "../../lib/modes.js";
import { teamFormat } from "../../lib/teams.js";

/**
 * Sur toutes les pages : une invitation reçue, ou le chemin du retour vers le
 * salon qu'on a quitté des yeux. Rien pendant qu'on joue.
 */
const POLL_MS = 4000;
const PLAYING = ["game", "test-game", "training", "training-free"];

const auth = useAuthStore();
const lobbies = useLobbyStore();
const route = useRoute();
const router = useRouter();
const invites = ref<LobbyInvite[]>([]);

// Caché pendant une partie, pas pendant la recherche (même page, voir MatchSearch) : on peut
// préférer rejoindre un ami plutôt que des inconnus.
const game = useGameStore();
const hidden = computed(
  () =>
    PLAYING.includes(String(route.name)) && !(route.name === "game" && game.playableAt === null),
);

async function poll() {
  const token = auth.session?.token;
  if (!token) invites.value = [];
  else if (!hidden.value && !document.hidden) invites.value = await fetchInvites(token);
}

const invite = computed(() => invites.value.find((i) => i.code !== lobbies.lobby?.code));
/** À quoi on est invité : « Coloriage à 8 · 2v2v2v2 ». */
const inviteFormat = computed(() => {
  const i = invite.value;
  if (!i) return "";
  const label = MODE_LABELS[i.mode] ?? i.mode;
  return i.teamSizes
    ? `${label} · ${i.teamSizes.length > 0 ? teamFormat(i.teamSizes) : ""}`
    : label;
});
// Une invitation qui arrive se signale : le bandeau ressort un instant.
const fresh = ref(false);
watch(
  () => invite.value?.code,
  (code, before) => {
    if (!code || code === before) return;
    fresh.value = true;
    setTimeout(() => (fresh.value = false), 1200);
  },
);
const backTo = computed(() =>
  lobbies.lobby && route.name !== "lobby" ? lobbies.lobby.code : undefined,
);

function accept(code: string) {
  invites.value = [];
  void router.push(`/salon/${code}`);
}

async function refuse(code: string) {
  invites.value = invites.value.filter((i) => i.code !== code);
  await declineInvite(auth.session!.token, code);
}

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  void poll();
  timer = setInterval(poll, POLL_MS);
});
onUnmounted(() => clearInterval(timer));
watch(() => auth.session?.token, poll);
</script>

<template>
  <div
    v-if="!hidden && (invite || backTo)"
    role="status"
    class="panel mx-2 mt-2 flex shrink-0 items-center gap-2 rounded-xl !border-cyan-500/60 px-3 py-2"
    :class="fresh ? 'invite-fresh' : ''"
  >
    <template v-if="invite">
      <p class="min-w-0 flex-1 text-sm leading-tight">
        <span class="block truncate"
          ><strong>{{ invite.from }}</strong> t'invite</span
        >
        <span class="block truncate text-xs text-ink/60">{{ inviteFormat }}</span>
      </p>
      <button
        type="button"
        class="shrink-0 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950"
        @click="accept(invite.code)"
      >
        Rejoindre
      </button>
      <button
        type="button"
        class="shrink-0 rounded-lg bg-ink/10 px-3 py-1.5 text-xs font-semibold"
        @click="refuse(invite.code)"
      >
        Refuser
      </button>
    </template>
    <template v-else>
      <p class="min-w-0 flex-1 truncate text-sm">Tu es dans le salon {{ backTo }}</p>
      <RouterLink
        :to="`/salon/${backTo}`"
        class="shrink-0 rounded-lg bg-ink/10 px-3 py-1.5 text-xs font-semibold"
      >
        Y retourner
      </RouterLink>
    </template>
  </div>
</template>

<style scoped>
.invite-fresh {
  animation: invite-fresh 1.2s ease-out;
}
@keyframes invite-fresh {
  0%,
  40% {
    box-shadow: 0 0 0 3px rgb(34 211 238 / 0.55);
  }
}
@media (prefers-reduced-motion: reduce) {
  .invite-fresh {
    animation: none;
  }
}
</style>
