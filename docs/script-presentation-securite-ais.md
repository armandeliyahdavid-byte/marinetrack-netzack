# Script de présentation : Sécurité et Providers AIS Bess Maritime

## Introduction (Couverture)
"Bonjour. Voici un point sur la sécurisation de notre infrastructure Bess Maritime, plus précisément sur la gestion de nos clés API et de nos sources de données maritimes. L'objectif est double : protéger nos accès et maîtriser notre consommation de crédits."

## Diagnostic 401 (Diagnostic final)
"Nous avons rencontré une erreur HTTP 401 sur MyShipTracking. C’est une erreur de type 'Unauthorized'. Mon diagnostic montre que la variable est correctement nommée et formatée sur le serveur, mais elle est rejetée par l'API. Nous avons testé les deux méthodes courantes — Bearer et x-api-key — sans succès pour l'instant. Cela signifie que le problème vient soit de la clé elle-même, soit de l'activation du compte."

## Mur Backend-Frontend (Variables serveur)
"Un point essentiel sur la sécurité : nos clés API sont stockées exclusivement dans le backend. Elles ne transitent jamais vers le navigateur de l'utilisateur à Abidjan. Le frontend reçoit les positions des navires déjà traitées par nos scripts, mais n'a jamais accès aux secrets. C'est ce cloisonnement qui garantit qu'aucune personne tierce ne peut intercepter ou utiliser nos crédits."

## Stratégie de Providers (Gestion des providers)
"Notre architecture privilégie AISstream comme source principale car elle couvre bien le Golfe de Guinée et reste gratuite via notre système de collecte GitHub Actions. MyShipTracking est maintenu comme une source de secours précieuse pour sa précision côtière, mais il reste verrouillé et désactivé par défaut. Il ne sera réactivé que manuellement une fois l'authentification validée."

## Validation sans risque (Plan de validation)
"Pour la suite, nous suivons un protocole strict. D'abord des tests unitaires locaux sans appel réseau. Ensuite, uniquement quand la clé sera validée, nous ferons des tests de couverture 'one-shot' : un seul appel sur des zones très serrées à Abidjan, San-Pédro et Pointe-Noire. On a aussi intégré un système de cache et des limites automatiques pour qu'on ne dépasse jamais notre budget de crédits."

## Conclusion
"À retenir : aucune source payante n'est branchée sur le flux automatique tant qu'on n'a pas un code succès HTTP 200 sur le compte. C'est la garantie d'une plateforme stable, sûre et économiquement maîtrisée."
