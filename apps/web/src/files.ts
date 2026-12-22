import { isNative, shareFile } from "./native";

/** Saves a file the app made: a download in a browser, the share sheet in the phone app. */
export function download(blob: Blob, name: string) {
  if (isNative()) {
    shareFile(blob, name).catch((e: unknown) => alert(`Couldn't share the file: ${String(e)}`));
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
