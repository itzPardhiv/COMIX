import path from 'node:path';
import { Worker } from 'node:worker_threads';

/**
 * Runs archive-engine jobs (WebAssembly decoders) on a dedicated worker thread, one job at a
 * time, so that decompressing a large comic never freezes the app's main process.
 *
 * Each job has a hard timeout. When it is exceeded the worker is terminated and a fresh one
 * is started for the next job. Events from a terminated worker never affect its successor.
 *
 * The worker script is passed as source text (`eval: true`), so the same code runs in the
 * packaged app and under the test runner.
 */

export interface WorkerJobError extends Error {
  reason?: string;
}

interface Pending<TResult> {
  id: number;
  worker: Worker;
  resolve: (r: TResult) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

interface WorkerReply {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: { message: string; reason?: string };
}

/** Worker threads cannot read inside app.asar, so engine files ship unpacked. */
export function toUnpackedPath(p: string): string {
  const marker = `app.asar${path.sep}`;
  return p.includes(marker) ? p.replace(marker, `app.asar.unpacked${path.sep}`) : p;
}

export class SerialWorkerHost<TJob, TResult> {
  private worker: Worker | null = null;
  private current: Pending<TResult> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextId = 1;

  constructor(
    private readonly source: string,
    private readonly getWorkerData: () => unknown,
    private readonly engineName: string
  ) {}

  private failCurrent(err: Error, onlyFor?: Worker): void {
    const job = this.current;
    if (job && (!onlyFor || job.worker === onlyFor)) {
      clearTimeout(job.timer);
      this.current = null;
      job.reject(err);
    }
  }

  private getWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }
    const w = new Worker(this.source, {
      eval: true,
      workerData: this.getWorkerData(),
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    w.on('message', (msg: WorkerReply) => {
      const job = this.current;
      if (!job || job.worker !== w || msg.id !== job.id) {
        return;
      }
      clearTimeout(job.timer);
      this.current = null;
      if (msg.ok) {
        job.resolve(msg.result as TResult);
      } else {
        const err: WorkerJobError = new Error(msg.error?.message ?? `${this.engineName} failed.`);
        err.reason = msg.error?.reason;
        job.reject(err);
      }
    });
    w.on('error', (err) => {
      if (this.worker === w) {
        this.worker = null;
      }
      this.failCurrent(err instanceof Error ? err : new Error(String(err)), w);
    });
    w.on('exit', () => {
      if (this.worker === w) {
        this.worker = null;
      }
      this.failCurrent(new Error(`The ${this.engineName} stopped unexpectedly.`), w);
    });
    // Unref only after the listeners are attached (adding a 'message' listener re-refs the
    // port), so an idle engine never keeps the process alive.
    w.unref();
    this.worker = w;
    return w;
  }

  private runOne(job: TJob, timeoutMs: number): Promise<TResult> {
    return new Promise<TResult>((resolve, reject) => {
      const w = this.getWorker();
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.failCurrent(new Error('The archive took too long to process and was stopped.'), w);
        if (this.worker === w) {
          this.worker = null;
        }
        void w.terminate();
      }, timeoutMs);
      this.current = { id, worker: w, resolve, reject, timer };
      w.postMessage({ id, job });
    });
  }

  /** Queues a job; jobs run strictly one after another. */
  run(job: TJob, timeoutMs: number): Promise<TResult> {
    const result = this.queue.then(
      () => this.runOne(job, timeoutMs),
      () => this.runOne(job, timeoutMs)
    );
    this.queue = result.catch(() => undefined);
    return result;
  }

  async shutdown(): Promise<void> {
    const w = this.worker;
    this.worker = null;
    this.failCurrent(new Error(`${this.engineName} shut down.`));
    if (w) {
      await w.terminate();
    }
  }
}
