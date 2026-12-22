// The business's own details, rules and reminder wording.
import type { StickerDesign } from "../sticker";
import type { Db, Json, Row } from "../supabase";
import type { Settings } from "@airledger/domain";
import { fail, maybe } from "../db";

export const PROFILE_FIELDS = [
  "trading_as",
  "phone",
  "email",
  "website",
  "address",
  "company_no",
  "vat_no",
  "fgas_cert",
] as const;

export type ProfileField = (typeof PROFILE_FIELDS)[number];

/** `sticker_design` is as stored: read it with readDesign, which checks it. */
export type Profile = Record<ProfileField, string> & { app_url: string; sticker_design: Json };

/** The settings the due-date rules read. */
export type RuleSettings = Pick<
  Row<"org_settings">,
  | "default_interval_months"
  | "reminder_lead_days"
  | "chase_after_days"
  | "warranty_years"
  | "phone"
  | "app_url"
>;

export type ReminderSettings = Pick<
  Row<"org_settings">,
  "email_subject" | "email_body" | "sms_body" | "phone" | "default_engineer" | "trading_as"
>;

/** The live app's wording, used until a business writes its own (Business settings). */
export const DEFAULT_TEMPLATES = {
  email_subject: "Your air conditioning service is due – {site}",
  email_body:
    "Hi {contact},\n\nOur records show the air conditioning at {site} ({units}) is due its annual service on {dueDate}.\n\nRegular servicing keeps the system running efficiently, keeps the air clean and keeps your manufacturer's warranty valid.\n\nJust reply to this email or call us on {phone} and we'll book a time that suits you.\n\nKind regards,\n{engineer}\n{business}",
  sms_body:
    "Hi {contact}, it's {engineer} from {business}. Your air con at {site} is due its annual service ({dueDate}). Reply or call {phone} to book a time. Thanks!",
};

/** Fills {placeholders}; unknown ones are left as they are. */
export const fillTemplate = (t: string, map: Record<string, string>) =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => map[k] ?? m);

export function toSettings(r: RuleSettings | null): Settings {
  return {
    defaultInterval: r?.default_interval_months ?? 12,
    reminderLeadDays: r?.reminder_lead_days ?? 30,
    chaseAfterDays: r?.chase_after_days ?? 14,
    warrantyYears: r?.warranty_years ?? 5,
  };
}

export function orgSettingsApi(sb: Db, orgId: string) {
  return {
    /** The business's contact details and saved sticker design. */
    async profile(): Promise<Profile> {
      const { data, error } = await sb
        .from("org_settings")
        .select(`${PROFILE_FIELDS.join(", ")}, app_url, sticker_design`)
        .eq("org_id", orgId)
        .maybeSingle();
      fail(error);
      const row = (data ?? {}) as Partial<Profile>;
      return {
        ...(Object.fromEntries(PROFILE_FIELDS.map((k) => [k, row[k] ?? ""])) as Record<ProfileField, string>),
        app_url: row.app_url ?? "",
        sticker_design: row.sticker_design ?? {},
      };
    },
    /** Owner only (the database refuses anyone else). */
    async saveProfile(fields: Partial<Record<ProfileField, string>> & { sticker_design?: StickerDesign }) {
      const { data, error } = await sb
        .from("org_settings")
        .update(fields)
        .eq("org_id", orgId)
        .select("org_id");
      fail(error);
      if (Array.isArray(data) && data.length === 0) throw new Error("Only an owner can change this.");
    },
    /** Reminder templates and the details they fill in. */
    async reminderSettings(): Promise<ReminderSettings> {
      const { data, error } = await sb
        .from("org_settings")
        .select("email_subject, email_body, sms_body, phone, default_engineer, trading_as")
        .eq("org_id", orgId)
        .maybeSingle();
      fail(error);
      const r = (data ?? {}) as Partial<ReminderSettings>;
      return {
        email_subject: r.email_subject || DEFAULT_TEMPLATES.email_subject,
        email_body: r.email_body || DEFAULT_TEMPLATES.email_body,
        sms_body: r.sms_body || DEFAULT_TEMPLATES.sms_body,
        phone: r.phone ?? "",
        default_engineer: r.default_engineer ?? "",
        trading_as: r.trading_as ?? "",
      };
    },
    async ruleSettings(): Promise<RuleSettings | null> {
      return maybe(
        await sb
          .from("org_settings")
          .select(
            "default_interval_months, reminder_lead_days, chase_after_days, warranty_years, phone, app_url",
          )
          .eq("org_id", orgId)
          .maybeSingle(),
      );
    },
  };
}
