-- Bess Radar Marine / AISHub
-- Le projet utilise public.ais_positions, pas public.positions.

ALTER TABLE public.ais_positions
  ADD COLUMN IF NOT EXISTS vessel_name text,
  ADD COLUMN IF NOT EXISTS dwt numeric,
  ADD COLUMN IF NOT EXISTS length numeric,
  ADD COLUMN IF NOT EXISTS unlocode text,
  ADD COLUMN IF NOT EXISTS country text;

CREATE INDEX IF NOT EXISTS ais_positions_port_idx ON public.ais_positions (port);
CREATE INDEX IF NOT EXISTS ais_positions_unlocode_idx ON public.ais_positions (unlocode);
CREATE INDEX IF NOT EXISTS ais_positions_country_idx ON public.ais_positions (country);

COMMENT ON COLUMN public.ais_positions.vessel_name IS 'Nom fourni par la source AIS, notamment AISHub.';
COMMENT ON COLUMN public.ais_positions.dwt IS 'Deadweight tonnage fourni par la source lorsqu’il est disponible.';
COMMENT ON COLUMN public.ais_positions.length IS 'Longueur du navire en mètres lorsqu’elle est disponible.';
COMMENT ON COLUMN public.ais_positions.unlocode IS 'UN/LOCODE du port proche classifié.';
COMMENT ON COLUMN public.ais_positions.country IS 'Code pays ISO du port proche classifié.';
