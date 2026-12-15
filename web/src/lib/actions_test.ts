import { assertEquals } from 'jsr:@std/assert@1';
import { createActions, type Snap } from './actions.ts';
import type { JobState } from './types.ts';

/** A send() whose requests the test settles by hand, in any order. */
function harness() {
  const calls: { id: number; state: JobState; settle: (ok: boolean) => void }[] = [];
  const ui = new Map<number, Snap>();
  let failures = 0;
  const actions = createActions({
    send: (id, state) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ id, state, settle: (ok) => (ok ? resolve() : reject(new Error('net'))) });
      }),
    apply: (id, snap) => ui.set(id, snap),
    failed: () => failures++,
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { calls, ui, actions, flush, failures: () => failures };
}

const NEW: Snap = { state: null, acted_at: null };
const SAVED: Snap = { state: 'saved', acted_at: '2026-12-15T10:00:00Z' };
const APPLIED: Snap = { state: 'applied', acted_at: '2026-12-15T11:00:00Z' };

Deno.test('an action shows at once and stays after the server confirms it', async () => {
  const h = harness();
  h.actions.act(1, NEW, SAVED);
  assertEquals(h.ui.get(1), SAVED);
  await h.flush();
  h.calls[0].settle(true);
  await h.flush();
  assertEquals(h.ui.get(1), SAVED);
  assertEquals(h.failures(), 0);
});

Deno.test('a failed action rolls back and says so', async () => {
  const h = harness();
  h.actions.act(1, NEW, SAVED);
  await h.flush();
  h.calls[0].settle(false);
  await h.flush();
  assertEquals(h.ui.get(1), NEW);
  assertEquals(h.failures(), 1);
});

Deno.test('undo of an action that then fails sends no second request', async () => {
  const h = harness();
  const { undo } = h.actions.act(1, NEW, SAVED);
  undo();
  assertEquals(h.ui.get(1), NEW);
  await h.flush();
  h.calls[0].settle(false);
  await h.flush();
  await h.flush();
  assertEquals(h.calls.length, 1);
  assertEquals(h.ui.get(1), NEW);
  assertEquals(h.failures(), 0);
});

Deno.test('undo after success sends the old state, and a failed undo shows what the server kept', async () => {
  const h = harness();
  const { undo } = h.actions.act(1, NEW, SAVED);
  await h.flush();
  h.calls[0].settle(true);
  await h.flush();
  undo();
  assertEquals(h.ui.get(1), NEW);
  await h.flush();
  assertEquals(h.calls[1].state, null);
  h.calls[1].settle(false);
  await h.flush();
  assertEquals(h.ui.get(1), SAVED);
  assertEquals(h.failures(), 1);
});

Deno.test('a failure rolls back to the last confirmed state, not the first one', async () => {
  const h = harness();
  h.actions.act(1, NEW, SAVED);
  h.actions.act(1, SAVED, APPLIED);
  await h.flush();
  h.calls[0].settle(true);
  await h.flush();
  h.calls[1].settle(false);
  await h.flush();
  assertEquals(h.ui.get(1), SAVED);
  assertEquals(h.failures(), 1);
});

Deno.test('an older failure does not overwrite a newer action on screen', async () => {
  const h = harness();
  h.actions.act(1, NEW, SAVED);
  h.actions.act(1, SAVED, APPLIED);
  await h.flush();
  h.calls[0].settle(false);
  await h.flush();
  assertEquals(h.ui.get(1), APPLIED);
  h.calls[1].settle(true);
  await h.flush();
  assertEquals(h.ui.get(1), APPLIED);
});

Deno.test('requests for one job go out one after another', async () => {
  const h = harness();
  h.actions.act(1, NEW, SAVED);
  h.actions.act(1, SAVED, APPLIED);
  await h.flush();
  assertEquals(h.calls.length, 1);
  h.calls[0].settle(true);
  await h.flush();
  assertEquals(h.calls.length, 2);
});
