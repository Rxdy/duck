/** Les pages rangées sous le profil (pages/Profile.vue), sur téléphone comme sur ordinateur. */
export interface ProfileEntry {
  to: string;
  label: string;
  description: string;
  icon: string;
}

export interface ProfileSection {
  title: string;
  entries: ProfileEntry[];
}

const ACCOUNT: ProfileSection[] = [
  {
    title: "Mon canard",
    entries: [
      {
        to: "/canard",
        label: "Garde-robe",
        description: "Accessoires et tenues",
        icon: "ri-t-shirt-line",
      },
    ],
  },
  {
    title: "Mon compte",
    entries: [
      {
        to: "/compte",
        label: "Mon compte",
        description: "Pseudo, code joueur, e-mail",
        icon: "ri-user-line",
      },
      {
        to: "/amis",
        label: "Amis",
        description: "Ma liste et les demandes",
        icon: "ri-group-line",
      },
    ],
  },
  {
    title: "Ma progression",
    entries: [
      {
        to: "/compte/parties",
        label: "Mes parties",
        description: "Statistiques et historique",
        icon: "ri-history-line",
      },
    ],
  },
  {
    title: "Sécurité",
    entries: [
      {
        to: "/compte/mot-de-passe",
        label: "Mot de passe",
        description: "Le changer par un lien envoyé par e-mail",
        icon: "ri-lock-password-line",
      },
    ],
  },
];

const GUEST: ProfileSection[] = [
  {
    title: "Compte",
    entries: [
      {
        to: "/inscription",
        label: "S'inscrire",
        description: "Garder sa progression",
        icon: "ri-user-add-line",
      },
      {
        to: "/connexion",
        label: "Se connecter",
        description: "J'ai déjà un compte",
        icon: "ri-login-box-line",
      },
    ],
  },
];

const GAME: ProfileSection = {
  title: "Le jeu",
  entries: [
    {
      to: "/options",
      label: "Options",
      description: "Son, commandes, accessibilité",
      icon: "ri-settings-3-line",
    },
    {
      to: "/credits",
      label: "Crédits",
      description: "Qui a fait Duck",
      icon: "ri-information-line",
    },
  ],
};

export const profileSections = (signedIn: boolean): ProfileSection[] => [
  ...(signedIn ? ACCOUNT : GUEST),
  GAME,
];
