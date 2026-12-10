// Long-running tool runs, kept outside the tool component so leaving the page does not stop them.
// Everything stays in memory; reloading or closing the tab ends them.
import type { Result, RunCtx } from './specs/types';

export type Job = {
  id: number; slug: string; values: Record<string, any>; progress: number | null;
  status: 'running' | 'paused' | 'done' | 'failed';
  out?: Exclude<Result, string>; error?: string;
  /** The run registered a pause handler. */
  pausable: boolean;
  /** Listed in the tray: it took a while, or finished while the user was elsewhere. */
  shown: boolean;
  /** Its tool page is open. */
  attached: boolean;
};

let nextId = 1;
const handlers = new Map<number, { ctrl: AbortController; pause?: (paused: boolean) => void; cancelled: string }>();

export const jobs = new class {
  list = $state<Job[]>([]);

  start(slug: string, values: Record<string, any>, run: (ctx: RunCtx) => unknown, messages: { cancelled: string; invalid: string }): Job {
    for (const old of this.list.filter(j => j.slug === slug)) this.drop(old);
    const id = nextId++, ctrl = new AbortController();
    this.list.push({ id, slug, values, progress: null, status: 'running', pausable: false, shown: false, attached: true });
    const job = this.list[this.list.length - 1];
    handlers.set(id, { ctrl, cancelled: messages.cancelled });
    setTimeout(() => { if (job.status === 'running') job.shown = true }, 700);
    const ctx: RunCtx = {
      signal: ctrl.signal,
      progress: x => { job.progress = x },
      onPause: pause => { const h = handlers.get(id); if (h) { h.pause = pause; job.pausable = true } },
    };
    const end = (change: Partial<Job>) => {
      if (!handlers.has(id)) return;
      handlers.delete(id);
      Object.assign(job, change);
      if (!job.attached) job.shown = true;
    };
    Promise.resolve().then(() => run(ctx)).then(
      r => end({ status: 'done', out: typeof r === 'string' ? { text: r } : r as Exclude<Result, string> }),
      e => end({ status: 'failed', error: ctrl.signal.aborted ? messages.cancelled : e instanceof Error && e.message ? e.message : messages.invalid }));
    return job;
  }
  setPaused(job: Job, paused: boolean) {
    const h = handlers.get(job.id);
    if (!h?.pause) return;
    h.pause(paused);
    job.status = paused ? 'paused' : 'running';
  }
  cancel(job: Job) {
    const h = handlers.get(job.id);
    if (!h) return;
    handlers.delete(job.id);
    h.ctrl.abort();
    job.status = 'failed';
    job.error = h.cancelled;
    if (!job.attached) this.drop(job);
  }
  drop(job: Job) {
    handlers.get(job.id)?.ctrl.abort();
    handlers.delete(job.id);
    this.list = this.list.filter(j => j.id !== job.id);
  }
  attach(slug: string) {
    const job = this.list.find(j => j.slug === slug);
    if (job) job.attached = true;
    return job;
  }
  /** Leaving the page: a finished run has been seen, a running one carries on. */
  detach(job: Job) {
    const live = this.list.find(j => j.id === job.id);
    if (!live) return;
    live.attached = false;
    if (live.status === 'done' || live.status === 'failed') this.drop(live);
    else live.shown = true;
  }
};
