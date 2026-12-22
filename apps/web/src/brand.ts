// The business details printed on labels.
import type { Assets } from "./data/assets";
import type { PrintBrand } from "./print";

export async function brandFor(assets: Assets, businessName: string): Promise<PrintBrand> {
  const s = await assets.ruleSettings();
  return { businessName, phone: s?.phone ?? "", appUrl: s?.app_url ?? "" };
}
