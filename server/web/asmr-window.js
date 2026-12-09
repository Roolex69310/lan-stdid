// Fenêtre cachée du launcher (asmr.html) : joue l'ASMR en boucle jusqu'à ce que le launcher ferme la fenêtre
(async function go() {
  if (!(await HappeningFX.asmr.start())) setTimeout(go, 5000); // son bloqué : on réessaie
})();
