# Script de démonstration — Bess Maritime à Abidjan

## Intention

Durée recommandée : 5 à 7 minutes, vidéo de 30 secondes en ouverture. Public : collègue opérationnel ou partenaire à Abidjan. Périmètre : Abidjan, San-Pédro et Pointe-Noire. Message à retenir : **la plateforme sait recevoir, valider et afficher des positions maritimes traçables ; la couverture AIS réelle doit être vérifiée sur le terrain avant toute conclusion opérationnelle.**

Ne pas présenter un navire comme réel si la source, l’horodatage ou la position ne sont pas disponibles. Si une zone est vide, dire : « aucune position live réelle observée sur cette zone pendant la fenêtre de test ».

## Déroulé vidéo — 30 secondes

### 0:00–0:06 — Ouverture

**À l’écran :** vue nocturne d’Abidjan et radar cyan, titre `BESS MARITIME`.

**À dire :**

> Voici Bess Maritime, notre poste de suivi maritime pour le Golfe de Guinée. L’objectif est simple : transformer des signaux AIS vérifiables en décisions opérationnelles.

### 0:06–0:15 — Pipeline

**À l’écran :** flux AIS, validation, stockage Supabase, carte.

**À dire :**

> Le flux arrive côté serveur. Chaque position est contrôlée, classifiée par zone et enregistrée avec son fournisseur et son horodatage. Une donnée non classée ou de démonstration ne doit pas être présentée comme du trafic réel.

### 0:15–0:23 — Geofencing

**À l’écran :** anneau autour d’Abidjan, mouvements et alerte contrôlée.

**À dire :**

> Autour d’Abidjan, le geofencing permet de surveiller l’entrée, la sortie et les comportements critiques dans la zone rapprochée. Les alertes sont dédupliquées et restent liées à une position AIS réelle.

### 0:23–0:30 — Conclusion

**À l’écran :** `LA COUVERTURE AIS RÉELLE FAIT FOI`.

**À dire :**

> La plateforme est prête côté logiciel. La prochaine preuve est terrain : recevoir une position récente, horodatée et traçable dans le chenal d’Abidjan.

## Démonstration dans le dashboard

1. Ouvrir la carte et montrer le badge d’état AIS. Expliquer la différence entre « clé configurée », « flux connecté » et « position reçue ».
2. Montrer les trois indicateurs : dernier message AIS, dernière PositionReport et dernière écriture Supabase.
3. Sélectionner successivement Abidjan, San-Pédro et Pointe-Noire. Vérifier que le panneau affiche le fournisseur, `received_at`, latitude, longitude, vitesse et cap.
4. Si un port n’a aucun navire réel, afficher « aucune position live réelle » et ne pas basculer vers un registre ou un nom fictif.
5. Montrer le regroupement visuel des navires à quai. Préciser que le regroupement est graphique et que les coordonnées AIS originales restent inchangées en base.
6. Montrer le filtre par fournisseur. Les positions `is_demo = true`, `is_demo IS NULL` ou `provider = unknown` restent exclues du mode opérationnel.
7. Montrer le geofencing de chaque port : zone de surveillance, zone rapprochée, seuil de vitesse et historique des alertes.
8. Expliquer la provenance : AISstream, MyShipTracking ou autre fournisseur autorisé. Ne jamais dire « réel » sans source affichée.

## Message sur MyShipTracking

Dire :

> MyShipTracking est une source complémentaire d’AIS terrestre. Nous l’utilisons uniquement côté serveur, avec une requête de zone en mode simple, mise en cache et limitée par budget. Nous ne lançons pas une requête par navire et nous n’activons pas de polling continu avec la clé d’essai.

Ne pas montrer la clé. Ne pas la copier dans le navigateur. Ne pas afficher le payload d’autorisation.

## Étape SAR/AIS à présenter comme prochaine évolution

Dire :

> La corrélation SAR/AIS ajoutera une seconde observation indépendante sur Abidjan, San-Pédro et Pointe-Noire. Une image Sentinel-1 peut révéler une cible radar alors que l’AIS est absent ou trop ancien. Le système cherchera d’abord une association temporelle et spatiale plausible. Une cible sans association sera seulement une cible potentiellement non coopérative, jamais un navire identifié automatiquement.

Décrire les étapes :

- sélectionner une scène Sentinel-1 sur l’AOI d’Abidjan ;
- détecter les cibles maritimes ;
- rapprocher les positions AIS autour de l’heure d’acquisition ;
- calculer un rayon dynamique selon vitesse et délai ;
- classer `matched`, `potential_dark_vessel`, `unmatched_or_false_positive` ;
- faire valider les cas critiques par un opérateur.

## Questions probables

**« Le flux est connecté, pourquoi la carte est vide ? »**

> La connexion indique seulement que le canal est ouvert. Il faut encore recevoir des PositionReport valides dans la zone et les écrire en base. La couverture locale, le GPS du navire et la fréquence d’émission peuvent expliquer une carte vide.

**« Peut-on utiliser les noms du registre ? »**

> Oui pour la planification, mais ils doivent rester séparés des positions AIS. Le registre ne prouve pas la présence actuelle du navire.

**« Peut-on lancer l’analyse NVIDIA à chaque clic ? »**

> Non. Le contexte est fingerprinté et mis en cache. Une analyse identique est servie depuis le cache ; un nouvel appel est limité par cooldown et budget.

**« Que signifie un navire sombre ? »**

> Une cible SAR non associée à un AIS dans la fenêtre et le rayon choisis. Ce n’est pas encore une identité, ni une preuve d’infraction. Il faut une revue et éventuellement une source complémentaire.

## Clôture

> La valeur de Bess Maritime ne vient pas d’un grand nombre de marqueurs. Elle vient de la traçabilité : source, position, heure, qualité et niveau de confiance. Nous pouvons commencer gratuitement avec les flux et les outils ouverts, puis activer une source complémentaire seulement lorsqu’elle apporte une valeur mesurable.

## Références

[1]: https://api.myshiptracking.com/ "MyShipTracking API Documentation"
[2]: https://api.myshiptracking.com/docs/vessels-in-zone "MyShipTracking Vessels In Zone"
[3]: https://documentation.dataspace.copernicus.eu/APIs.html "Copernicus Data Space APIs"
[4]: https://pmc.ncbi.nlm.nih.gov/articles/PMC8070621/ "A Synergic Integration of AIS Data and SAR Imagery"
