import type { OutgoingMail } from "./mail.js";

/**
 * Les e-mails du jeu, mis en forme pour les messageries : mise en page en tableaux, styles écrits
 * sur chaque balise (beaucoup de messageries retirent les feuilles de style), aucune image
 * externe (souvent bloquée par défaut). Couleurs de l'interface « Ardoise » : fond sombre, un seul
 * accent cyan, celui des boutons du jeu. Toujours une version texte, pour les messageries qui
 * n'affichent pas le HTML et pour les filtres anti-spam.
 */
const COLORS = {
  page: "#0f1218",
  card: "#171c25",
  line: "#262d3a",
  ink: "#e6e9ef",
  soft: "#9aa3b2",
  accent: "#7dd3fc",
  accentInk: "#0b1220",
};
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface ActionMail {
  to: string;
  subject: string;
  /** Une ligne courte, lue dans l'aperçu de la boîte de réception. */
  preview: string;
  title: string;
  paragraphs: string[];
  action: { label: string; url: string };
  /** Sous le bouton : durée de validité, quoi faire si on n'a rien demandé. */
  notes: string[];
}

function actionMail(mail: ActionMail): OutgoingMail {
  const url = escape(mail.action.url);
  const paragraphs = mail.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font:16px/1.55 ${FONT};color:${COLORS.ink};">${escape(p)}</p>`,
    )
    .join("");
  const notes = mail.notes
    .map(
      (n) =>
        `<p style="margin:0 0 8px;font:13px/1.5 ${FONT};color:${COLORS.soft};">${escape(n)}</p>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escape(mail.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escape(mail.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page};">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
      <tr><td style="padding:0 4px 16px;font:bold 22px ${FONT};color:${COLORS.ink};letter-spacing:0.5px;">Duck</td></tr>
      <tr><td style="background:${COLORS.card};border:1px solid ${COLORS.line};border-radius:16px;padding:28px 24px;">
        <h1 style="margin:0 0 16px;font:bold 22px/1.3 ${FONT};color:${COLORS.ink};">${escape(mail.title)}</h1>
        ${paragraphs}
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
          <tr><td style="border-radius:12px;background:${COLORS.accent};">
            <a href="${url}" style="display:inline-block;padding:14px 26px;font:bold 16px ${FONT};color:${COLORS.accentInk};text-decoration:none;border-radius:12px;">${escape(mail.action.label)}</a>
          </td></tr>
        </table>
        ${notes}
        <p style="margin:16px 0 0;font:12px/1.5 ${FONT};color:${COLORS.soft};">Le bouton ne marche pas ? Copie ce lien dans ton navigateur :<br><a href="${url}" style="color:${COLORS.accent};word-break:break-all;">${url}</a></p>
      </td></tr>
      <tr><td style="padding:16px 4px 0;font:12px/1.5 ${FONT};color:${COLORS.soft};">Cet e-mail a été envoyé automatiquement par Duck, merci de ne pas y répondre.</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    mail.title,
    "",
    ...mail.paragraphs,
    "",
    `${mail.action.label} : ${mail.action.url}`,
    "",
    ...mail.notes,
    "",
    "Cet e-mail a été envoyé automatiquement par Duck, merci de ne pas y répondre.",
  ].join("\n");

  return { to: mail.to, subject: mail.subject, html, text };
}

/**
 * Le lien pour choisir un nouveau mot de passe. `reason` : demandé depuis le profil (« changer »)
 * ou depuis la connexion (« oublié »), pour que le joueur reconnaisse ce qu'il a fait.
 */
export function passwordResetMail(options: {
  to: string;
  username: string;
  url: string;
  minutes: number;
  reason: "change" | "forgot";
}): OutgoingMail {
  const asked =
    options.reason === "change"
      ? "Tu as demandé à changer ton mot de passe depuis ton profil."
      : "Quelqu'un, sans doute toi, a demandé à réinitialiser le mot de passe de ton compte.";
  return actionMail({
    to: options.to,
    subject: "Ton lien pour choisir un nouveau mot de passe",
    preview: `Valable ${options.minutes} minutes, une seule fois.`,
    title: `Bonjour ${options.username},`,
    paragraphs: [asked, "Clique sur le bouton pour choisir ton nouveau mot de passe."],
    action: { label: "Choisir mon mot de passe", url: options.url },
    notes: [
      `Ce lien est valable ${options.minutes} minutes et ne sert qu'une fois.`,
      "Tu n'as rien demandé ? Ignore cet e-mail : ton mot de passe ne change pas.",
    ],
  });
}
