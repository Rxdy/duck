# Coloriage

Mode principal depuis le 28/11/2026. Duel et FFA restent dans le code mais sont désactivés (voir
« Remettre Duel et FFA »).

## Règles

- Mêmes déplacements qu'ailleurs : une case par appui, un pas = 180 ms, imposé par le serveur.
- **On ne traverse personne** : un canard occupe sa case. Personne ne touche personne, pas de renvoi au départ.
- **Colorier** : entrer 3 fois sur une case la colorie (1/3, 2/3, 3/3). Rester dessus ne compte pas.
  Un aller-retour entre deux cases (A, B, A, B, A, B) colorie les deux en six pas, comme n'importe
  quel trajet : il n'y a pas de raccourci.
- **Une case à 3/3 est acquise jusqu'à la fin** : personne ne l'efface.
- **Effacer** : un adversaire qui entre sur une case à 1/3 ou 2/3 la fait repasser à 1/3 de *sa*
  couleur.
- **Fermer une zone** : des cases voisines qui ne sont pas à toi, entièrement entourées par tes
  cases, se colorient à ta couleur, sauf celles déjà acquises par un autre. **Les murs ne ferment
  rien** : ils font partie de la zone, et une zone qui touche le bord de la carte reste ouverte. Un
  trait d'un mur à l'autre ne donne donc rien ; un bloc de murs à l'intérieur d'un cadre ne
  l'empêche pas de se fermer.
  Un canard qui s'y trouve ne l'empêche pas : elle prend la couleur de celui qui l'a entourée.
  Une zone qui contient le départ d'un adversaire ne se ferme jamais (on ne prend pas une base en
  l'encerclant) ; son propre départ peut être dans son cadre.
- **Remplissage** : 0,5 s après la case qui ferme le cadre (`FILL_DELAY_MS`), la zone se colorie en
  vague depuis cette case, chaque case grandissant avec un petit rebond (sans animation si
  « mouvement réduit » est activé).
- **Les départs se colorient comme les autres cases** (décision du 28/11) ; ils se repèrent à un
  liseré à la couleur du joueur.
- **Fin** : au bout de 5 minutes, ou dès qu'il ne reste plus de gris. La plus grande part de la carte
  gagne ; deux joueurs à égalité en tête, personne ne gagne (« Égalité »).
- Affichage : chrono, part grise, part de chaque joueur en pourcentage.
- Rendu d'une case (choisi le 28/11) : « hachures sur fondu ». 1/3 = teinte pâle et hachures espacées,
  2/3 = hachures serrées, 3/3 = aplat (`front/src/lib/paintLayer.ts`).

Code : `back/src/game-engine/paint.ts` (règles, fonctions pures), `back/src/room.ts` (chrono, fin),
`back/src/bots.ts#choosePaintDirection`, `back/src/paintMaps.ts` (cartes).

## Cartes

Générées à chaque partie, jamais dessinées à la main :

- Surface proportionnelle au nombre de joueurs : environ **250 cases à colorier par joueur**
  (`CELLS_PER_PLAYER`), soit 29×23 à deux et 37×37 à quatre.
- **Équitables par construction** : tout ce qui est posé est recopié par rotation (180° à deux, 90° à
  quatre), points de départ compris.
- Petits blocs de murs épars (12 % de la surface), jamais collés à un départ, et toutes les cases
  reliées.

Mesuré entre bots (30 cartes par cas) : la carte est entièrement coloriée en **2 min 40 à deux, 3 min
30 à quatre** (médianes). Les bots ne visent pas les fermetures exprès ; des joueurs qui les visent
finiront plus vite. À 150 cases par joueur, tout était fini en 1 min 45 : les 5 minutes ne servaient
à rien.

## Bots

`back/src/paintBots.ts`, niveau par niveau (`bots.ts#BOT_LEVELS`). Au Coloriage, aucun bot ne
dépasse 4 pas par seconde (250 ms) : un humain ne tient pas plus vite, au téléphone encore moins.
La difficulté vient de la stratégie.

| Niveau | Pas | Jeu | Classement de départ |
|---|---|---|---|
| Débutant | 480 ms | colorie à côté, hésite parfois | 150 |
| Apprenti | 420 ms | colorie à côté, hésite rarement | 450 |
| Intermédiaire | 370 ms | colorie à côté | 750 |
| Confirmé | 330 ms | ferme des cadres jusqu'à 5×5 | 1050 |
| Avancé | 300 ms | cadres jusqu'à 6×6, coupe à 2 cases | 1350 |
| Expert | 270 ms | cadres jusqu'à 7×7, coupe à 3 cases | 1650 |
| Impossible | 250 ms | cadres jusqu'à 9×9, coupe à 5 cases | 1950 |

Un cadre est choisi pour son rendement (cases gagnées par pas, trajet compris) ; le bot ne
travaille que les cases du tour qui manquent. « Couper » = effacer la case à 2/3 qui fermerait un
cadre adverse ; effacer n'importe quelle case entamée enlisait la partie. À vitesse égale, les
cadres battent le coloriage à côté 8 fois sur 8. Banc : `npx tsx src/paintBots.bench.ts [n]`.
Chaque niveau bat le précédent presque à tous les coups : le banc ne mesure que l'ordre, les
écarts sont bornés à 300 points (85 % de victoires attendues). Pseudos : prénoms courants et
variantes (`botAccounts.ts#FIRST_NAMES`) ; un bot dont le nom n'est plus dans la liste est
renommé au démarrage.

## Classement

Le Coloriage a son propre classement (`accounts.paint_rating`, migration 20), séparé de celui des
bases ; c'est lui qu'affichent la page Classement et les amis. Les humains y partent de 0 ; les
bots reçoivent au démarrage le classement de leur niveau (±140 de bruit).

**Séries de victoires** (`rating.ts#streakBoost`, `streakTarget`) : tant qu'un joueur enchaîne les
victoires, le matchmaking lui cherche des bots plus forts (+150 points par victoire, jusqu'à +450)
et ses gains sont multipliés (jusqu'à ×5) ; une défaite remet la série à zéro. Mesuré en
simulation (vrai calcul, vrais bots) : sans les séries, un joueur qui vaut 1 950 n'est qu'à 1 400
après 150 parties ; avec, chaque niveau rejoint le sien en 50 à 80 parties, puis gagne environ
une partie sur deux. Un classement ne peut pas s'emballer : un bot qui gagne toujours plafonne à
environ 600 points au-dessus de sa victime.

## Parties perso

Le salon se règle à la main (`back/src/lobby.ts`, `front/src/pages/Lobby.vue`) :

- des **équipes en sections**, chacune son nom et sa couleur : Alpha (rouge), Beta (cyan), Charlie
  (ambre), Delta (vert), Echo, Foxtrot, Golf, Hotel. « Ajouter une équipe » en crée une (avec une
  place) ; la corbeille la supprime, ses joueurs passent dans une autre équipe ;
- **chaque bot a son niveau**, choisi sur sa ligne ; un bot ajouté reprend le dernier niveau choisi ;
- des **places** (2 à 8 au total), ajoutées dans une équipe : un joueur, un bot ou une place libre ;
- on **glisse une place** d'une équipe à l'autre (poignée à gauche de la ligne, souris ou doigt) ;
  une liste cachée fait la même chose au clavier ;
- raccourci « Chacun pour soi » : une équipe par place.

Toute composition est possible (1v4, 2v2v2v2...). Pour lancer : toutes les places prises et au
moins deux équipes non vides. En équipe, les coéquipiers partagent couleur, cases, passages et
score ; ils ne s'effacent pas. Les départs forment un anneau de 8 positions (coins et milieux de
bord) ; une équipe y occupe des positions qui se suivent. 4 et 8 places en équipes égales sont
exactement équitables, les autres compositions le sont au mieux. Les parties perso ne comptent
pas au classement.

## Remettre Duel et FFA

Ajouter le mode à `ENABLED_MODES` dans `back/src/shared.ts` et dans `front/src/lib/modes.ts`. Les cartes
du mode reviennent d'elles-mêmes sur la page Jouer.

## Pas encore fait

- Équipes (2v2) : les règles s'y prêtent (le propriétaire deviendrait l'équipe).
- Tutoriel et entraînement : ils enseignent encore les bases.
- Le Coloriage à 4 n'a été essayé qu'en simulation, pas dans le navigateur (il demande un compte).
