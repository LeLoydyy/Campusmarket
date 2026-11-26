import { test } from "node:test";
import assert from "node:assert/strict";

test("accounts made before the Privacy Notice have no accepted version until they accept it", async (t) => {
  process.env.PGLITE_DIR = "memory://";
  process.env.SEED_DEMO = "false";
  delete process.env.DATABASE_URL;
  const { query, closeDb } = await import("../src/db/index.js");
  const { authStore, ready } = await import("../src/data/marketStore.js");
  const { PRIVACY_NOTICE_VERSION } = await import("../src/config/privacy.js");
  t.after(closeDb);
  await ready();

  assert.match(PRIVACY_NOTICE_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  await query("INSERT INTO users (id, name, email, password_hash, role, status) VALUES ('old', 'Old Account', 'old@test.invalid', 'x', 'buyer', 'approved')");
  const before = await authStore.getUserById("old");
  assert.equal(before.privacy_version, null);
  assert.equal(before.privacy_accepted_at, null);

  const after = await authStore.acceptPrivacyNotice("old", PRIVACY_NOTICE_VERSION);
  assert.equal(after.privacy_version, PRIVACY_NOTICE_VERSION);
  assert.ok(after.privacy_accepted_at);
  await assert.rejects(authStore.acceptPrivacyNotice("missing", PRIVACY_NOTICE_VERSION), { status: 404 });
});
