import { filterRowIndices, sortRowIndices, type GridColumnRule, type GridFilter } from './grid.logic';
import type { TableSort } from './table.logic';

interface Query {
  start: number;
  end: number;
  sort: readonly TableSort[];
  filters: readonly GridFilter[];
  search: string;
}

export interface TableWorkerRequest extends Query {
  id: number;
}

interface Block<T> {
  rows: readonly T[];
  rowCount: number;
}

export type TableWorkerReply<T> = { id: number } & (Block<T> | { error: string });

/** Run inside a dedicated worker. Build one index per query and reuse it across block reads.
 * Keep rows immutable for the lifetime of the handler. Supply cloneable rows and JSON filter values.
 */
export function createTableWorkerHandler<T>(
  rows: readonly T[],
  columns: readonly GridColumnRule<T>[],
  logic: 'and' | 'or' = 'and',
): (request: TableWorkerRequest) => TableWorkerReply<T> {
  let previous: string | undefined;
  let order: readonly number[] = [];
  return ({ id, start, end, sort, filters, search }) => {
    try {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
        throw new RangeError('Invalid table block');
      }
      if (!sort.length && !filters.length && !search) {
        return { id, rows: rows.slice(start, end), rowCount: rows.length };
      }
      const key = JSON.stringify([sort, filters, search]);
      if (key !== previous) {
        const filtered = filterRowIndices(rows, { columns, filters, search, logic });
        order = sort.length ? sortRowIndices(rows, filtered, sort, columns) : filtered;
        previous = key;
      }
      return { id, rows: order.slice(start, end).map(i => rows[i]), rowCount: order.length };
    } catch (error) {
      return { id, error: error instanceof Error ? error.message : String(error) };
    }
  };
}

export interface TableWorkerSource<T> {
  rowCount: number;
  cacheKey: string;
  getRows(request: Query & { signal: AbortSignal }): Promise<Block<T>>;
  /** Cancel outstanding requests and terminate the dedicated worker. Safe to call twice. */
  dispose(): void;
}

interface Pending<T> {
  resolve: (block: Block<T>) => void;
  reject: (error: unknown) => void;
  detach: () => void;
}

let generation = 0;

/** Adapt a dedicated browser Worker to Table's dataSource. Call dispose on unmount or dataset replacement. */
export function createTableWorkerSource<T>(worker: Worker, rowCount: number): TableWorkerSource<T> {
  const pending = new Map<number, Pending<T>>();
  let sequence = 0;
  let stopped: Error | undefined;

  function take(id: number) {
    const job = pending.get(id);
    pending.delete(id);
    job?.detach();
    return job;
  }

  function receive({ data }: MessageEvent<TableWorkerReply<T>>) {
    const job = take(data?.id);
    if (!job) return;
    if ('error' in data) job.reject(new Error(data.error));
    else if (!Array.isArray(data.rows) || !Number.isSafeInteger(data.rowCount) || data.rowCount < 0) {
      job.reject(new TypeError('Invalid table worker response'));
    } else job.resolve({ rows: data.rows, rowCount: data.rowCount });
  }

  function stop(error: Error) {
    if (stopped) return;
    stopped = error;
    worker.removeEventListener('message', receive);
    worker.removeEventListener('error', fail);
    worker.removeEventListener('messageerror', fail);
    for (const id of pending.keys()) take(id)?.reject(error);
    worker.terminate();
  }

  function fail() {
    stop(new Error('Table worker failed'));
  }

  function getRows({ signal, start, end, sort, filters, search }: Query & { signal: AbortSignal }) {
    if (stopped) return Promise.reject<Block<T>>(stopped);
    if (signal.aborted) return Promise.reject<Block<T>>(new DOMException('Cancelled', 'AbortError'));
    const id = ++sequence;
    return new Promise<Block<T>>((resolve, reject) => {
      const abort = () => take(id)?.reject(new DOMException('Cancelled', 'AbortError'));
      pending.set(id, { resolve, reject, detach: () => signal.removeEventListener('abort', abort) });
      signal.addEventListener('abort', abort);
      try {
        worker.postMessage({ id, start, end, sort, filters, search });
      } catch (error) {
        take(id)?.reject(error);
      }
    });
  }

  worker.addEventListener('message', receive);
  worker.addEventListener('error', fail);
  worker.addEventListener('messageerror', fail);
  const source = {
    rowCount, cacheKey: 'worker-' + ++generation, getRows,
    dispose: () => stop(new DOMException('Disposed', 'AbortError')),
  };
  // Only Table options are enumerable when validating or spreading the source.
  return Object.defineProperty(source, 'dispose', { enumerable: false });
}
