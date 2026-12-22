// What an engineer checks on each kind of job, and how leaks are tested for.

export const CHECKS = {
  filters: "Filters cleaned or replaced",
  coil: "Coils cleaned and sanitised",
  drain: "Condensate drain tested",
  fan: "Fans and louvres checked",
  electrical: "Electrical checks",
  operation: "Heat and cool operation tested",
} as const;

export const INSTALL_CHECKS = {
  mounted: "Mounted level and secure",
  pipework: "Pipework insulated and clipped",
  drain: "Condensate fall and drain tested",
  electrical: "Electrical tests and isolation",
  operation: "Heat and cool operation tested",
  sticker: "Asset label fitted",
  handoverU: "Controls shown to customer",
} as const;

export const ALL_CHECKS: Record<string, string> = { ...CHECKS, ...INSTALL_CHECKS };

/** Checks that only make sense on an indoor unit. */
export const INDOOR_ONLY = ["filters", "drain", "handoverU"];

export const LEAK_METHODS = [
  "Direct – electronic detector",
  "Direct – bubble solution",
  "Indirect – pressure/temperature analysis",
  "Automatic leak detection system",
] as const;
