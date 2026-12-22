// Small pieces the client, install and unit pages share.

export function Fact({ k, v }: { k: string; v: string | null | undefined }) {
  if (!v) return null;
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

export function FormButtons({ busy, cancel }: { busy: boolean; cancel: () => void }) {
  return (
    <div className="row">
      <button className="btn pri" type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
      <button className="btn" type="button" onClick={cancel}>
        Cancel
      </button>
    </div>
  );
}

export function NotFound({ what }: { what: string }) {
  return (
    <section className="card">
      <h1>Not found</h1>
      <p>
        That {what} doesn't exist in this business, or it's been deleted.{" "}
        <a href="#/clients">Back to clients</a>
      </p>
    </section>
  );
}
