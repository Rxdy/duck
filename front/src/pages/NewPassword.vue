<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import PasswordStrength from "../components/molecules/PasswordStrength.vue";
import { checkPasswordLink } from "../lib/authApi.js";
import { isPasswordAccepted } from "../lib/passwordStrength.js";
import { useAuthStore } from "../store/authStore.js";

/**
 * La page du lien reçu par e-mail : choisir un nouveau mot de passe. Le lien est vérifié dès
 * l'arrivée, pour dire tout de suite s'il a expiré plutôt qu'après la saisie.
 */
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const jeton = String(route.query.jeton ?? "");

const state = ref<"checking" | "ready" | "expired" | "done">("checking");
const password = ref("");
const confirmPassword = ref("");
const error = ref<string | null>(null);
const submitting = ref(false);
const strongEnough = computed(() => isPasswordAccepted(password.value));

onMounted(async () => {
  state.value = jeton && (await checkPasswordLink(jeton)) ? "ready" : "expired";
});

async function handleSubmit() {
  error.value = null;
  if (password.value !== confirmPassword.value) {
    error.value = "Les deux mots de passe ne sont pas identiques.";
    return;
  }
  submitting.value = true;
  const failure = await auth.resetPassword(jeton, password.value);
  submitting.value = false;
  if (failure) {
    error.value = failure;
    if (failure.includes("expiré")) state.value = "expired";
    return;
  }
  state.value = "done";
  setTimeout(() => void router.push("/profil"), 1500);
}
</script>

<template>
  <div
    class="mx-auto flex h-full max-w-sm flex-col gap-4 overflow-y-auto px-4 py-6 [justify-content:safe_center]"
  >
    <h1 class="text-2xl font-bold">Nouveau mot de passe</h1>

    <p v-if="state === 'checking'" class="text-sm text-ink/60">Vérification du lien…</p>

    <form v-else-if="state === 'ready'" class="flex flex-col gap-3" @submit.prevent="handleSubmit">
      <p class="text-sm text-ink/70">
        Choisis ton nouveau mot de passe. Tes autres appareils seront déconnectés.
      </p>
      <input
        id="new-password"
        v-model="password"
        type="password"
        required
        placeholder="Nouveau mot de passe"
        autocomplete="new-password"
        class="rounded-lg border border-ink/10 bg-ink/10 px-3 py-2 text-sm text-ink placeholder:text-ink/40"
      />
      <PasswordStrength :password="password" />
      <input
        id="new-password-confirm"
        v-model="confirmPassword"
        type="password"
        required
        placeholder="Confirmer le mot de passe"
        autocomplete="new-password"
        class="rounded-lg border border-ink/10 bg-ink/10 px-3 py-2 text-sm text-ink placeholder:text-ink/40"
      />
      <p v-if="error" class="text-center text-xs text-amber-400">{{ error }}</p>
      <button
        type="submit"
        :disabled="submitting || !strongEnough"
        class="rounded-lg px-4 py-2 text-sm font-semibold transition active:scale-95"
        :class="
          submitting || !strongEnough ? 'bg-ink/10 text-ink/40' : 'bg-cyan-500 text-slate-950'
        "
      >
        {{ submitting ? "Enregistrement..." : "Enregistrer le mot de passe" }}
      </button>
    </form>

    <div v-else-if="state === 'expired'" class="panel flex flex-col gap-2 rounded-xl p-4 text-sm">
      <p class="font-bold">Ce lien ne marche plus.</p>
      <p class="text-ink/70">
        Il a expiré (il vaut 30 minutes) ou il a déjà servi. Demandes-en un nouveau.
      </p>
      <RouterLink to="/mot-de-passe-oublie" class="font-semibold text-cyan-400"
        >Recevoir un nouveau lien</RouterLink
      >
    </div>

    <div v-else role="status" class="panel flex flex-col gap-2 rounded-xl p-4 text-sm">
      <p class="font-bold">Mot de passe changé.</p>
      <p class="text-ink/70">Tu es connecté. Tes autres appareils ont été déconnectés.</p>
    </div>
  </div>
</template>
