<script setup lang="ts">
import { useInstall } from "../../lib/install.js";
import { isTouchScreen } from "../../lib/pointer.js";

/**
 * Section « Application » du profil : installer Duck sur l'appareil (voir lib/install.ts). Sur
 * téléphone et tablette seulement : sur ordinateur, on joue dans le navigateur.
 */
const { status, install } = useInstall();
const touch = isTouchScreen();
</script>

<template>
  <section v-if="touch" data-install :data-status="status">
    <h2 class="mb-1 text-xs font-bold uppercase tracking-wide text-ink/50">Application</h2>
    <div class="panel overflow-hidden rounded-xl">
      <button
        v-if="status === 'prompt'"
        type="button"
        class="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-ink/10 tiny:py-1.5 short:px-2 short:py-1.5"
        @click="install"
      >
        <i class="accent-icon ri-download-2-line text-xl" aria-hidden="true" />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-bold">Installer Duck</span>
          <span class="block truncate text-xs text-ink/60 tiny:hidden short:hidden">
            Sur l'écran d'accueil, en plein écran
          </span>
        </span>
        <i class="ri-arrow-right-s-line text-lg text-ink/40" aria-hidden="true" />
      </button>

      <div v-else class="flex items-center gap-3 px-3 py-2.5 tiny:py-1.5 short:px-2 short:py-1.5">
        <i
          class="accent-icon text-xl"
          :class="status === 'installed' ? 'ri-checkbox-circle-line' : 'ri-smartphone-line'"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 text-xs text-ink/70">
          <template v-if="status === 'installed'">
            <span class="block text-sm font-bold text-ink">Duck est installé</span>
            Lance-le depuis ton écran d'accueil.
          </template>
          <template v-else-if="status === 'ios'">
            <span class="block text-sm font-bold text-ink">Installer Duck</span>
            Touche <i class="ri-share-box-line align-[-2px]" aria-label="Partager" />
            <b>Partager</b>, puis <b>Sur l'écran d'accueil</b>.
          </template>
          <template v-else>
            <span class="block text-sm font-bold text-ink">Installer Duck</span>
            Dans le menu du navigateur : <b>Installer l'application</b> ou
            <b>Ajouter à l'écran d'accueil</b>.
          </template>
        </span>
      </div>
    </div>
  </section>
</template>
