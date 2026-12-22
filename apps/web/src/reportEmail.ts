// The email a service report is sent with, before the user edits it.
import { formatDate } from "@airledger/domain";
import type { ClientRow } from "./data/assets";
import type { ReportRow } from "./reports";
import type { ReportCtx } from "./issueReport";

export function draft(
  business: string,
  ctx: Pick<ReportCtx, "job" | "system">,
  client: ClientRow | null,
  r: Pick<ReportRow, "ref">,
  engineer: string,
) {
  const install = ctx.job.type === "Installation" || ctx.job.type === "Commissioning";
  const what = install ? "installation and commissioning" : "service";
  const site = ctx.system.site_postcode || ctx.system.name;
  const first = (client?.contact_name || "").split(" ")[0] || "there";
  return {
    subject: `${install ? "Installation & commissioning" : "Service"} report ${r.ref} – ${site}`,
    message: `Hi ${first},\n\nPlease find attached your ${what} report for ${ctx.system.name || "your air conditioning"}${ctx.system.site_postcode ? ` at ${ctx.system.site_postcode}` : ""}, completed on ${formatDate(ctx.job.date)}. It lists the work carried out on each unit and is signed by our engineer. Please keep it for your records, as it's evidence of servicing for any warranty claim.\n\nReport reference: ${r.ref}\n\nKind regards,\n${engineer}\n${business}`,
  };
}
