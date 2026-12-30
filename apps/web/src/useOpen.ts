import { useAction } from "./useAction";

/**
 * Opens a stored file in a new tab. The tab opens straight away and its address follows, because phones block a
 * tab opened after waiting for the server.
 */
export function useOpen() {
  const act = useAction();
  const open = (address: () => Promise<string>) => {
    const win = window.open("", "_blank");
    void act.run(async () => {
      try {
        const url = await address();
        if (win) win.location.href = url;
        else window.location.assign(url);
      } catch (e) {
        win?.close();
        throw e;
      }
    });
  };
  return { open, busy: act.busy, error: act.error };
}
