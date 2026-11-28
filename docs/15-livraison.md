# 15. Livraison : branches, construction, promotion

## Le chemin du code

```
feature/…, fix/…, ci/…  ──PR──▶  dev  ──PR──▶  staging  ──PR──▶  main
                                (build)      (promotion)      (promotion = production)
```

| Branche | Reçoit | Puis | Environnement |
|---|---|---|---|
| `dev` | une branche enfant (`feature/*`, `fix/*`, `ci/*`...), jamais `staging` ni `main` | **construction** des images | aucun (intégration) |
| `staging` | `dev` uniquement | **promotion** des images de `dev` | recette, https://duck-staging.rxdy.fr |
| `main` | `staging` uniquement | **promotion** des images de `staging` | production, https://duck.rxdy.fr |

- Toujours par pull request, CI verte obligatoire (protection GitHub des trois branches, administrateurs
  compris). Pas de push ni de commit direct ; les hooks locaux (`scripts/git-hooks/`) le rappellent aussi.
- La CI vérifie d'abord d'où vient la pull request (« Branche source autorisée », `ci.yml`) : une PR qui saute
  une étape (une branche enfant vers `main`, `dev` vers `main`...) reste bloquée.

## Construire une fois, promouvoir ensuite

- **Fusion dans `dev`** (`build.yml`) : seule construction. Images `ghcr.io/rxdy/duck-front` et `duck-back`,
  `amd64` et `arm64`, étiquetées `dev`, `sha-<commit>` et `tree-<empreinte>`. L'empreinte est l'arbre Git du
  code (`git rev-parse HEAD^{tree}`) : la même pour tous les commits qui portent exactement ce code.
- **Fusion dans `staging`** (`promote.yml`) : l'image `tree-…` du code fusionné reçoit l'étiquette `staging`.
- **Fusion dans `main`** (`promote.yml`) : la même image reçoit `latest` (Watchtower la déploie) et le commit de
  `main` (pour `release.yml`).
- Rien n'est jamais reconstruit après `dev`. Comme `staging` ne reçoit que `dev` et `main` que `staging`, le code
  qui arrive est exactement celui qui a été construit. S'il ne l'est pas (conflit résolu dans la PR, modification
  directe), aucune image ne correspond et la promotion échoue : on repasse par une branche enfant et `dev`.
- Les versions (`make release V=X.Y.Z`, `release.yml`) posent une étiquette de version sur les images de `main`.

## Pourquoi pas de « branche à jour » obligatoire sur staging et main

Sur `dev`, la protection exige qu'une PR soit à jour : une branche enfant récupère `dev` avant d'être fusionnée.
Sur `staging` et `main`, non : chaque fusion y crée un commit que `dev` n'a pas, et exiger « à jour »
obligerait à fusionner `staging` dans `dev`, ce qui casserait le sens unique. L'arbre fusionné reste celui de
`dev`, puisque rien d'autre n'arrive sur `staging` ni sur `main`.

## La recette sur le Pi

`docker-compose.staging.yml` : même pile que la production (base, serveur, front), avec sa propre base, son
domaine (`duck-staging.rxdy.fr`, couvert par le DNS `*.rxdy.fr`) et l'étiquette `staging` que Watchtower suit.
À lancer une fois sur le Pi :

```bash
cp .env.example .env.staging    # un vrai mot de passe, différent de la production
docker compose --env-file .env.staging -f docker-compose.staging.yml up -d
```

## Avant une promotion vers main

Sauvegarder la base de production :

```bash
docker exec duck-db-prod pg_dump -U duck -d duck -Fc > ~/duck-$(date +%Y%m%d-%H%M).dump
```
