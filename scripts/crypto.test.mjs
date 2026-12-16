import assert from "node:assert/strict";
import test from "node:test";
import { decryptJson, encryptJson, FORMAT } from "../js/crypto.js";

test("envelope round-trips and a wrong password does not", async () => {
  const password = "roundtrip-only-not-the-site-password";
  const value = { hello: "星鴻", n: 1, items: [{ id: "1", floor_label: "—" }] };
  const blob = await encryptJson(value, password);
  assert.equal(blob.format, FORMAT);
  assert.equal(blob.format, "xinghong-auction-enc-v1");
  assert.equal(blob.kdf, "PBKDF2");
  assert.equal(blob.hash, "SHA-256");
  assert.equal(blob.cipher, "AES-GCM");
  assert.equal(blob.iterations, 200000);
  assert.equal(JSON.stringify(blob).includes('"items"'), false);
  assert.deepEqual(await decryptJson(blob, password), value);
  await assert.rejects(() => decryptJson(blob, "wrong-password"), (error) => error.code === "bad-password");
  await assert.rejects(() => decryptJson({ format: "other" }, password), (error) => error.code === "bad-format");
});
