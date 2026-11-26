import { test } from "node:test";
import assert from "node:assert/strict";

test("admins delete finished events, and upcoming ones only while nobody has applied", async (t) => {
  process.env.PGLITE_DIR = "memory://";
  process.env.SEED_DEMO = "false";
  delete process.env.DATABASE_URL;
  const { query, closeDb } = await import("../src/db/index.js");
  const { eventStore, ready } = await import("../src/data/marketStore.js");
  t.after(closeDb);
  await ready();

  await query(`INSERT INTO users (id, name, email, password_hash, role, status) VALUES
    ('admin', 'Admin', 'admin@test.invalid', 'x', 'admin', 'approved'),
    ('s1', 'First Seller', 's1@test.invalid', 'x', 'seller', 'approved')`);
  const layout = async (event) => (await eventStore.saveLayout(event.id, { version: 0, stalls: [
    { id: "a", stall_number: 1, category: "food", status: "available", size: "3m x 3m", price: 0 },
  ] }, "admin")).stalls;
  const apply = (event, space) => eventStore.submitApplication("s1", { eventId: event.id, stallName: "Stall", businessName: "Biz",
    productCategory: "food", productList: "rice meals", contactInfo: "09171234567", preferredSpaceId: space.id });

  // A finished event goes, with its stall map and applications (the seller had applied and been placed).
  const past = await eventStore.saveEvent({ name: "Old Fair", location: "Court", date: "2099-01-10" }, "admin");
  const [pastSpace] = await layout(past);
  const pastApp = await apply(past, pastSpace);
  await eventStore.reviewApplication(pastApp.id, "admin", { status: "approved", note: "Welcome" });
  await query("UPDATE events SET date = '2020-01-10' WHERE id = $1", [past.id]); // now it's over
  const listed = (await eventStore.listEvents()).find((e) => e.id === past.id);
  assert.equal(listed.ended, true);
  assert.equal(listed.active_applications, 1);
  assert.deepEqual(await eventStore.deleteEvent(past.id, "admin"), { id: past.id, name: "Old Fair" });
  assert.equal((await query("SELECT count(*)::int AS n FROM events WHERE id = $1", [past.id]))[0].n, 0);
  assert.equal((await query("SELECT count(*)::int AS n FROM event_stalls WHERE event_id = $1", [past.id]))[0].n, 0);
  assert.equal((await query("SELECT count(*)::int AS n FROM seller_applications WHERE event_id = $1", [past.id]))[0].n, 0);
  const [log] = await query("SELECT actor_id, note FROM audit_log WHERE action = 'event.deleted' AND target_id = $1", [past.id]);
  assert.deepEqual(log, { actor_id: "admin", note: "Old Fair (2020-01-10)" });

  // An upcoming event with an applicant stays until the application is rejected.
  const next = await eventStore.saveEvent({ name: "Next Fair", location: "Grounds", date: "2099-06-01" }, "admin");
  const [nextSpace] = await layout(next);
  const nextApp = await apply(next, nextSpace);
  await assert.rejects(eventStore.deleteEvent(next.id, "admin"), { status: 409, message: /A seller has applied/ });
  await eventStore.reviewApplication(nextApp.id, "admin", { status: "rejected", note: "Event cancelled" });
  assert.equal((await eventStore.listEvents()).find((e) => e.id === next.id).active_applications, 0);
  await eventStore.deleteEvent(next.id, "admin");

  // An upcoming event created by mistake (nobody applied) can go straight away.
  const mistake = await eventStore.saveEvent({ name: "Typo Fair", location: "Lobby", date: "2099-07-01" }, "admin");
  await eventStore.deleteEvent(mistake.id, "admin");
  await assert.rejects(eventStore.deleteEvent(mistake.id, "admin"), { status: 404 });
  assert.equal((await eventStore.listEvents()).length, 0);
});
