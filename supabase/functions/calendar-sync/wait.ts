// When someone connects their calendar while the Schedule is already reading it, their own request waits for that
// read instead of starting another or saying it's done.

export type Reading = { claimed_at: string | null; synced_at: string | null };

/** Whether the read that was last started has finished (well or badly). */
export const finished = (l: Reading) =>
  !l.claimed_at || (!!l.synced_at && Date.parse(l.synced_at) >= Date.parse(l.claimed_at));

/** Looks again every half second until the read finishes, the calendar is disconnected (null) or time runs out. */
export async function settled<T extends Reading>(
  look: () => Promise<T | null>,
  tries = 40,
  pause = () => new Promise<void>((r) => setTimeout(r, 500)),
): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    const l = await look();
    if (!l || finished(l)) return l;
    await pause();
  }
  return null;
}
