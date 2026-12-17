export type AisOperationalStatus = "underway" | "moored" | "anchored";

/** Classification opérationnelle indépendante de la zone géographique. */
export function statusFromSpeed(speedKnots: number | null | undefined): AisOperationalStatus {
  const speed = Number(speedKnots);
  if (!Number.isFinite(speed) || speed <= 0.5) return "moored";
  if (speed <= 2) return "anchored";
  return "underway";
}

export function statusLabel(status: AisOperationalStatus): string {
  return status === "moored" ? "À quai" : status === "anchored" ? "Au mouillage" : "En route";
}
