import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { createSession, hashPassword, type AuthResult } from "./auth.js";
import { db } from "./db.js";
import { passwordResets, accounts, sessions } from "./schema.js";
import { passwordEntropy, REQUIRED_BITS } from "./passwordStrength.js";
import { appUrl, sendMail } from "./mail.js";
import { passwordResetMail } from "./emails.js";

/**
 * Choisir un nouveau mot de passe par un lien temporaire envoyé par e-mail : depuis le profil
 * (« changer », compte connecté) ou depuis la connexion (« mot de passe oublié »). Un seul chemin
 * pour les deux, qui prouve à chaque fois que la personne lit bien la boîte du compte.
 *
 * - Le jeton est aléatoire (32 octets) ; la base n'en garde que l'empreinte.
 * - Il vaut RESET_MINUTES et ne sert qu'une fois ; en demander un nouveau n'annule pas l'ancien,
 *   mais le premier utilisé suffit.
 * - Au plus MAX_REQUESTS demandes par compte sur WINDOW_MINUTES : pas de boîte inondée.
 * - « Mot de passe oublié » répond toujours la même chose, que l'adresse soit connue ou non : on ne
 *   révèle pas quels comptes existent.
 * - Le nouveau mot de passe ferme toutes les sessions ouvertes, puis en ouvre une neuve.
 */
export const RESET_MINUTES = 30;
const MAX_REQUESTS = 3;
const WINDOW_MINUTES = 15;
const RESET_PATH = "/mot-de-passe/nouveau";

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

type Reason = "change" | "forgot";

/** Envoie le lien au compte, sauf si trop de demandes viennent d'être faites. Renvoie `false` alors. */
async function sendLink(
  account: { id: string; email: string; username: string },
  reason: Reason,
  origin?: string,
): Promise<boolean> {
  const recent = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(passwordResets)
    .where(
      and(
        eq(passwordResets.accountId, account.id),
        gt(passwordResets.createdAt, sql`now() - make_interval(mins => ${WINDOW_MINUTES})`),
      ),
    );
  if ((recent[0]?.n ?? 0) >= MAX_REQUESTS) return false;

  const token = randomBytes(32).toString("base64url");
  await db.insert(passwordResets).values({
    tokenHash: digest(token),
    accountId: account.id,
    expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
  });
  await sendMail(
    passwordResetMail({
      to: account.email,
      username: account.username,
      url: `${appUrl(origin)}${RESET_PATH}?jeton=${token}`,
      minutes: RESET_MINUTES,
      reason,
    }),
  );
  return true;
}

/** Depuis le profil : le lien part à l'adresse du compte connecté. `false` : trop de demandes. */
export async function requestPasswordChange(accountId: string, origin?: string): Promise<boolean> {
  const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  return account ? sendLink(account, "change", origin) : false;
}

/** Depuis la connexion. Ne dit jamais si l'adresse correspond à un compte. */
export async function requestPasswordReset(email: string, origin?: string): Promise<void> {
  const [account] = await db
    .select()
    .from(accounts)
    .where(sql`lower(${accounts.email}) = ${email.trim().toLowerCase()}`);
  // Un bot n'a pas de vraie boîte.
  if (account && account.role !== "bot") await sendLink(account, "forgot", origin);
}

async function liveReset(token: string) {
  const [reset] = await db
    .select()
    .from(passwordResets)
    .where(
      and(
        eq(passwordResets.tokenHash, digest(token)),
        isNull(passwordResets.usedAt),
        gt(passwordResets.expiresAt, sql`now()`),
      ),
    );
  return reset;
}

/** Le lien est-il encore bon ? Pour afficher le formulaire, ou dire tout de suite qu'il a expiré. */
export async function checkPasswordReset(token: string): Promise<boolean> {
  return (await liveReset(token)) !== undefined;
}

export type ResetOutcome =
  { outcome: "done"; session: AuthResult } | { outcome: "expired" } | { outcome: "weak" };

/** Pose le nouveau mot de passe, ferme toutes les sessions, en ouvre une neuve. */
export async function resetPassword(token: string, password: string): Promise<ResetOutcome> {
  if (passwordEntropy(password) < REQUIRED_BITS) return { outcome: "weak" };
  const reset = await liveReset(token);
  if (!reset) return { outcome: "expired" };

  // Marqué utilisé d'abord, sous condition : deux envois simultanés du même lien n'en font qu'un.
  const used = await db
    .update(passwordResets)
    .set({ usedAt: sql`now()` })
    .where(and(eq(passwordResets.tokenHash, reset.tokenHash), isNull(passwordResets.usedAt)))
    .returning();
  if (used.length === 0) return { outcome: "expired" };

  const [account] = await db
    .update(accounts)
    .set({ passwordHash: hashPassword(password) })
    .where(eq(accounts.id, reset.accountId))
    .returning();
  await db.delete(sessions).where(eq(sessions.accountId, reset.accountId));
  return { outcome: "done", session: await createSession(account!) };
}
