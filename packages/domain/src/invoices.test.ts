import { describe, expect, it } from "vitest";
import { fgas } from "./fgas";
import { invoiceLines, invoiceReference, invoiceTotals, type JobPricingInput } from "./invoices";
import type { Client, Job, Unit } from "./types";

const prices = {
  labourFirst: 95,
  labourAdditional: 45,
  labourHourly: 60,
  leakCheckCharge: 40,
  refrigerantPerKg: 60,
  calloutCharge: 75,
};
const system = {
  id: "s",
  clientId: "c",
  name: "Office",
  siteAddress: "2 Low Rd, Hull",
  sitePostcode: "HU1 2BB",
  refrigerant: "R410A",
};
const units: Unit[] = [
  { id: "AC-1", role: "outdoor" },
  { id: "AC-2", role: "indoor" },
  { id: "AC-3", role: "indoor" },
];
const outOfContract: Client = { id: "c", name: "Acme", servicePlan: "None" };
const onPlan: Client = { id: "c", name: "Acme", servicePlan: "Annual service plan", planBilling: "visit" };
const kit = [{ id: "m", name: "Coil cleaner", qty: 1 }];

const price = (job: Partial<Job>, over: Partial<JobPricingInput> = {}) =>
  invoiceLines({
    job: { id: "j", status: "completed", ...job },
    system,
    client: outOfContract,
    units,
    info: { fgas: fgas({ refrigerant: "R410A", factoryChargeKg: 3 }) }, // 6.3 t: leak checks required
    prices,
    planPrice: "",
    quote: "",
    kit: () => kit,
    priceOf: () => ({ sell: 8.5, chargeable: true }),
    ...over,
  });

describe("invoiceLines", () => {
  it("charges an out-of-contract service per indoor unit, plus the mandatory leak check and the kit", () => {
    expect(price({ type: "Annual service", leakCheck: { performed: true } })).toEqual([
      {
        desc: "Annual air conditioning service – Office, 2 Low Rd HU1 2BB (first indoor unit + outdoor)",
        qty: 1,
        unit: 95,
      },
      { desc: "Additional indoor unit serviced", qty: 1, unit: 45 },
      { desc: "Mandatory F-gas leak check (6.26 t CO₂e)", qty: 1, unit: 40 },
      { desc: "Coil cleaner", qty: 1, unit: 8.5 },
    ]);
  });

  it("covers a plan client's service, charging only the plan price, refrigerant and extras", () => {
    const lines = price(
      {
        type: "Annual service",
        leakCheck: { performed: true, addedKg: 0.5 },
        materialsUsed: [
          { id: "m", name: "Coil cleaner", qty: 1 },
          { id: "x", name: "Drain pump", qty: 1, extra: true },
        ],
      },
      { client: onPlan, planPrice: 120 },
    );
    expect(lines.map((l) => [l.desc, l.qty, l.unit])).toEqual([
      ["Annual air conditioning service (service plan) – Office, 2 Low Rd HU1 2BB – 2 indoor units", 1, 120],
      ["R410A top-up (kg)", 0.5, 60],
      ["Drain pump", 1, 8.5],
    ]);
  });

  it("makes no lines for a plan visit paid outside Air Ledger", () => {
    expect(
      price(
        { type: "Annual service", materialsUsed: kit },
        { client: { ...onPlan, planBilling: "separate" } },
      ),
    ).toEqual([]);
  });

  it("charges a breakdown as a call-out plus hours after the first", () => {
    expect(
      price({ type: "Repair / breakdown", durationHrs: 2.5, materialsUsed: [] }).map((l) => [l.qty, l.unit]),
    ).toEqual([
      [1, 75],
      [1.5, 60],
    ]);
  });

  it("charges an install at its quote, or by the hour without one", () => {
    expect(price({ type: "Installation", materialsUsed: [] }, { quote: "2500" })[0]?.desc).toBe(
      "Supply and installation of air conditioning – Office, 2 Low Rd HU1 2BB (1 outdoor + 2 indoor)",
    );
    expect(price({ type: "Installation", durationHrs: 6, materialsUsed: [] })[0]).toMatchObject({
      qty: 6,
      unit: 60,
    });
  });
});

describe("invoiceTotals", () => {
  it("rounds each line to pence, then adds 20% VAT", () => {
    const lines = [
      { desc: "a", qty: 3, unit: 0.335 }, // 1.005 → 1.01 (in floating point, 1.0050000000000001)
      { desc: "b", qty: 1, unit: 99.99 },
    ];
    expect(invoiceTotals({ lines, vat: true })).toEqual({ net: 101, vat: 20.2, gross: 121.2 });
    expect(invoiceTotals({ lines, vat: false }).vat).toBe(0);
  });
});

describe("invoiceReference", () => {
  it("is the job type and the site's postcode, if there is one", () => {
    expect(invoiceReference("Annual service", "HU1 2BB")).toBe("Annual service HU1 2BB");
    expect(invoiceReference("Repair", "")).toBe("Repair");
    expect(invoiceReference("Repair", null)).toBe("Repair");
  });
});

describe("VAT on each line of an export", () => {
  it("adds up to exactly the invoice's VAT", async () => {
    const { lineVat } = await import("./exports");
    // Three lines of £0.03: 20% of each rounds to £0.01 (3p), but 20% of the 9p total is 2p.
    const inv = { vat: true, lines: [1, 2, 3].map(() => ({ desc: "x", qty: 1, unit: 0.03 })) };
    const each = lineVat(inv as never);
    expect(Math.round(each.reduce((t, v) => t + v, 0) * 100)).toBe(
      Math.round(invoiceTotals(inv as never).vat * 100),
    );
    expect(lineVat({ vat: false, lines: inv.lines } as never)).toEqual([0, 0, 0]);
  });
});

describe("Sage account references", () => {
  it("don't put two similar names in the same account", async () => {
    const { sageRef, sageRows } = await import("./exports");
    const a = { id: "c-1", name: "Smith Johnson Ltd" };
    const b = { id: "c-2", name: "Smith John Ltd" };
    expect(sageRef(a as never)).not.toBe(sageRef(b as never));
    expect(sageRef(a as never)).toBe(sageRef({ ...a } as never));
    expect(sageRef({ ...a, sageRef: "SMJ01" } as never)).toBe("SMJ01");
    const clash = [
      {
        number: "1",
        clientId: "c-1",
        date: "2027-01-02",
        lines: [{ desc: "x", qty: 1, unit: 1 }],
        vat: false,
      },
      {
        number: "2",
        clientId: "c-2",
        date: "2027-01-02",
        lines: [{ desc: "x", qty: 1, unit: 1 }],
        vat: false,
      },
    ];
    // One typed in can be shared on purpose (two sites billed to one account).
    const typed = (id?: string) => ({ id: id ?? "", name: "Same", sageRef: "SAME" });
    expect(() => sageRows(clash as never, {} as never, typed as never)).not.toThrow();
    const madeUp = () => ({ id: "x", name: "Same" });
    expect(() => sageRows(clash as never, {} as never, madeUp as never)).toThrow(
      /would share the Sage account reference/,
    );
  });
});
