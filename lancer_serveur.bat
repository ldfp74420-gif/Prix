@echo off
title Serveur Scan & Prix Leclerc
echo ========================================================
echo   Lancement du serveur local pour Scan & Prix Leclerc
echo ========================================================
echo.
echo Ouverture sur http://localhost:8080 ...
echo.
start http://localhost:8080
python -m http.server 8080
pause
