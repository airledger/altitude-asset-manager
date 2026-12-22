import type { ReportsApi } from "../reports";
import type { SmsApi } from "../sms";
import { TextSettingsForm } from "./Texts";
import { ReportSettingsForm } from "./reports/ReportSettingsForm";
import { useMemo, useState, type FormEvent } from "react";
import { portalApi } from "../portal";
import { PortalSettingsForm } from "./PortalAdmin";
import type { Api, Business } from "../api";
import { Icon } from "../icons";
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

/** Team and the materials catalogue live under Business. */
function BusinessLinks() {
  return (
    <nav className="card linkcard" aria-label="Business sections">
      <ul className="rows">
        <li>
          <a className="item" href="#/team">
            <Icon name="team" />
            <span className="main">
              <span className="t">Team</span>
              <span className="m">Owners and engineers, and invite links</span>
            </span>
            <Icon name="chevron" size={18} />
          </a>
        </li>
        <li>
          <a className="item" href="#/materials">
            <Icon name="jobs" />
            <span className="main">
              <span className="t">Materials</span>
              <span className="m">The service kit each job's parts list is worked out from</span>
            </span>
            <Icon name="chevron" size={18} />
          </a>
        </li>
        <li>
          <a className="item" href="#/subcontractors">
            <Icon name="team" />
            <span className="main">
              <span className="t">Subcontractors</span>
              <span className="m">Their charges to approve, and their insurance and certificates</span>
            </span>
            <Icon name="chevron" size={18} />
          </a>
        </li>
        <li>
          <a className="item" href="#/forms">
            <Icon name="jobs" />
            <span className="main">
              <span className="t">Forms and checklists</span>
              <span className="m">What engineers fill in on each type of job, for the service report</span>
            </span>
            <Icon name="chevron" size={18} />
          </a>
        </li>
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
        <BusinessLinks />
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
      <BusinessLinks />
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
