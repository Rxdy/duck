import { defineStore } from "pinia";
import {
  login as loginApi,
  loginGoogle,
  register as registerApi,
  resetPassword as resetPasswordApi,
} from "../lib/authApi.js";
import { getOrCreateAnonId, renewAnonId } from "../lib/anonId.js";
import { fetchAccountProfile } from "../lib/accountApi.js";
import { clearSession, loadSession, persistSession, type Session } from "../lib/session.js";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    session: (loadSession() ?? null) as Session | null,
  }),
  getters: {
    isLoggedIn: (state) => state.session !== null,
  },
  actions: {
    /** `undefined` en cas de succès, sinon le message d'erreur à afficher. */
    async register(username: string, email: string, password: string): Promise<string | undefined> {
      const result = await registerApi(username, email, password, getOrCreateAnonId());
      if ("error" in result) return result.error;
      // L'identité anonyme vient d'être revendiquée par ce compte : le
      // navigateur ne doit plus la proposer au suivant créé ici, sinon deux
      // comptes distincts partagent le même historique de parties.
      renewAnonId();
      this.session = result;
      persistSession(result);
      return undefined;
    },
    async login(email: string, password: string): Promise<string | undefined> {
      const result = await loginApi(email, password);
      if ("error" in result) return result.error;
      this.session = result;
      persistSession(result);
      return undefined;
    },
    async loginWithGoogle(credential: string): Promise<string | undefined> {
      const anonId = getOrCreateAnonId();
      const result = await loginGoogle(credential, anonId);
      if ("error" in result) return result.error;
      // Comme à l'inscription : l'identité anonyme a pu être revendiquée.
      renewAnonId();
      this.session = result;
      persistSession(result);
      return undefined;
    },
    /** Nouveau mot de passe par le lien reçu : les autres sessions sont fermées, celle-ci s'ouvre. */
    async resetPassword(jeton: string, password: string): Promise<string | undefined> {
      const result = await resetPasswordApi(jeton, password);
      if ("error" in result) return result.error;
      this.session = result;
      persistSession(result);
      return undefined;
    },
    /** Complète une session ouverte avant l'arrivée du code joueur. */
    async completeSession() {
      const session = this.session;
      if (!session || session.tag) return;
      const profile = await fetchAccountProfile(session.token);
      if (!profile?.tag || this.session?.token !== session.token) return;
      this.session = { ...session, tag: profile.tag };
      persistSession(this.session);
    },
    logout() {
      this.session = null;
      clearSession();
    },
  },
});
