<script setup lang="ts">
import { computed, ref } from "vue";
import AppButton from "../components/atoms/AppButton.vue";
import { requestPasswordChange } from "../lib/authApi.js";
import { useAuthStore } from "../store/authStore.js";

/**
 * Changer de mot de passe depuis le profil : un lien temporaire part à l'adresse du compte. Lire
 * cette boîte prouve qu'on est bien le propriétaire, y compris pour un compte Google qui n'a pas
 * encore de mot de passe.
 */
const auth = useAuthStore();
const state = ref<"idle" | "sending" | "sent">("idle");
const error = ref<string | null>(null);

/** « rudy@gmail.com » -> « r•••@gmail.com » : on reconnaît son adresse sans l'afficher en entier. */
const masked = computed(() => {
  const email = auth.session?.email ?? "";
  const [name, domain] = email.split("@");
  return name && domain ? `${name[0]}•••@${domain}` : email;
});

async function send() {
  error.value = null;
  state.value = "sending";
  const failure = await requestPasswordChange(auth.session!.token);
  state.value = failure ? "idle" : "sent";
  error.value = failure ?? null;
}
</script>

<template>
  <div class="mx-auto flex h-full max-w-sm flex-col gap-4 overflow-y-auto px-4 py-6">
    <h1 class="text-2xl font-bold">Mot de passe</h1>
    <p class="text-sm text-ink/70">
      Pour changer ton mot de passe, on t'envoie un lien à
      <strong class="text-ink">{{ masked }}</strong
      >. Il est valable 30 minutes.
    </p>

    <AppButton
      v-if="state !== 'sent'"
      variant="primary"
      :disabled="state === 'sending'"
      @click="send"
    >
      {{ state === "sending" ? "Envoi..." : "M'envoyer le lien" }}
    </AppButton>
    <p v-if="error" class="text-center text-xs text-amber-400">{{ error }}</p>

    <div
      v-if="state === 'sent'"
      role="status"
      class="panel flex flex-col gap-2 rounded-xl p-4 text-sm"
    >
      <p class="font-bold">Lien envoyé.</p>
      <p class="text-ink/70">
        Ouvre l'e-mail et clique sur « Choisir mon mot de passe ». Pense à regarder dans les
        indésirables.
      </p>
    </div>

    <RouterLink to="/profil" class="text-center text-sm text-cyan-400">Retour au profil</RouterLink>
  </div>
</template>
