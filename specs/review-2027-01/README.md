# Codex review, 2 Jan 2027

OpenAI's Codex read the app, website and social posts before going live; each point was checked against the code.
Lewis asked for everything to be fixed ("Fix all 7", then "do everything including the nice things to have").
Website and social items are done in airledger/airledger-website and the social posts, not here.

## Must fix before going live (app side)

1. **Website demo form and waiting list keep working.** `20270102110000_public_forms.sql` puts `request_demo`
   (until now only set up on live by hand) and `join_waitlist` in migrations and on the signed-out list. Both
   return `{"status": saved | duplicate | updated | limited | rejected}` (agreed with the website), take a
   honeypot `p_website`, refuse links in names, and limit attempts per connection (hashed) and overall. A repeat
   demo request updates the earlier one; a repeat waiting-list sign-up replaces the details. Test 40.
2. **An invoice can't be paid twice by card.** `invoice_checkouts` holds the one open Stripe checkout per invoice;
   the payments function reuses it, closes it if the amount changed, refuses a new one while a paid one isn't
   recorded, and uses an idempotency key so two pages opened together share one. Money that still arrives twice
   sets `invoices.overpaid` (shown as "Overpaid £x" on the list) and goes in the audit log.
3. **Invoices in Xero/QuickBooks.** Simplest safe rule: once an invoice is in the connected company it's locked
   here (lines, customer, dates, reference, VAT, delete), because the accounts are where the money is; change it
   there. Invoices and customers remember the company (`external_tenant`); after switching company, invoices sent
   to the old one unlock and can be sent to the new one, and customers are found or made again there.
4. **The engineer on the signed report.** `job_signoffs.engineer_person_id` (the job's engineer by default, or
   chosen on the form); the database writes that person's own name and F-gas certificate onto the sign-off. A
   typed certificate is used only when they have none on file (and is saved to their details). The phone no
   longer remembers a certificate number (and clears the old one). The form warns when someone else is signed in.
6. **Founding offer** (Lewis: £30 a month for the first year for the first 50, then normal pricing).
   `20270102150000_founding_offer.sql`: Pro paid monthly at £30 for the first 12 months of paying (the 30-day
   trial comes first; months start when paying starts), 50 places counted on the server with the settings row
   locked. Place given on choosing Pro monthly, handed back if the business leaves Pro or cancels before paying,
   or if its trial ended over 14 days ago with no Direct Debit; kept once paying. Price after month 12 is worked
   out from the date, so the change is automatic. Plan page, Air Ledger admin page (places taken, settings, per
   business, give/take a place) and the billing CSV ("founding price (month 5 of 12)") show it.

## Worth doing soon (second PR)

- **Subcontractors** (`20270102160000_sub_limits.sql`): on a job sent to them they can reply and complete it
  (with the day, engineer and kind of visit it really was), add notes, photos and readings. They can't cancel,
  delete, move, re-time or hand the job on, or change the business's notes. The `send-sms` function lets them send
  only "on my way", only for their own job, only to that job's customer.
- **Portal requests** (`20270102170000_portal_request_limit.sql`): a customer can have 3 requests waiting and send
  5 a day; the business's own team isn't limited.
- **Payments from Xero/QuickBooks** are checked for every unpaid invoice, 100 at a time, not just the first page.
- **Exports**: QuickBooks and Sage rows split the invoice's VAT over its lines (so the lines add up to the invoice
  to the penny); made-up Sage account refs carry a short tag so two similar names never share an account, and a
  clash stops the export instead of merging two customers.
- **Unknown refrigerant or charge** shows "can't tell yet" for CO₂e and leak-check frequency, never "none needed".
- **Job completion autosaves on the phone** (IndexedDB, per job), so a closed tab or a flat battery doesn't lose
  what was filled in. Cleared on sign-out and when the job is sent.
- **Sign-off** shows what the customer is signing for (work, units, leak check, refrigerant, parts) above the form.
- **Open in Mail** downloads the PDF to attach (a mail link can't carry a file), says so, and is logged as
  "Drafted in Mail", not as sent.

## Nice to have and design (third PR)

- Schedule agenda on phones: the time has its own wider box, so it never runs into the job name.
- Phone reminders set to 0 days' notice now mean 0, not 30.
- Signature box: the ink lands under the finger after the phone is turned; a blank box re-fits to its new size.
- Engineers aren't shown links to owner-only pages on Business (worked out from the owner-only pages list).
- Invoice lines: a mistyped quantity ("2x") is flagged in red and stops the save, instead of being saved as 0.
- Report PDFs: the file record and the report are saved in one step (`issue_report`,
  `20270102180000_report_issue_atomic.sql`); if that fails the app removes the PDF it uploaded (allowed only while
  nothing points at it).
- Invoice export button says what it will do: "Export all 12" with none ticked, "Export 3 ticked" with some.
- Direct Debit: two numbered steps (set it up on Adfin's page, then "I've finished on Adfin's page").
- Calendar settings on the Schedule page fold away under one line.
- "Update the live app": the site is only published after the database step succeeded (or wasn't asked for), never
  after it was cancelled or failed.
- Job page: Call and Directions buttons at the top; cards in the order the work happens; on a wide screen the work
  on the left and time, texts, forms and money on the right.
- Wide screens: Clients and Jobs lists become tables with a header row; a client and an install show side by side.
- The review-and-sign step is the sign-off summary from the second PR ("What you're signing for").
