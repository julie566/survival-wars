import type { JobState } from './types.ts';

/** What the screen shows for a job's triage. */
export interface Snap {
  state: JobState;
  acted_at: string | null;
}

export interface ActionDeps {
  send(id: number, state: JobState): Promise<unknown>;
  /** Show this state for the job. */
  apply(id: number, snap: Snap): void;
  /** A change could not be saved; the screen already shows what the server kept. */
  failed(error: unknown): void;
}

/**
 * Optimistic save / hide / applied with undo. Requests for one job run one after another; a failure
 * rolls the screen back to the last state the server confirmed, but only if nothing newer happened to
 * that job since; undo of an action that never reached the server sends nothing.
 */
export function createActions(deps: ActionDeps) {
  const confirmed = new Map<number, Snap>();
  const version = new Map<number, number>();
  const queue = new Map<number, Promise<unknown>>();

  const bump = (id: number) => {
    const v = (version.get(id) ?? 0) + 1;
    version.set(id, v);
    return v;
  };

  /** Queues `run` after earlier requests for the job; resolves to whether it reached the server. */
  const enqueue = (id: number, run: () => Promise<boolean>) => {
    const next = (queue.get(id) ?? Promise.resolve()).then(run, run);
    queue.set(id, next);
    return next;
  };

  const send = (id: number, target: Snap, v: number): Promise<boolean> =>
    deps.send(id, target.state).then(
      () => {
        confirmed.set(id, target);
        return true;
      },
      (e) => {
        if (version.get(id) === v) {
          deps.apply(id, confirmed.get(id)!);
          deps.failed(e);
        }
        return false;
      },
    );

  function act(id: number, before: Snap, after: Snap) {
    if (!confirmed.has(id)) confirmed.set(id, before);
    const v = bump(id);
    deps.apply(id, after);
    const done = enqueue(id, () => send(id, after, v));

    const undo = () => {
      const vu = bump(id);
      deps.apply(id, before);
      enqueue(id, () => done.then((reached) => (reached ? send(id, before, vu) : false)));
    };
    return { undo };
  }

  /** Queues another request for the job (like "opened") so it never races its triage requests. */
  function also(id: number, run: () => Promise<unknown>) {
    enqueue(id, () => run().then(() => true, () => false));
  }

  return { act, also };
}
