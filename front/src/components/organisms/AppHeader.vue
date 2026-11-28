<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import DuckAvatar from "../atoms/DuckAvatar.vue";
import DuckPortrait from "../atoms/DuckPortrait.vue";

/**
 * En-tête : la marque à gauche et UN seul bouton à droite, le canard du compte en entier. Il mène
 * à la page du profil, sur téléphone comme sur ordinateur : c'est elle qui range tout le reste
 * (garde-robe, compte, amis, options, installation...), le menu principal ne garde que le jeu.
 */
const props = withDefaults(
  defineProps<{ username?: string | null; friendRequests?: number; outfit?: string[] }>(),
  { username: undefined, friendRequests: 0, outfit: () => [] },
);

const profileLabel = computed(() =>
  props.friendRequests ? `Profil : ${props.friendRequests} demande(s) d'ami` : "Profil",
);
</script>

<template>
  <header
    class="relative z-30 flex shrink-0 items-center justify-between border-b border-ink/10 bg-gradient-to-b from-surface-deep/85 to-surface-deep/45 py-1.5 backdrop-blur-sm"
    style="
      padding-top: max(0.375rem, env(safe-area-inset-top));
      padding-left: max(1rem, env(safe-area-inset-left));
      padding-right: max(1rem, env(safe-area-inset-right));
    "
  >
    <RouterLink to="/" class="flex items-center gap-2">
      <DuckAvatar />
      <span class="text-lg font-bold tracking-wide">Duck</span>
    </RouterLink>

    <RouterLink
      to="/profil"
      data-profile
      class="relative flex h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border border-ink/10 bg-surface/80 px-0.5 text-ink/80 transition active:scale-95"
      :aria-label="profileLabel"
    >
      <DuckPortrait :outfit="outfit" class="h-11 w-11" />
      <span
        v-if="username"
        class="hidden max-w-24 truncate pr-2 text-sm font-semibold [@media(min-width:400px)]:inline"
        >{{ username }}</span
      >
      <span
        v-if="friendRequests"
        data-badge
        class="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 text-[10px] font-bold text-slate-950"
        >{{ friendRequests }}</span
      >
    </RouterLink>
  </header>
</template>
