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
