/**
 * Apps Script has no event loop, and doPost() must return its result synchronously. Every I/O call on that
 * platform (UrlFetchApp) is synchronous, so a Promise whose callbacks run immediately lets the existing
 * async/await server code run to completion inside one doPost(). The build lowers async/await to
 * Promise-based helpers (esbuild `supported: { 'async-await': false }`) and installs this class as the global
 * Promise. It is only used on Apps Script; Node uses the real Promise.
 */
type Fn<T, R> = (v: T) => R | PromiseLike<R>;

export class SyncPromise<T = unknown> implements PromiseLike<T> {
  state: 0 | 1 | 2 = 0;
  value: unknown;
  private cbs: Array<() => void> = [];

  constructor(executor: (resolve: (v: T | PromiseLike<T>) => void, reject: (e: unknown) => void) => void) {
    const settle = (state: 1 | 2, v: unknown) => {
      if (this.state) return;
      this.state = state;
      this.value = v;
      const cbs = this.cbs;
      this.cbs = [];
      cbs.forEach((f) => f());
    };
    let done = false;
    const resolve = (v: unknown) => {
      if (done) return;
      done = true;
      if (v && (typeof v === 'object' || typeof v === 'function') && typeof (v as PromiseLike<T>).then === 'function') {
        try {
          (v as PromiseLike<T>).then(
            (x) => settle(1, x),
            (e) => settle(2, e),
          );
        } catch (e) {
          settle(2, e);
        }
      } else settle(1, v);
    };
    const reject = (e: unknown) => {
      if (done) return;
      done = true;
      settle(2, e);
    };
    try {
      executor(resolve as never, reject);
    } catch (e) {
      reject(e);
    }
  }

  then<R1 = T, R2 = never>(onF?: Fn<T, R1> | null, onR?: Fn<unknown, R2> | null): SyncPromise<R1 | R2> {
    return new SyncPromise<R1 | R2>((resolve, reject) => {
      const run = () => {
        try {
          if (this.state === 1) onF ? resolve(onF(this.value as T) as never) : resolve(this.value as never);
          else onR ? resolve(onR(this.value) as never) : reject(this.value);
        } catch (e) {
          reject(e);
        }
      };
      if (this.state) run();
      else this.cbs.push(run);
    });
  }
  catch<R = never>(onR?: Fn<unknown, R> | null) {
    return this.then(undefined, onR);
  }
  finally(f?: (() => void) | null) {
    return this.then(
      (v) => {
        f?.();
        return v;
      },
      (e) => {
        f?.();
        throw e;
      },
    );
  }

  static resolve<V>(v?: V | PromiseLike<V>): SyncPromise<V> {
    return v instanceof SyncPromise ? (v as SyncPromise<V>) : new SyncPromise<V>((r) => r(v as V));
  }
  static reject(e: unknown): SyncPromise<never> {
    return new SyncPromise<never>((_, rej) => rej(e));
  }
  static all<V>(items: Iterable<V | PromiseLike<V>>): SyncPromise<V[]> {
    const arr = Array.from(items);
    return new SyncPromise<V[]>((resolve, reject) => {
      const out: V[] = new Array(arr.length);
      let left = arr.length;
      if (!left) return resolve(out);
      arr.forEach((p, i) =>
        SyncPromise.resolve(p).then((v) => {
          out[i] = v as V;
          if (--left === 0) resolve(out);
        }, reject),
      );
    });
  }
  static allSettled<V>(items: Iterable<V | PromiseLike<V>>) {
    return SyncPromise.all(
      Array.from(items).map((p) =>
        SyncPromise.resolve(p).then(
          (value) => ({ status: 'fulfilled' as const, value }),
          (reason) => ({ status: 'rejected' as const, reason }),
        ),
      ),
    );
  }
  static race<V>(items: Iterable<V | PromiseLike<V>>): SyncPromise<V> {
    return new SyncPromise<V>((resolve, reject) => {
      for (const p of items) SyncPromise.resolve(p).then(resolve, reject);
    });
  }
}

/** Reads the settled value of a SyncPromise; throws if it never settled (i.e. something truly asynchronous ran). */
export function unwrap<T>(p: PromiseLike<T>): T {
  const s = p as SyncPromise<T>;
  if (!(p instanceof SyncPromise) || s.state === 0) throw new Error('Asynchronous operation did not complete synchronously');
  if (s.state === 2) throw s.value;
  return s.value as T;
}
