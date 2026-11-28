import { computed, reactive } from "vue";

/**
 * Installer Duck comme une application (PWA, voir vite.config.ts#VitePWA).
 *
 * Chrome, Edge et Android proposent l'installation par un évènement `beforeinstallprompt`, envoyé
 * UNE fois au chargement : on le garde pour l'ouvrir plus tard depuis le profil. Safari (iPhone,
 * iPad) n'a pas de bouton : on y explique « Partager, puis Sur l'écran d'accueil ». Les autres
 * navigateurs passent par leur propre menu.
 */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallStatus = "installed" | "prompt" | "ios" | "manual";

const state = reactive({
  prompt: null as InstallPromptEvent | null,
  installed: false,
});

export function installStatus(options: {
  installed: boolean;
  hasPrompt: boolean;
  ios: boolean;
}): InstallStatus {
  if (options.installed) return "installed";
  if (options.hasPrompt) return "prompt";
  return options.ios ? "ios" : "manual";
}

function isIos(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator;
  // L'iPad se présente comme un Mac depuis iPadOS 13 : on le reconnaît à son écran tactile.
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}

function runsInstalled(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone;
  return window.matchMedia?.("(display-mode: standalone)").matches === true || standalone === true;
}

/** À appeler au démarrage (main.ts), avant que le navigateur n'envoie sa proposition. */
export function listenForInstall(): void {
  state.installed = runsInstalled();
  window.addEventListener("beforeinstallprompt", (event) => {
    // Sans ça, Chrome affiche sa propre bannière au moment qu'il choisit.
    event.preventDefault();
    state.prompt = event as InstallPromptEvent;
  });
  window.addEventListener("appinstalled", () => {
    state.installed = true;
    state.prompt = null;
  });
}

export function useInstall() {
  const ios = isIos();
  const status = computed(() =>
    installStatus({ installed: state.installed, hasPrompt: state.prompt !== null, ios }),
  );

  /** Ouvre la fenêtre d'installation du navigateur. Elle ne sert qu'une fois. */
  async function install(): Promise<void> {
    const prompt = state.prompt;
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    state.prompt = null;
    if (outcome === "accepted") state.installed = true;
  }

  return { status, install };
}
