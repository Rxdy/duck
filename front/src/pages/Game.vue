<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGameStore } from "../store/gameStore.js";
import { useSettingsStore } from "../store/settingsStore.js";
import { useAuthStore } from "../store/authStore.js";
import { isModeAllowed, signUpFor } from "../lib/access.js";
import { leaveMatch, resetGame, searchMatch, sendMove } from "../lib/matchSession.js";
import { useLobbyStore } from "../store/lobbyStore.js";
import { useKeyboardControls } from "../composables/useKeyboardControls.js";
import { resolvePlayerColor } from "../lib/colorblind.js";
import { wireTileToKind } from "../lib/mapEditor.js";
import type { BotLevel, GameMode } from "../types.js";
import { ENABLED_MODES } from "../lib/modes.js";
import { TEAM_NAMES } from "../lib/teams.js";
import { revealScale, type PaintSquare } from "../lib/paintLayer.js";
import { REVEAL_MS } from "../store/gameStore.js";
import PaintClock from "../components/molecules/PaintClock.vue";

// Modes acceptés dans l'URL (voir pages/Play.vue).
const MODES: readonly GameMode[] = ENABLED_MODES;
const BOT_LEVELS: BotLevel[] = [
  "debutant",
  "apprenti",
  "intermediaire",
  "confirme",
  "avance",
  "expert",
  "impossible",
];
import AppButton from "../components/atoms/AppButton.vue";
import ChestIcon from "../components/atoms/ChestIcon.vue";
import { CHEST_LOOK } from "../lib/chests.js";
import MiniMap from "../components/molecules/MiniMap.vue";
import CountdownOverlay from "../components/molecules/CountdownOverlay.vue";
import { useCountdown } from "../composables/useCountdown.js";
import { useCloseUp } from "../composables/useCloseUp.js";
import type { ScreenPoint } from "../lib/touchZones.js";
import BoardPreview from "../components/organisms/BoardPreview.vue";
import GameStage from "../components/organisms/GameStage.vue";
import ScoreHud from "../components/organisms/ScoreHud.vue";
import ModalDialog from "../components/molecules/ModalDialog.vue";
import MatchSearch from "../components/organisms/MatchSearch.vue";

const route = useRoute();
const store = useGameStore();
const settings = useSettingsStore();
const auth = useAuthStore();
const lobbies = useLobbyStore();
const lobbyPath = computed(() => (lobbies.lobby ? `/salon/${lobbies.lobby.code}` : undefined));
// L'adversaire est parti : le serveur a rouvert le salon sans vainqueur.
watch(
  () => lobbies.lobby?.playing,
  (playing, before) => {
    if (before && playing === false && started.value && !store.ended) {
      lobbies.notice = "Partie interrompue : plus d'adversaire.";
      void router.push(lobbyPath.value!);
    }
  },
);
const router = useRouter();
// Niveau des bots forçable depuis l'URL (?bot=expert) : de quoi comparer une
// partie contre chaque niveau sans redémarrer le serveur. Absent -> le niveau
// par défaut du serveur.
const botLevel = BOT_LEVELS.includes(route.query.bot as BotLevel)
  ? (route.query.bot as BotLevel)
  : undefined;
// Cette page AFFICHE la recherche puis la partie ; la connexion vit dans lib/matchSession.ts.
// Arrivée par une carte de mode (/jeu?mode=...) : on lance la recherche et on reste ici, sur
// l'écran des places (MatchSearch), jusqu'au départ.
const started = computed(() => store.queue !== null && store.playableAt !== null);
const searching = computed(() => store.queue !== null && store.playableAt === null);
const asked = MODES.includes(route.query.mode as GameMode)
  ? (route.query.mode as GameMode)
  : undefined;
if (!started.value) {
  if (asked && !isModeAllowed(asked, auth.isLoggedIn)) void router.replace(signUpFor(asked));
  else {
    if (asked) searchMatch(asked, botLevel);
    // Sans mode demandé ni recherche en cours, il n'y a rien à montrer ici.
    if (!asked && !store.queue) void router.replace("/");
  }
}

const move = sendMove;

// Quitter en pleine partie : on demande d'abord, un doigt qui glisse ne doit pas la faire perdre.
const confirmQuit = ref(false);
function quitGame() {
  confirmQuit.value = false;
  leaveMatch();
  void router.push(lobbyPath.value ? "/salon" : "/");
}

function quitLobby() {
  leaveMatch();
  void router.push("/");
}

function restart() {
  const queue = store.queue;
  if (!queue) return;
  searchMatch(queue.mode, queue.botLevel);
}

function cancelSearch() {
  leaveMatch();
  void router.push("/jouer");
}

// Quitter l'écran d'une partie commencée, c'est la quitter. Une partie de salon
// terminée, elle, ne fait que ranger le plateau : on reste dans le salon.
onBeforeUnmount(() => {
  // Quitter l'écran de recherche ne l'arrête pas : elle continue dans le bandeau des autres pages.
  if (!started.value) return;
  if (lobbies.lobby && !lobbies.lobby.playing) resetGame();
  else leaveMatch();
});
useKeyboardControls(move);

// Fallback inerte le temps que le message MAP arrive (juste après le JOIN) :
// évite un flash de damier 1x1 disproportionné avant que la vraie carte soit connue.
const FALLBACK_SIZE = 12;

const placedTiles = computed(
  () =>
    store.map?.tiles.flatMap((row, y) =>
      row.map((kind, x) => ({ x, y, kind: wireTileToKind(kind) })),
    ) ?? [],
);

const closeUp = useCloseUp(() => store.playableAt !== null);
const countdown = useCountdown(() => store.playableAt);

const duckOnScreen = ref<ScreenPoint>();

const displayPlayers = computed(() =>
  store.players.map((player) => ({
    ...player,
    color: resolvePlayerColor(player.color, settings.colorblindMode),
  })),
);

// Pour qui chacun peint : son équipe s'il en a une (partie perso), sinon lui-même. Les cases, les
// scores et le classement de fin vont par peintre (voir back/src/game-engine/paint.ts#painterOf).
const painterOf = (p: { id: string; team?: string }) => p.team ?? p.id;
const myPainter = computed(() => {
  const me = store.players.find((p) => p.id === store.playerId);
  return me ? painterOf(me) : undefined;
});
const teams = computed(() => store.players.some((p) => p.team));
/** Une ligne par peintre : le joueur seul, ou l'équipe avec ses membres (« Toi · lina58 »). */
const standings = computed(() => {
  const byPainter = new Map<
    string,
    { id: string; name: string; label?: string; color: string; score: number; members: string[] }
  >();
  for (const player of displayPlayers.value) {
    const id = painterOf(player);
    const name = player.id === store.playerId ? "Toi" : player.name;
    const entry = byPainter.get(id);
    if (entry) entry.members.push(name);
    else
      byPainter.set(id, {
        id,
        name: player.name,
        color: player.color,
        score: player.score,
        members: [name],
      });
  }
  // En équipe : le nom de l'équipe (« equipe-0 » -> Alpha), puis ses membres.
  return [...byPainter.values()].map((entry) => {
    if (!teams.value) return entry;
    const team = TEAM_NAMES[Number(entry.id.replace("equipe-", ""))];
    const members = entry.members.join(" · ");
    return { ...entry, label: team && entry.members.length > 1 ? `${team} · ${members}` : members };
  });
});
const winnerPainter = computed(() => {
  const winner = store.players.find((p) => p.id === store.winnerId);
  return winner ? painterOf(winner) : undefined;
});
const winner = computed(() => standings.value.find((s) => s.id === winnerPainter.value));

// Horloge des apparitions : elle ne tourne que pendant qu'une zone remplie se dessine.
const clock = ref(performance.now());
let frame = 0;
function tick() {
  clock.value = performance.now();
  const last = Math.max(0, ...Object.values(store.reveals)) + REVEAL_MS;
  frame = clock.value < last ? requestAnimationFrame(tick) : 0;
}
watch(
  () => store.reveals,
  () => {
    if (!frame) frame = requestAnimationFrame(tick);
  },
);
onBeforeUnmount(() => cancelAnimationFrame(frame));

// Coloriage : chaque case prend la couleur (daltonisme compris) de celui qui la peint. Les cases
// d'une zone qui vient de se remplir grandissent en vague (store.reveals), sauf mouvement réduit.
//
// Les couleurs passent par une clé texte : un STATE (un pas de quelqu'un) remplace la liste des
// joueurs sans changer leurs couleurs, et la clé, égale, ne fait pas redessiner la peinture. Sans
// ça, la couche entière était refaite à chaque pas de chaque joueur.
const colorKey = computed(() =>
  displayPlayers.value.map((p) => `${painterOf(p)}=${p.color}`).join("|"),
);
const playerColors = computed(
  () => new Map(colorKey.value.split("|").map((pair) => pair.split("=") as [string, string])),
);
const paintSquares = computed<PaintSquare[] | undefined>(() => {
  if (!store.paint) return undefined;
  const colors = playerColors.value;
  const now = clock.value;
  return Object.values(store.paint.cells).flatMap((cell) => {
    const color = colors.get(cell.owner ?? cell.by ?? "");
    if (!color) return [];
    const startsAt = settings.reducedMotion ? undefined : store.reveals[`${cell.x},${cell.y}`];
    const scale = startsAt === undefined ? 1 : revealScale((now - startsAt) / REVEAL_MS);
    return [{ x: cell.x, y: cell.y, count: cell.count, color, scale }];
  });
});
// La mini-carte ne suit pas la vague : elle ne se redessine pas à chaque image de l'animation.
const paintedCells = computed(() => {
  if (!store.paint) return undefined;
  const colors = playerColors.value;
  return Object.values(store.paint.cells).flatMap((cell) => {
    const color = cell.owner ? colors.get(cell.owner) : undefined;
    return color ? [{ x: cell.x, y: cell.y, color }] : [];
  });
});
const grayPercent = computed(() => {
  if (!store.paint) return 0;
  // Un score par peintre : deux coéquipiers ont le même, il ne compte qu'une fois.
  const owned = standings.value.reduce((sum, s) => sum + s.score, 0);
  return Math.max(0, Math.round(100 - (owned * 100) / store.paint.paintable));
});
// Au Coloriage, le score est un nombre de cases : on le montre en part de la carte.
const shownScore = (score: number) =>
  store.paint ? `${Math.round((score * 100) / store.paint.paintable)} %` : String(score);

// Classement de fin de partie : par score décroissant, le vainqueur devant en
// cas d'égalité (il a atteint le score requis en premier). Le HUD en jeu, lui,
// garde l'ordre d'arrivée — un tableau qui se réordonne à chaque point rendrait
// impossible de suivre son propre score du coin de l'œil.
const rankedPlayers = computed(() =>
  [...standings.value].sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.id === winnerPainter.value) - Number(a.id === winnerPainter.value) ||
      a.name.localeCompare(b.name),
  ),
);
</script>

<template>
  <div v-if="started" class="relative h-full w-full">
    <GameStage :anchor="duckOnScreen" @move="move">
      <BoardPreview
        :width="store.map?.width ?? FALLBACK_SIZE"
        :height="store.map?.height ?? FALLBACK_SIZE"
        :tiles="placedTiles"
        :players="displayPlayers"
        :close-up="closeUp"
        :paint="paintSquares"
        @follow-moved="duckOnScreen = $event"
        :follow-id="store.playerId ?? undefined"
      />
      <template #overlay>
        <ScoreHud
          :players="standings"
          :me-id="(teams ? myPainter : store.playerId) ?? undefined"
          :percent-of="store.paint?.paintable"
        >
          <!-- Au-dessus de la carte : quitter, puis le chrono. -->
          <div
            class="col-span-2 flex gap-2 short:col-span-4 corners:absolute corners:left-1/2 corners:top-3 corners:z-10 corners:-translate-x-1/2"
          >
            <button
              v-if="!store.ended"
              type="button"
              data-quit
              class="panel pointer-events-auto flex shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-ink/80 short:py-1"
              aria-label="Quitter la partie"
              @click="confirmQuit = true"
            >
              <i class="ri-logout-box-r-line text-base" aria-hidden="true" />
              <span class="hidden sm:inline">Quitter</span>
            </button>
            <PaintClock
              v-if="store.paint"
              class="min-w-0 flex-1 corners:min-w-56"
              :ends-at="store.endsAt"
              :gray-percent="grayPercent"
            />
          </div>
        </ScoreHud>
        <MiniMap
          v-if="closeUp"
          :width="store.map?.width ?? FALLBACK_SIZE"
          :height="store.map?.height ?? FALLBACK_SIZE"
          :tiles="placedTiles"
          :players="displayPlayers"
          :me-id="store.playerId ?? undefined"
          :painted="paintedCells"
        />
        <CountdownOverlay
          :label="countdown.label.value"
          :anchor="duckOnScreen"
          :on-duck="closeUp"
        />
      </template>
    </GameStage>

    <ModalDialog v-if="confirmQuit" title="Quitter la partie ?" @close="confirmQuit = false">
      <p class="text-sm text-ink/70">
        La partie continue sans toi{{ lobbyPath ? ", et tu quittes le salon" : "" }}.
      </p>
      <div class="flex gap-2">
        <AppButton class="flex-1" @click="confirmQuit = false">Continuer</AppButton>
        <AppButton class="flex-1" variant="primary" @click="quitGame">Quitter</AppButton>
      </div>
    </ModalDialog>

    <div
      v-if="store.ended"
      class="absolute inset-0 z-20 flex flex-col items-center gap-6 overflow-y-auto bg-surface-deep/90 px-4 py-6 text-center [justify-content:safe_center] short:gap-3 short:py-3"
      style="
        padding-top: max(1.5rem, env(safe-area-inset-top));
        padding-bottom: max(1.5rem, env(safe-area-inset-bottom));
      "
    >
      <p class="text-sm uppercase tracking-widest text-ink/50">
        {{ winner ? "Partie terminée" : "Égalité" }}
      </p>

      <div class="flex w-full max-w-xs flex-col gap-2">
        <div
          v-for="(player, rank) in rankedPlayers"
          :key="player.id"
          class="flex items-center justify-between gap-6 rounded-lg px-4 py-2"
          :class="player.id === winner?.id ? 'bg-ink/10' : ''"
        >
          <span class="flex items-center gap-2 text-sm font-semibold">
            <span class="w-4 text-ink/40">{{ rank + 1 }}</span>
            <span
              class="h-3 w-3 shrink-0 rounded-full"
              :style="{ backgroundColor: player.color }"
            />
            {{ player.label ?? player.name }}
          </span>
          <span class="text-lg font-bold">{{ shownScore(player.score) }}</span>
        </div>
      </div>

      <!-- Ce que la victoire a rapporté : le coffre gagné, ou pourquoi il n'y en a pas. -->
      <div
        v-if="store.chest && store.chest.outcome === 'won'"
        class="flex items-center gap-3 rounded-xl bg-ink/10 px-4 py-2"
      >
        <span class="h-10 w-12"><ChestIcon :rarity="store.chest.rarity" /></span>
        <span class="text-left text-sm">
          <span class="block font-bold"
            >Coffre {{ CHEST_LOOK[store.chest.rarity].name }} gagné</span
          >
          <span class="block text-xs text-ink/60">À ouvrir depuis l'accueil</span>
        </span>
      </div>
      <p v-else-if="store.chest" class="max-w-xs text-xs text-ink/60">
        {{
          store.chest.outcome === "full"
            ? "Tes 4 places sont pleines : ouvre un coffre pour en gagner d'autres."
            : store.chest.outcome === "complete"
              ? "Pas de coffre : tu as déjà tous les accessoires."
              : "Plus de coffre aujourd'hui : tu as joué tes 15 parties du jour."
        }}
      </p>

      <div class="flex w-full max-w-xs flex-col gap-2">
        <template v-if="lobbyPath">
          <p class="text-xs text-ink/60">Partie personnalisée : le classement ne change pas.</p>
          <AppButton class="text-center" variant="primary" :to="lobbyPath">
            Retour au salon
          </AppButton>
        </template>
        <div v-else class="flex gap-2">
          <AppButton class="flex-1" variant="primary" @click="restart">Rejouer</AppButton>
          <AppButton class="flex-1" to="/jouer">Changer de mode</AppButton>
        </div>
        <AppButton v-if="lobbyPath" class="text-center" @click="quitLobby">
          Quitter le salon
        </AppButton>
        <AppButton v-else class="text-center" to="/">Quitter</AppButton>
      </div>
    </div>
  </div>
  <MatchSearch v-else-if="searching" @cancel="cancelSearch" />
</template>
