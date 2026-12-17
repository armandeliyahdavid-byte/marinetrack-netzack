# Archive source MarineTrack

Cette archive contient le code source, les tests, les scripts, la configuration publique, les documents techniques et les fichiers de migration du projet MarineTrack.

Exclus volontairement :
- secrets, fichiers `.env`, fichiers dont le nom contient `secret` ou `credential` ;
- dépendances installées (`node_modules`) ;
- historique Git (`.git`) ;
- journaux et artefacts temporaires (`.manus-logs`, `runs`, `__pycache__`, fichiers `.log`).

Les valeurs sensibles doivent être recréées dans l’environnement d’exécution et ne sont pas incluses dans cette archive.
