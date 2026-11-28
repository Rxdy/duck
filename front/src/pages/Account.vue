<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useAuthStore } from "../store/authStore.js";
import { fetchAccountProfile, type AccountProfile } from "../lib/accountApi.js";

// Mon compte : les informations du compte, rien d'autre. Statistiques et historique sont dans
// « Mes parties » (pages/MyGames.vue).

const auth = useAuthStore();
const profile = ref<AccountProfile | null>(null);
const loading = ref(true);

onMounted(async () => {
  if (auth.session) {
    profile.value = (await fetchAccountProfile(auth.session.token)) ?? null;
  }
  loading.value = false;
});
</script>

<template>
  <div class="mx-auto flex h-full max-w-sm flex-col gap-6 overflow-y-auto px-4 py-6">
    <h1 class="text-2xl font-bold">Mon compte</h1>

    <p v-if="!auth.isLoggedIn" class="text-ink/60">
      <RouterLink to="/connexion" class="text-cyan-400">Connecte-toi</RouterLink>
      pour voir ton compte.
    </p>

    <template v-else-if="loading">
      <p class="text-ink/50">Chargement...</p>
    </template>

    <template v-else-if="profile">
      <section class="flex flex-col gap-1 rounded-xl bg-surface p-4">
        <h2 class="text-sm font-semibold text-ink/70">Informations</h2>
        <p class="text-sm">
          <span class="text-ink/50">Pseudo</span> ·
          <span class="font-semibold">{{ profile.username }}</span
          ><span class="font-mono text-ink/60">#{{ profile.tag }}</span>
        </p>
        <p class="text-sm"><span class="text-ink/50">Email</span> · {{ profile.email }}</p>
        <p class="text-xs text-ink/50">
          Tes parties et tes statistiques sont dans
          <RouterLink to="/compte/parties" class="text-cyan-400">Mes parties</RouterLink>.
        </p>
      </section>
    </template>

    <p v-else class="text-ink/60">Impossible de charger ton compte pour le moment.</p>
  </div>
</template>
