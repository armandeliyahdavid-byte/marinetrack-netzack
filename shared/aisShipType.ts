export type AisVesselCategory =
  | "tanker"
  | "cargo"
  | "container"
  | "passenger"
  | "fishing"
  | "service"
  | "tugboat"
  | "military"
  | "yacht"
  | "other";

/**
 * Classification AIS AIVDM 0–99. Les sous-types ne sont pas toujours
 * disponibles ; la catégorie "other" est conservée plutôt que d'inventer.
 */
export function classifyAisShipType(value: unknown): AisVesselCategory {
  const type = Number(value);
  if (!Number.isInteger(type) || type < 0 || type > 99) return "other";
  if (type >= 80 && type <= 89) return "tanker";
  if (type >= 70 && type <= 79) return "cargo";
  if (type >= 60 && type <= 69) return "passenger";
  if (type >= 50 && type <= 59) return "service";
  if (type >= 40 && type <= 49) return "service";
  if (type >= 30 && type <= 34) return "fishing";
  if (type === 35) return "military";
  if (type >= 36 && type <= 37) return "yacht";
  if (type >= 20 && type <= 29) return "tugboat";
  return "other";
}
