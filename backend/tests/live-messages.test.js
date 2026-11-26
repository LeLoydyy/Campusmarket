import { test } from "node:test";
import assert from "node:assert/strict";

test("live messaging: unread counts, summary for polling, and marking a thread read", async (t) => {
  process.env.PGLITE_DIR = "memory://";
  process.env.SEED_DEMO = "false";
  delete process.env.DATABASE_URL;
  const { query, closeDb } = await import("../src/db/index.js");
  const { messageStore, ready } = await import("../src/data/marketStore.js");
  t.after(closeDb);
  await ready();

  await query(`INSERT INTO users (id, name, email, password_hash, role, status) VALUES
    ('buyer', 'Maria Santos', 'b@test.invalid', 'x', 'buyer', 'approved'),
    ('buyer2', 'Ana Reyes', 'a@test.invalid', 'x', 'buyer', 'approved'),
    ('seller', 'Jayson Cruz', 's@test.invalid', 'x', 'seller', 'approved')`);

  const empty = await messageStore.summary("seller");
  assert.deepEqual(empty, { unread: 0, latest_id: null, recent_unread: [] });

  const first = await messageStore.send("buyer", "seller", "Is the adobo rice available?");
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await messageStore.send("buyer2", "seller", "Do you deliver to the library?");

  // The seller's poll sees both, newest first, with the sender's name for the pop-up.
  const summary = await messageStore.summary("seller");
  assert.equal(summary.unread, 2);
  assert.equal(summary.latest_id, second.id);
  assert.deepEqual(summary.recent_unread.map((m) => [m.id, m.sender_name, m.content]), [
    [second.id, "Ana Reyes", "Do you deliver to the library?"],
    [first.id, "Maria Santos", "Is the adobo rice available?"],
  ]);

  // Sending doesn't count as unread for the sender, but does change their latest_id.
  const buyerSummary = await messageStore.summary("buyer");
  assert.equal(buyerSummary.unread, 0);
  assert.equal(buyerSummary.latest_id, first.id);

  const inbox = await messageStore.listConversations("seller");
  assert.deepEqual(inbox.map((c) => [c.partner.id, c.unread_count]), [["buyer2", 1], ["buyer", 1]]);

  // Opening Maria's thread clears only her messages.
  assert.equal(await messageStore.markRead("seller", "buyer"), 1);
  assert.equal(await messageStore.markRead("seller", "buyer"), 0, "Marking again changes nothing");
  const after = await messageStore.summary("seller");
  assert.equal(after.unread, 1);
  assert.deepEqual(after.recent_unread.map((m) => m.id), [second.id]);
  assert.deepEqual((await messageStore.listConversations("seller")).map((c) => [c.partner.id, c.unread_count]), [["buyer2", 1], ["buyer", 0]]);

  // A reply reaches the buyer as unread, and a user can't mark someone else's messages read.
  const reply = await messageStore.send("seller", "buyer", "Yes, 20 left!");
  assert.equal(await messageStore.markRead("buyer2", "seller"), 0);
  const buyerAfter = await messageStore.summary("buyer");
  assert.equal(buyerAfter.unread, 1);
  assert.equal(buyerAfter.latest_id, reply.id);
  assert.equal(buyerAfter.recent_unread[0].sender_name, "Jayson Cruz");
});
