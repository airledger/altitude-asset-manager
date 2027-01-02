import type { Session } from "@supabase/supabase-js";
import type { Db } from "./supabase";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api as makeApi, type Business } from "./api";
import { keys, local } from "./local";
import { SetNewPassword, SignedOut } from "./screens/Auth";
import { Onboard } from "./screens/Onboard";
import { Shell } from "./screens/Shell";
import { Portal } from "./screens/Portal";
import { PayPage } from "./screens/Payments";
import { payParams } from "./payments";
import { portalApi, type MyPortal } from "./portal";
import { clearReminders } from "./native";
import { clearSavedCopies, isNetworkError } from "./offline";
import { clearOutbox, unsentCount } from "./outbox";
import { clearDrafts } from "./drafts";
import { supabase } from "./supabase";
import { Frame, Loading } from "./ui";
import { ErrorLine } from "./useAction";

export function App({ client = supabase }: { client?: Db | null }) {
  // A customer following an invoice's pay link: no sign-in, just the invoice and Pay.
  const [pay] = useState(() => payParams());
  if (client && pay) return <PayPage client={client} token={pay.token} paid={pay.paid} />;
  return client ? (
    <Account client={client} />
  ) : (
    <Frame narrow>
      <NotConnected />
    </Frame>
  );
}

/** The sign-in Supabase keeps on the device, even if it has expired. */
function savedSession(): Session | null {
  try {
    const key = Object.keys(localStorage).find((k) => /^sb-.+-auth-token$/.test(k));
    const s = key ? (JSON.parse(localStorage.getItem(key) ?? "null") as Session | null) : null;
    return s?.user ? s : null;
  } catch {
    return null;
  }
}

/**
 * "Loading…" that doesn't wait for ever: if signing in or loading the business stalls (a stuck sign-in
 * renewal, a dropped connection), it says so after a few seconds and offers a way out.
 */
export function SlowLoading({ after = 10_000 }: { after?: number }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), after);
    return () => window.clearTimeout(t);
  }, [after]);
  if (!slow) return <Loading />;
  return (
    <section className="card">
      <h1>This is taking too long</h1>
      <p className="note">
        Air Ledger couldn't reach the server. Check your signal and try again. If it keeps happening, sign in
        again on this device; nothing saved on the server is lost.
      </p>
      <div className="row">
        <button className="btn pri" onClick={() => window.location.reload()}>
          Try again
        </button>
        <button
          className="btn"
          onClick={() =>
            void clearSavedCopies().then(() => {
              try {
                for (const k of Object.keys(localStorage))
                  if (/^sb-.+-auth-token/.test(k)) localStorage.removeItem(k);
              } catch {
                // Nothing to clear.
              }
              window.location.reload();
            })
          }
        >
          Sign in again
        </button>
      </div>
    </section>
  );
}

function NotConnected() {
  return (
    <section className="card">
      <h1>Not connected</h1>
      <p>This build hasn't been given a database yet (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).</p>
    </section>
  );
}

function Account({ client }: { client: Db }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    void client.auth.getSession().then(
      ({ data, error }) =>
        // With no signal an expired sign-in can't be renewed. Carry on with the one saved on the device:
        // reads come from saved copies and changes wait in the outbox until it's renewed.
        setSession(data.session ?? (error && isNetworkError(error) ? savedSession() : null)),
      (e: unknown) => setSession(isNetworkError(e) ? savedSession() : null),
    );
    const { data } = client.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setResetting(true);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  if (session === undefined)
    return (
      <Frame narrow>
        <SlowLoading />
      </Frame>
    );
  if (!session)
    return (
      <Frame narrow>
        <SignedOut client={client} />
      </Frame>
    );
  if (resetting)
    return (
      <Frame narrow>
        <SetNewPassword client={client} done={() => setResetting(false)} />
      </Frame>
    );
  return <SignedIn client={client} session={session} />;
}

/** If someone else used this device last and never signed out, clears what they left before anything loads. */
export async function claimDevice(userId: string): Promise<void> {
  const last = local.get(keys.user);
  if (last === userId) return;
  if (last) await Promise.all([clearSavedCopies(), clearReminders()]);
  local.set(keys.user, userId);
}

function SignedIn({ client, session }: { client: Db; session: Session }) {
  const api = useMemo(() => makeApi(client), [client]);
  const portal = useMemo(() => portalApi(client), [client]);
  const [businesses, setBusinesses] = useState<Business[] | undefined>(undefined);
  const [portals, setPortals] = useState<MyPortal[] | undefined>(undefined);
  const [currentId, setCurrentId] = useState(() => local.get(keys.business));
  const [pendingInvite, setPendingInvite] = useState(() => !!local.get(keys.invite));
  // A customer's portal link (?portal=), accepted once they're signed in.
  const [portalCode, setPortalCode] = useState(() => local.get(keys.portal));
  const [portalError, setPortalError] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      // A failed portal lookup is an error, not "no portals": treating it as none sent customers to "Set up
      // your business" (review B14).
      claimDevice(session.user.id)
        .then(() => Promise.all([api.myBusinesses(session.user.id), portal.mine()]))
        .then(
          ([list, mine]) => {
            setBusinesses(list);
            setPortals(mine);
          },
          (e: Error) => setError(e.message),
        ),
    [api, portal, session.user.id],
  );
  useEffect(() => {
    if (portalCode) return;
    void load();
  }, [load, portalCode]);
  useEffect(() => {
    if (!portalCode) return;
    void portal.accept(portalCode).then(
      () => {
        local.set(keys.portal, null);
        setPortalCode(null);
      },
      (e: Error) => {
        local.set(keys.portal, null);
        setPortalError(e.message);
        setPortalCode(null);
      },
    );
  }, [portal, portalCode]);
  // Nothing of this person's stays on the device for the next one to see or send (review S9).
  const signOut = async () => {
    const id = session.user.id;
    // If the device's storage can't be read there is nothing to keep, and signing out must still work.
    const unsent = await unsentCount(id).catch(() => 0);
    if (
      unsent &&
      !window.confirm(
        `${unsent === 1 ? "1 change hasn't" : `${unsent} changes haven't`} been sent yet, and signing out deletes ` +
          `${unsent === 1 ? "it" : "them"}. Sign out anyway?`,
      )
    )
      return;
    await Promise.allSettled([clearSavedCopies(), clearOutbox(id), clearReminders(), clearDrafts()]);
    await client.auth.signOut();
  };

  function choose(id: string) {
    local.set(keys.business, id);
    setCurrentId(id);
  }

  if (error)
    return (
      <Frame narrow>
        <section className="card">
          <h1>Air Ledger couldn't load</h1>
          <ErrorLine error={error} />
          <div className="row">
            <button
              className="btn pri"
              onClick={() => {
                setError("");
                void load();
              }}
            >
              Try again
            </button>
            <button className="btn" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </section>
      </Frame>
    );
  if (!businesses || !portals || portalCode)
    return (
      <Frame narrow>
        <SlowLoading />
      </Frame>
    );

  const current = businesses.find((b) => b.id === currentId) ?? businesses.at(0);
  // Customers: signed in through a business's portal link, and not in any business's team.
  if (!current && !pendingInvite && portals.length > 0)
    return (
      <Portal
        api={portal}
        portals={portals}
        email={session.user.email ?? ""}
        signOut={() => void signOut()}
      />
    );
  if (!current && portalError)
    return (
      <Frame narrow>
        <section className="card">
          <h1>Portal link</h1>
          <ErrorLine error={portalError} />
          <button className="btn" onClick={() => void signOut()}>
            Sign out
          </button>
        </section>
      </Frame>
    );
  if (pendingInvite || !current)
    return (
      <Frame narrow>
        <Onboard
          api={api}
          hasBusiness={businesses.length > 0}
          email={session.user.email ?? ""}
          signOut={() => void signOut()}
          dismissed={() => setPendingInvite(false)}
          joined={(id) => {
            setPendingInvite(false);
            choose(id);
            void load();
          }}
        />
      </Frame>
    );

  return (
    <Shell
      api={api}
      session={session}
      businesses={businesses}
      current={current}
      choose={choose}
      reload={() => void load()}
      signOut={() => void signOut()}
    />
  );
}
