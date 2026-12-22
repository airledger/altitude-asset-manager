// The same rule as the app's (apps/web/src/sms.ts), which offers a text only when this would accept the number;
// apps/web/src/screens/sms.test.tsx runs both over the same numbers.

/** A phone number as +<country><number>; UK numbers can be typed 07…; UK landlines can't take texts. */
export function toMobile(raw: string): string | null {
  let n = raw.replace(/[\s().-]/g, "");
  if (n.startsWith("00")) n = "+" + n.slice(2);
  if (/^07\d{9}$/.test(n)) n = "+44" + n.slice(1);
  if (n.startsWith("+44")) return /^\+447\d{9}$/.test(n) ? n : null;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}
