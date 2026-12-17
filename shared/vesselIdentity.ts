const FIXED_EQUIPMENT_MMSIS = new Set([
  "999909999",
]);

const FIXED_EQUIPMENT_NAME = /\b(?:JETTY|PONTOON|PONTON|BUOY|BOU[ÉE]E|BEACON|BALISE|FIXED|STATION|SHORE|TERMINAL EQUIPMENT|MOC OFFICE)\b/i;

export type VesselIdentity = {
  mmsi?: string | null;
  name?: string | null;
};

/** Retourne false pour les identifiants explicitement connus comme équipements fixes. */
export function isCountableVessel(identity: VesselIdentity): boolean {
  const mmsi = String(identity.mmsi ?? "").trim();
  const name = String(identity.name ?? "").trim();
  if (FIXED_EQUIPMENT_MMSIS.has(mmsi)) return false;
  if (name && FIXED_EQUIPMENT_NAME.test(name)) return false;
  return /^\d{9}$/.test(mmsi);
}
