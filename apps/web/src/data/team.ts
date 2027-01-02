// The business's people, and their calendar links.
import type { Db, Row } from "../supabase";
import type { New } from "./assets";
import { appOrigin } from "../native";
import { fail, one as only, rows } from "../db";

/**
 * Someone who can be booked on jobs. user_id is empty until they've joined with their invite.
 * `sub`: a subcontractor, who sees only the jobs booked to them.
 */
export type PersonRow = Pick<
  Row<"people">,
  "id" | "user_id" | "name" | "email" | "phone" | "fgas_cert" | "active" | "sub" | "company"
>;

/** Who a new job goes to: the business's default engineer if they're in the team, otherwise you. */
export function defaultPerson(people: PersonRow[], defaultName: string, userId: string) {
  const name = defaultName.trim().toLowerCase();
  return (
    (name && people.find((x) => x.active && x.name.trim().toLowerCase() === name)) ||
    people.find((x) => x.active && x.user_id === userId) ||
    null
  );
}

/** The links that add a calendar feed to each calendar app. `name` is what the calendar is called there. */
export function calendarUrls(
  token: string,
  name: string,
  origin = appOrigin(),
  server = (import.meta.env.VITE_CALENDAR_URL as string | undefined)?.trim(),
) {
  // The live app is static files, so its links go to the calendar server function; beta's Worker answers /cal/.
  const https = server ? `${server.replace(/\/$/, "")}/${token}.ics` : `${origin}/cal/${token}.ics`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return {
    https,
    apple: webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(name)}`,
    outlookWork: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(name)}`,
  };
}

const PERSON = "id, user_id, name, email, phone, fgas_cert, active, sub, company";

export function teamApi(sb: Db, orgId: string, userId: string) {
  return {
    /** The team: everyone who can be booked on a job, active first, then by name. */
    async people(): Promise<PersonRow[]> {
      return rows(
        await sb
          .from("people")
          .select(PERSON)
          .eq("org_id", orgId)
          .order("active", { ascending: false })
          .order("name"),
      );
    },
    /** The signed-in user's own row in the team, if they have one. */
    async me(): Promise<PersonRow | null> {
      if (!userId) return null;
      const mine = rows(
        await sb
          .from("people")
          .select(PERSON)
          .eq("org_id", orgId)
          .eq("user_id", userId)
          .eq("active", true)
          .order("name")
          .range(0, 0),
      );
      return mine[0] ?? null;
    },
    /** Owners add and edit anyone; people can edit their own phone and F-gas certificate. */
    async savePerson(
      row: New<Omit<PersonRow, "user_id" | "sub" | "company">> & Partial<Pick<PersonRow, "sub" | "company">>,
    ): Promise<string> {
      const { id, name, email, phone, fgas_cert, active, sub, company } = row;
      const fields = {
        name,
        email,
        phone,
        fgas_cert,
        active,
        ...(sub === undefined ? {} : { sub }),
        ...(company === undefined ? {} : { company }),
      };
      const q = id
        ? sb.from("people").update(fields).eq("id", id).eq("org_id", orgId).select("id")
        : sb
            .from("people")
            .insert({ ...fields, org_id: orgId })
            .select("id");
      const { data, error } = await q;
      if (error?.message.includes("people_org_email"))
        throw new Error("Someone in the team already has that email address.");
      fail(error);
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as { id: string }[];
      if (!rows[0]) throw new Error("Only an owner can change someone else's details.");
      return rows[0].id;
    },
    /** Owner: an invite link locked to the person's email. A new one replaces any unused one. */
    async invitePerson(personId: string): Promise<string> {
      return only(await sb.rpc("invite_person", { p_person: personId }));
    },
    /** The private calendar feed token for a person, or for every job (null, owners only). */
    async calendarToken(personId: string | null, renew = false): Promise<string> {
      return only(
        await sb.rpc("calendar_link", {
          p_org: orgId,
          p_person: personId,
          p_new: renew,
        }),
      );
    },
    async defaultEngineer(): Promise<string> {
      const { data, error } = await sb
        .from("org_settings")
        .select("default_engineer")
        .eq("org_id", orgId)
        .maybeSingle();
      fail(error);
      return data?.default_engineer ?? "";
    },
  };
}
