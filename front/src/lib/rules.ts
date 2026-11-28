/** Les règles, telles que le serveur les applique (voir back/src/game-engine/game.ts). */
export const RULES: { icon: string; title: string; text: string }[] = [
  {
    icon: "ri-gamepad-line",
    title: "Se déplacer",
    text: "Une case par appui. Contre un mur, le canard se tourne sans avancer.",
  },
  {
    icon: "ri-flag-fill",
    title: "Marquer",
    text: "Entre sur la base d'un adversaire : +3 points, puis retour chez toi.",
  },
  {
    icon: "ri-flashlight-fill",
    title: "Toucher",
    text: "Fonce sur un adversaire : il retourne chez lui et tu lui voles 1 point.",
  },
  {
    icon: "ri-shield-fill",
    title: "Immunité",
    text: "Après un retour à la base, 1,5 s sans pouvoir toucher ni être touché.",
  },
  { icon: "ri-trophy-fill", title: "Gagner", text: "Le premier à 15 points remporte la partie." },
];

/** Les règles du Coloriage (voir back/src/game-engine/paint.ts). */
export const PAINT_RULES: typeof RULES = [
  {
    icon: "ri-gamepad-line",
    title: "Se déplacer",
    text: "Une case par appui. On ne traverse ni les murs ni les autres canards.",
  },
  {
    icon: "ri-brush-fill",
    title: "Colorier",
    text: "Entre 3 fois sur une case pour la colorier. Une case coloriée l'est jusqu'à la fin.",
  },
  {
    icon: "ri-eraser-fill",
    title: "Effacer",
    text: "Une case à 1/3 ou 2/3 d'un adversaire repasse à 1/3 de ta couleur quand tu y entres.",
  },
  {
    icon: "ri-shape-fill",
    title: "Fermer",
    text: "Entoure une zone avec tes cases : un instant après, tout ce qui n'est pas colorié dedans devient à toi, même si un canard s'y trouve. Les murs ne ferment rien, il faut un vrai cadre. Une zone qui contient un départ ne se ferme pas.",
  },
  {
    icon: "ri-timer-fill",
    title: "Gagner",
    text: "La partie finit au bout de 5 minutes, ou dès que toute la carte est coloriée. La plus grande part gagne.",
  },
];
