import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { sendEmail } from "./email.ts";

async function withFetch<T>(reply: Response, run: () => Promise<T>) {
  const real = globalThis.fetch;
  let body: Record<string, unknown> = {};
  globalThis.fetch = (_u, init) => {
    body = JSON.parse(String(init?.body));
    return Promise.resolve(reply);
  };
  try {
    return { result: await run(), body };
  } finally {
    globalThis.fetch = real;
  }
}
const mail = { fromName: 'Alt <x@y> "Ltd"\r\nBcc: z', from: "visits@airledger.co.uk", to: ["a@b.test"], subject: "Hi", text: "Hello" };

Deno.test("a business name can't change who an email is from", async () => {
  const { result, body } = await withFetch(Response.json({ id: "e1" }), () => sendEmail({ ...mail, replyTo: "not an address" }));
  assertEquals(result, "e1");
  assertEquals(body.from, "Alt x@y LtdBcc: z <visits@airledger.co.uk>");
  assertEquals("reply_to" in body, false);
});

Deno.test("a refused email throws", async () => {
  await assertRejects(() => withFetch(Response.json({ message: "bad" }, { status: 422 }), () => sendEmail(mail)), Error, "422");
});
