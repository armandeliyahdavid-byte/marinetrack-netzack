-- AfriTrack Maritime / test contrôlé d’insertion AIS
-- À exécuter après supabase/init.sql dans le même projet Supabase.
-- Cette ligne est volontairement identifiable et peut être supprimée après vérification.

begin;

insert into public.ais_positions (
  mmsi, latitude, longitude, sog, cog, src, provider, port, ts
) values (
  '999000001',
  5.2750,
  -4.0100,
  8.4,
  278.0,
  'terrestrial',
  'manual-test',
  'abidjan',
  timezone('utc', now())
)
on conflict (mmsi, ts, provider) do nothing;

insert into public.navires (
  mmsi, name, destination, latitude, longitude, vitesse, cap, statut, src, port, updated_at
) values (
  '999000001',
  'AFRITRACK TEST AIS',
  'Abidjan',
  5.2750,
  -4.0100,
  8.4,
  278.0,
  'under_way',
  'terrestrial',
  'abidjan',
  timezone('utc', now())
)
on conflict (mmsi) do update set
  name = excluded.name,
  destination = excluded.destination,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  vitesse = excluded.vitesse,
  cap = excluded.cap,
  statut = excluded.statut,
  src = excluded.src,
  port = excluded.port,
  updated_at = excluded.updated_at;

select p.mmsi, p.port, p.src, p.provider, p.latitude, p.longitude, p.sog, p.cog, p.ts
from public.ais_positions p
where p.mmsi = '999000001'
order by p.ts desc
limit 1;

-- Après vérification, supprimer uniquement la donnée de test :
-- delete from public.ais_positions where mmsi = '999000001' and provider = 'manual-test';
-- delete from public.navires where mmsi = '999000001';

commit;
