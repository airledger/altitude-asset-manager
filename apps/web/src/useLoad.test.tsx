import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { useLoad } from "./useLoad";

it("clears the last error once a reload works", async () => {
  let down = true;
  const load = () => (down ? Promise.reject(new Error("No signal")) : Promise.resolve("fresh"));
  const { result } = renderHook(() => useLoad(load, []));
  await waitFor(() => expect(result.current.error).toBe("No signal"));
  down = false;
  act(() => result.current.reload());
  await waitFor(() => expect(result.current.value).toBe("fresh"));
  expect(result.current.error).toBe("");
});
