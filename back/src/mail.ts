import nodemailer, { type Transporter } from "nodemailer";

/**
 * Envoi des e-mails du jeu (liens de mot de passe...). Le transport vient de SMTP_URL
 * (`smtp://utilisateur:motdepasse@hote:port`, ou `smtps://` en TLS) ; en développement, la boîte de
 * test Mailpit du docker-compose (smtp://localhost:1035, lecture sur http://localhost:8035).
 *
 * Sans SMTP_URL, rien ne part : le message est écrit dans le journal du serveur, lien compris. Le
 * jeu reste utilisable en local sans rien configurer ; en production, SMTP_URL est obligatoire.
 */
export interface OutgoingMail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const FROM = process.env.MAIL_FROM ?? "Duck <ne-pas-repondre@duck.local>";

let transport: Transporter | null | undefined;
function transporter(): Transporter | null {
  if (transport === undefined) {
    const url = process.env.SMTP_URL;
    transport = url ? nodemailer.createTransport(url) : null;
  }
  return transport;
}

/** L'envoi est configuré : SMTP_URL défini (ou un transport posé par les tests). */
export function mailEnabled(): boolean {
  return transporter() !== null;
}

/** Remplace le transport (tests). `null` : pas d'envoi, journal seulement. */
export function setMailTransport(next: Transporter | null): void {
  transport = next;
}

export async function sendMail(mail: OutgoingMail): Promise<void> {
  const current = transporter();
  if (!current) {
    console.info(
      `[e-mail non envoyé, SMTP_URL absent] à ${mail.to} : ${mail.subject}\n${mail.text}`,
    );
    return;
  }
  await current.sendMail({ from: FROM, ...mail });
}

/** L'adresse du site, pour les liens des e-mails (APP_URL), sans barre finale. */
export function appUrl(fallback?: string): string {
  return (process.env.APP_URL ?? fallback ?? "http://localhost:5173").replace(/\/+$/, "");
}
