import { HTTP_URL } from "./serverUrl.js";
export interface AuthSuccess {
  token: string;
  username: string;
  email: string;
  tag: string;
}

export interface AuthFailure {
  error: string;
}

async function postAuth(path: string, body: unknown): Promise<AuthSuccess | AuthFailure> {
  try {
    const response = await fetch(`${HTTP_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as AuthSuccess | AuthFailure;
    return response.ok
      ? data
      : { error: (data as AuthFailure).error ?? "Une erreur est survenue." };
  } catch {
    return { error: "Impossible de contacter le serveur." };
  }
}

export function register(
  username: string,
  email: string,
  password: string,
  anonId: string,
): Promise<AuthSuccess | AuthFailure> {
  return postAuth("/auth/register", { username, email, password, anonId });
}

export function loginGoogle(
  credential: string,
  anonId: string,
): Promise<AuthSuccess | AuthFailure> {
  return postAuth("/auth/google", { credential, anonId });
}

/** `undefined` quand la connexion Google n'est pas configurée sur le serveur. */
export async function fetchGoogleClientId(): Promise<string | undefined> {
  try {
    const response = await fetch(`${HTTP_URL}/auth/config`);
    if (!response.ok) return undefined;
    const data = (await response.json()) as { googleClientId?: string | null };
    return data.googleClientId ?? undefined;
  } catch {
    return undefined;
  }
}

export function login(email: string, password: string): Promise<AuthSuccess | AuthFailure> {
  return postAuth("/auth/login", { email, password });
}

/** Mot de passe oublié : le serveur répond pareil que l'adresse soit connue ou non. */
export async function requestPasswordReset(email: string): Promise<boolean> {
  try {
    const response = await fetch(`${HTTP_URL}/auth/password/forgot`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Depuis le profil : envoie le lien à l'adresse du compte. `undefined` si envoyé, sinon l'erreur. */
export async function requestPasswordChange(token: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${HTTP_URL}/me/password/request`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    if (response.ok) return undefined;
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return data.error ?? "Impossible d'envoyer le lien pour le moment.";
  } catch {
    return "Impossible de contacter le serveur.";
  }
}

/** Le lien reçu par e-mail est-il encore valable ? */
export async function checkPasswordLink(jeton: string): Promise<boolean> {
  try {
    const response = await fetch(
      `${HTTP_URL}/auth/password/check?jeton=${encodeURIComponent(jeton)}`,
    );
    return response.ok && ((await response.json()) as { valid: boolean }).valid;
  } catch {
    return false;
  }
}

export function resetPassword(token: string, password: string): Promise<AuthSuccess | AuthFailure> {
  return postAuth("/auth/password/reset", { token, password });
}

let mailCheck: Promise<boolean> | undefined;
/**
 * Le serveur sait-il envoyer des e-mails ? Sans ça, on cache ce qui en dépend (mot de passe oublié,
 * changer de mot de passe). Demandé une fois par visite.
 */
export function fetchMailEnabled(): Promise<boolean> {
  mailCheck ??= fetch(`${HTTP_URL}/auth/config`)
    .then(
      async (response) =>
        response.ok && ((await response.json()) as { mail?: boolean }).mail === true,
    )
    .catch(() => false);
  return mailCheck;
}
