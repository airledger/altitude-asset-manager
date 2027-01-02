import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { keys, local, readLinkParams } from "../local";
import { enqueue, outboxItems, resetOutboxForTests } from "../outbox";
import { fakeSupabase } from "../test/fakeSupabase";

const olivia = { id: "u-olivia", email: "olivia@a.test" };
const bizA = { id: "org-a", name: "Business A", slug: "business-a", logo_url: null };

beforeEach(() => {
  resetOutboxForTests();
  localStorage.clear();
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("signed out", () => {
  it("shows sign in, and sends a reset link", async () => {
    const { client, calls } = fakeSupabase({});
    render(<App client={client} />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByText(/Create an account/)).toBeNull();
    fireEvent.click(screen.getByText("Forgotten your password?"));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "olivia@a.test" } });
    fireEvent.click(screen.getByText("Send reset link"));
    expect(await screen.findByText(/we've sent it a link/)).toBeTruthy();
    expect(calls).toContainEqual({ kind: "auth", name: "reset", args: "olivia@a.test" });
  });

  it("opens on sign-up with the business named when arriving from an invite link", async () => {
    local.set(keys.invite, "ABC123");
    const { client } = fakeSupabase({
      rpc: { invite_info: [{ valid: true, joins: true, org_name: "Business A" }] },
    });
    render(<App client={client} />);
    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeTruthy();
    expect(await screen.findByText("You've been invited to join Business A on Air Ledger.")).toBeTruthy();
  });

  it("fills in the engineer's name and email from their invite", async () => {
    local.set(keys.invite, "FORED");
    const { client, calls } = fakeSupabase({
      rpc: {
        invite_info: [
          { valid: true, joins: true, org_name: "Business A", email: "ed@a.test", name: "Ed Jones" },
        ],
      },
    });
    render(<App client={client} />);
    expect(await screen.findByText(/Hi Ed\. You've been invited to join Business A/)).toBeTruthy();
    const email = screen.getByLabelText("Email") as HTMLInputElement;
    expect(email.value).toBe("ed@a.test");
    expect(email.readOnly).toBe(true);
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "longenough" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(calls.some((c) => c.name === "signUp")).toBe(true));
    expect((calls.find((c) => c.name === "signUp")?.args as { email: string }).email).toBe("ed@a.test");
  });

  it("shows the business's name on its own sign-in link", async () => {
    local.set(keys.brand, "business-a");
    const { client } = fakeSupabase({ rpc: { org_public: [{ name: "Business A", logo_url: null }] } });
    render(<App client={client} />);
    expect(await screen.findByText("Business A")).toBeTruthy();
  });
});

describe("signed in", () => {
  it("asks someone with no business to set one up", async () => {
    const { client, calls } = fakeSupabase({ signedInAs: olivia, rpc: { create_business: "org-new" } });
    render(<App client={client} />);
    fireEvent.change(await screen.findByLabelText("Business name"), { target: { value: "Cool Air Ltd" } });
    fireEvent.change(screen.getByLabelText("Invite code"), { target: { value: "NEWBIZ" } });
    fireEvent.click(screen.getByText("Set up business"));
    await waitFor(() =>
      expect(calls).toContainEqual({
        kind: "rpc",
        name: "create_business",
        args: { p_name: "Cool Air Ltd", p_code: "NEWBIZ" },
      }),
    );
  });

  it("joins the business a waiting invite is for", async () => {
    local.set(keys.invite, "JOINME");
    const { client, calls } = fakeSupabase({
      signedInAs: olivia,
      rpc: { invite_info: [{ valid: true, joins: true, org_name: "Business A" }], join_business: "org-a" },
    });
    render(<App client={client} />);
    fireEvent.click(await screen.findByRole("button", { name: "Join" }));
    await waitFor(() =>
      expect(calls).toContainEqual({ kind: "rpc", name: "join_business", args: { p_code: "JOINME" } }),
    );
    expect(local.get(keys.invite)).toBeNull();
  });

  it("Not now on an invite goes back to your business, not a blank page (review B14)", async () => {
    local.set(keys.invite, "FORED");
    const { client } = fakeSupabase({
      signedInAs: olivia,
      tables: { members: [{ role: "owner", orgs: bizA }] },
      rpc: { invite_info: [{ valid: true, joins: true, org_name: "Business B" }] },
    });
    render(<App client={client} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(await screen.findAllByText("Business A")).not.toHaveLength(0);
    expect(local.get(keys.invite)).toBeNull();
  });

  it("an expired invite offers a way back to your business (review B14)", async () => {
    local.set(keys.invite, "OLD");
    const { client } = fakeSupabase({
      signedInAs: olivia,
      tables: { members: [{ role: "owner", orgs: bizA }] },
      rpc: { invite_info: [{ valid: false }] },
    });
    render(<App client={client} />);
    expect(await screen.findByText("That invite has run out")).toBeTruthy();
    expect(screen.queryByText(/Set up your business/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to my business" }));
    expect(await screen.findAllByText("Business A")).not.toHaveLength(0);
  });

  it("a failed load says so with Try again, and a failed portal lookup isn't treated as no portal (review B14)", async () => {
    const { client } = fakeSupabase({
      signedInAs: olivia,
      rpcErrors: { my_portals: "Failed to reach the server" },
    });
    render(<App client={client} />);
    expect(await screen.findByText("Failed to reach the server")).toBeTruthy();
    expect(screen.queryByText(/Set up your business/)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("says who you're signed in as on an invite, and keeps it when you sign out", async () => {
    local.set(keys.invite, "FORED");
    const { client } = fakeSupabase({
      signedInAs: olivia,
      rpc: { invite_info: [{ valid: true, joins: true, org_name: "Business A" }] },
    });
    render(<App client={client} />);
    expect(await screen.findByText("olivia@a.test")).toBeTruthy();
    fireEvent.click(screen.getByText("Sign out and use another account"));
    expect(local.get(keys.invite)).toBe("FORED");
  });

  it("asks before signing out with unsent work, then leaves nothing behind for the next person", async () => {
    local.set(keys.invite, "FORED");
    await enqueue({
      kind: "time",
      orgId: "org-a",
      label: "Arrived",
      jobId: "j1",
      stage: "arrived",
      at: "2026-12-18T09:00:00Z",
      name: "Olivia",
    });
    const { client, calls } = fakeSupabase({
      signedInAs: olivia,
      rpc: { invite_info: [{ valid: true, joins: true, org_name: "Business A" }] },
    });
    render(<App client={client} />);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(await screen.findByText("Sign out and use another account"));
    await waitFor(() =>
      expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/^1 change hasn't been sent yet/)),
    );
    expect(outboxItems()).toHaveLength(1);
    expect(calls.some((c) => c.name === "signOut")).toBe(false);
    fireEvent.click(screen.getByText("Sign out and use another account"));
    await waitFor(() => expect(calls.some((c) => c.name === "signOut")).toBe(true));
    expect(outboxItems()).toHaveLength(0);
    confirm.mockRestore();
  });

  it("doesn't let an engineer change the business or the team", async () => {
    window.location.hash = "#/business";
    const { client } = fakeSupabase({
      signedInAs: olivia,
      tables: {
        members: [{ role: "member", orgs: bizA, user_id: olivia.id, email: olivia.email, created_at: "x" }],
        people: [
          {
            id: "p-o",
            user_id: olivia.id,
            name: "Olivia",
            email: olivia.email,
            phone: "",
            fgas_cert: "",
            active: true,
          },
        ],
      },
    });
    render(<App client={client} />);
    expect(await screen.findByText("Only an owner can change the business details.")).toBeTruthy();
    // Engineers aren't offered pages they can't open (Codex review).
    expect(screen.queryByRole("link", { name: /^Subcontractors/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Forms and checklists/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Materials/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: /^Team/ }));
    expect(await screen.findByText(/olivia@a.test/)).toBeTruthy();
    expect(screen.queryByText("Add an engineer")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });
});

describe("link params", () => {
  it("opens a sticker's /u/ link on the unit page", () => {
    window.history.replaceState(null, "", "/u/ac-7kq2m");
    readLinkParams();
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#/u/AC-7KQ2M");
  });

  it("remembers ?invite= and ?b= and tidies the address", () => {
    window.history.replaceState(null, "", "/?invite=abc123&b=Business-A");
    readLinkParams();
    expect(local.get(keys.invite)).toBe("ABC123");
    expect(local.get(keys.brand)).toBe("business-a");
    expect(window.location.search).toBe("");
  });
});
