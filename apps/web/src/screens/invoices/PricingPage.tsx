// The price list, part prices and accounts settings. Owners only.
import { parseMoney } from "@airledger/domain";
import { useEffect, useState, type FormEvent } from "react";
import type { Assets } from "../../data/assets";
import { Check, Pick, readForm, Text } from "../../fields";
import { PRICE_FIELDS, type AccountsSettings } from "../../billing";
import { type InvoicesApi } from "../../data/invoices";
import type { JobsApi } from "../../data/jobs";
import { Loading, PageHead } from "../../ui";
import { ErrorLine, useAction } from "../../useAction";
import type { PaymentsApi } from "../../payments";
import { CardPaymentsCard } from "../Payments";
import { useLoad } from "../../useLoad";
import { APP_LABEL } from "./InvoiceList";
import { LiveConnection } from "./LiveConnection";

export function PricingPage(p: {
  invoices: InvoicesApi;
  jobs: JobsApi;
  assets: Assets;
  query?: URLSearchParams;
  payments?: PaymentsApi;
}) {
  const data = useLoad(async () => {
    const [prices, accounts, materials, materialPrices] = await Promise.all([
      p.invoices.priceList(),
      p.invoices.accounts(),
      p.jobs.materials(),
      p.invoices.materialPrices(),
    ]);
    return { prices, accounts, materials, materialPrices };
  }, [p.invoices, p.jobs]);
  const act = useAction();
  const [saved, setSaved] = useState("");
  // Stripe's set-up pages send the owner back to /?stripe=back#/pricing.
  const [stripeCame] = useState(() => new URLSearchParams(window.location.search).get("stripe") ?? "");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has("stripe")) return;
    q.delete("stripe");
    const rest = q.toString();
    const { pathname, hash } = window.location;
    window.history.replaceState(null, "", pathname + (rest ? `?${rest}` : "") + hash);
  }, []);
  if (!data.value) return data.error ? <ErrorLine error={data.error} /> : <Loading />;
  const { prices, accounts: a, materials, materialPrices } = data.value;
  const priceOf = new Map(materialPrices.map((m) => [m.material_id, m]));

  function savePrices(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    setSaved("");
    void act.run(async () => {
      await p.invoices.savePriceList({
        labour_first: f.num("labour_first"),
        labour_additional: f.num("labour_additional"),
        labour_hourly: f.num("labour_hourly"),
        leak_check_charge: f.num("leak_check_charge"),
        refrigerant_per_kg: f.num("refrigerant_per_kg"),
        callout_charge: f.num("callout_charge"),
      });
      setSaved("prices");
    });
  }
  function saveAccounts(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    setSaved("");
    void act.run(async () => {
      const app = f.text("accounts_app");
      const next: AccountsSettings = {
        accounts_app: app === "quickbooks" || app === "sage" ? app : "xero",
        vat_registered: f.bool("vat_registered"),
        payment_days: f.num("payment_days") ?? 14,
        xero_account_code: f.text("xero_account_code"),
        xero_tax_type: f.text("xero_tax_type"),
        xero_tracking_name: f.text("xero_tracking_name"),
        xero_tracking_option: f.text("xero_tracking_option"),
        qb_item: f.text("qb_item"),
        qb_tax_code: f.text("qb_tax_code"),
        sage_nominal: f.text("sage_nominal"),
        sage_tax_code: f.text("sage_tax_code"),
        sage_no_vat_code: f.text("sage_no_vat_code"),
        prefix: f.text("prefix"),
        next_number: Math.max(1, Math.round(f.num("next_number") ?? a.next_number)),
      };
      await p.invoices.saveAccounts(next, a);
      setSaved("accounts");
      data.reload();
    });
  }
  function saveParts(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = readForm(e.currentTarget);
    setSaved("");
    void act.run(async () => {
      const amount = (name: string, what: string, part: string) => {
        const v = parseMoney(f.text(name));
        if (v === "bad")
          throw new Error(`${part}: the ${what} "${f.text(name)}" isn't an amount. Nothing was saved.`);
        return v;
      };
      // Check every row first, so one mistyped price saves nothing rather than half the list.
      const rows = materials.map((m) => ({
        material_id: m.id,
        cost: amount(`cost_${m.id}`, "cost", m.name),
        sell: amount(`sell_${m.id}`, "price", m.name),
        chargeable: f.bool(`charge_${m.id}`),
      }));
      const edited = rows.filter((row) => {
        const old = priceOf.get(row.material_id);
        return old
          ? old.cost !== row.cost || old.sell !== row.sell || old.chargeable !== row.chargeable
          : row.cost != null || row.sell != null || row.chargeable;
      });
      await p.invoices.saveMaterialPrices(edited);
      setSaved("parts");
      data.reload();
    });
  }

  return (
    <>
      <PageHead
        back={{ href: "#/invoices", label: "Invoices" }}
        title="Prices and accounts"
        sub="What jobs are charged at, and how invoices go into your accounts. Only owners see this."
      />
      <ErrorLine error={act.error} />
      <form className="card form" onSubmit={savePrices} aria-label="Price list">
        <h2>Price list</h2>
        <p className="note">Before VAT. Clients on a service plan have the routine visit covered.</p>
        <div className="grid2">
          {PRICE_FIELDS.map(([k, label]) => (
            <Text key={k} name={k} label={`${label} (£)`} type="number" value={prices?.[k] ?? ""} />
          ))}
        </div>
        <div className="row">
          <button className="btn pri" type="submit" disabled={act.busy}>
            Save prices
          </button>
          {saved === "prices" && <span className="note">Saved.</span>}
        </div>
      </form>

      <form className="card form" onSubmit={saveParts} aria-label="Part prices">
        <h2>Part prices</h2>
        <p className="note">Tick "Charge" for parts that go on the invoice when used.</p>
        {!materials.length ? (
          <p className="note">
            No materials yet. <a href="#/materials">Set up materials</a>
          </p>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Part</th>
                  <th>Cost £</th>
                  <th>Sell £</th>
                  <th>Charge</th>
                </tr>
              </thead>
              <tbody>
                {materials.map((m) => {
                  const pr = priceOf.get(m.id);
                  return (
                    <tr key={m.id}>
                      <td>
                        {m.name}
                        {m.supplier && <div className="note">{m.supplier}</div>}
                      </td>
                      <td>
                        <input
                          name={`cost_${m.id}`}
                          aria-label={`${m.name} cost`}
                          inputMode="decimal"
                          defaultValue={pr?.cost ?? ""}
                        />
                      </td>
                      <td>
                        <input
                          name={`sell_${m.id}`}
                          aria-label={`${m.name} sell price`}
                          inputMode="decimal"
                          defaultValue={pr?.sell ?? ""}
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          name={`charge_${m.id}`}
                          aria-label={`Charge for ${m.name}`}
                          defaultChecked={!!pr?.chargeable}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="row">
          <button className="btn pri" type="submit" disabled={act.busy || !materials.length}>
            Save part prices
          </button>
          {saved === "parts" && <span className="note">Saved.</span>}
        </div>
      </form>

      <form className="card form" onSubmit={saveAccounts} aria-label="Accounts">
        <h2>Invoices and accounts</h2>
        <div className="grid2">
          <Pick
            name="accounts_app"
            label="Accounts software"
            value={a.accounts_app}
            options={["xero", "quickbooks", "sage"]}
            labels={APP_LABEL}
          />
          <Text name="payment_days" label="Payment terms (days)" type="number" value={a.payment_days} />
          <Text name="prefix" label="Invoice number prefix" value={a.prefix} />
          <Text name="next_number" label="Next invoice number" type="number" value={a.next_number} />
        </div>
        <Check name="vat_registered" label="VAT registered (adds 20% VAT)" value={a.vat_registered} />
        <details>
          <summary>Codes for {APP_LABEL[a.accounts_app]}</summary>
          <div className="grid2">
            <Text name="xero_account_code" label="Xero account code" value={a.xero_account_code} />
            <Text name="xero_tax_type" label="Xero tax type" value={a.xero_tax_type} />
            <Text name="xero_tracking_name" label="Xero tracking name" value={a.xero_tracking_name} />
            <Text name="xero_tracking_option" label="Xero tracking option" value={a.xero_tracking_option} />
            <Text name="qb_item" label="QuickBooks product/service" value={a.qb_item} />
            <Text name="qb_tax_code" label="QuickBooks tax code" value={a.qb_tax_code} />
            <Text name="sage_nominal" label="Sage nominal code" value={a.sage_nominal} />
            <Text name="sage_tax_code" label="Sage tax code (VAT)" value={a.sage_tax_code} />
            <Text name="sage_no_vat_code" label="Sage tax code (no VAT)" value={a.sage_no_vat_code} />
          </div>
        </details>
        <div className="row">
          <button className="btn pri" type="submit" disabled={act.busy}>
            Save
          </button>
          {saved === "accounts" && <span className="note">Saved.</span>}
        </div>
      </form>
      <LiveConnection
        invoices={p.invoices}
        came={p.query?.get("accounts") ?? ""}
        state={p.query?.get("s") ?? ""}
      />
      {p.payments && <CardPaymentsCard payments={p.payments} came={stripeCame} />}
    </>
  );
}
