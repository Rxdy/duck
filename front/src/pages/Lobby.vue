<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppButton from "../components/atoms/AppButton.vue";
import { parseLobbyCode } from "../lib/lobbyApi.js";
import { enterLobby, leaveMatch, sendLobby } from "../lib/matchSession.js";
import { useAuthStore } from "../store/authStore.js";
import { useFriendsStore } from "../store/friendsStore.js";
import { useLobbyStore } from "../store/lobbyStore.js";
import type { BotLevel, LobbyAction, LobbySeatState } from "../types.js";
import { TEAM_NAMES, teamFormat } from "../lib/teams.js";
import { PLAYER_COLORS } from "../theme.js";

const BOT_LEVELS: { value: BotLevel; label: string }[] = [
  { value: "debutant", label: "Débutant" },
  { value: "apprenti", label: "Apprenti" },
  { value: "intermediaire", label: "Intermédiaire" },
  { value: "confirme", label: "Confirmé" },
  { value: "avance", label: "Avancé" },
  { value: "expert", label: "Expert" },
  { value: "impossible", label: "Impossible" },
];

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const friends = useFriendsStore();
const store = useLobbyStore();

const lobby = computed(() => store.lobby);
const typed = ref("");
const copied = ref(false);

const routeCode = computed(() => parseLobbyCode(String(route.params.code ?? "")));

/** Arriver par un lien ou une invitation fait entrer dans ce salon. */
function followRoute() {
  const code = routeCode.value;
  if (code && lobby.value?.code !== code) enterLobby({ code });
}
watch(routeCode, followRoute);
// L'adresse suit le salon créé : c'est elle qu'on partage.
watch(
  () => lobby.value?.code,
  (code) => {
    if (route.name !== "lobby") return;
    if (code && routeCode.value !== code) void router.replace(`/salon/${code}`);
    if (!code && routeCode.value) void router.replace("/salon");
  },
);

onMounted(() => {
  followRoute();
  if (lobby.value && !routeCode.value) void router.replace(`/salon/${lobby.value.code}`);
  void friends.refresh(auth.session?.token);
});

function joinTyped() {
  const code = parseLobbyCode(typed.value);
  if (code) void router.push(`/salon/${code}`);
  else store.notice = "Ce n'est pas un code de salon.";
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/salon/${lobby.value!.code}`);
    copied.value = true;
  } catch {
    // Presse-papiers refusé : le code reste lisible à l'écran.
  }
}

function leave() {
  leaveMatch();
  void router.replace("/salon");
}

/** Réglage du salon, réservé à l'hôte (le serveur refuse le reste). */
const arrange = (kind: LobbyAction["kind"], index?: number, team?: number) =>
  sendLobby({ type: "LOBBY_ARRANGE", kind, index, team });

const TEAMS = TEAM_NAMES.map((name, team) => ({ team, name, color: PLAYER_COLORS[team]! }));
// Dans l'ordre des sections, sans les équipes vides : « 1v4 » quand Alpha est seule contre Beta.
const format = computed(() => {
  const state = lobby.value;
  if (!state) return "";
  const sizes = state.teams
    .map((team) => state.seats.filter((seat) => seat.team === team).length)
    .filter((size) => size > 0);
  return teamFormat(sizes);
});
const filled = computed(() => !!lobby.value?.seats.every((s) => s.player || s.bot));
const startLabel = computed(() =>
  !filled.value
    ? "Remplis toutes les places"
    : lobby.value?.ready
      ? "Lancer la partie"
      : "Il faut au moins deux équipes",
);
/** Les sections : chaque équipe et ses places (avec leur indice dans le salon). */
const sections = computed(() =>
  (lobby.value?.teams ?? []).map((team) => ({
    team,
    name: TEAM_NAMES[team]!,
    color: PLAYER_COLORS[team]!,
    seats: lobby.value!.seats.flatMap((seat, index) =>
      seat.team === team ? [{ seat, index }] : [],
    ),
  })),
);
const seatLabel = (seat: LobbySeatState) =>
  seat.player ? seat.player.username : seat.bot ? `Bot ${seat.botLabel}` : "Place libre";

/**
 * Glisser une place d'une équipe à l'autre, à la souris comme au doigt : la poignée suit le
 * pointeur, la section survolée s'éclaire, et lâcher dans une autre équipe y déplace la place.
 */
const drag = ref<{ index: number; label: string; x: number; y: number; over?: number } | null>(
  null,
);
function sectionUnder(x: number, y: number): number | undefined {
  const section = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-team-section]");
  return section ? Number(section.dataset.teamSection) : undefined;
}
function startDrag(event: PointerEvent, index: number) {
  if (!store.isHost) return;
  event.preventDefault();
  const seat = lobby.value!.seats[index]!;
  drag.value = { index, label: seatLabel(seat), x: event.clientX, y: event.clientY };
  const move = (e: PointerEvent) => {
    if (!drag.value) return;
    drag.value = {
      ...drag.value,
      x: e.clientX,
      y: e.clientY,
      over: sectionUnder(e.clientX, e.clientY),
    };
  };
  const drop = (e: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", drop);
    window.removeEventListener("pointercancel", drop);
    const target = e.type === "pointerup" ? sectionUnder(e.clientX, e.clientY) : undefined;
    if (target !== undefined && target !== lobby.value?.seats[index]?.team) {
      arrange("team", index, target);
    }
    drag.value = null;
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", drop);
}

const invitable = computed(() =>
  friends.friends.filter((f) => !lobby.value?.players.some((p) => p.tag === f.tag)),
);
</script>

<template>
  <div class="mx-auto flex h-full max-w-md flex-col gap-2 px-3 py-3 short:max-w-3xl short:py-2">
    <p v-if="store.notice" role="status" class="text-sm font-semibold text-amber-400">
      {{ store.notice }}
    </p>

    <!-- Pas encore de salon : en créer un, ou saisir un code. -->
    <template v-if="!lobby">
      <h1 class="text-2xl font-bold">Partie personnalisée</h1>
      <p class="text-sm text-ink/70">
        Joue avec qui tu veux, jusqu'à 8, en équipes ou chacun pour soi, et complète avec des bots.
        Le classement ne change pas.
      </p>
      <p v-if="routeCode && !store.notice" class="text-sm text-ink/50">Connexion au salon…</p>
      <AppButton variant="primary" @click="enterLobby({ create: true })">Créer un salon</AppButton>
      <form class="flex gap-2" @submit.prevent="joinTyped">
        <input
          v-model="typed"
          placeholder="Code ou lien d'un salon"
          aria-label="Code ou lien d'un salon"
          autocomplete="off"
          class="panel min-w-0 flex-1 rounded-lg px-3 py-2 text-sm text-ink outline-none placeholder:text-ink/40"
        />
        <button type="submit" class="rounded-lg bg-ink/10 px-4 py-2 text-sm font-semibold">
          Rejoindre
        </button>
      </form>
    </template>

    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <h1 class="text-xl font-bold">
          Salon <span class="font-mono">{{ lobby.code }}</span>
        </h1>
        <button
          type="button"
          class="panel flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
          @click="copyLink"
        >
          <i :class="copied ? 'ri-check-line' : 'ri-links-line'" aria-hidden="true" />
          {{ copied ? "Copié" : "Copier le lien" }}
        </button>
      </div>

      <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        <!-- Le format se lit d'un coup d'œil. -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span class="text-ink/70">
            Coloriage · <strong class="text-ink">{{ format }}</strong> · {{ lobby.capacity }}/{{
              lobby.maxSlots
            }}
            places
          </span>
          <button
            v-if="store.isHost"
            type="button"
            class="rounded-lg bg-ink/10 px-2.5 py-1.5 text-xs font-semibold"
            @click="arrange('solo')"
          >
            Chacun pour soi
          </button>
        </div>

        <!-- Une section par équipe ; on y glisse les places. -->
        <section
          v-for="section in sections"
          :key="section.team"
          :data-team-section="section.team"
          class="rounded-xl border p-1.5 transition-colors"
          :class="
            drag?.over === section.team && drag.over !== lobby.seats[drag.index]?.team
              ? 'border-ink/40 bg-ink/10'
              : 'border-ink/10'
          "
        >
          <header class="flex items-center gap-2 px-1 pb-1">
            <span
              class="h-3 w-3 shrink-0 rounded-full"
              :style="{ backgroundColor: section.color }"
            />
            <h2 class="flex-1 text-sm font-bold" :style="{ color: section.color }">
              {{ section.name }}
              <span class="font-normal text-ink/50">· {{ section.seats.length }}</span>
            </h2>
            <button
              v-if="store.isHost && lobby.capacity < lobby.maxSlots"
              type="button"
              class="rounded-lg bg-ink/10 px-2 py-1 text-xs font-semibold"
              :aria-label="`Ajouter une place dans ${section.name}`"
              @click="arrange('add', undefined, section.team)"
            >
              <i class="ri-add-line" aria-hidden="true" /> Place
            </button>
            <button
              v-if="store.isHost && lobby.teams.length > 1"
              type="button"
              class="rounded-lg px-1.5 py-1 text-base leading-none text-ink/50"
              :aria-label="`Supprimer l'équipe ${section.name}`"
              @click="arrange('removeTeam', undefined, section.team)"
            >
              <i class="ri-delete-bin-line" aria-hidden="true" />
            </button>
          </header>

          <ul class="flex flex-col gap-1">
            <li
              v-for="{ seat, index } in section.seats"
              :key="seat.player?.tag ?? `place-${index}`"
              data-seat
              class="panel flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm"
              :class="drag?.index === index ? 'opacity-40' : ''"
            >
              <span
                v-if="store.isHost"
                data-drag
                class="flex h-7 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-lg text-ink/40"
                :aria-label="`Glisser ${seatLabel(seat)} vers une autre équipe`"
                @pointerdown="startDrag($event, index)"
              >
                <i class="ri-draggable" aria-hidden="true" />
              </span>

              <template v-if="seat.player">
                <span class="min-w-0 flex-1 truncate font-bold">
                  {{ seat.player.username
                  }}<span class="font-mono text-xs font-normal text-ink/50"
                    >#{{ seat.player.tag }}</span
                  >
                </span>
                <span class="shrink-0 text-xs text-ink/60">
                  {{ seat.player.tag === lobby.host ? "Hôte" : "" }}
                  {{ seat.player.tag === store.you ? "(toi)" : "" }}
                </span>
              </template>
              <template v-else>
                <!-- Un bot : son propre niveau, réglable ici. -->
                <label
                  v-if="seat.bot && store.isHost"
                  class="flex min-w-0 flex-1 items-center gap-1.5"
                >
                  <span class="shrink-0">Bot</span>
                  <select
                    class="min-w-0 flex-1 rounded-lg border border-ink/15 bg-surface px-1.5 py-1 text-xs"
                    :value="seat.botLevel"
                    :aria-label="`Niveau du bot de la place ${index + 1}`"
                    @change="
                      sendLobby({
                        type: 'LOBBY_ARRANGE',
                        kind: 'level',
                        index,
                        level: ($event.target as HTMLSelectElement).value as BotLevel,
                      })
                    "
                  >
                    <option v-for="level in BOT_LEVELS" :key="level.value" :value="level.value">
                      {{ level.label }}
                    </option>
                  </select>
                </label>
                <span v-else class="min-w-0 flex-1 truncate" :class="seat.bot ? '' : 'text-ink/40'">
                  {{ seatLabel(seat) }}
                </span>
                <template v-if="store.isHost">
                  <button
                    type="button"
                    class="shrink-0 rounded-lg bg-ink/10 px-2 py-1 text-xs font-semibold"
                    @click="arrange(seat.bot ? 'open' : 'bot', index)"
                  >
                    {{ seat.bot ? "Libérer" : "Bot" }}
                  </button>
                  <button
                    v-if="lobby.capacity > lobby.minSlots"
                    type="button"
                    class="shrink-0 rounded-lg px-1.5 py-1 text-base leading-none text-ink/50"
                    :aria-label="`Supprimer la place ${index + 1}`"
                    @click="arrange('remove', index)"
                  >
                    <i class="ri-close-line" aria-hidden="true" />
                  </button>
                </template>
              </template>

              <!-- Sans glisser (clavier, lecteur d'écran) : choisir l'équipe dans une liste. -->
              <select
                v-if="store.isHost && lobby.teams.length > 1"
                class="sr-only focus:not-sr-only"
                :value="seat.team"
                :aria-label="`Équipe de ${seatLabel(seat)}`"
                @change="arrange('team', index, Number(($event.target as HTMLSelectElement).value))"
              >
                <option v-for="team in lobby.teams" :key="team" :value="team">
                  {{ TEAMS[team]!.name }}
                </option>
              </select>
            </li>
          </ul>
          <p v-if="!section.seats.length" class="px-1 py-1 text-xs text-ink/40">
            Glisse une place ici, ou ajoutes-en une.
          </p>
        </section>

        <button
          v-if="store.isHost && lobby.teams.length < lobby.maxTeams"
          type="button"
          class="flex items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-ink/15 px-3 py-1.5 text-xs font-semibold text-ink/60"
          @click="arrange('addTeam')"
        >
          <i class="ri-add-line" aria-hidden="true" /> Ajouter une équipe
        </button>

        <template v-if="lobby.seats.some((seat) => !seat.player)">
          <h2 class="text-sm font-bold text-ink/70">Inviter des amis</h2>
          <p v-if="!invitable.length" class="text-sm text-ink/50">
            <RouterLink v-if="!friends.friends.length" to="/amis" class="text-cyan-400">
              Ajoute des amis,
            </RouterLink>
            <template v-else>Tes amis sont déjà là :</template>
            envoie le lien du salon pour inviter quelqu'un.
          </p>
          <ul class="flex flex-col gap-1">
            <li
              v-for="friend in invitable"
              :key="friend.tag"
              class="flex items-center gap-2 px-1 text-sm"
            >
              <span class="min-w-0 flex-1 truncate">{{ friend.username }}</span>
              <span v-if="lobby.invited.includes(friend.tag)" class="text-xs text-ink/50">
                Invité
              </span>
              <AppButton v-else @click="sendLobby({ type: 'LOBBY_INVITE', tag: friend.tag })">
                Inviter
              </AppButton>
            </li>
          </ul>
        </template>
      </div>

      <div class="flex shrink-0 gap-2">
        <AppButton @click="leave">Quitter</AppButton>
        <AppButton
          v-if="store.isHost"
          class="flex-1"
          variant="primary"
          :disabled="!lobby.ready || lobby.playing"
          @click="sendLobby({ type: 'LOBBY_START' })"
        >
          {{ startLabel }}
        </AppButton>
        <p v-else class="flex-1 self-center text-center text-sm text-ink/60">
          En attente de l'hôte…
        </p>
      </div>
    </template>
    <div
      v-if="drag"
      class="panel pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-lg px-3 py-1.5 text-sm font-semibold shadow-xl"
      :style="{ left: `${drag.x}px`, top: `${drag.y}px` }"
    >
      {{ drag.label }}
    </div>
  </div>
</template>
