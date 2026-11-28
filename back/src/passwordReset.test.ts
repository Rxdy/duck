import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { Transporter } from "nodemailer";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getAccountIdForToken, loginAccount, registerAccount } from "./auth.js";
import { db } from "./db.js";
import { passwordResetMail } from "./emails.js";
import { setMailTransport, type OutgoingMail } from "./mail.js";
import {
  checkPasswordReset,
  requestPasswordChange,
  requestPasswordReset,
  resetPassword,
} from "./passwordReset.js";
import { accounts, passwordResets } from "./schema.js";

// Tirés au hasard à chaque lancement : aucun mot de passe écrit dans le dépôt (il est public).
const OLD = `Ancien-${randomUUID()}-A1!`;
const NEW = `Nouveau-${randomUUID()}-B2?`;
const sent: OutgoingMail[] = [];
const created: string[] = [];

setMailTransport({
  sendMail: async (mail: OutgoingMail) => {
    sent.push(mail);
  },
} as unknown as Transporter);

beforeEach(() => {
  sent.length = 0;
});

afterAll(async () => {
  setMailTransport(null);
  if (created.length) await db.delete(accounts).where(inArray(accounts.id, created));
});

async function freshAccount() {
  const suffix = randomUUID().slice(0, 8);
  const email = `mdp-${suffix}@example.test`;
  const session = await registerAccount(`mdp-${suffix}`, email, OLD);
  const id = (await getAccountIdForToken(session.token))!;
  created.push(id);
  return { id, email, token: session.token };
}

/** Le jeton du dernier lien envoyé. */
const lastToken = () =>
  new URL(sent.at(-1)!.text.match(/https?:\S+/)![0]).searchParams.get("jeton")!;

describe("mot de passe par lien temporaire", () => {
  it("envoie le lien à une adresse connue, et rien à une adresse inconnue, sans le dire", async () => {
    const { email } = await freshAccount();
    await requestPasswordReset(email.toUpperCase(), "http://localhost:5174");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(email);
    expect(sent[0]!.text).toContain("http://localhost:5174/mot-de-passe/nouveau?jeton=");

    await requestPasswordReset("personne@example.test");
    expect(sent).toHaveLength(1);
  });

  it("change le mot de passe, ferme les anciennes sessions, et le lien ne sert qu'une fois", async () => {
    const { id, email, token: oldSession } = await freshAccount();
    expect(await requestPasswordChange(id)).toBe(true);
    const token = lastToken();
    expect(await checkPasswordReset(token)).toBe(true);

    const result = await resetPassword(token, NEW);
    expect(result.outcome).toBe("done");
    expect(await getAccountIdForToken(oldSession)).toBeUndefined();
    expect(await loginAccount(email, OLD)).toBeUndefined();
    expect(await loginAccount(email, NEW)).toBeDefined();

    expect(await checkPasswordReset(token)).toBe(false);
    expect((await resetPassword(token, `Autre-${randomUUID()}-C3!`)).outcome).toBe("expired");
  });

  it("refuse un mot de passe trop faible sans consommer le lien", async () => {
    const { id } = await freshAccount();
    await requestPasswordChange(id);
    const token = lastToken();
    expect((await resetPassword(token, "abc")).outcome).toBe("weak");
    expect(await checkPasswordReset(token)).toBe(true);
  });

  it("refuse un lien expiré", async () => {
    const { id } = await freshAccount();
    await requestPasswordChange(id);
    const token = lastToken();
    await db
      .update(passwordResets)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(passwordResets.accountId, id));
    expect(await checkPasswordReset(token)).toBe(false);
    expect((await resetPassword(token, NEW)).outcome).toBe("expired");
  });

  it("limite les demandes pour ne pas inonder une boîte", async () => {
    const { id } = await freshAccount();
    for (let i = 0; i < 3; i++) expect(await requestPasswordChange(id)).toBe(true);
    expect(await requestPasswordChange(id)).toBe(false);
    expect(sent).toHaveLength(3);
  });

  it("ne garde en base que l'empreinte du jeton", async () => {
    const { id } = await freshAccount();
    await requestPasswordChange(id);
    const [row] = await db.select().from(passwordResets).where(eq(passwordResets.accountId, id));
    expect(row!.tokenHash).not.toBe(lastToken());
  });
});

describe("l'e-mail", () => {
  it("échappe ce qui vient du joueur et donne le lien en clair", () => {
    const mail = passwordResetMail({
      to: "a@example.test",
      username: "<script>",
      url: "https://duck.test/mot-de-passe/nouveau?jeton=abc",
      minutes: 30,
      reason: "forgot",
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&#60;script&#62;");
    expect(mail.text).toContain("https://duck.test/mot-de-passe/nouveau?jeton=abc");
    expect(mail.text).toContain("30 minutes");
  });
});
