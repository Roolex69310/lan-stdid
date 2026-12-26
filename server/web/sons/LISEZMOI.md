# Sons du site

Fichiers facultatifs, servis tels quels (site + launcher). Sans eux, un son de synthèse est joué.

- `asmr.mp3` : ASMR joué en boucle dans les oreilles du perdant d'un happening « ASMR » (jusqu'à ce que l'orga le coupe)
- `happening.mp3` : son de l'annonce d'un happening (`happening-loser.mp3`, `happening-win.mp3`, `happening-lose.mp3` pour les autres annonces)
- `reveal.mp3` : musique du grand dévoilement (51,5 s, fondus de début et de fin déjà dans le fichier). L'animation est calée dessus :
  drop à 14,00 s (entrée dans la nef), 31,07 s (la rosace explose), 34,8 s (le programme), frappes à 43,5 et 45,9 s.
  Autre musique : couper le fichier pour que son drop tombe à 14 s, ou recaler les repères `T` de `web/reveal-fx.js`.
  Pas de son de synthèse de secours pour celle-ci
- `six-seven.mp3` : son de l'arcade secrète
- `notif/` : sons du gage « Notif fantôme » (courts, moins de 2 s). Pour en ajouter un : le mettre ici et l'ajouter à `SOUNDS` dans `web/ghost.js`
- `banque/` : sons du gage « Boîte à memes » (voir `banque/LISEZMOI.md`), joués au hasard pendant 45 s chez la victime
