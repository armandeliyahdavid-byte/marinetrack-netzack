-- BESS Radar Marine / migration non destructive de public.navires
-- À exécuter dans le même projet Supabase après vérification de la table existante.
-- Ne supprime aucune colonne existante : nom et type_navire restent conservés.

begin;

-- Colonnes attendues par le dashboard AfriTrack/Kpler.
alter table public.navires add column if not exists nom text;
alter table public.navires add column if not exists name text;
alter table public.navires add column if not exists type_navire text;
alter table public.navires add column if not exists destination text;
alter table public.navires add column if not exists src text default 'terrestrial';
alter table public.navires add column if not exists port text default 'abidjan';
alter table public.navires add column if not exists updated_at timestamptz;

-- Reprendre les données déjà présentes dans les colonnes BESS.
update public.navires
set nom = coalesce(nom, name),
    name = coalesce(name, nom),
    updated_at = coalesce(updated_at, created_at),
    src = coalesce(src, 'terrestrial'),
    port = coalesce(port, 'abidjan')
where name is null
   or updated_at is null
   or src is null
   or port is null;

-- Contraintes utiles pour éviter des valeurs incohérentes dans les nouvelles colonnes.
alter table public.navires drop constraint if exists navires_src_check;
alter table public.navires add constraint navires_src_check
  check (src in ('terrestrial', 'satellite', 'demo'));

alter table public.navires drop constraint if exists navires_port_check;
alter table public.navires add constraint navires_port_check
  check (port in ('abidjan', 'pointe-noire', 'offshore'));

create index if not exists navires_updated_at_idx on public.navires (updated_at desc);
create index if not exists navires_src_idx on public.navires (src);
create index if not exists navires_port_updated_at_idx on public.navires (port, updated_at desc);

-- Lecture dashboard conservée ; l’écriture reste réservée au worker service_role.
alter table public.navires enable row level security;
drop policy if exists "public can read vessel snapshots" on public.navires;
create policy "public can read vessel snapshots"
  on public.navires for select
  to anon, authenticated
  using (true);

commit;

-- Vérification rapide :
-- select id, mmsi, nom, name, type_navire, destination, port, src, updated_at
-- from public.navires order by updated_at desc nulls last limit 10;
