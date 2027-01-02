import { afterEach, expect, it } from "vitest";
import { keys, local, readLinkParams } from "./local";

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

it("remembers an invite and brand from the link, and tidies the address", () => {
  window.history.replaceState(null, "", "/?invite=ab12&b=Cool&x=1#/jobs");
  readLinkParams();
  expect(local.get(keys.invite)).toBe("AB12");
  expect(local.get(keys.brand)).toBe("cool");
  expect(window.location.search + window.location.hash).toBe("?x=1#/jobs");
});

it("opens a sticker's address on its unit", () => {
  window.history.replaceState(null, "", "/u/ac-7kq2m");
  readLinkParams();
  expect(window.location.pathname + window.location.hash).toBe("/#/u/AC-7KQ2M");
});
