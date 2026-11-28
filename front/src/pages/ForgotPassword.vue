<script setup lang="ts">
import { ref } from "vue";
import { requestPasswordReset } from "../lib/authApi.js";

/**
 * Mot de passe oublié : un lien temporaire part à l'adresse du compte (voir
 * back/src/passwordReset.ts). La réponse est la même que l'adresse soit connue ou non : on ne
 * révèle pas quels comptes existent.
 */
const email = ref("");
const sent = ref(false);
const submitting = ref(false);
const error = ref<string | null>(null);

async function handleSubmit() {
  error.value = null;
  submitting.value = true;
  const ok = await requestPasswordReset(email.value.trim());
  submitting.value = false;
  if (ok) sent.value = true;
  else error.value = "Impossible de contacter le serveur. Réessaie dans un instant.";
}
</script>

<template>
  <div
    class="mx-auto flex h-full max-w-sm flex-col gap-4 overflow-y-auto px-4 py-6 [justify-content:safe_center]"
  >
    <h1 class="text-2xl font-bold">Mot de passe oublié</h1>

    <template v-if="!sent">
      <p class="text-sm text-ink/70">
        Indique l'adresse e-mail de ton compte : on t'envoie un lien pour choisir un nouveau mot de
        passe.
      </p>
      <form class="flex flex-col gap-3" @submit.prevent="handleSubmit">
        <input
          id="forgot-email"
          v-model="email"
          type="email"
          required
          placeholder="Email"
          autocomplete="email"
          class="rounded-lg border border-ink/10 bg-ink/10 px-3 py-2 text-sm text-ink placeholder:text-ink/40"
        />
        <p v-if="error" class="text-center text-xs text-amber-400">{{ error }}</p>
        <button
          type="submit"
          :disabled="submitting"
          class="rounded-lg px-4 py-2 text-sm font-semibold transition active:scale-95"
          :class="submitting ? 'bg-ink/10 text-ink/40' : 'bg-cyan-500 text-slate-950'"
        >
          {{ submitting ? "Envoi..." : "Recevoir le lien" }}
        </button>
      </form>
    </template>

    <div v-else role="status" class="panel flex flex-col gap-2 rounded-xl p-4 text-sm">
      <p class="font-bold">Regarde ta boîte e-mail.</p>
      <p class="text-ink/70">
        Si un compte existe pour <strong class="text-ink">{{ email }}</strong
        >, un lien vient de partir. Il est valable 30 minutes. Pense à regarder dans les
        indésirables.
      </p>
    </div>

    <p class="text-center text-sm text-ink/50">
      <RouterLink to="/connexion" class="inline-block px-2 py-2 text-cyan-400"
        >Retour à la connexion</RouterLink
      >
    </p>
  </div>
</template>
