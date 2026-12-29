# LAN STDID

Le site de la LAN entre potes : chacun ouvre l'adresse dans son navigateur, crée son profil
(pseudo + avatar), télécharge les jeux de la LAN et suit les trophées et le classement.
Ça marche aussi sur téléphone (pratique pour les quêtes IRL).

```
lan-launcher/
├── server/     → tourne sur le PC de l'organisateur (c'est tout ce qu'il faut)
│   ├── config.json   nom de la LAN, port, mot de passe admin
│   ├── games.json    liste des jeux de la LAN
│   ├── games/        les .zip des jeux (+ games/covers/ pour les jaquettes)
│   ├── data/         profils, avatars, trophées (créé automatiquement)
│   ├── web/          le site des joueurs
│   └── public/       le panneau admin (/admin/)
└── launcher/   → (optionnel) appli Windows qui installe les jeux automatiquement
```

## Comment ça marche

1. L'orga lance le **serveur** sur son PC.
2. Les joueurs ouvrent `http://<ip-du-pc-orga>:8765` (adresse affichée dans la console du serveur).
3. Chacun crée son profil. Sur un autre appareil (ex. téléphone), on choisit son profil existant.
4. Onglet **Jeux** :
   - **jeux LAN** : bouton « Télécharger » (le .zip vient du PC de l'orga, donc rapide),
     puis on extrait et on lance le .exe indiqué sur la carte ;
   - **jeux Steam** : « Installer » / « Jouer » ouvrent Steam (un rappel indique que Steam doit être lancé) ;
   - **jeux externes** (ex. Minecraft) : lien vers leur page de téléchargement officielle.
   - Si tu remplaces un zip et changes sa `version`, ceux qui l'avaient téléchargé voient « Nouvelle version ».
5. Onglets **Classement** et **Trophées** : mis à jour toutes les 15 s, avec une notification quand on gagne un trophée.

## Mise en route (organisateur)

Pré-requis sur le PC de l'orga : [Node.js LTS](https://nodejs.org) et [Git](https://git-scm.com/download/win).
Les joueurs n'ont besoin que du launcher ou d'un navigateur.

1. Une seule fois, récupère le projet avec Git (pas en .zip, sinon pas de mise à jour automatique) :

   ```bash
   git clone https://github.com/Roolex69310/lan-stdid
   ```

2. Double-clique sur **`Lancer le serveur.bat`** (à la racine du projet). À chaque lancement, il :
   - récupère la dernière version de `main` (`git pull`) ;
   - installe les dépendances (`npm install`) ;
   - propose d'arrêter un ancien serveur resté ouvert en arrière-plan ;
   - démarre le serveur et affiche l'adresse du site. **Garde la fenêtre ouverte** pendant la LAN.

   (À la main : `cd server`, `npm install`, `npm start`.)

Les données (profils, trophées, gages…) sont dans `server/data/` du dossier d'où le serveur est lancé.

- **Pare-feu** : au premier lancement, Windows demande d'autoriser Node.js → coche **« Réseaux privés »**,
  sinon les autres PC ne verront pas le site.
- Change `adminPassword` (et `lanName` si tu veux) dans `server/config.json`.
- Astuce : écris l'adresse au tableau ou affiche-la en QR code au début de la LAN.

### Ajouter des jeux

Édite `server/games.json` (pas besoin de redémarrer le serveur) :

```json
[
  {
    "id": "mon-jeu",
    "name": "Mon Jeu",
    "type": "lan",
    "version": "1.0",
    "archive": "mon-jeu.zip",
    "exe": "MonJeu/MonJeu.exe",
    "cover": "mon-jeu.jpg",
    "description": "Courte description"
  },
  {
    "id": "cs2",
    "name": "Counter-Strike 2",
    "type": "steam",
    "steamAppId": 730
  }
]
```

| Champ | Rôle |
|---|---|
| `id` | identifiant unique, sans espaces |
| `type` | `lan` (zip partagé par l'orga), `steam`, ou `externe` (jeu à installer soi-même, ex. Minecraft) |
| `version` | pour les jeux LAN : **change-la** quand tu remplaces le zip |
| `archive` | nom du .zip dans `server/games/` |
| `download` | (à la place d'`archive`) lien du .zip hébergé en ligne : Google Drive, Dropbox ou lien direct. Le launcher le télécharge et l'installe tout seul (voir ci-dessous) |
| `exe` | chemin de l'exécutable **à l'intérieur du zip** (affiché aux joueurs) |
| `steamAppId` | pour Steam : le nombre dans l'URL du jeu sur le Store (`store.steampowered.com/app/730/…`) |
| `url` | pour `externe` : lien de téléchargement affiché aux joueurs |
| `patch` | (jeux LAN) lien d'un zip de correctif (traduction, réglages LAN…) collé par-dessus le dossier de l'exe en remplaçant les fichiers : automatiquement après l'install. `patchVersion` : à changer pour forcer une nouvelle copie |
| `browser` | pour `externe` : `true` = jeu dans le navigateur (ex. Gartic Phone) → bouton « ▶ Jouer » qui ouvre `url`, badge « Navigateur » |
| `localExe` | pour `externe` : chemin(s) possible(s) de l'exe une fois installé (`%LOCALAPPDATA%`, `*` acceptés). Trouvé → le launcher affiche « Jouer » au lieu de « Télécharger » |
| `process` | nom(s) du programme du jeu (ex. `["GTA5_Enhanced.exe"]`) : fermé par le gage « Alt+F4 ». Pour les jeux LAN, l'exe est pris en compte automatiquement |
| `cover` | (optionnel) image dans `server/games/covers/` ou URL ; automatique pour Steam |
| `autoInstall` | (optionnel) `true` = le launcher télécharge le jeu tout seul. Par défaut, il attend que le joueur clique sur « Télécharger » |

Ne partage que des jeux gratuits / sans DRM que vous avez le droit de copier.

### Jeux hébergés en ligne (Google Drive, Dropbox)

Pour que les joueurs installent un jeu à l'avance, de chez eux (le site est sur Vercel, qui ne peut pas servir de gros fichiers) :

1. Mets le jeu dans un **.zip** et envoie-le sur Google Drive ou Dropbox.
2. Partage-le : Drive → « Tous les utilisateurs disposant du lien » ; Dropbox → « Copier le lien ».
3. Colle le lien dans `games.json` :

```json
{
  "id": "mon-jeu",
  "name": "Mon Jeu",
  "type": "lan",
  "version": "1.0",
  "download": "https://drive.google.com/file/d/XXXXXXXX/view?usp=sharing",
  "exe": "MonJeu/MonJeu.exe"
}
```

Le launcher (v1.12.0 et plus) transforme le lien de partage en téléchargement direct, passe la page
« impossible d'analyser les virus » de Google Drive, reprend le téléchargement s'il coupe, extrait le zip
et affiche le bouton Jouer. Dans un navigateur, le bouton ouvre simplement le lien.

Limites des offres gratuites : Google Drive 15 Go (il peut bloquer un fichier ~24 h s'il est téléchargé trop souvent),
Dropbox 2 Go de stockage et 20 Go de téléchargements par jour. Pour remplacer le zip, change aussi `version`.

### Dates de la LAN

`dates` dans `server/config.json` (ex. `"8-9-10 janvier 2027"`) : affichées à côté du nom LAN STDID.

### Tickets d'or

Onglet **Récompenses** : les joueurs **achètent** des tickets d'or avec leurs points (sans perdre de place au classement),
autant de fois qu'ils veulent, puis les présentent à l'orga. Tickets par défaut (« Double XP », « Je choisis le
jeu »…) : `DEFAULT_REWARDS` (`server/server.js`), ajoutés aussi aux bases existantes.
Dans l'admin : **Catalogue → Tickets** pour mettre en vente / retirer des tickets. Un ticket acheté arrive dans
**En direct → À traiter** : marque-le **utilisé** ou **rembourse-le**.

### Ticket diamant

Un seul ticket est en diamant, tout en haut de l'onglet : **Ticket pour la douche, 250 pts**. Il ne se débloque que le **samedi
9 janvier à 20 h** : d'ici là, les points sont faits pour les gages. Un joueur normal a environ 410 pts à ce moment-là, il peut donc
envoyer 4 gages avant et s'offrir la douche dès l'ouverture. Les points reçus en **dons ne comptent pas** (pas de cagnotte entre potes).
Dans l'admin (Catalogue → Tickets, ouvre la ligne du ticket) : « Changer l'heure » ou « 🔓 Débloquer maintenant ».

### Tickets ruby

Rangés sous les tickets d'or : chaque ticket est **dédié à une personne** (« Ticket Viktor »), mais n'importe qui peut l'acheter.

| Ticket | Nom | Principe | Prix |
|---|---|---|---|
| Valentos | Viens en 1v1 | 1v1 sur MW3 (2011) : gagné = le double du prix | 200 |
| Lebig | Lancer de fromage | un seul lancer sur son crâne : touché = le double | 200 |
| Vincent | Duel de cheaters | 1v1 PVP sur Minecraft, rempli de cheats : gagné = le double | 200 |
| Viktor | Dans le pif | un seul lancer de squishy sur son nez : touché = le double | 200 |
| Emilien | Cul sec | la Despé 25 cL la plus vite finie : gagné = le double | 200 |
| Maéva | Manucure imposée | pose de capsules d'ongles sur la personne de ton choix, **un seul exemplaire** | 300 |

Chaque défi ne se tente qu'**une fois par joueur**. « Le double » : ticket à 200 pts gagné = +400 pts, donc 200 de bénéfice. Après le défi, l'orga clique sur **🏆 Gagné** ou
**Perdu** dans l'admin (En direct → À traiter) : les points sont versés tout seuls, et le résultat peut être annulé (Catalogue → Tickets).
Pour en ajouter un : une ligne `ruby: true, person, win, perPlayer, max` dans `DEFAULT_REWARDS`. La roue du casino n'en offre jamais.

### XP et niveaux (qui gagne la LAN ?)

Le gagnant de la LAN est celui qui a le plus de **points** à la fin du week-end. Le temps de jeu en rapporte :
- **1 XP par minute de jeu** (60 XP/h), comptée par le launcher quand un jeu de la LAN tourne (champ `process`
  de `games.json`) et que le joueur n'est pas AFK (rien touché — clavier, souris ou manette — depuis 5 min) ;
- passer du niveau n au niveau n+1 coûte `25 + 9 × n` XP : niveau 2 en ~35 min, 5 en ~3 h 20, 10 en ~11 h, 15 en ~23 h ;
- chaque niveau rapporte **+20 pts**, avec **+40 pts de bonus** aux niveaux 5, 10, 15… (niveau 10 = 260 pts, niveau 15 = 400 pts) ;
- tout le monde commence avec **100 pts**, qui ne peuvent pas être donnés à un autre joueur.

L'orga peut aussi ajouter / retirer de l'XP à un joueur dans l'admin (onglet « Joueurs »). Réglages dans la constante `XP` de `server/server.js`. La barre d'XP (tube de verre) est en haut du site et du launcher.
Sans le launcher ouvert, pas d'XP.

### Gages

Onglet **Gages** du site : un joueur dépense ses points pour infliger un gage à un autre joueur (choisi dans la liste).
Les points dépensés sortent de son porte-monnaie, mais ne lui font pas perdre de place : le **classement** compte tous les points
gagnés depuis le début (départ, niveaux, trophées, bonus / malus, défis ruby gagnés, gain net au casino s'il est positif). Les dons n'y comptent pas.
La victime reçoit une animation plein écran sur le site/launcher et, avec le launcher, une **pop-up en bas à droite
de l'écran** (avec un petit son), affichée par-dessus le jeu — sauf si le jeu est en plein écran *exclusif* :
conseille le mode « plein écran fenêtré » / « sans bordure ».
À chaque gage, **tous les joueurs** voient aussi un petit pop-up en bas à droite (« Maéva a envoyé La mouche à Alexis »), environ 18 s après
l'achat : la victime subit l'effet avant de savoir qui c'est. Exceptions : pour l'**écran bleu**, le **micro coupé** et la **notif fantôme**, la victime n'est pas prévenue (les autres si).

Les gages par défaut sont dans `DEFAULT_FORFEITS` (`server/server.js`) : un gage ajouté à cette liste apparaît
au prochain démarrage du serveur, même sur une base existante (et un gage retiré dans l'admin ne revient pas).
Dans l'admin, tu en ajoutes/retires dans Catalogue → Gages, et tu valides ceux qui ont été faits dans En direct → À traiter
(« Annuler » rembourse l'acheteur). Onglet « Joueurs » : coche les orgas, certains gages (ex. « Dodo bruyant »)
ne peuvent pas leur être infligés.
« Dodo bruyant » se vend **une seule fois par jour** pour toute la LAN : une fois le vendredi, de retour le samedi à 00 h, jamais le dimanche.
Si tu l'annules, il revient en vente. La roue du casino respecte la même règle.

**Gage « Alt+F4 »** (50 pts) : le launcher de la victime affiche un compte à rebours de 5 s puis **ferme son jeu**
(fermeture forcée : ce qui n'est pas sauvegardé est perdu). Seuls les jeux de la LAN sont fermés : les programmes
listés dans le champ `process` de `games.json` (et l'exe des jeux LAN). Sans le launcher ouvert, rien ne se passe.
Si un jeu n'est pas fermé, vérifie le nom de son programme dans le Gestionnaire des tâches (onglet Détails).

**Gage « QWERTY surprise »** (40 pts) : le launcher de la victime passe son clavier en QWERTY pendant 5 minutes,
puis remet sa disposition d'origine (même si le launcher est fermé entre-temps). Efficace dans les jeux qui lisent
les lettres (Minecraft : Z n'avance plus) et partout où on écrit (chat, Discord). La victime peut annuler avec Win+Espace.

**Gage « Clic clic pan pan »** (35 pts) : pendant 2 minutes, chaque clic de souris (gauche ou droit) de la victime
joue un prout (au plus un toutes les 0,15 s). Le son est `launcher/assets/sounds/prout.wav` :
tout fichier `prout*.wav` de ce dossier est utilisé (tiré au hasard s'il y en a plusieurs). Les clics arrivent normalement au jeu.

### Tickets spéciaux, happy hour, trophées automatiques

- **Tickets qui agissent tout seuls** : ⚡ Double XP (3 h, dès l'achat), 🔄 Uno Reverse (le prochain gage reçu repart chez
  son envoyeur), 🛡️ Bouclier (bloque le prochain gage reçu, l'envoyeur perd ses points). Personne ne voit qui en a.
- **Happy hour** : bouton dans l'admin (En direct) → tous les gages à −20 % pendant 10 min, bandeau sur le site + pop-up dans le launcher.
- **Trophées automatiques** (catégorie « auto ») : Premier sang, Premier niveau 5, Accro (10 h de jeu), Nuit blanche
  (30 min de jeu entre 3 h et 6 h), Bourreau (5 gages infligés), Souffre-douleur (5 reçus), Client fidèle (3 tickets).
  Décernés tout seuls ; si l'orga en retire un, il n'est pas redonné.
- **Gages via le launcher** : 🖼️ Fond d'écran piégé (image choisie par l'acheteur, 1 h), 📢 Message en pleine face,
  🔔 Notif fantôme (15 min de fausses notifications sonores, au hasard parmi `server/web/sons/notif/`), 🔊 Boîte à memes (45 s de memes au hasard, pris dans
  `server/web/sons/banque/` : déposer un fichier suffit, pas besoin de nouveau launcher).
  🪰 La mouche (une mouche marche et fait de petits vols partout sur l'écran 5 min, les clics passent au travers), 🔀 Clic gauche ↔ droit
  (boutons de la souris inversés 2 min ; sans effet dans les jeux qui lisent la souris en « raw input », beaucoup de FPS),
  🙃 Écran à l'envers (écran principal retourné 30 s ; un jeu en plein écran exclusif peut se réduire),
  🎙️ Micro coupé (tous les micros coupés dans Windows 2 min : Discord n'entend plus rien).
  Tout est remis comme avant à la fin, à la fermeture du launcher, ou à son redémarrage s'il a planté.

### Le panneau admin

Ouvre `/admin/` (sur le PC ou le téléphone) et entre le mot de passe. Cinq onglets :

- **⚡ En direct** : l'écran à garder ouvert pendant la LAN. « À traiter » réunit tout ce qui attend une décision (tickets, défis ruby, gages IRL,
  demandes du Killer), avec le nombre sur l'onglet. À côté : happening, happy hour, programme, casino, écran de la salle.
- **👥 Joueurs** : clique sur un joueur pour lui donner des points, un trophée ou de l'XP. Les équipes et les dons sont en dessous.
- **🏆 Catalogue** : trophées, tickets, gages et happenings (créer, retirer, historique).
- **🎲 Animations** : Killer, casino, Wrapped, messages anonymes.
- **🧰 Préparation** : « Qui est prêt ? », le texte du programme, l'avant-première.

### Points et trophées d'un joueur

Dans l'admin, onglet **« Joueurs »** : ouvre un joueur, ajoute ou retire des points (bonus / malus, avec une
raison que le joueur voit en notification), donne ou retire un trophée, et coche « Orga » pour les organisateurs.
Un bonus/malus s'annule avec la petite croix.

### Trophées

Ouvre `http://localhost:8765/admin/`, Catalogue → Trophées : crée des trophées (emoji, nom, quête, points, « en jeu » ou « IRL »)
et décerne-les. Le joueur reçoit une notification sur le site, et le classement se met à jour.

## Serveur en ligne (Vercel)

Le serveur peut aussi tourner sur [Vercel](https://vercel.com) : même site, même admin, mêmes données
quel que soit le PC, et rien à laisser allumé. Les données vont dans une base Redis gratuite (Upstash),
les avatars et fonds d'écran aussi. Il faut juste internet pendant la LAN (déjà nécessaire pour Steam).
Pas de partage de jeux en .zip par le réseau local dans ce mode.

Mise en place (une seule fois) :

1. Vercel → **Add New… → Project** → importe le dépôt GitHub `lan-stdid`.
2. **Root Directory : `server`** (bouton « Edit » à côté). Le reste est réglé par `server/vercel.json`.
3. **Environment Variables** : `ADMIN_PASSWORD` (obligatoire, sinon l'admin reste bloqué ; plusieurs orgas ?
   mets un mot de passe par personne, séparés par des virgules : `mdp-alex,mdp-emilien`), et si tu veux
   `LAN_NAME` (ex. `LAN STDID`) et `LAN_DATES` (ex. `8-9-10 janvier 2027`). Puis **Deploy**.
4. Projet → onglet **Storage** → **Create Database** → **Upstash for Redis** (offre gratuite, région Europe,
   garde le préfixe de variables proposé) → **Connect** au projet.
5. Onglet **Deployments** → « … » sur le dernier → **Redeploy** (pour qu'il voie la base).

Ensuite chaque fusion sur `main` est mise en ligne toute seule. Adresse du site : `https://<nom-du-projet>.vercel.app`
(admin : `/admin/`). Le launcher essaie d'abord l'adresse du champ `lanServerUrl` de `launcher/package.json`,
puis la dernière adresse utilisée, puis la recherche sur le réseau local.

- **Reprendre les données d'un serveur local** (⚠ remplace ce qu'il y a en ligne) : dans `server/`,
  `KV_REST_API_URL=... KV_REST_API_TOKEN=... node import-redis.js` (valeurs dans Vercel → Storage → ta base → `.env.local`).
- Le mode local (`npm start`, `Lancer le serveur.bat`) marche toujours, avec `server/data/` comme avant.
  Il utilise Redis à la place si ces deux variables sont définies.
- Le site et le launcher font 1 requête toutes les 15 s (`/api/state`) pour rester dans l'offre gratuite de Vercel.

## Envoyer le launcher à l'avance sans rien spoiler (avant-première)

Pour que tout le monde télécharge les jeux avant la LAN, sans découvrir le reste (classement, trophées, gages, casino…) :

1. **Avant d'envoyer le launcher** : admin (`/admin/`) → **Préparation → Avant-première** → **🔒 Tout cacher sauf les jeux**.
   Les joueurs ne voient plus que l'onglet Jeux (et Réglages dans le launcher). Le serveur n'envoie rien du reste.
2. Envoie-leur directement le fichier **LAN-STDID-Setup-x.y.z.exe** (Discord, Drive…), **pas le lien GitHub** :
   le README et les notes de version racontent tout.
   À l'ouverture du launcher, une fenêtre **« Avant d'installer les jeux »** leur explique comment couper l'antivirus de Windows (et mettre
   le dossier des jeux en exclusion, car Windows le rallume tout seul) et leur dit de mettre les jeux en fenêtré. Elle revient à chaque
   ouverture tant qu'ils n'ont pas coché les deux cases, et se relit avec **⚠️ Avant d'installer** en haut des jeux.
3. Toi, tu gardes l'accès complet : bouton **🔑 Ouvrir le site complet** dans l'admin, ou dans le launcher
   Réglages → **Accès orga** (mot de passe admin). Cet appareil voit alors tout, avec un bandeau 🔑 en haut du site ;
   **Voir comme un joueur** le fait revenir à la version « juste les jeux ».
4. **Voir l'animation (ici seulement)** la joue seulement sur ton écran, autant de fois que tu veux.
5. **Le jour J** : tout le monde a le launcher ouvert, le son monté → admin, onglet **En direct** → **🎬 Dévoiler en direct**. 25 s plus tard, la même
   cinématique (51 s) part au même instant sur tous les écrans, se termine par le **programme du week-end** (celui de
   Préparation, dans l'admin : vérifie-le avant), puis les onglets se déverrouillent un par un.
   Tu peux **annuler** jusqu'à 8 s avant le départ. Un retardataire la verra à sa prochaine ouverture.

La musique est `server/web/sons/reveal.mp3` (pour la changer : `server/web/sons/LISEZMOI.md`). Un PC réglé sur « animations réduites »
dans Windows voit une version calme (fondus, sans vol ni flash).

## Qui est prêt ? (avant la LAN)

Admin → **Préparation → Qui est prêt ?** : pour chaque joueur, les jeux déjà installés sur son PC (clique sur son nom pour le détail). C'est son launcher
qui l'envoie tout seul (même quand le site est caché, et sans nouveau .exe). **📋 Copier la relance** prépare le message à coller dans le
groupe, avec ce qui manque à chacun. Ne sont pas comptés : les jeux dans le navigateur et ceux dont le lien de téléchargement n'est pas encore
ajouté. Un joueur qui n'a jamais ouvert le launcher (ou seulement le site dans un navigateur) reste « launcher pas encore ouvert ».

## Écran de la salle (télé ou projecteur)

Sur le PC branché à la télé, ouvre `/ecran.html` (admin → En direct → Écran de salle → **Ouvrir**) et clique une fois : plein écran, son, et pas de mise
en veille. Il affiche en direct le classement, le programme du jour (« maintenant » et « dans 25 min ») et les derniers gages, plus la happy
hour et le happening en cours. Les annonces plein écran y passent aussi.

- **Site encore caché** : on ne voit que le logo et les dates, tu peux donc l'allumer dès l'arrivée des joueurs. Il joue le dévoilement en même
  temps que les autres écrans, puis affiche tout. Le bouton **Aperçu** à côté montre l'écran complet avant (à ne pas ouvrir sur la télé).
- Quand quelqu'un reçoit « Dodo bruyant », un bandeau sous le classement annonce « C'est X qui dort avec Emilien ce soir », jusqu'à 8 h le lendemain.
- Les gages secrets (écran bleu, micro coupé, notif fantôme) n'y apparaissent jamais : la victime est dans la salle.

## Le launcher Windows (optionnel)

Le dossier `launcher/` contient l'appli Windows LAN STDID. Elle trouve le serveur toute seule sur le réseau,
puis **affiche le site de la LAN** dans sa fenêtre, avec en plus : installation et mises à jour **automatiques**
des jeux LAN (téléchargement + extraction), détection des jeux Steam déjà installés (Steam n'est ouvert que si
le joueur clique sur « Installer »), bouton « Jouer » qui lance
vraiment le jeu, et un onglet « Réglages » (dossier des jeux, serveur).
Comme elle affiche le site du serveur, toute modification du site apparaît aussi dans le launcher, sans le reconstruire.

```bash
cd launcher
npm install
npm run dist     # → launcher/dist/ : installeur + version portable
```

Pièges connus :
- **Chemin trop long** : le build échoue (`could not open file … StdUtils.nsh`) si le projet est rangé trop
  profond. Mets-le à un endroit court, ex. `C:\lan-launcher`.
- **`npm start` dit « Electron failed to install correctly »** (Node 26) — dans `launcher/`, en PowerShell :

  ```powershell
  $zip = Get-ChildItem -Recurse "$env:LOCALAPPDATA\electron\Cache" -Filter "electron-v33.2.1-win32-x64.zip" | Select-Object -First 1
  Remove-Item -Recurse -Force node_modules\electron\dist -ErrorAction SilentlyContinue
  Expand-Archive $zip.FullName -DestinationPath node_modules\electron\dist
  Set-Content node_modules\electron\path.txt "electron.exe" -NoNewline
  ```

## Télécharger / publier le launcher (Releases)

**Joueurs** : page [Releases](https://github.com/Roolex69310/lan-stdid/releases) du dépôt →
dernière version → **LAN-STDID-Setup-x.y.z.exe** (ou la version portable `LAN-STDID-portable.exe`).
(Pour la v1.0.0, l'installeur s'appelle `LAN.STDID.Setup.1.0.0.exe`.)

**Publier une nouvelle version** : c'est automatique, au choix :

- **depuis GitHub** (même sur téléphone) : onglet **Actions** → **Release du launcher** → **Run workflow**
  → laisse la branche `main`, tape la version (ex. `1.1.0`) → **Run workflow**. Le tag `v1.1.0` est créé tout seul ;
- **ou en poussant un tag** depuis ton PC :

```bash
git pull
git tag v1.0.1
git push origin v1.0.1
```

GitHub Actions construit alors l'installeur et la version portable sur une machine Windows
(~5 min, onglet « Actions ») et crée la release avec les deux .exe. Le numéro de version devient
celui du launcher (le workflow refuse un numéro déjà publié). Seul le launcher a besoin d'une release : les changements du site
(`server/web/`) sont visibles dès que l'orga met à jour son serveur.

## Travailler à plusieurs

Le code est sur GitHub (dépôt privé). Pour un nouveau dev :

```bash
git clone https://github.com/Roolex69310/lan-stdid.git
cd lan-stdid/server
npm install
npm start
```

Puis ouvrir http://localhost:8765. Le site (`server/web/`) se modifie sans rien reconstruire : il suffit de recharger la page.
Les launchers ouverts se rechargent tout seuls en moins d'une minute environ, dès que le joueur ne touche plus à rien (`server/web/update.js`) ; un navigateur ou l'écran de la salle, il faut faire F5.

Pour proposer une modif :

```bash
git checkout -b ma-modif
git add -A
git commit -m "Ce que j'ai changé"
git push -u origin ma-modif
```

puis ouvrir une « Pull Request » sur GitHub pour que les autres relisent avant de fusionner dans `main`.
Avant de commencer à coder : `git pull` pour récupérer le travail des autres.

## Idées pour la suite

- Trophées automatiques : détecter des succès Steam (API Steam) ou lire les stats de certains jeux.
- Quêtes avec progression (ex. « gagner 5 parties »), validées par l'orga ou par vote des joueurs.
- Planning de la LAN (tournois, horaires) et annonces de l'orga sur le site.
- Mode « écran de la salle » : classement en grand pour un projecteur.
