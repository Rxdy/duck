import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { BOT_LEVELS, isBotLevel, type BotLevel } from "./bots.js";
import { db } from "./db.js";
import { accounts } from "./schema.js";
import { publicOutfit } from "./catalog.js";
import { DEFAULT_GAME_MODE, isPaintMode, type GameMode } from "./shared.js";

/**
 * Les bots sont des comptes à part entière : même table, même Elo, mêmes
 * parties enregistrées, même classement. Ce n'est pas une coquetterie —
 * c'est ce qui leur donne une vie statistique sans écrire une seule ligne de
 * code en double, et ce qui rend impossible de les repérer dans l'interface.
 *
 * Un joueur seul doit trouver une partie tout de suite, et ne pas voir qu'il
 * l'a trouvée contre une machine.
 */
export const BOT_ROLE = "bot";

/**
 * Taille de la population. Une poignée de bots ne donne pas l'impression
 * d'un jeu habité : on en veut assez pour qu'un joueur ne recroise pas le
 * même adversaire deux soirs de suite.
 */
export const BOT_POPULATION = 120;

/**
 * Pseudos des bots : ceux de joueurs ordinaires, faits de prénoms courants et des variantes qu'on
 * voit partout (chiffres, initiale, « du » et un département). Un bot doit se lire comme un joueur.
 * Aucun conflit possible avec un humain : les pseudos ne sont pas uniques (db/init/15), chacun a
 * son code (`tag`).
 */
const FIRST_NAMES = [
  "Lucas",
  "Lea",
  "Hugo",
  "Emma",
  "Louis",
  "Chloe",
  "Nathan",

  "Theo",
  "Camille",
  "Enzo",
  "Sarah",
  "Mathis",
  "Ines",
  "Tom",
  "Jade",
  "Noah",
  "Lina",
  "Leo",
  "Zoe",
  "Jules",
  "Clara",
  "Raphael",
  "Eva",
  "Arthur",
  "Lola",
  "Gabriel",
  "Alice",
  "Adam",
  "Lucie",
  "Maxime",
  "Julie",
  "Kevin",
  "Marine",
  "Thomas",
  "Laura",
  "Antoine",
  "Pauline",
  "Nicolas",
  "Oceane",
  "Yanis",
  "Amel",
  "Karim",
  "Sofia",
  "Malo",
  "Nina",
  "Sacha",
  "Elise",
  "Robin",
  "Margaux",
];

/** Une variante de pseudo par numéro, toujours la même pour un numéro donné. */
function handle(name: string, n: number): string {
  const lower = name.toLowerCase();
  const digits = String(10 + ((n * 37 + 11) % 90));
  const initial = "BCDFGLMNPRST"[(n * 7 + 3) % 12]!;
  switch ((n * 5) % 6) {
    case 0:
      return name;
    case 1:
      return `${lower}${digits}`;
    case 2:
      return `${name}_${initial}`;
    case 3:
      return `${lower}du${digits}`;
    case 4:
      return `${lower}.${initial.toLowerCase()}`;
    default:
      return `${name}${digits}`;
  }
}

/**
 * Pseudos possibles, dans un ordre mélangé mais STABLE : deux exécutions produisent la même liste,
 * donc relancer le serveur ne recrée pas une population entièrement différente.
 */
export function botUsernames(count: number): string[] {
  const picked: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; picked.length < count && i < count * 20; i++) {
    // Pas premier : les prénoms se succèdent sans qu'un même prénom revienne en rafale.
    const name = FIRST_NAMES[(i * 17) % FIRST_NAMES.length]!;
    const candidate = handle(name, i);
    if (seen.has(candidate.toLowerCase())) continue;
    seen.add(candidate.toLowerCase());
    picked.push(candidate);
  }
  return picked;
}

/** Les anciens pseudos de bots, liés aux canards (« PlumeVif »), à remplacer (voir renameOldBots). */
const OLD_NOUNS = [
  "Plume",
  "Bec",
  "Aile",
  "Palme",
  "Duvet",
  "Colvert",
  "Eider",
  "Roseau",
  "Nenuphar",
  "Etang",
  "Mare",
  "Ricochet",
  "Sillage",
  "Couloir",
  "Dalle",
  "Pave",
  "Case",
  "Bordure",
  "Diagonale",
  "Virage",
  "Cadence",
  "Elan",
  "Foulee",
  "Remous",
  "Courant",
  "Tourbillon",
  "Berge",
  "Vasque",
  "Crete",
  "Gravier",
];
const OLD_QUALIFIERS = [
  "Vif",
  "Agile",
  "Rapide",
  "Furtif",
  "Tetu",
  "Malin",
  "Fuyant",
  "Tranquille",
  "Tenace",
  "Sournois",
  "Patient",
  "Presse",
  "Nerveux",
  "Placide",
  "Vorace",
];
export function isOldBotName(username: string): boolean {
  return OLD_NOUNS.some(
    (noun) => username.startsWith(noun) && OLD_QUALIFIERS.includes(username.slice(noun.length)),
  );
}

/**
 * Renomme les bots dont le pseudo ne vient plus de la liste actuelle (anciens noms de canard,
 * prénom retiré de FIRST_NAMES) : changer la liste suffit, la population suit au démarrage.
 */
export async function renameOldBots(): Promise<number> {
  const bots = await db.select().from(accounts).where(eq(accounts.role, BOT_ROLE));
  const current = new Set(botUsernames(bots.length * 4 + 200).map((n) => n.toLowerCase()));
  const old = bots.filter((bot) => !current.has(bot.username.toLowerCase()));
  if (old.length === 0) return 0;
  const taken = new Set(bots.map((bot) => bot.username.toLowerCase()));
  const fresh = botUsernames(bots.length * 3).filter((name) => !taken.has(name.toLowerCase()));
  await Promise.all(
    old
      .slice(0, fresh.length)
      .map((bot, i) =>
        db.update(accounts).set({ username: fresh[i]! }).where(eq(accounts.id, bot.id)),
      ),
  );
  return Math.min(old.length, fresh.length);
}

export const BOT_LEVEL_ORDER = Object.keys(BOT_LEVELS) as BotLevel[];

/**
 * Niveau déduit d'un classement : celui dont l'Elo de référence est le plus
 * proche.
 *
 * **Ce n'est plus le niveau d'un bot**, seulement une valeur de repli. Le
 * niveau est une propriété du compte (`accounts.level`, voir
 * db/init/11-bot-level.sql), fixée à la création et jamais réécrite : un bot a
 * une intelligence, il la garde. La déduire du classement revenait à lui
 * changer le cerveau à chaque victoire — un adversaire qu'on bat et qui
 * devient meilleur pour cette raison-là n'apprend rien à personne, et un
 * classement dont le mesuré bouge avec la mesure ne mesure plus rien.
 *
 * Reste utile pour un bot enregistré avant que la colonne existe, si le script
 * de reprise n'a pas encore été joué.
 */
export function levelForRating(rating: number): BotLevel {
  return BOT_LEVEL_ORDER.reduce((best, level) =>
    Math.abs(BOT_LEVELS[level].rating - rating) < Math.abs(BOT_LEVELS[best].rating - rating)
      ? level
      : best,
  );
}

/** Niveau stocké d'un compte, ou celui déduit de son classement à défaut. */
export function levelOf(account: { level: string | null; rating: number }): BotLevel {
  return isBotLevel(account.level) ? account.level : levelForRating(account.rating);
}

/**
 * Nombre de bots visé PAR NIVEAU. Le reste de la division va aux niveaux les
 * plus faibles : c'est là que se trouvent la plupart des joueurs, donc là que
 * le matchmaking a le plus besoin de choix.
 */
export function quotaPerLevel(target: number): Record<BotLevel, number> {
  const base = Math.floor(target / BOT_LEVEL_ORDER.length);
  const remainder = target % BOT_LEVEL_ORDER.length;
  return Object.fromEntries(
    BOT_LEVEL_ORDER.map((level, index) => [level, base + (index < remainder ? 1 : 0)]),
  ) as Record<BotLevel, number>;
}

/**
 * Les niveaux à créer pour que la population couvre TOUTE l'échelle : un
 * élément par bot manquant. Fonction pure, testable sans base — c'est elle qui
 * décide, la base ne fait qu'exécuter.
 *
 * Le « compléter jusqu'à N » d'avant avait un défaut qu'on ne voyait qu'après
 * coup : il ne comptait que le TOTAL. Une population née à quatre niveaux
 * restait donc à quatre niveaux pour toujours, même après l'ajout d'un
 * cinquième — le compte y était, rien n'était créé. Le haut du classement
 * plafonnait net au sommet des experts (1540 en pratique, jitter compris), et
 * ajouter le niveau « impossible » n'y changeait rien tant qu'on ne repartait
 * pas d'une base vierge.
 *
 * D'où le comptage par NIVEAU. `target` est donc un ordre de grandeur, pas un
 * plafond : un niveau ajouté fait grandir la population d'un quota, et des
 * bots déjà en surnombre à leur niveau y restent. On ne déclasse jamais un bot
 * existant pour tenir un total — il a un pseudo, un historique et une place au
 * classement, tout ça pour un chiffre rond.
 */
export function planPopulation(
  existing: { level: string | null; rating: number }[],
  target: number,
): BotLevel[] {
  const quota = quotaPerLevel(target);
  const counts = new Map<BotLevel, number>(BOT_LEVEL_ORDER.map((level) => [level, 0]));
  for (const account of existing) {
    const level = levelOf(account);
    counts.set(level, counts.get(level)! + 1);
  }

  return BOT_LEVEL_ORDER.flatMap((level) =>
    Array<BotLevel>(Math.max(0, quota[level] - counts.get(level)!)).fill(level),
  );
}

/**
 * Complète la population de bots pour que chaque niveau ait son quota (voir
 * planPopulation). Idempotent : relancer le serveur ne crée rien de plus une
 * fois l'échelle couverte. Renvoie le nombre de comptes créés.
 *
 * Best-effort — un serveur de jeu doit démarrer même sans base (voir db.ts).
 */
export async function ensureBotPopulation(target = BOT_POPULATION): Promise<number> {
  const existing = await db.select().from(accounts).where(eq(accounts.role, BOT_ROLE));
  const missing = planPopulation(existing, target);

  const taken = new Set(existing.map((a) => a.username.toLowerCase()));
  const candidates = botUsernames(target * 2 + missing.length).filter(
    (name) => !taken.has(name.toLowerCase()),
  );
  const rows = missing.slice(0, candidates.length).map((level, index) => ({
    username: candidates[index]!,
    // Adresse et mot de passe inutilisables : un bot ne se connecte jamais,
    // ces colonnes existent pour les humains.
    email: `${candidates[index]!.toLowerCase()}@bots.invalid`,
    passwordHash: `bot:${randomUUID()}`,
    // Même identifiant anonyme que les humains : c'est lui qui relie une
    // partie enregistrée à un compte (voir rating.ts#applyMatchRatings), donc
    // les statistiques et le classement des bots marchent sans code dédié.
    anonId: `bot-${randomUUID()}`,
    // Classement de DÉPART seulement : il bouge ensuite avec les résultats,
    // sans jamais toucher au niveau ci-dessous.
    rating: jitteredRating(BOT_LEVELS[level].rating, existing.length + index),
    paintRating: jitteredRating(BOT_LEVELS[level].paintRating, existing.length + index),
    role: BOT_ROLE,
    level,
  }));

  if (rows.length > 0) await db.insert(accounts).values(rows).onConflictDoNothing();
  await renameOldBots();
  await calibratePaintRatings();
  return rows.length;
}

/**
 * Donne aux bots qui n'en ont pas encore (créés avant le Coloriage) leur classement de départ au
 * Coloriage, celui de leur niveau (bots.ts#BOT_LEVELS, `paintRating`) avec le même bruit qu'au
 * classement des bases. Rien à faire au démarrage suivant : seuls les NULL sont touchés.
 */
export async function calibratePaintRatings(): Promise<number> {
  const pending = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.role, BOT_ROLE), isNull(accounts.paintRating)))
    .orderBy(asc(accounts.createdAt));
  await Promise.all(
    pending.map((bot, index) =>
      db
        .update(accounts)
        .set({ paintRating: jitteredRating(BOT_LEVELS[levelOf(bot)].paintRating, index + 1) })
        .where(eq(accounts.id, bot.id)),
    ),
  );
  return pending.length;
}

/**
 * Écart maximal appliqué au classement de départ d'un bot.
 *
 * Sans ce bruit, les 120 bots se répartissent sur CINQ valeurs exactes (200,
 * 600, 1000, 1400, 1800) : un classement où vingt-quatre joueurs partagent le
 * même score au point près se lit immédiatement comme fabriqué. Le bruit reste
 * déterministe — même population d'une exécution à l'autre.
 *
 * Il ne s'applique qu'au classement de DÉPART. Ensuite le bot est classé par
 * ses résultats comme n'importe qui, sans plancher ni plafond : c'est ce qui
 * fait vivre le haut du tableau.
 */
const RATING_JITTER = 140;

function jitteredRating(base: number, seed: number): number {
  // Générateur simple et reproductible : deux exécutions donnent la même
  // population, ce qui évite de recréer un serveur entièrement différent à
  // chaque redémarrage.
  const pseudoRandom = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;
  const offset = Math.round((pseudoRandom * 2 - 1) * RATING_JITTER);
  return Math.max(50, base + offset);
}

export interface BotOpponent {
  username: string;
  anonId: string;
  level: BotLevel;
  rating: number;
  outfit: string[];
}

/**
 * Adversaire artificiel dont le classement est le plus proche de `rating`,
 * choisi au hasard parmi les quelques plus proches — sinon un joueur donné
 * retomberait toujours sur le même bot. `exclude` évite de servir deux fois
 * le même dans une partie à trois ou quatre.
 */
export async function pickBotOpponents(
  rating: number,
  count: number,
  mode: GameMode = DEFAULT_GAME_MODE,
): Promise<BotOpponent[]> {
  if (count <= 0) return [];

  // Le classement du mode joué : au Coloriage, les bots n'ont pas la même force qu'aux bases.
  const column = isPaintMode(mode) ? accounts.paintRating : accounts.rating;
  const pool = await db
    .select()
    .from(accounts)
    .where(eq(accounts.role, BOT_ROLE))
    .orderBy(asc(sql`abs(coalesce(${column}, 0) - ${rating})`))
    .limit(Math.max(count * 4, 8));

  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
  return shuffled.map((bot) => ({
    username: bot.username,
    anonId: bot.anonId ?? `bot-${bot.id}`,
    // Le niveau du COMPTE, pas une déduction de son classement : c'est son
    // intelligence, elle ne change pas parce qu'il vient de gagner.
    level: levelOf(bot),
    rating: isPaintMode(mode) ? (bot.paintRating ?? 0) : bot.rating,
    outfit: publicOutfit(bot.outfit),
  }));
}
