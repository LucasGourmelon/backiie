# API HTTP

Base `/api`, JSON. Erreurs : `{ "error": "message" }` avec 400 (validation), 401, 403, 404, 409 (conflit d’état), 413, 500.
Cookie de session `backyard.sid` (HttpOnly, SameSite=Lax, 12 h). Les requêtes mutantes vérifient l’en-tête `Origin` (même origine).

| Route | Rôles | Description |
|---|---|---|
| `GET /health` | public | Santé API + base |
| `GET /public/live` | public | Données du suivi public (coureurs, boucle, temps) sans identifiant interne ni compte ; cache 2 s |
| `POST /auth/login` | public (limité) | `{username,password}` → session |
| `POST /auth/logout` | connecté | Ferme la session |
| `GET /state` | connecté | Événement, coureurs (avec boucles et état), 500 derniers passages, défis, règles |
| `PATCH /event` | organisateur | Modifie la configuration |
| `POST /runners` | organisateur | Crée un coureur |
| `POST /teams` | organisateur | Crée une équipe (2–3 membres) |
| `GET /runners/import/template` | organisateur | Modèle Excel |
| `POST /runners/import` | organisateur | `{file_base64, dry_run=true, existing="skip"\|"update"}` — tout ou rien |
| `PATCH /runners/:id` | organisateur | Nom, participation, objectif, statut |
| `DELETE /runners/:id` | organisateur | Supprime une fiche sans historique (sinon 409) |
| `PUT /challenges/:lap` | organisateur | `{description}` (vide = suppression) |
| `POST /passages` | organisateur, chrono | `{runner_id, lap, point, occurred_at?, challenge_success?, confirm_duplicate?}` — arrivée : timer lancé, départ pointé et pas de doublon non confirmé (409 avec `code`) |
| `POST /passages/batch-departure` | organisateur, chrono | `{runner_ids[]}` |
| `PATCH /passages/:id` | organisateur, chrono (les siens) | `{occurred_at?, challenge_success?, correction_note}` |
| `DELETE /passages/:id[?group=1]` | organisateur ; chrono (sa dernière saisie) | Annule un passage ; `group=1` annule toute la saisie groupée (départ groupé) |
| `POST /laps/start` | organisateur, chrono | Lance la boucle courante : l'heure du clic devient le départ officiel (409 si déjà lancée) |
| `PATCH /laps/start` | organisateur, chrono | `{started_at, note}` corrige le départ officiel et celui des départs déjà pointés (audit) |
| `POST /laps/finalize` | organisateur, chrono | Clôture la boucle |

## Socket.IO

Même domaine, authentifié par le cookie de session (refus `unauthorized` sinon). Événement serveur `state:changed` `{topic, at}` après chaque écriture ; le client recharge `GET /state`.
