@echo off
rem Lance le serveur de la LAN STDID : met le code a jour, installe les dependances, demarre.
rem Le git pull peut modifier ce fichier pendant qu'il tourne (cmd le lit au fur et a mesure) :
rem on s'execute donc depuis une copie dans le dossier temporaire.
if not "%~1"=="--copie" (
  copy /y "%~f0" "%TEMP%\lan-stdid-serveur.bat" >nul
  call "%TEMP%\lan-stdid-serveur.bat" --copie "%~dp0"
  exit /b
)
chcp 65001 >nul
setlocal
title LAN STDID - Serveur
cd /d "%~2"

echo.
echo  === LAN STDID : lancement du serveur ===
echo.

rem ---------- 1. Node.js installé ? ----------
where node >nul 2>nul
if errorlevel 1 (
  echo  [X] Node.js n'est pas installé.
  echo      Installe la version LTS depuis https://nodejs.org puis relance ce fichier.
  start "" https://nodejs.org
  pause
  exit /b 1
)

rem ---------- 2. Mise à jour du code (si ce dossier est un clone git) ----------
if not exist ".git" (
  echo  [i] Ce dossier n'est pas un clone git : pas de mise à jour automatique.
  echo      Pour l'avoir : git clone https://github.com/Roolex69310/lan-stdid
  goto install
)
where git >nul 2>nul
if errorlevel 1 (
  echo  [i] Git n'est pas installé : pas de mise à jour automatique.
  goto install
)
for /f "usebackq delims=" %%b in (`git rev-parse --abbrev-ref HEAD`) do set "BRANCH=%%b"
if /i not "%BRANCH%"=="main" echo  [!] Attention : tu es sur la branche « %BRANCH% », pas sur main.
echo  - Mise à jour depuis GitHub...
git pull --ff-only
if errorlevel 1 (
  echo  [!] Mise à jour impossible ^(pas d'Internet ou fichiers modifiés^) : je lance la version actuelle.
) else (
  echo  [OK] Code à jour.
)

:install
cd server
echo  - Installation des dépendances...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
  if not exist "node_modules" (
    echo  [X] npm install a échoué. Vérifie ta connexion Internet puis relance.
    pause
    exit /b 1
  )
  echo  [!] npm install a échoué : je lance avec les dépendances déjà installées.
)

rem ---------- 3. Un ancien serveur occupe déjà le port ? ----------
set "PORT=8765"
if exist "config.json" for /f "usebackq delims=" %%p in (`node -p "require('./config.json').port || 8765" 2^>nul`) do set "PORT=%%p"
set "OLDPID="
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess"`) do set "OLDPID=%%p"
if not defined OLDPID goto start
set "OLDNAME=?"
for /f "usebackq delims=" %%n in (`powershell -NoProfile -Command "(Get-Process -Id %OLDPID%).ProcessName"`) do set "OLDNAME=%%n"
echo.
echo  [!] Le port %PORT% est déjà utilisé par « %OLDNAME% » (processus %OLDPID%).
echo      C'est sans doute un ancien serveur LAN STDID resté ouvert en arrière-plan.
choice /c ON /m "     L'arrêter pour lancer la nouvelle version"
if errorlevel 2 (
  echo  Rien n'a été arrêté. Ferme-le toi-même puis relance ce fichier.
  pause
  exit /b 1
)
taskkill /pid %OLDPID% /f >nul
timeout /t 2 /nobreak >nul

:start
echo.
node server.js
echo.
echo  Le serveur s'est arrêté.
pause
