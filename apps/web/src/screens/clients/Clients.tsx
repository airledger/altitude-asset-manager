// The client list, a client's page and the form to add or change one.
import { dueStatus, systemInfo } from "@airledger/domain";
import { useState, type FormEvent, type ReactNode } from "react";
import { PREFERRED_CONTACT, toDomain, type Assets, type ClientRow } from "../../data/assets";
import { toSettings } from "../../data/orgSettings";
import { Area, Check, Pick, readForm, Text } from "../../fields";
import { Icon } from "../../icons";
import { Empty, initials, Loading, PageHead } from "../../ui";
import { toJob, type JobsApi } from "../../data/jobs";
import { ErrorLine, useAction } from "../../useAction";
import { go } from "../../nav";
import { todayIso } from "../../dates";
import { plural } from "../../text";
import { useLoad } from "../../useLoad";
import { Fact, FormButtons, NotFound } from "./parts";

export function ClientList({ assets, owner = false }: { assets: Assets; owner?: boolean }) {
  const { value: clients, error } = useLoad(() => assets.clients(), [assets]);
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = (clients ?? []).filter(
    (c) =>
      !needle || [c.name, c.contact_name, c.postcode, c.email].some((v) => v.toLowerCase().includes(needle)),
  );
  return (
    <>
      <PageHead title="Clients" sub={clients ? plural(clients.length, "client") : " "}>
        <a className="btn" href="#/register">
          Asset register
        </a>
        {owner && (
          <a className="btn" href="#/import">
            Import
          </a>
        )}
        <a className="btn pri" href="#/client/new">
          <Icon name="plus" size={18} />
          Add client
        </a>
      </PageHead>
      <section className="card">
        <ErrorLine error={error} />
        <input
          type="search"
          className="search"
          aria-label="Search clients"
          placeholder="Search name, contact or postcode"
          value={q}
          onChange={(e) => setQ(e.currentTarget.value)}
        />
        {!clients ? (
          <Loading />
        ) : shown.length === 0 ? (
          clients.length ? (
            <Empty icon="clients" title="No clients match" />
          ) : (
            <Empty icon="clients" title="No clients yet">
              Add your first client, then their installs and units.
            </Empty>
          )
        ) : (
          <ul className="rows widetable">
            <li className="thead" aria-hidden="true">
              <span className="avatar-gap" />
              <span className="main">Client</span>
              <span className="cell wide w-name">Contact</span>
              <span className="cell wide w-phone">Phone</span>
              <span className="cell wide w-pc">Postcode</span>
              <span className="cell wide w-num">Installs</span>
              <span className="w-status" />
            </li>
            {shown.map((c) => (
              <li key={c.id}>
                <a href={`#/client/${c.id}`} className="item">
                  <span className="avatar">{initials(c.name)}</span>
                  <span className="main">
                    <span className="t">{c.name}</span>
                    <span className="m narrow">
                      {[c.postcode, plural(c.systems[0]?.count ?? 0, "install")].filter(Boolean).join(" · ")}
                      {c.on_service_plan && " · Service plan"}
                    </span>
                  </span>
                  <span className="cell wide w-name">{c.contact_name}</span>
                  <span className="cell wide w-phone">{c.phone}</span>
                  <span className="cell wide w-pc">{c.postcode}</span>
                  <span className="cell wide w-num">{c.systems[0]?.count ?? 0}</span>
                  <span className="w-status">
                    {c.on_service_plan && <span className="pill green">Plan</span>}
                  </span>
                  <Icon name="chevron" size={18} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function ClientPage({
  assets,
  jobs,
  id,
  children,
}: {
  assets: Assets;
  jobs: JobsApi;
  id: string;
  children?: ReactNode;
}) {
  const isNew = id === "new";
  const client = useLoad(() => (isNew ? Promise.resolve(null) : assets.client(id)), [assets, id]);
  const systems = useLoad(() => (isNew ? Promise.resolve([]) : assets.systems(id)), [assets, id]);
  const settings = useLoad(() => assets.ruleSettings(), [assets]);
  // Due dates count service history, as on the install page (review B4).
  const systemIds = (systems.value ?? []).map((s) => s.id).join(",");
  const history = useLoad(
    () => jobs.jobsForSystems(systemIds ? systemIds.split(",") : []),
    [jobs, systemIds],
  );
  const [editing, setEditing] = useState(false);

  if (!isNew && client.value === undefined) return <Loading />;
  if (!isNew && !client.value) return <NotFound what="client" />;
  const c = client.value ?? null;
  const installs = (c: NonNullable<typeof client.value>) => (
    <section className="card">
      <div className="row spread">
        <h2>Installs</h2>
        <a className="btn pri" href={`#/system/new?client=${c.id}`}>
          <Icon name="plus" size={18} />
          Add install
        </a>
      </div>
      {systems.value?.length === 0 && (
        <Empty icon="snow" title="No installs yet">
          Add the system you fitted or service here.
        </Empty>
      )}
      <ul className="rows">
        {(systems.value ?? []).map((s) => {
          const sys = toDomain(s);
          const st = toSettings(settings.value ?? null);
          const done = (history.value ?? []).filter((j) => j.system_id === s.id).map(toJob);
          const status = history.value
            ? dueStatus(sys, systemInfo(sys, done, st, todayIso()), st, todayIso())
            : null;
          return (
            <li key={s.id}>
              <a href={`#/system/${s.id}`} className="item">
                <span className="avatar sq">
                  <Icon name="snow" size={18} />
                </span>
                <span className="main">
                  <span className="t">{s.name}</span>
                  <span className="m">{[s.site_postcode, s.refrigerant].filter(Boolean).join(" · ")}</span>
                </span>
                {status && <span className={`pill ${status.tone}`}>{status.label}</span>}
                <Icon name="chevron" size={18} />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <>
      <PageHead
        back={{ href: "#/clients", label: "Clients" }}
        title={c ? c.name : "New client"}
        sub={c ? [c.contact_name, c.postcode].filter(Boolean).join(" · ") || " " : " "}
      >
        {c && !editing && (
          <>
            {c.on_service_plan && <span className="pill green">Service plan</span>}
            <button className="btn" onClick={() => setEditing(true)}>
              <Icon name="edit" size={18} />
              Edit
            </button>
          </>
        )}
      </PageHead>
      {isNew || editing ? (
        <ClientForm
          assets={assets}
          client={c}
          done={(savedId) => {
            setEditing(false);
            if (isNew) go(`#/client/${savedId}`);
            else client.reload();
          }}
          cancel={() => (isNew ? go("#/clients") : setEditing(false))}
        />
      ) : (
        c && (
          // A wide screen shows the client and their installs beside contracts, portal and money.
          <div className="twocol">
            <div className="col">
              <section className="card">
                <dl className="facts">
                  <Fact k="Contact" v={c.contact_name} />
                  <Fact k="Phone" v={c.phone} />
                  <Fact k="Email" v={c.email} />
                  <Fact k="Prefers" v={c.preferred_contact} />
                  <Fact k="Address" v={[c.billing_address, c.postcode].filter(Boolean).join(", ")} />
                  <Fact k="Service plan" v={c.on_service_plan ? "Yes" : "No (out of contract)"} />
                  <Fact k="Reminders" v={c.reminders_opt_in ? "Yes" : "No"} />
                  <Fact k="Notes" v={c.notes} />
                </dl>
              </section>
              {installs(c)}
            </div>
            <div className="col">{children}</div>
          </div>
        )
      )}
    </>
  );
}

function ClientForm(p: {
  assets: Assets;
  client: ClientRow | null;
  done: (id: string) => void;
  cancel: () => void;
}) {
  const c = p.client;
  const { busy, error, run } = useAction();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    void run(async () => {
      const id = await p.assets.saveClient({
        id: c?.id,
        name: f.text("name"),
        contact_name: f.text("contact_name"),
        phone: f.text("phone"),
        email: f.text("email"),
        preferred_contact: f.text("preferred_contact"),
        billing_address: f.text("billing_address"),
        postcode: f.text("postcode").toUpperCase(),
        on_service_plan: f.bool("on_service_plan"),
        reminders_opt_in: f.bool("reminders_opt_in"),
        notes: f.text("notes"),
      });
      p.done(id);
    });
  }
  return (
    <form className="card form" onSubmit={submit}>
      <h2>{c ? "Edit details" : "Client details"}</h2>
      <ErrorLine error={error} />
      <Text name="name" label="Client or company name" value={c?.name} required />
      <Text name="contact_name" label="Contact name" value={c?.contact_name} />
      <Text name="phone" label="Phone" type="tel" value={c?.phone} />
      <Text name="email" label="Email" type="email" value={c?.email} />
      <Pick
        name="preferred_contact"
        label="Prefers to be contacted by"
        value={c?.preferred_contact ?? "Email"}
        options={PREFERRED_CONTACT}
      />
      <Area name="billing_address" label="Billing address" value={c?.billing_address} />
      <Text name="postcode" label="Postcode" value={c?.postcode} />
      <Check name="on_service_plan" label="On an annual service plan" value={c?.on_service_plan} />
      <Check name="reminders_opt_in" label="Send service reminders" value={c?.reminders_opt_in ?? true} />
      <Area name="notes" label="Notes" value={c?.notes} />
      <FormButtons busy={busy} cancel={p.cancel} />
    </form>
  );
}
