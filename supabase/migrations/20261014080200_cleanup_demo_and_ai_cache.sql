-- Bess Radar Marine — nettoyage ciblé et traçabilité des positions
-- Non destructif pour les navires non identifiés comme démonstration.

alter table public.ais_positions
  add column if not exists is_demo boolean not null default false;

alter table public.ais_positions
  add column if not exists provider text not null default 'unknown';

-- Compatibilité avec le dashboard et les workers historiques.
alter table public.ais_positions
  add column if not exists src text not null default 'terrestrial';

alter table public.ai_risk_reports
  add column if not exists input_fingerprint text;

alter table public.ai_risk_reports
  add column if not exists cache_expires_at timestamptz;

create index if not exists ais_positions_provider_demo_received_idx
  on public.ais_positions (provider, is_demo, received_at desc);

create index if not exists ai_risk_reports_fingerprint_idx
  on public.ai_risk_reports (input_fingerprint, created_at desc);

-- Ces MMSI ont été créés explicitement par le seed de démonstration ou le mock UI.
-- Les navires du Nigeria et toutes les autres lignes sont conservés.
update public.ais_positions
set is_demo = true, provider = 'demo-seed', src = 'demo'
where mmsi in (
  '636123456', -- MV VRIDI ANCHOR
  '636123457', -- COTE D IVOIRE EXPRESS
  '636123458', -- GULF OF GUINEA STAR
  '636123459'  -- POINTE NOIRE SUPPLY
);

delete from public.maritime_alerts
where mmsi in ('636123456', '636123457', '636123458', '636123459');

delete from public.ais_positions
where mmsi in ('636123456', '636123457', '636123458', '636123459');

-- Les anciennes lignes non démo sont conservées, mais explicitement classées
-- comme provenance historique non déterminée tant que le fournisseur original
-- n'est pas disponible dans l'historique.
update public.ais_positions
set is_demo = false,
    provider = case
      when provider is null or btrim(provider) = '' or provider = 'ais_positions'
        then 'legacy-unclassified'
      else provider
    end
where is_demo is distinct from false
   or provider is null
   or btrim(provider) = ''
   or provider = 'ais_positions';

comment on column public.ais_positions.is_demo is
  'true uniquement pour une donnée synthétique explicitement identifiée.';
comment on column public.ais_positions.provider is
  'Fournisseur d’origine : aisstream, vesselapi, kpler, aishub ou legacy-unclassified.';
comment on column public.ai_risk_reports.input_fingerprint is
  'Empreinte SHA-256 du contexte AIS et de la question utilisés pour le cache.';
comment on column public.ai_risk_reports.cache_expires_at is
  'Date d’expiration du résultat réutilisable.';

notify pgrst, 'reload schema';
notify pgrst, 'reload config';
