# Backyard de l’ENSIIE — BACK'IIE

Application web pour organiser une course « Backyard » : chronométrage, suivi en direct, suivi des passages et administration.

- Front : React 18 + TypeScript + Vite (`web/`)
- Back : Node.js ≥ 22.5, Express, Socket.IO, SQLite (`node:sqlite`) (`server/`)

## Installation

```bash
npm install
cp .env.example .env      # facultatif en dev
INITIAL_ADMIN_USERNAME=organisateur INITIAL_ADMIN_PASSWORD='un-mot-de-passe-de-14+' npm run dev   # Vite sur :5173 (proxy /api et /socket.io) + serveur sur :1443
```

Mode « watch » (équivalent de `yarn encore watch`) : reconstruit `web/dist` à chaque modification du front et relance le serveur à chaque modification du back ; l'appli est servie sur :1443 et il suffit de recharger la page.

```bash
npm run watch
```

Le fichier `.env` à la racine est lu automatiquement par `npm run dev`, `npm run watch` et `npm start`.

Production :

```bash
npm ci && npm run build
SESSION_SECRET=$(openssl rand -hex 32) INITIAL_ADMIN_USERNAME=organisateur \
INITIAL_ADMIN_PASSWORD='un-mot-de-passe-de-14+' npm start   # sert web/dist sur :1443
```

## Variables d’environnement

| Variable | Rôle |
|---|---|
| `PORT` | Port HTTP (1443) |
| `SQLITE_PATH` | Fichier SQLite (`./data/backyard.sqlite`) |
| `SESSION_SECRET` | ≥ 32 caractères, obligatoire en production |
| `COOKIE_SECURE` | `true` derrière HTTPS |
| `INITIAL_ADMIN_USERNAME` / `INITIAL_ADMIN_PASSWORD` | Compte du profil organisateur, créé au démarrage s’il n’existe pas (mot de passe ≥ 14 caractères) |
| `INITIAL_CHRONO_USERNAME` / `INITIAL_CHRONO_PASSWORD` | Compte du profil chronométrage, idem |
| `RUNNERS_IMPORT_FILE` | Chemin du fichier Excel chargé au démarrage |

## Coureurs : `coureurs-import.xlsx`

Au démarrage, le serveur lit `coureurs-import.xlsx` (chemin passé, `RUNNERS_IMPORT_FILE`, `./` puis `../`) et **crée uniquement les dossards absents**. Colonnes : `Dossard`, `Nom`, `Équipe` (vide = solo), `Boucles`. Le fichier livré ne contient que les en-têtes : remplace-le par ta liste avant de construire l’image Docker. L’écran « Organisation » permet aussi un import avec aperçu (`/api/runners/import`).

## Docker

```bash
docker compose up -d --build                         # production, volume nommé pour SQLite
docker compose -f docker-compose.dev.yml up          # développement avec rechargement à chaud
```

Le `docker-compose.yml` lit un fichier `.env` (voir `.env.example`).

## Sauvegarde

Arrêter le serveur, copier le fichier SQLite (et ses éventuels fichiers `-journal`). Tester la restauration avant la course.

## Remarques

- **Profils types** : un seul compte actif par profil (`organisateur`, `chrono`), créé depuis l’environnement. Aucune interface ne permet de créer des comptes ni de changer un mot de passe : pour le modifier, change la variable d’environnement et recrée le compte (supprime la ligne dans `app_users` ou la base). Plus de comptes participant ni de SSO.
- **Sessions** de 24 h, prolongées à chaque requête.
- Départ officiel : c’est l’heure réelle du clic sur « Démarrer le timer » (boucle 1) ou du lancement de la boucle suivante. Aucun départ ne peut être pointé avant ; l’heure « prévue » des paramètres est indicative. Une correction est possible (motif obligatoire, tracée).
- Une arrivée exige un timer lancé et un départ pointé pour la boucle ; un doublon demande confirmation (contrôlé côté serveur). La finalisation exige un timer lancé.
- Si une boucle est dépassée de plus de 2 min (serveur interrompu), la clôture automatique est suspendue et une alerte demande une finalisation manuelle.
- **Pages sans connexion** : `/` (accueil, suivi public pour les visiteurs ; le personnel se connecte sur `/connexion`), `/live` (même suivi) et `/ecran` (écran de salle 16:9 sans défilement, à projeter). Elles affichent noms, dossards, équipes et temps des coureurs : à annoncer aux participants. Le QR code `web/public/qr-live.png` pointe vers `https://backiie.iiens.net` (remplace-le en gardant le nom ; l’adresse affichée est la constante `PUBLIC_HOST` de `web/src/lib.ts`).
- Le minuteur n’existe que sur « Course en direct », jamais sur le poste chrono.
- La migration `002_remove_betting.sql` supprime les tables de paris/portefeuille et convertit d’anciens comptes `parieur`/`barman` en `participant`. Les colonnes `odds_margin`, `drink_cost`, `bets_open` de `event_config` restent en base, inutilisées.

Documentation de l’API : [`docs/API.md`](docs/API.md).
# backiie
