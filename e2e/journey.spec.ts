// One business's whole week in Air Ledger, on the real beta site: set up, clients, installs, units and asset
// labels, booking (with the engineer's calendar invite), the schedule and calendar link, completing a job,
// signing off and emailing the service report, prices and invoices, the asset register, reminders, parts,
// working with no signal, inviting an engineer (who mustn't see prices), and deleting the business and an
// account. Runs once on a desktop browser and once on an iPhone-sized Safari, each with its own business.
// Every email goes to Resend's test inbox (delivered@resend.dev), so nothing reaches a real person.
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const PW = process.env.E2E_PASSWORD ?? "";
// Each run (desktop, iPhone) has its own owner account, so one stopping early never trips up the other.
const ownerFor = (project: string) => (process.env.E2E_OWNER ?? "").replace("@", `-${project}@`);
const ENGINEER = process.env.E2E_ENGINEER ?? "";
const CUSTOMER = process.env.E2E_CUSTOMER ?? "";
const INBOX = "delivered@resend.dev";

test.describe.configure({ mode: "serial" });

async function snap(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
}
const open = async (page: Page, hash: string) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
};
async function signIn(page: Page, email: string, query = "") {
  await page.goto(`/${query}`);
  const already = page.getByRole("button", { name: "Already have an account? Sign in" });
  if (await already.isVisible().catch(() => false)) await already.click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
}
async function sign(page: Page, label: string) {
  const pad = page.getByRole("img", { name: label });
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error(`No ${label}`);
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++)
    await page.mouse.move(box.x + 20 + i * 18, box.y + box.height / 2 + (i % 2 ? 12 : -12));
  await page.mouse.up();
}
const idFrom = (page: Page, kind: string) => {
  const m = new RegExp(`#/${kind}/([0-9a-f-]{36})`).exec(page.url());
  if (!m?.[1]) throw new Error(`No ${kind} id in ${page.url()}`);
  return m[1];
};

test("a business's week in Air Ledger", async ({ page, browser }, info) => {
  test.skip(
    !PW || !process.env.E2E_OWNER || !ENGINEER || !CUSTOMER,
    "E2E_PASSWORD, E2E_OWNER, E2E_ENGINEER and E2E_CUSTOMER are needed",
  );
  const phone = info.project.name === "iphone";
  const OWNER = ownerFor(info.project.name);
  const biz = phone ? "E2E Phone Cooling" : "E2E Desktop Cooling";
  const step = (name: string, fn: () => Promise<void>) =>
    test.step(name, async () => {
      try {
        await fn();
      } catch (e) {
        // What was on screen, as text, so the run's log says why without opening the report.
        console.log(
          `--- ${name}: ${page.url()}\n${await page
            .locator("body")
            .ariaSnapshot()
            .catch(() => "")}`,
        );
        throw e;
      }
      await snap(page, info, name);
    });
  let clientId = "";
  let systemId = "";
  let jobId = "";
  let labelCode = "";

  await step("Sign in and set up the business", async () => {
    await signIn(page, OWNER);
    await page.getByLabel("Business name", { exact: true }).fill(biz);
    await page.getByLabel("Invite code", { exact: true }).fill(phone ? "E2EPHONE" : "E2EDESKTOP");
    await page.getByRole("button", { name: "Set up business" }).click();
    await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  });

  await step("Business details", async () => {
    await open(page, "#/business");
    await page.getByLabel("Phone", { exact: true }).fill("01202 000000");
    await page.getByLabel("Email", { exact: true }).fill(INBOX);
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Saved").first()).toBeVisible();
  });

  await step("Turn on Google review requests and set the name texts come from", async () => {
    const reports = page.getByRole("form", { name: "Service reports" });
    await reports
      .getByLabel("Your Google review link (from your Business Profile: Ask for reviews)", { exact: true })
      .fill("https://g.page/r/e2e-test/review");
    await reports.getByRole("button", { name: "Save" }).click();
    await expect(reports.getByText("Saved.")).toBeVisible();
    const texts = page.locator("form", { has: page.getByRole("heading", { name: "Text messages" }) });
    await texts.getByLabel("Texts come from", { exact: true }).fill("E2E Test");
    await texts.getByRole("button", { name: "Save" }).click();
    await expect(texts.getByText("Saved.")).toBeVisible();
  });

  await step("Add an engineer, which makes an invite link", async () => {
    await open(page, "#/team");
    const form = page.getByRole("form", { name: "Add an engineer" });
    await form.getByLabel("Name", { exact: true }).fill("Eddie Engineer");
    await form.getByLabel("Email", { exact: true }).fill(ENGINEER);
    await form.getByRole("button", { name: "Add engineer" }).click();
    await expect(page.getByLabel("Invite link", { exact: true })).toBeVisible();
  });
  const invite = await page.getByLabel("Invite link", { exact: true }).inputValue();
  expect(invite).toContain("invite=");

  await step("Add a client", async () => {
    await open(page, "#/client/new");
    await page.getByLabel("Client or company name", { exact: true }).fill("Harbour Dental (test)");
    await page.getByLabel("Contact name", { exact: true }).fill("Pat");
    await page.getByLabel("Email", { exact: true }).fill(INBOX);
    // A drama number (Ofcom's range for fiction), so a real person is never texted.
    await page.getByLabel("Phone", { exact: true }).fill("07700 900123");
    await page.getByLabel("Postcode", { exact: true }).fill("BH15 1AA");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/#\/client\/[0-9a-f-]{36}/);
    clientId = idFrom(page, "client");
  });

  await step("Add an install", async () => {
    await page.getByRole("link", { name: "Add install" }).click();
    await page.getByLabel("Name (e.g. Office heat pumps)", { exact: true }).fill("Surgery heat pumps");
    await page.getByLabel("Site address", { exact: true }).fill("12 High St, Poole");
    await page.getByLabel("Site postcode", { exact: true }).fill("BH15 1AA");
    await page.getByLabel("Install date", { exact: true }).fill("2025-03-01");
    await page.getByLabel("Factory charge (kg)", { exact: true }).fill("1.2");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/#\/system\/[0-9a-f-]{36}/);
    systemId = idFrom(page, "system");
  });

  for (const [type, maker] of [
    ["Indoor", "Daikin"],
    ["Outdoor", "Daikin"],
  ] as const)
    await step(`Add the ${type.toLowerCase()} unit, with a new asset label`, async () => {
      await page
        .getByRole("button", { name: "Add unit" })
        .or(page.getByRole("link", { name: "Add unit" }))
        .first()
        .click();
      await page.getByLabel(type, { exact: true }).check();
      await page.getByLabel("Manufacturer", { exact: true }).fill(maker);
      // From the catalogue: range, then size (selects by role: a select's label text includes its options), fills in the model and capacity.
      await page.getByRole("combobox", { name: "Range", exact: true }).selectOption("Perfera");
      await page.getByRole("combobox", { name: "Size", exact: true }).selectOption({ index: 2 });
      await expect(page.getByLabel("Model", { exact: true })).toHaveValue(/^(FTXM|RXM)25R$/);
      await expect(page.getByLabel("Capacity (kW)", { exact: true })).toHaveValue("2.5");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText(maker).first()).toBeVisible();
    });

  await step("Find a unit by its asset label code", async () => {
    const text = await page.locator("main, body").first().innerText();
    labelCode = /AC-[A-Z0-9]{5}/.exec(text)?.[0] ?? "";
    expect(labelCode).not.toBe("");
    await open(page, "#/labels");
    await page.getByLabel("Label code or link", { exact: true }).fill(labelCode.toLowerCase());
    await page.getByRole("button", { name: "Open unit" }).click();
    await expect(page.getByText(/Asset #\d+/).first()).toBeVisible();
  });

  await step("Book a service for the engineer (they're emailed a calendar invite)", async () => {
    await open(page, `#/job/new?system=${systemId}`);
    await page.locator('select[name="engineer_id"]').selectOption({ label: "Eddie Engineer" });
    // The date in the UK, as the app shows it.
    const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", {
      timeZone: "Europe/London",
    });
    await page.getByLabel("Date", { exact: true }).fill(tomorrow);
    await page.getByLabel("Time (optional)", { exact: true }).fill("09:30");
    const invited = page.waitForResponse((r) => r.url().includes("/functions/v1/job-invite"));
    await page.getByRole("button", { name: "Book job" }).click();
    await expect(page).toHaveURL(/#\/job\/[0-9a-f-]{36}/);
    jobId = idFrom(page, "job");
    // The server's answer says whether the invite email went out.
    const res = await invited;
    const body = await res.text();
    console.log(`job-invite ${res.status()}: ${body}`);
    expect(res.status(), body).toBe(200);
    expect(body).toContain("invite");
  });

  await step("See it on the schedule, and the calendar link works", async () => {
    await open(page, "#/schedule?view=agenda");
    await expect(page.getByText(/Annual service/).first()).toBeVisible();
    // Calendar settings are folded away under the schedule: open them first.
    await page.locator("summary", { hasText: "Calendar settings" }).click();
    await page.getByRole("button", { name: "Get calendar link" }).click();
    const link = await page.getByLabel("Calendar link", { exact: true }).inputValue();
    const ics = await (await page.request.get(link)).text();
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("Harbour Dental (test)");
  });

  await step("Connect an engineer's own calendar: a dead address is reported", async () => {
    await page
      .getByLabel("Your calendar's private address", { exact: true })
      .fill("https://calendar.google.com/calendar/ical/e2e-test%40airledger.co.uk/private-0000/basic.ics");
    await page.getByRole("button", { name: "Connect my calendar" }).click();
    await expect(page.getByText(/Google Calendar/).first()).toBeVisible({ timeout: 30_000 });
    // The calendar-sync server function really fetched it, and Google had no such calendar.
    const card = page.locator("section", {
      has: page.getByRole("heading", { name: "Your calendar on the schedule" }),
    });
    await expect(card.locator(".banner")).toBeVisible();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("button", { name: "Connect my calendar" })).toBeVisible();
  });

  await step("Text the customer “On my way” from the job", async () => {
    await open(page, `#/job/${jobId}`);
    const card = page.locator("section", { has: page.getByRole("heading", { name: "Text the customer" }) });
    // The message box is labelled "Message"; its accessible name also includes the text inside it.
    await expect(card.locator("textarea")).toHaveValue(/^Hi Pat, it's .* on my way/);
    const answered = page.waitForResponse(
      (r) => r.url().includes("/functions/v1/send-sms") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: /Send “On my way”/ }).click();
    // The number is one kept for TV drama, so it's never sent: 503 until a text account is set up, then 502 when
    // the text service refuses it. The page has to show the server's own words either way.
    const res = await answered;
    expect([502, 503]).toContain(res.status());
    const { error } = (await res.json()) as { error: string };
    await expect(page.getByText(error).first()).toBeVisible({ timeout: 30_000 });
  });

  await step("Add a refrigerant cylinder", async () => {
    await open(page, "#/refrigerant");
    await page.getByRole("button", { name: "Add a cylinder" }).click();
    const form = page.getByRole("form", { name: "Cylinder" });
    await form.getByLabel("Cylinder number", { exact: true }).fill("E2E 1");
    await form.getByLabel("Size (kg)", { exact: true }).fill("9");
    await form.getByRole("button", { name: "Add cylinder" }).click();
    await expect(page.getByText(/9 of 9 kg left/)).toBeVisible();
  });

  await step("Add a risk assessment for the job and sign it on site", async () => {
    await open(page, `#/job/${jobId}`);
    const card = page.getByRole("region", { name: "Risk assessments" });
    await card.getByLabel("Add a risk assessment for this job", { exact: true }).setInputFiles({
      name: "E2E RAMS.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
    });
    await expect(card.getByText("E2E RAMS.pdf")).toBeVisible({ timeout: 30_000 });
    page.once("dialog", (d) => void d.accept());
    await card.getByRole("button", { name: "Sign E2E RAMS.pdf" }).click();
    await expect(card.getByText(/Signed by /)).toBeVisible();
  });

  await step("Record set off, arrived and finished times, and see them on the timesheet", async () => {
    await open(page, `#/job/${jobId}`);
    const card = page.getByRole("region", { name: "Time on this job" });
    for (const [tap, next] of [
      ["Set off", "Arrived on site"],
      ["Arrived on site", "Finished"],
    ] as const) {
      await card.getByRole("button", { name: tap, exact: true }).click();
      await expect(card.getByRole("button", { name: next, exact: true })).toBeVisible();
    }
    await card.getByRole("button", { name: "Finished", exact: true }).click();
    await expect(card.getByText(/Your time on this job is recorded/)).toBeVisible();
    await open(page, "#/timesheets");
    await expect(page.getByText(/1 job · travel/)).toBeVisible();
  });

  await step("Add the ready-made forms and fill in the service checklist on the job", async () => {
    await open(page, "#/forms");
    await page.getByRole("button", { name: /Add ready-made forms/ }).click();
    await expect(page.getByText("Commissioning checklist")).toBeVisible({ timeout: 30_000 });
    await open(page, `#/job/${jobId}`);
    const card = page.getByRole("region", { name: "Forms and checklists" });
    await card.getByRole("button", { name: "Fill in" }).first().click();
    const form = page.getByRole("form", { name: "Service checklist" });
    for (const q of ["Filters cleaned or replaced", "Condensate drain and pump tested"])
      await form.getByRole("radiogroup", { name: q }).getByRole("radio", { name: "Pass" }).click();
    await form.getByLabel("Supply air temperature", { exact: true }).fill("12");
    await form.getByRole("button", { name: "Done", exact: true }).click();
    await expect(card.getByText(/^Done by /).first()).toBeVisible({ timeout: 30_000 });
  });

  await step("Complete the job, topping up from the cylinder", async () => {
    await open(page, `#/job/${jobId}?do=complete`);
    await page
      .getByLabel("What was found and done", { exact: true })
      .fill("Serviced both units. All working.");
    await page.getByLabel("Refrigerant added (kg)", { exact: true }).fill("0.4");
    await page.locator("select[name=lc_added_cyl]").selectOption({ index: 1 });
    // A part that isn't on the materials list.
    await page.getByLabel("Another part", { exact: true }).fill("Flare nuts");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByLabel("Quantity of Flare nuts")).toBeVisible();
    await page.getByRole("button", { name: /Complete job/ }).click();
    await expect(page.getByRole("heading", { name: "Sign off" })).toBeVisible();
  });

  await step("Sign off and make the service report", async () => {
    await page.getByLabel("Customer's name", { exact: true }).fill("Pat");
    await sign(page, "Engineer's signature");
    await sign(page, "Customer's signature");
    await page.getByRole("button", { name: "Sign and make report" }).click();
    await expect(page.getByRole("form", { name: "Email the report" })).toBeVisible({ timeout: 60_000 });
  });

  await step("Email the report to the customer", async () => {
    await page.getByRole("button", { name: "Email it" }).click();
    await expect(page.getByText(/Emailed to/).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/also been asked for a Google review/).first()).toBeVisible();
  });

  await step("Download the report PDF from Reports", async () => {
    await open(page, "#/reports");
    await expect(page.getByText(/Harbour Dental \(test\)/).first()).toBeVisible();
    const dl = page.waitForEvent("download");
    await page
      .getByRole("button", { name: /Download/ })
      .first()
      .click();
    expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);
  });

  await step("Prices and accounts", async () => {
    await open(page, "#/pricing");
    await expect(page.getByRole("heading").first()).toBeVisible();
    // Not connected yet: the CSV export stays, and connecting is offered.
    await expect(page.getByRole("button", { name: "Connect Xero" })).toBeVisible();
    // Card payments are offered (not clicked: that would make a Stripe account once Stripe is set up).
    await expect(page.getByRole("button", { name: "Set up card payments" })).toBeVisible();
  });

  await step("A made-up pay link is turned away by the payments server", async () => {
    await page.goto("/?pay=00000000-0000-4000-8000-000000000000");
    await expect(page.getByText(/This pay link isn't valid/)).toBeVisible({ timeout: 30_000 });
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible({ timeout: 30_000 });
  });

  await step("Invoices: the completed job is drafted, edited and exported", async () => {
    await open(page, "#/invoices");
    await expect(page.getByText(/new draft invoice/)).toBeVisible({ timeout: 60_000 });
    await page
      .getByText(/Harbour Dental \(test\)/)
      .first()
      .click();
    await expect(page).toHaveURL(/#\/invoice\//);
    await page.getByRole("button", { name: "Add a line" }).click();
    await page
      .getByLabel(/Line \d+ description/)
      .last()
      .fill("Drain pump");
    await page
      .getByLabel(/Line \d+ unit price/)
      .last()
      .fill("45");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Saved/).first()).toBeVisible();
    await open(page, "#/invoices");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /^Export (all )?\d+ to/ }).click();
    expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
  });

  await step("Put the client on a maintenance contract: visits booked, first bill drafted", async () => {
    await open(page, `#/client/${clientId}`);
    await page.getByRole("button", { name: "Add contract" }).click();
    const form = page.getByRole("form", { name: "Contract" });
    await form.locator('select[name="visits_per_year"]').selectOption("2");
    await expect(form.getByLabel("Surgery heat pumps", { exact: true })).toBeChecked();
    await form.getByLabel("Contract price (£)", { exact: true }).fill("1200");
    await form.locator('select[name="billing"]').selectOption("monthly");
    await form.getByRole("button", { name: "Save contract" }).click();
    await expect(page.getByText(/visit booked in the diary|visits booked in the diary/)).toBeVisible();
    const card = page.getByRole("region", { name: "Contracts" });
    await expect(card.getByText(/billed monthly \(£100\.00\)/)).toBeVisible();
    await expect(card.getByText(/Next visit/)).toBeVisible();
    await open(page, "#/invoices");
    await expect(page.getByText(/1 contract bill/)).toBeVisible({ timeout: 60_000 });
  });

  await step("Asset register, reminders and parts to order", async () => {
    await open(page, "#/register");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /CSV/ }).first().click();
    expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
    await open(page, "#/reminders");
    await expect(page.getByRole("heading").first()).toBeVisible();
    await open(page, "#/orders");
    await expect(page.getByRole("heading").first()).toBeVisible();
  });

  await step("The refrigerant log shows the top-up and the cylinder's level", async () => {
    await open(page, "#/refrigerant");
    await expect(page.getByText(/8.6 of 9 kg left/)).toBeVisible();
    // The log shows this year by default, but the job was booked for tomorrow: on 31 December that's next
    // year, so widen the range to the end of tomorrow's year.
    const tomorrowsYear = new Date(Date.now() + 86_400_000)
      .toLocaleDateString("en-CA", {
        timeZone: "Europe/London",
      })
      .slice(0, 4);
    await page.getByLabel("To", { exact: true }).fill(`${tomorrowsYear}-12-31`);
    await expect(page.getByText(/Charged 0.4 kg/)).toBeVisible();
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /CSV/ }).click();
    expect((await dl).suggestedFilename()).toMatch(/^refrigerant-log-.*\.csv$/);
  });

  await step("No signal: saved records still open, and a note waits to send", async () => {
    await open(page, `#/client/${clientId}`);
    await expect(page.getByText("Surgery heat pumps").first()).toBeVisible();
    await page.context().setOffline(true);
    await open(page, `#/system/${systemId}`);
    await expect(page.getByText("Surgery heat pumps").first()).toBeVisible();
    await page.getByText("Add note or photos").click();
    await page.getByLabel("Notes", { exact: true }).fill("Written with no signal");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/saved on this phone|waiting to send/).first()).toBeVisible();
    await page.context().setOffline(false);
    await expect(page.getByText(/No signal|waiting to send/)).toHaveCount(0, { timeout: 60_000 });
    // The note reached the server: it's there after opening the install afresh.
    await page.reload();
    await expect(page.getByText("Written with no signal").first()).toBeVisible({ timeout: 30_000 });
  });

  if (!phone)
    await step("The customer joins the portal, sees their units and asks for a repair", async () => {
      await open(page, `#/client/${clientId}`);
      const card = page.getByRole("region", { name: "Customer portal" });
      await card.getByLabel("Their email", { exact: true }).fill(CUSTOMER);
      await card.getByRole("button", { name: "Invite to portal" }).click();
      const link = await card.getByLabel("Portal link", { exact: true }).inputValue();
      const code = new URL(link).searchParams.get("portal") ?? "";
      expect(code).not.toBe("");
      const ctx = await browser.newContext();
      const cust = await ctx.newPage();
      await signIn(cust, CUSTOMER, `?portal=${code}`);
      await expect(cust.getByRole("heading", { name: "Harbour Dental (test)" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(cust.getByText(/Asset #\d+/).first()).toBeVisible();
      await expect(cust.getByText(/£/)).toHaveCount(0);
      await cust.getByRole("button", { name: "Ask for a visit" }).first().click();
      const form = cust.getByRole("form", { name: "Visit request" });
      await form.getByRole("button", { name: "A repair" }).click();
      await form.getByLabel("What's wrong?", { exact: true }).fill("Test: indoor unit dripping");
      await form.getByRole("button", { name: "Send request" }).click();
      await expect(cust.getByText(/They'll book a time and email you/)).toBeVisible();
      await info.attach("Customer portal", {
        body: await cust.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
      await ctx.close();
      // The business sees it on Home, ready to book.
      await open(page, "#/");
      await page.reload();
      const requests = page.getByRole("region", { name: "Visit requests" });
      await expect(requests.getByText(/indoor unit dripping/)).toBeVisible({ timeout: 30_000 });
      await requests.getByRole("link", { name: "Book it" }).click();
      await expect(page.getByRole("button", { name: "Book job" })).toBeVisible();
    });

  if (!phone)
    await step("Import clients and units from a spreadsheet, then undo it", async () => {
      await open(page, "#/import");
      const csv = [
        "Customer Name,Address,Postcode,Make,Model,Last Serviced",
        'Imported Ltd (test),"2 Mill Lane, Poole",BH15 2BB,Mitsubishi,MSZ-AP25VG,01/06/2026',
        "Imported Ltd (test),2 Mill Lane,BH15 2BB,Mitsubishi,MUZ-AP25VG,",
      ].join("\n");
      await page.getByLabel("Spreadsheet to import", { exact: true }).setInputFiles({
        name: "e2e import.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv),
      });
      await expect(page.getByText(/2 rows ready/)).toBeVisible();
      await page.getByRole("button", { name: "Import 2 rows" }).click();
      await expect(page.getByText(/Added 1 client, 1 install, 2 units and 1 last service/)).toBeVisible({
        timeout: 30_000,
      });
      page.once("dialog", (d) => void d.accept());
      await page.getByRole("button", { name: "Undo this import" }).click();
      await expect(page.getByText(/undone/).first()).toBeVisible({ timeout: 30_000 });
    });

  // The engineer account is shared, and deleted at the end, so this runs once (desktop).
  if (!phone)
    await step("The engineer joins, sees their job and no prices", async () => {
      const ctx = await browser.newContext();
      const eng = await ctx.newPage();
      await signIn(eng, ENGINEER, `?invite=${new URL(invite).searchParams.get("invite")}`);
      await eng.getByRole("button", { name: "Join" }).click();
      await expect(eng.getByRole("navigation", { name: "Sections" })).toBeVisible();
      await expect(eng.getByRole("link", { name: /Invoices/ })).toHaveCount(0);
      await eng.evaluate(() => (window.location.hash = "#/invoices"));
      await expect(eng.getByText("Owners only")).toBeVisible();
      await eng.evaluate(() => (window.location.hash = "#/jobs?show=all"));
      await expect(eng.getByText(/Annual service/).first()).toBeVisible();
      // They can see the client is on contract, but not what it costs.
      await eng.evaluate((id) => (window.location.hash = `#/client/${id}`), clientId);
      const card = eng.getByRole("region", { name: "Contracts" });
      await expect(card.getByText("Planned maintenance")).toBeVisible();
      await expect(card.getByText(/£/)).toHaveCount(0);
      await expect(card.getByRole("button", { name: "Add contract" })).toHaveCount(0);
      await info.attach("Engineer's view", {
        body: await eng.screenshot({ fullPage: true }),
        contentType: "image/png",
      });

      // The engineer deletes their own account; the business stays.
      await eng.evaluate(() => (window.location.hash = "#/account"));
      await eng.getByLabel("Type DELETE to confirm", { exact: true }).fill("DELETE");
      await eng.getByRole("button", { name: "Delete my account" }).click();
      await expect(eng.getByRole("heading", { name: "Sign in" })).toBeVisible({ timeout: 30_000 });
      await ctx.close();
    });

  await step("Choose a plan at the end of the free trial", async () => {
    await open(page, "#/plan");
    const card = page.getByRole("region", { name: "Choose a plan" });
    await card.getByText("Pro", { exact: true }).click();
    await card.getByLabel("Email invoices to", { exact: true }).fill(INBOX);
    await card.getByRole("button", { name: "Choose Pro" }).click();
    await expect(page.getByRole("region", { name: "Direct Debit" })).toBeVisible({ timeout: 30_000 });
  });

  await step("Delete the business", async () => {
    await open(page, "#/business");
    await page.getByLabel("Type the business name to delete it", { exact: true }).fill(biz);
    await page.getByRole("button", { name: "Delete business" }).click();
    await expect(page.getByRole("heading", { name: "Set up your business" })).toBeVisible({
      timeout: 30_000,
    });
  });
});
