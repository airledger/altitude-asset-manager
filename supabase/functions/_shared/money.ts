/**
 * Money to the penny as Postgres round(numeric, 2) does it (the exact decimal, half away from zero), the same rule
 * as the app's roundPence in packages/domain (review B2). Floats hold 0.5 × 2.01 as 1.00499…, so the pence are
 * first taken to 15 significant figures, which drops that error and nothing real.
 */
export const pence = (pounds: number): number => {
  const p = Math.round(Number((Math.abs(pounds) * 100).toPrecision(15)));
  return Math.sign(pounds) * p || 0;
};

/** Pounds rounded to the penny by the same rule. */
export const round2 = (pounds: number): number => pence(pounds) / 100;
