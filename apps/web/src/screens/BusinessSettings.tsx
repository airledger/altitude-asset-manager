import type { ReportsApi } from "../reports";
import type { SmsApi } from "../sms";
import { TextSettingsForm } from "./Texts";
import { ReportSettingsForm } from "./reports/ReportSettingsForm";
import { useMemo, useState, type FormEvent } from "react";
import { portalApi } from "../portal";
import { PortalSettingsForm } from "./PortalAdmin";
import type { Api, Business } from "../api";
import { Icon } from "../icons";
import { PAGES } from "./pages";
import { PageHead } from "../ui";
import { PROFILE_FIELDS, type ProfileField } from "../data/orgSettings";
import { type Assets } from "../data/assets";
import { Area, Text } from "../fields";
import { ErrorLine, useAction } from "../useAction";
import { appOrigin } from "../native";
import { DeleteBusiness } from "./Account";
import { PlanLinks } from "./plans/PlanBanner";
import type { PlansApi } from "../plans";
import { useLoad } from "../useLoad";

const BUSINESS_LINKS = [
  { route: "team", icon: "team", t: "Team", m: "Owners and engineers, and invite links" },
  {
    route: "materials",
    icon: "jobs",
    t: "Materials",
    m: "The service kit each job's parts list is worked out from",
  },
  {
    route: "subcontractors",
    icon: "team",
    t: "Subcontractors",
    m: "Their charges to approve, and their insurance and certificates",
  },
  {
    route: "forms",
    icon: "jobs",
    t: "Forms and checklists",
    m: "What engineers fill in on each type of job, for the service report",
  },
] as const;

/** Team, materials and the rest live under Business. Engineers only see the ones they can open. */
function BusinessLinks({ owner }: { owner: boolean }) {
  const links = BUSINESS_LINKS.filter((l) => owner || !PAGES.get(l.route)?.owners);
  return (
    <nav className="card linkcard" aria-label="Business sections">
      <ul className="rows">
        {links.map((l) => (
          <li key={l.route}>
            <a className="item" href={`#/${l.route}`}>
              <Icon name={l.icon} />
              <span className="main">
                <span className="t">{l.t}</span>
                <span className="m">{l.m}</span>
              </span>
              <Icon name="chevron" size={18} />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Owner only: business name, the branded sign-in link (?b=slug) and the logo. */
export function BusinessSettings({
  api,
  assets,
  reports,
  sms,
  plans,
  business,
  saved,
}: {
  api: Api;
  assets: Assets;
  reports: ReportsApi;
  sms?: SmsApi;
  plans?: PlansApi;
  business: Business;
  saved: () => void;
}) {
  const [logoUrl, setLogoUrl] = useState(business.logoUrl);
  const portal = useMemo(() => portalApi(api.client), [api]);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();

  if (business.role !== "owner")
    return (
      <>
        <PageHead title={business.name} sub="Business details" />
        <BusinessLinks owner={false} />
        <section className="card">
          <p>Only an owner can change the business details.</p>
        </section>
      </>
    );

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setDone(false);
    void run(async () => {
      await api.updateBusiness(
        business.id,
        String(form.get("name") ?? ""),
        String(form.get("slug") ?? ""),
        logoUrl,
      );
      setDone(true);
      saved();
    });
  }

  function upload(file: File | undefined) {
    if (!file) return;
    void run(async () => setLogoUrl(await api.uploadLogo(business.id, file)));
  }

  const link = business.slug ? `${appOrigin()}/?b=${business.slug}` : "";
  return (
    <>
      <PageHead title="Business" sub="Your name, sign-in link and logo" />
      <BusinessLinks owner />
      {plans && <PlanLinks plans={plans} orgId={business.id} />}
      <form className="card form narrowform" onSubmit={submit}>
        <ErrorLine error={error} />
        {done && <p className="ok">Saved.</p>}
        <label>
          Business name
          <input name="name" defaultValue={business.name} required />
        </label>
        <label>
          Sign-in link name
          <input name="slug" defaultValue={business.slug ?? ""} pattern="[a-z0-9-]*" />
        </label>
        {link && <p className="note">Your team signs in at {link}</p>}
        <div className="logo-row">
          {logoUrl ? <img src={logoUrl} alt="Business logo" /> : <span className="note">No logo yet</span>}
          <label className="btn">
            {logoUrl ? "Change logo" : "Add logo"}
            <input type="file" accept="image/*" hidden onChange={(e) => upload(e.currentTarget.files?.[0])} />
          </label>
          {logoUrl && (
            <button type="button" className="btn" onClick={() => setLogoUrl(null)}>
              Remove
            </button>
          )}
        </div>
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      <ProfileForm assets={assets} />
      {business.role === "owner" && <ReportSettingsForm reports={reports} />}
      {sms && <TextSettingsForm sms={sms} business={business.name} />}
      <PortalSettingsForm portal={portal} orgId={business.id} />
      <DeleteBusiness api={api} business={business} done={saved} />
    </>
  );
}

const PROFILE_LABELS: Record<ProfileField, [string, string?]> = {
  trading_as: ["Trading name (if different)"],
  phone: ["Phone", "tel"],
  email: ["Email", "email"],
  website: ["Website"],
  address: ["Address"],
  company_no: ["Company number"],
  vat_no: ["VAT number"],
  fgas_cert: ["F-gas company certificate number"],
};

/** Contact and company details, used on stickers, reports and invoices. */
function ProfileForm({ assets }: { assets: Assets }) {
  const profile = useLoad(() => assets.profile(), [assets]);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  if (!profile.value) return <ErrorLine error={profile.error} />;
  const v = profile.value;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setDone(false);
    void run(async () => {
      await assets.saveProfile(
        Object.fromEntries(PROFILE_FIELDS.map((k) => [k, String(form.get(k) ?? "").trim()])),
      );
      setDone(true);
    });
  }
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Business details</h2>
      <p className="note">Shown on your asset labels, service reports and invoices.</p>
      <ErrorLine error={error} />
      {done && <p className="ok">Saved.</p>}
      {PROFILE_FIELDS.map((k) => {
        const [label, type] = PROFILE_LABELS[k];
        return k === "address" ? (
          <Area key={k} name={k} label={label} value={v[k]} />
        ) : (
          <Text key={k} name={k} label={label} type={type ?? "text"} value={v[k]} />
        );
      })}
      <div className="row">
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save details"}
        </button>
      </div>
    </form>
  );
}
