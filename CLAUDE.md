# LAN STDID — contexte pour Claude

Launcher / site pour une LAN entre potes (« LAN STDID », 8-9-10 janvier 2027).
Interface et textes **en français**, ton décontracté (tutoiement).

## Architecture

```
server/     Node + Express, tourne sur le PC de l'orga (port 8765)
  server.js       API REST + fichiers statiques + découverte UDP (port 41234) ; exporte l'app (listen/UDP
                  seulement si lancé directement)
  storage.js      stockage : data/db.json en local, ou Redis Upstash si KV_REST_API_URL/TOKEN (Vercel)
  api/index.js + vercel.json   hébergement Vercel (Root Directory = server, web/ servi en statique)
  import-redis.js copie data/ locale vers Redis
  games.json      liste des jeux (relue à chaque requête, pas de redémarrage)
  casino.js       casino (roulette, machine à sous, blackjack, roue) : tirages + routes /api/casino/*
  happening.js    happenings (défi avant une game, annoncé sur tous les écrans) : routes /api/happening/*, /api/admin/happening*
  program.js      programme du week-end (texte `db.programText`, affichage `db.programShow`) : routes /api/admin/program*,
                  annonce theme 'program' ajoutée aux annonces des happenings (`withProgram()` dans server.js)
  reveal.js       avant-première : tout caché sauf les jeux, puis grand dévoilement du jour J (`db.reveal`) : filtre sur /api +
                  routes /api/admin/reveal*, annonce theme 'reveal' ajoutée dans `withProgram()`
  ready.js        « Qui est prêt ? » : jeux installés par joueur (`db.ready`), routes POST /api/ready + GET /api/admin/ready
  screen.js       écran de la salle : GET /api/screen (classement, programme, derniers gages, annonces)
  accounts.js     admin, fiche joueur : remise à zéro (POST /api/admin/profiles/:id/reset) et suppression (DELETE /api/admin/profiles/:id)
  bonus.js        dons de points, équipes de 2, le Boss, heure de nuit, Killer, Wrapped : routes /api/gifts, /api/killer/*…
  config.example.json   copié en config.json au 1er lancement (config.json est gitignoré)
  data/db.json    profils, trophées, attributions, récompenses, utilisations (gitignoré)
  web/            LE site des joueurs (index.html, style.css, app.js) — vanilla JS, pas de build
    arcade.js/.css  arcade secrète (Démineur, Blocs néon, Crypte) : 6 clics sur l'église puis 7 sur « LAN STDID »
                    (barre du haut) → « 6 7 » plein écran, puis bouton Arcade dans l'onglet Jeux
                    son : web/sons/six-seven.mp3 s'il existe, sinon voix de synthèse + klaxon (Web Audio)
    casino.js/.css  onglet Casino (animations seulement, tout est tiré par server/casino.js)
    bonus.js/.css   équipes + dons (Classement), Killer (Trophées), thème nuit, Wrapped (overlay de fin de LAN)
    happening-fx.js + happening.css   annonce plein écran d'un happening + sons + lecteur ASMR (partagés site / launcher)
    happening.js    côté site : annonces à l'heure du serveur, roulette forcée du perdant, ASMR (navigateur)
    reveal-fx.js + reveal.css   cinématique du dévoilement (WebGL + canvas + sons/reveal.mp3, 51,5 s), partagée site / launcher / aperçu admin
    reveal.js       côté site : mode caché (`html.lan-teaser`), départ à l'heure du serveur, onglets déverrouillés un par un
    consignes.js/.css   launcher seulement : fenêtre « Avant d'installer les jeux » (antivirus, mode fenêtré), classes `av-` (`cs-` = casino)
    ready.js        launcher seulement : envoie l'état des jeux (`state.install`) quand il change
    ghost.js        launcher seulement : gage « Notif fantôme » (sons au hasard pendant 15 min, rien d'affiché)
    update.js       launcher seulement : recharge la page toute seule quand le site a été mis à jour
    ecran.html/.css/.js   écran de la salle (télé / projecteur), page à part qui ne charge pas app.js
    happening.html / asmr.html   pages ouvertes par le launcher (annonce par-dessus le jeu, ASMR en fenêtre cachée)
    sons/           sons facultatifs (asmr.mp3, happening.mp3…, six-seven.mp3), sinon sons de synthèse ;
                    sons/banque/ = sons du gage « Boîte à memes » (soundbank.html / soundbank-window.js)
  public/         panneau admin (/admin/), en-tête x-admin-password. 5 onglets (En direct, Joueurs, Catalogue, Animations, Préparation)
                  index.html = squelette avec des emplacements `data-slot` ; admin.css = .card / .line / .form / details.row
                  admin.js = socle `Admin` : connexion, onglets (#hash), actualisation du seul onglet affiché (10 s),
                  `Admin.slot(nom)`, `on(fn)` (à chaque /api/state + /api/admin/bonus), `every(onglets, fn)` (autre route),
                  `paint(el, html)` (ne redessine ni un champ en cours de saisie, ni un bloc inchangé ; garde les `data-key` ouverts),
                  `act(fn, message, form)` (toute action : bouton bloqué, confirmation, rafraîchissement)
                  todo-admin.js = « À traiter » (tickets, défis, gages IRL, Killer) ; players-admin.js = fiches joueurs ;
                  catalogue-admin.js = trophées, tickets, gages ; happening- / program- / casino- (+ happy hour) / bonus- (équipes, dons,
                  Killer, Wrapped, messages) / reveal- / ready- / screen-admin.js
                  Nouvelle fonction = un emplacement dans index.html + un fichier *-admin.js ; ce qui attend l'orga va dans « À traiter »
launcher/   appli Electron Windows « LAN STDID »
  main.js         trouve le serveur, puis charge le site du serveur (win.loadURL)
  preload.js      expose window.lan (installState, install, launch, settings…)
                  + barre de titre maison : fenêtre `frame: false`, le preload injecte `#lan-titlebar` (34 px, drag,
                  boutons réduire / agrandir / fermer → IPC `win-*`) et la classe `html.lan-frame` (`--lan-bar`) ;
                  le site se cale dessous via les règles `html.lan-frame` en bas de style.css
  src/            installer.js (zip LAN + reprise, steam://), steam.js, discovery.js, settings.js
                  jeux téléchargés **au clic** (« ⬇ Télécharger ») : `autoInstall` vaut false par défaut (loadGames de server.js)
                  jeu `lan` avec `download` (lien Google Drive / Dropbox / direct) au lieu d'`archive` : `directUrl()`
                  + page d'avertissement Drive suivie (`driveConfirmUrl()`), redirections, https
                  jeu `externe` avec `localExe` (ex. Roblox) : exe cherché (`findPath()`, %VAR% et *) → « Prêt » + Jouer
                  raccourci bureau vers l'exe après chaque install LAN (`desktopShortcut()`, une seule fois : `installed[id].shortcut`)
                  correctif `patch` (+ `patchVersion`) : zip collé par-dessus le dossier de l'exe (`applyPatch()`, auto après
                  l'install, `installed[id].patched`). Plus de bouton FIX sur le site (retiré) ; `window.lan.patch(id)` existe encore
  renderer/       écran de connexion local (avant de trouver le serveur) + notify.* (pop-up gage)
```

Choix importants :
- **Le launcher n'a pas sa propre interface** : il affiche `server/web/`. Le site détecte
  `window.lan` (`const LAUNCHER` dans app.js) et active alors le mode launcher
  (progression d'install, bouton Jouer, onglet Réglages). Toute modif du site doit marcher
  **dans les deux modes** (navigateur et launcher).
- Pas de framework ni de bundler : HTML/CSS/JS à la main, à garder ainsi.
- Identité joueur = `profileId` en localStorage (pas de mot de passe, c'est entre potes).
- **Points = gagnés − dépensés + casino + dons** (`publicProfile()` : `earned` = trophées + bonus, `spent` = gages + tickets
  non remboursés, `casino` = gain net au casino (`netFor()` de casino.js, négatif si perte), `gifts` = dons reçus − donnés
  (`giftsNet()` de bonus.js), `points` = earned − spent + casino + gifts ; `balance` = `points`, gardé pour compatibilité).
  `points` = le porte-monnaie. **Classement = `total`** = earned + max(0, casino), puis le nom : dépenses, pertes au casino et dons
  non comptés (gains bruts du casino ou dons reçus = classement gonflable à l'infini). Pareil pour les équipes, le Boss et le Wrapped.
- **Bonus** (`server/bonus.js`, monté par server.js, champs créés à la demande par `ensure()` car en ligne la base est
  rechargée depuis Redis) : `db.gifts` (dons libres), `db.teams` (équipes de 2, score = somme des `total`, trophée
  « Équipe championne » donné par l'orga), le **Boss** = 1er du classement (gages contre lui −30 %, `bossId()`),
  l'**heure de nuit** 2 h-6 h dans `TIME_ZONE` (`isNight()` / `hourIn()` : XP ×2, un tour de roue gratuit en plus
  (`detail.night`), thème nuit sur le site ; **pas de bonus sur les gains**, le casino deviendrait rentable), le **Killer** (`db.killer` : cibles en boucle, mission, demande → confirmation
  de la cible ou de l'orga, +30 pts par victime / +100 au gagnant via `db.adjustments` `source: 'killer'`), le **Wrapped**
  (`/api/wrapped`, visible quand `db.wrappedOpen`). Le tout arrive dans `/api/state?profileId=` (champ `bonus`, + `boss`),
  le site n'appelle rien de plus (`afterRefresh` dans app.js). Trophées par jeu « Accro à X » (3 h, retirés avec le jeu si personne ne les a, `seedGameTrophies()`,
  `auto: 'game:<id>'`) pour chaque jeu de games.json qui a un champ `process`.
- **Happenings** (`server/happening.js`) : l'orga lance un défi (`db.happenings`, défauts `DEFAULT_HAPPENINGS` avec id fixe,
  suivi `db.seededHappenings`) → `db.happening` ; après la game il désigne le perdant. `kind` : `message` (rien de plus),
  `roulette` (le perdant mise TOUS ses points rouge/noir, `POST /api/happening/roulette`, partie ajoutée à `db.casino`,
  l'orga peut tirer à sa place ; pas de nouveau happening tant qu'elle attend), `asmr` (`db.asmr` à part car il dure pendant
  le happening suivant : `web/sons/asmr.mp3` en boucle chez le perdant jusqu'à `POST /api/admin/asmr/stop`, 2 h max).
  Le serveur prépare les annonces (`announces`, clé unique, `revealAt` = +16 s pour que tous les clients, qui interrogent
  toutes les 15 s, l'affichent en même temps ; `now` dans `/api/state` pour corriger l'écart d'horloge). Launcher récent
  (`window.lan.features` contient `'happening'`, `launcher/src/happening.js`) : fenêtres par-dessus le jeu sur chaque écran
  + ASMR en fenêtre cachée, le site n'affiche alors que la roulette ; navigateur / ancien launcher : tout dans le site.
- **Programme du week-end** (`server/program.js`) : l'orga l'écrit dans l'admin (ligne sans heure = un jour, « 14h00 Truc » =
  un créneau, `parse()`) et l'affiche 8-30 s sur tous les écrans. Passe par `happening.announces` (theme `program`, champ
  `days`) : site et launcher existant l'affichent sans mise à jour du .exe ; rendu en fondu dans `happening-fx.js` / `happening.css`.
  Programme par défaut (`DEFAULT_TEXT`) : modpack Minecraft en fil rouge, pauses jeux de 1 à 2 h, pas de repas (voulu). Un programme modifié par l'orga n'est jamais
  remplacé ; seul l'ancien texte par défaut enregistré tel quel (`OLD_DEFAULT`) passe au nouveau. Changer un jeu de games.json = revoir ce texte.
- **Avant-première / dévoilement** (`server/reveal.js`) : `db.reveal = { hidden, id, at, key }`. Caché = le filtre monté **avant toutes
  les routes /api** ne laisse passer que info, state, games, profiles (nettoyés) et admin ; le reste répond 403 (ou vide pour les
  vieux launchers). **Une nouvelle route /api doit donc être déclarée après `revealModule(…)`** dans server.js, sinon elle fuit.
  Un nouvel onglet est caché tout seul (seuls `games` et `settings` restent) ; un nouvel élément hors onglet (barre, bandeau) est à
  ajouter à la règle `html.lan-teaser` de reveal.css. L'orga voit tout avec le mot de passe admin ou la clé (en-tête `x-lan-key`,
  lien `/?orga=<clé>`), avec le bandeau `#orga-bar` (`reveal.orga`) et « Voir comme un joueur » pour oublier la clé. Une page ouverte quand l'orga cache
  le site se recharge aussitôt (`loadAll()`), pour ne rien laisser affiché. `start` met `at` = +25 s ; dès que `at` est passé tout est visible (pas de minuteur). La cinématique est
  calculée à partir d'une horloge `t` (celle du serveur) : repères `T` calés sur les temps forts de `sons/reveal.mp3` (130 BPM, drop à
  14,00 s = entrée dans la nef), scènes `FEATURES`, fin = programme du week-end (`programApi.days()` envoyé par `/api/info` une fois
  lancé). Sa durée `LENGTH` (51,5 s) est aussi dans `REVEAL.length`. Launcher : fenêtre happening.html sur chaque écran, le site attend la fin.
- **Avant d'installer** (`web/consignes.js`) : s'ouvre à chaque ouverture du launcher tant que le site est caché et que les deux cases ne sont pas cochées
  (localStorage `lan.consignes`), jamais avec l'accès orga ni après le dévoilement ; bouton `#av-again` pour la relire. Elle se lit pendant l'avant-première :
  **ne rien y mettre qui trahisse les gages / pop-ups**. Liens `windowsdefender://threatsettings` / `exclusions` : passés à Windows par le launcher existant.
- **Qui est prêt ?** (`server/ready.js`) : états simplifiés `ok | busy | error | no`, envoyés seulement quand ils changent (jamais à chaque
  pourcent : chaque POST réécrit la base en ligne). Route ouverte même quand le site est caché (`OPEN` de reveal.js).
- **Écran de la salle** (`server/screen.js`, `web/ecran.*`) : tailles en rem calées sur l'écran. Site caché = nom et dates seulement, puis il joue la
  cinématique. **Tout le monde le voit, victimes comprises** : ne jamais y mettre les gages `GAGE_NEWS.secret`, ni un gage avant son effet.
  Bandeau « C'est X qui dort avec Emilien ce soir » (`#ec-dodo`, champ `sleeper`) : victime du « Dodo bruyant » du jour, `dodoTonight()` de server.js, jusqu'à 8 h le lendemain.
  Aperçu orga : `/ecran.html?orga=<clé>`, clé gardée pour l'onglet (pas en localStorage, sinon la télé pourrait spoiler).
- **Succès secrets** (`SECRET_TROPHIES` / `SECRET_RULES` / `secretStats()` de bonus.js, ajoutés à `DEFAULT_TROPHIES` /
  `AUTO_RULES` / `stats()` de server.js, champ `secret: true`) : affichés « ??? » sur le site tant qu'on ne les a pas.
  Découvertes faites dans le navigateur signalées par `POST /api/secret` (liste blanche `CLIENT_SECRETS`, ex. `arcade`).
- **Messages anonymes** (bonus.js, section en bas du Classement) : `db.confessions` = `{ id, text, at, keyHash }` **sans auteur**.
  Le site n'envoie pas le `profileId` (`POST /api/confessions` : texte + clé secrète aléatoire), le serveur ne logue rien,
  l'heure est arrondie à la minute. La clé reste dans le navigateur (`confess.keys`) et permet seulement de supprimer
  son message (`/api/confessions/:id/delete`, empreinte SHA-256). L'orga peut supprimer (modération) sans voir l'auteur.
  Ne jamais ajouter d'identifiant, d'IP ou de log à ces routes.
- **Qui joue à quoi** : `/api/xp/tick` mémorise `playtime.current = { game, since, at }` ; `publicProfile().playing`
  (`playingOf()`, valable 2 min 30) → ligne « 🎮 GTA V · 40 min » au classement + badge « EN JEU » sur les cartes de jeux.
- Casino en plus : **jackpot commun** (`db.jackpot`, 5 % des mises de la machine à sous, ⛪⛪⛪ le remporte) et **tour de roue
  gratuit** toutes les 12 h (mise de 30 pts offerte, `detail.free`).
- **Casino** (`server/casino.js`, monté par server.js) : `db.casino` = parties `{ profileId, game, bet, payout, done,
  detail }`, net = payout − bet (main de blackjack en cours : payout 0, mise déjà retirée). Tirages côté serveur
  (`crypto.randomInt`), mise 1-100 pts (roue : 30 min), jamais plus que ses points. `db.casinoOpen` (admin).
  Roue : ×2 / remboursé / perdu / ticket offert / gage offert à un pote au hasard (achats `casino: true`, coût 0,
  mêmes protections Uno Reverse / Bouclier, **non comptés** dans les trophées auto `given` / `tickets`).
- Tickets d'or (`/api/rewards`, champ `cost`) : **achetés** avec les points (`POST /api/rewards/:id/buy`,
  achats dans `db.ticketPurchases` : `used`, `refunded`), rachetables. L'orga les marque utilisés / remboursés
  (`POST /api/ticket-purchases/:id`). Tickets par défaut : `DEFAULT_REWARDS` (suivi `db.seededRewards`).
- **Tickets ruby** : mêmes `db.rewards` / `db.ticketPurchases` avec `ruby: true` + `person` (« Ticket Viktor », copiés dans l'achat), section
  `#ruby-zone` sous les tickets d'or, `ticketSvg(size, person)`. `win` = défi : `POST /api/ticket-purchases/:id { won }` verse prix × `win`
  (compté dans `earned` ; perdu = `used` sans `won` ; jamais `won` et `refunded` ensemble). `max` = nombre d'exemplaires (vérifié à l'achat,
  un remboursement le remet en vente), `perPlayer` = essais par joueur. Jamais offerts par la roue du casino.
- **Ticket diamant** (`diamond: true`) : un seul, la douche (250 pts), carte `#diamond` en haut de l'onglet ; les dons reçus ne comptent
  pas pour l'acheter. Ne pas en ajouter d'autre, il doit rester unique. `unlockAt` (ISO, samedi 9/01 20 h) = pas en vente avant : vérifié à
  l'achat, `ticketLock()` côté site (cadenas + compte à rebours), modifiable dans l'admin (`PUT /api/rewards/:id`, null = ouvert).
- **Économie** : `START_POINTS` (100, dans `earned`, non donnables, bonus.js), repère ≈ 600 pts par week-end normal. **But : que tout le monde envoie souvent des petits
  gages** ; un prix trop haut fait épargner tout le week-end (d'où la douche à 250 mais verrouillée). Un gage ≈ 40, un défi ruby 200. `db.economy` = version des prix : les prix par défaut ne sont appliqués qu'une fois aux bases existantes.
- Gages (`/api/forfeits`, achats dans `db.inflictions`) : payés avec les points (retirés du score).
  Réception : animation `#unlock.gage` sur le site + pop-up Electron always-on-top
  (`launcher/renderer/notify.*`, `queuePopup()` dans main.js, interrogé à chaque `poll()`).
  Gages par défaut : `DEFAULT_FORFEITS` dans server.js, ajoutés aussi aux bases existantes
  (une fois chacun, suivi par `db.seededForfeits`). `notForOrga` = pas infligeable à un profil `orga`
  (case cochée dans l'admin, `PUT /api/admin/profiles/:id`).
  `daily` (« Dodo bruyant ») = une vente par jour pour toute la LAN (00 h à 00 h, `TIME_ZONE`), jamais le dimanche : `forfeitLock()` → champ `lock`
  (la raison affichée, ou null) dans `/api/state` ; vérifié à l'achat et par la roue du casino. Gage annulé = remis en vente.
- **Gages « sur le PC » (champ `action`) = SILENCIEUX** : aucune pop-up (launcher, `applyAction()` dans main.js) ni animation
  (site, `checkNewForfeits()` d'app.js) chez la victime, pour la surprise. Seuls les gages IRL (sans action) s'annoncent.
  Les pop-ups Uno Reverse / Bouclier restent. Une nouvelle action = l'ajouter dans `applyAction()`.
- **Petit pop-up « X a envoyé tel gage à Y »** chez TOUS les joueurs à chaque gage : `gageAnnounces()` de server.js, ajouté aux annonces des
  happenings (theme `gage`, `showGage()` de happening-fx.js) → marche sans mettre à jour le .exe. Affiché 18 s après l'achat (toujours après
  l'effet), un à la fois. Champ `hide` = ne le voient pas : la victime des gages `GAGE_NEWS.secret` (écran bleu, micro coupé, notif fantôme), et ceux qui ont déjà leur
  propre pop-up (gage IRL reçu, bouclier, Uno Reverse). Autre gage à cacher à sa victime = ajouter son `action` à cette liste.
- Gage « Alt+F4 » (`action: 'close-game'`, copiée dans l'infliction) : le launcher de la victime fait `taskkill /F`
  (1,5 s après, sans prévenir) des programmes listés dans le champ `process` de games.json (+ exe des jeux LAN) —
  jamais la fenêtre au premier plan. (Le compte à rebours de notify.js n'est plus utilisé.)
- Gage « QWERTY surprise » (`action: 'qwerty'`) : `launcher/src/keyboard.js` passe le clavier en QWERTY US
  5 min via user32 (LoadKeyboardLayout + WM_INPUTLANGCHANGEREQUEST, PowerShell -EncodedCommand), puis remet
  la disposition d'origine (état dans settings.qwerty : restauré avant de quitter / au redémarrage).
  Pas de hook clavier (risque anti-triche, ex. BattlEye sur GTA).
- Gage « Clic clic pan pan » (`action: 'fart-clicks'`) : `launcher/src/clicks.js` lance un PowerShell qui lit
  GetAsyncKeyState (clics gauche/droit, lecture seule) et joue un prout au hasard parmi `launcher/assets/sounds/prout*.wav`
  (actuellement `prout.wav`, son fourni, WAV PCM obligatoire pour SoundPlayer ; livrés via `extraResources` car PowerShell ne lit pas dans l'asar) pendant 2 min.
- **XP / niveaux** : `launcher/src/playtime.js` (PowerShell permanent, lecture seule : processus lancés,
  GetLastInputInfo + XInput pour les manettes) → `onPlaySample()` dans main.js envoie `POST /api/xp/tick`
  une fois par minute si un jeu (champ `process` de games.json) tourne, a été **au premier plan** pendant la minute
  (fenêtre active relevée toutes les 2 s, champ `fg` ; sinon `bg` → « en arrière-plan : pas d'XP ») et que le joueur n'est pas AFK (5 min).
  Serveur : `db.playtime`, constantes `XP` (60 XP/h, niveau n→n+1 = 25 + 9n XP, +20 pts/niveau, +40 tous les
  5 niveaux, `levelInfo()` / `levelPoints()`), points des niveaux comptés dans `earned`. Site : barre « tube
  de verre » `#xp` (canvas `xpFx` : bulles + étincelles, masque CSS en vague), overlay `#unlock.level` ;
  launcher : pop-up `theme: 'level'` (`checkLevelUp()`), état « en jeu » envoyé au site (canal `playing`).
- **Tickets à effet** (`effect` sur la récompense, copié dans l'achat) : `double-xp` (appliqué à l'achat,
  `playtime.doubleUntil`), `shield` / `reverse` (« charges » = achats non utilisés, `activeCharges()`) consommées
  à l'achat d'un gage : reverse → `infliction.toId` = envoyeur + `reversedBy`, shield → `blocked: true`.
  Le launcher ignore les gages `blocked` ; l'envoyeur paie toujours.
- **Happy hour** : `db.happyHour` (`POST /api/admin/happy-hour`), `priceOf()` = −20 % pendant 10 min ;
  `price` exposé dans `/api/forfeits` ; bandeau `#happy` sur le site, pop-up `theme: 'happy'` dans le launcher.
- **Trophées automatiques** : `DEFAULT_TROPHIES` (champ `auto`, catégorie `auto`) + `AUTO_RULES` / `stats()`,
  `checkAutoTrophies()` après chaque événement et chaque minute ; un retrait par l'orga est mémorisé (`db.autoSkip`).
- **Remise à zéro / suppression d'un compte** (`server/accounts.js`, boutons dans la fiche joueur de players-admin.js) : `wipe()` efface tout
  ce qui implique le joueur, dans les deux sens (XP, trophées, bonus, tickets, casino, secrets, gages envoyés ET reçus, dons faits ET reçus,
  victimes du Killer) → il repart à `START_POINTS`, niveau 1. Suppression = `wipe()` + retrait des équipes (une équipe sans partenaire
  disparaît), du Killer (celui qui le visait hérite de sa cible), fin de son ASMR, profil et avatar. Une nouvelle donnée liée à un joueur
  (`profileId`, `fromId`…) = l'ajouter à `wipe()`. Site ouvert sur un profil supprimé : retour à la création de profil (`refresh()`).
- **Grades des trophées** : champ `tier` = `bronze` / `silver` / `gold` / `platinum`, points fixés par `TROPHY_TIERS` (5 / 15 / 30 / 75) ;
  sans `tier` (anciens trophées de l'orga), `tierOf()` le déduit des points (même fonction dans app.js et catalogue-admin.js).
  `core: true` = compte pour le **Platine** (règle `platinum` : tous les `core`, via `stats().core` / `coreTotal`) ; hors platine :
  la course (`course: true`, règle `first`), les « Accro à X » (argent), les secrets (grade dans `SECRET_TROPHIES`) et les trophées
  créés par l'orga (menu grade dans l'admin, `POST /api/trophies { tier }`). Migration unique `db.trophyGrades` : les trophées par
  défaut déjà en base prennent nom / grade / points, ceux de `RETIRED_TROPHIES` sont supprimés. Site : groupes Platine / Or / Argent /
  Bronze / Bonus, résumé `#trophy-sum` (médailles + barre vers le platine), overlay `#unlock.t-<grade>` (platine : mise en scène à part).
- Gages launcher en plus : `wallpaper` (`src/wallpaper.js`, image envoyée à l'achat → `data/wallpapers/`,
  fond d'origine copié puis restauré après 1 h / à la fermeture), `message` (fenêtre plein écran
  `renderer/message.*`, transparente et non cliquable), et `ghost-sounds` (« Notif fantôme »), joué
  par **le site** affiché dans le launcher (`web/ghost.js`, sons `web/sons/notif/` listés dans `SOUNDS`) : marche sans nouveau .exe. Tout est programmé
  d'avance en Web Audio (les minuteurs d'une fenêtre cachée sont ralentis) ; repris après un redémarrage du launcher, coupé si l'orga annule le gage.
- Gages launcher « réglage Windows temporaire » : `src/effect.js` (`ps()` + `timedEffect()` : état d'origine dans
  settings, remis à la fin / avant de quitter / au redémarrage) → `swap-mouse` (`src/mouse.js`, SwapMouseButton 2 min),
  `flip-screen` (`src/flip.js`, ChangeDisplaySettingsEx 180° 30 s, non enregistré), `mute-mic` (`src/mic.js`, Core Audio :
  tous les micros actifs en muet 2 min — persistant dans Windows, d'où la restauration au redémarrage).
  `fake-bsod` (`src/bsod.js` + `renderer/bsod.*`) : faux écran bleu sur tous les écrans pendant 8 s (fenêtres non cliquables, ne volent pas le focus).
  `slow-mouse` (`src/slowmouse.js`, SPI_SETMOUSESPEED vitesse ÷ 4 pendant 2 min, même principe que swap-mouse).
  `sound-bank` (« Boîte à memes », ex-« Boîte à sons » : `renamedFrom` dans `DEFAULT_FORFEITS`) : `src/soundbank.js` ouvre une fenêtre cachée sur `web/soundbank.html` (chargée depuis le
  serveur) qui enchaîne sans pause, dans un ordre mélangé à chaque gage, les sons de `server/web/sons/banque/` pendant 45 s (liste : `GET /api/sound-bank`, incluse
  dans la fonction Vercel par `includeFiles`) → ajouter un son = déposer le fichier, sans nouveau .exe.
  `fly` : `src/fly.js` + `renderer/fly.*` (fenêtre transparente non cliquable, mouches au canvas qui marchent partout, battent des ailes et font de petits vols, sans son, 5 min).
- Bonus / malus de points (`/api/adjustments`, `db.adjustments` : delta + raison) donnés par l'orga
  dans l'onglet « Joueurs » de l'admin ; comptés dans `points` (`publicProfile()`), toast côté joueur.

- **En ligne (Vercel)** : `storage.js` garde toute la base dans une clé Redis (`lan:db`, version `lan:ver`).
  Les requêtes `/api` non-GET prennent un verrou Redis, rechargent la base si besoin, puis l'enregistrent avant
  de répondre (`res.json` enveloppé) → **les routes doivent rester synchrones** et passer par `saveDb()` + `res.json`.
  Ne jamais réassigner `db` (on remplace son contenu). Images : `storage.putImage()` (clés `lan:img:avatars/<id>`).
  Config par variables : `ADMIN_PASSWORD` (sans elle l'admin est bloqué en ligne ; plusieurs mots de passe = un par orga,
  séparés par des virgules, vérifiés par `isAdmin()`), `LAN_NAME`, `LAN_DATES`.
  Pas de minuteur : `checkAutoTrophies()` tourne après les événements. Heure de Paris via `TIME_ZONE`.
  `GET /api/state` = tout l'état en 1 requête (site + launcher), pour limiter les appels (offre gratuite).
- **Mise à jour automatique** (`web/update.js`, launcher seulement) : `/api/state` contient `web` = empreinte des fichiers à la racine de `web/`
  (`webVersion()` de server.js ; en ligne il faut donc `web/*` dans `includeFiles` de vercel.json). Elle change → la page se recharge après 30 s, à un
  moment calme (30 s sans souris ni clavier, ou fenêtre cachée), sur le même onglet. **Nouvelle fenêtre ou animation plein écran à ne pas couper =
  l'ajouter à `BUSY`** (les `.modal` y sont déjà). Pas dans un navigateur, ni sur l'écran de la salle (F5).

## Lancer / tester

```bash
cd server && npm install && npm start      # http://localhost:8765 , admin : /admin/
```

- Côté orga (Windows) : `Lancer le serveur.bat` à la racine = git pull + npm install + arrêt d'un ancien
  serveur sur le port + démarrage. Il se relance depuis une copie dans %TEMP% (le pull peut le modifier).
  Fichier en UTF-8 + CRLF (`.gitattributes`), pas d'expansion différée (elle mangerait les « ! »).

- Le site se teste dans un navigateur ; recharger suffit après une modif de `server/web/`.
- Mode en ligne sans Vercel : un faux Upstash REST (GET/SET/MGET/EVAL) + `VERCEL=1 KV_REST_API_URL=… KV_REST_API_TOKEN=…`
  et appeler `api/index.js` derrière un petit serveur http qui sert `web/` en statique.
- Pour tester sans abîmer de vraies données : copier `server/` ailleurs avec un `config.json`
  sur un autre port (ex. 8799), un `data/` vide, et y faire les essais.
- API : tester avec `fetch` (Node 18+). Admin = en-tête `x-admin-password` (valeur de config.json).
- Le launcher (`cd launcher && npm install && npm start`) ne se teste que **sous Windows** :
  installs de jeux, Steam (`steam://install/<appid>`) et lancement d'exe. Impossible en cloud/Linux.

## Design (à respecter)

Thème « HUD esport » **violet foncé**, beaucoup de motion design.
- Couleurs : variables CSS dans `:root` de `server/web/style.css`
  (`--bg #0b0614`, `--violet #b98cff`, `--pink #ff4fd8`, `--lime` = succès, `--gold` = trophées/tickets).
- Police d'affichage `--display` (Chakra Petch via Google Fonts, repli Bahnschrift hors ligne).
- Coins biseautés (`clip-path: polygon(...)`), titres en majuscules, néons.
- Animations : entrée en cascade (`.tab.entering .item` + `--i`), transition balayage (`#wipe`),
  particules/confettis (`fx.burst`), compteurs (`countUp`), FLIP au classement, overlay
  plein écran pour trophée/récompense (`unlockQueue` / `nextUnlock`).
- Toujours respecter `prefers-reduced-motion` (constante `REDUCED` en JS, media query en CSS).
- Logo : église à deux clochers, tracé SVG néon (constante `LOGO` dans app.js, `logo.svg`).
- Ticket d'or : `ticketSvg()` dans app.js (ids de dégradé uniques par instance).
- Doit rester utilisable sur téléphone (voir les media queries en bas de style.css).

## Pièges connus

- Node 26 : l'installation d'Electron échoue en silence (binaire non extrait) → voir README.
- Build du .exe (`npm run dist`) : échoue si le chemin du projet est trop long (NSIS) ;
  `signAndEditExecutable: false` est voulu (sinon erreur de liens symboliques sans admin) ; du coup l'icône
  de l'église (`launcher/build/icon.ico`) et le nom sont mis dans le .exe par `launcher/build/after-pack.js` (rcedit).
- Le .exe n'est pas signé : avertissement SmartScreen normal.
- Ne jamais committer : `server/config.json`, `server/data/`, les zips de jeux, `launcher/dist/`.

## Git

- `main` = version stable. Travailler sur une branche, puis Pull Request.
- Messages de commit en français, courts.
- Releases : `.github/workflows/release.yml` (runner Windows) construit le launcher et publie les .exe.
  Se lance par l'onglet Actions (« Run workflow » + version, crée le tag lui-même) ou en poussant
  un tag `vX.Y.Z`. Les sessions Claude cloud ne peuvent pas pousser de tag (403) : utiliser
  « Run workflow ». Ne pas committer de .exe.

## Travailler à deux

Deux personnes (et leurs sessions Claude) modifient le projet en même temps, sur des sujets
différents. Pour ne pas se gêner :

- **Une branche par tâche**, jamais de commit direct sur `main`. Une PR = une fonctionnalité,
  petite et fusionnée vite (une branche qui traîne s'éloigne de ce que fait l'autre).
- **Partir d'un `main` à jour** : au début d'une tâche, `git fetch origin main` puis travailler
  depuis `origin/main` (ou le fusionner dans la branche si elle existe déjà).
- **Avant d'ouvrir ou de fusionner une PR** : refaire `git fetch origin main && git merge origin/main`
  dans la branche, régler les conflits éventuels, puis **retester** le site (`npm start`, recharger
  la page, vérifier que la console n'a pas d'erreur). Une fusion sans conflit peut quand même casser
  le code si les deux changements ne vont pas ensemble.
- **Conflit** : ne jamais écraser le travail de l'autre. Garder les deux changements quand c'est
  possible ; en cas de doute, demander à l'utilisateur au lieu de choisir à sa place.
- **Fichiers à risque** (touchés par presque toutes les tâches) : `server/web/app.js`,
  `server/web/style.css`, `server/server.js`, `server/public/index.html`. Y faire des modifs
  ciblées, sans reformater ni déplacer du code qui ne concerne pas la tâche.
- **Ne pas renommer ni changer le fonctionnement** d'une fonction, d'une route `/api/...`, d'une
  variable CSS ou de la structure de `data/db.json` sans le signaler dans la PR : l'autre peut
  s'en servir dans son travail en cours. Pour `db.json`, prévoir que les anciennes données
  (champs absents) continuent de marcher.
- Ne jamais forcer un push (`--force`) ni réécrire l'historique d'une branche qui n'est pas la sienne.
- Tester sur un port à soi (ex. 8799, voir « Lancer / tester ») si on partage le même PC.
