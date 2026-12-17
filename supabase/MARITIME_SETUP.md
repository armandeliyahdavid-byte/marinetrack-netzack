

## 11. Alertes d’entrée et de sortie de zone

Le worker conserve le dernier port observé pour chaque MMSI en mémoire. Une transition confirmée entre Abidjan et Pointe-Noire crée deux événements dans `public.maritime_alerts` : `zone_entry` et `zone_exit`, avec un cooldown de 30 minutes.

```sql
select mmsi, vessel_name, port, alert_type, detected_at, message
from public.maritime_alerts
where alert_type in ('zone_entry', 'zone_exit')
order by detected_at desc
limit 50;
```

Important : une absence de trame AIS ne signifie pas qu’un navire a quitté la zone. Le système conserve donc un état « inconnu » jusqu’à l’observation suivante. Pour une surveillance persistante, le worker doit fonctionner dans un environnement serveur avec redémarrage automatique et état durable si les transitions doivent survivre à un redémarrage.
