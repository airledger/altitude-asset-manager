// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAGES } from "./pages";

describe("the page list", () => {
  it("lists exactly the pages the shell can show, so none is left without a tab or its owners-only rule", () => {
    const shell = readFileSync(new URL("./Shell.tsx", import.meta.url), "utf8");
    const shown = [...shell.matchAll(/^\s+case "(\w+)":/gm)].map((m) => m[1]);
    expect([...PAGES.keys()].filter((p) => p !== "").sort()).toEqual(shown.sort());
  });

  it("lets subcontractors open only their jobs, diary, account and the installs they visit", () => {
    const open = [...PAGES].filter(([, p]) => p.sub).map(([k]) => k);
    expect(open.sort()).toEqual(["account", "job", "jobs", "schedule", "system", "u"]);
  });

  it("keeps money, plans, imports, forms and timesheets to owners", () => {
    const owners = [...PAGES].filter(([, p]) => p.owners).map(([k]) => k);
    expect(owners.sort()).toEqual(
      ["forms", "import", "invoice", "invoices", "plan", "pricing", "subcontractors", "timesheets"].sort(),
    );
  });
});
