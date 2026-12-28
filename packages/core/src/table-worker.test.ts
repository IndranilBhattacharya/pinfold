import { expect, it, vi } from 'vitest';
import { createTableWorkerHandler, createTableWorkerSource } from './table-worker';

const rows = [{ id: 10, city: 'Tokyo' }, { id: 2, city: 'Kyoto' }, { id: 7, city: 'Paris' }];
const query = { start: 0, end: 1, sort: [], filters: [], search: '' };

it('sorts numerically after filtering, reuses the index and reports the full matching count', () => {
  const read = vi.fn((row: typeof rows[number]) => row.id);
  const handle = createTableWorkerHandler(rows, [
    { key: 'city', type: 'text' },
    { key: 'id', type: 'number', value: read, searchable: false },
  ]);
  const request = { ...query, id: 1, sort: [{ key: 'id', direction: 'ascending' as const }], search: 'to' };
  expect(handle(request)).toEqual({ id: 1, rows: [rows[1]], rowCount: 2 });
  read.mockClear();
  expect(handle({ ...request, id: 2, start: 1, end: 2 })).toEqual({ id: 2, rows: [rows[0]], rowCount: 2 });
  expect(read).not.toHaveBeenCalled();
  expect(handle({ ...query, id: 3, filters: [{ key: 'id', op: 'gt', value: 90 }] })).toEqual({ id: 3, rows: [], rowCount: 0 });
  expect(handle({ ...query, id: 4 })).toEqual({ id: 4, rows: [rows[0]], rowCount: 3 });
  expect(handle({ ...query, id: 5, start: -1 })).toHaveProperty('error');
});

function setup() {
  const worker = Object.assign(new EventTarget(), { postMessage: vi.fn(), terminate: vi.fn() });
  const source = createTableWorkerSource<typeof rows[number]>(worker as unknown as Worker, rows.length);
  const load = (signal = new AbortController().signal) => source.getRows({ ...query, signal });
  const reply = (id: number, index: number) => worker.dispatchEvent(new MessageEvent('message', {
    data: { id, rows: [rows[index]], rowCount: rows.length },
  }));
  return { load, reply, worker, source };
}

it('ignores stale replies and resolves concurrent reads by ID', async () => {
  const { load, reply, source } = setup();
  const controller = new AbortController();
  const stale = load(controller.signal);
  controller.abort();
  await expect(stale).rejects.toHaveProperty('name', 'AbortError');
  const first = load();
  const last = load();
  reply(1, 0);
  reply(3, 2);
  reply(2, 1);
  await expect(first).resolves.toMatchObject({ rows: [rows[1]] });
  await expect(last).resolves.toMatchObject({ rows: [rows[2]] });
  source.dispose();
});

it('cleans up failed posts and rejects pending and future work after disposal', async () => {
  const { load, source, worker } = setup();
  worker.postMessage.mockImplementationOnce(() => { throw new Error('Cannot clone'); });
  await expect(load()).rejects.toThrow('Cannot clone');
  const read = load();
  source.dispose();
  source.dispose();
  await expect(read).rejects.toHaveProperty('name', 'AbortError');
  await expect(load()).rejects.toHaveProperty('name', 'AbortError');
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});

it('isolates worker errors and invalid responses to the matching request', async () => {
  const { worker, load, reply, source } = setup();
  const failed = load();
  const malformed = load();
  const valid = load();
  worker.dispatchEvent(new MessageEvent('message', { data: { id: 1, error: 'Unknown column' } }));
  worker.dispatchEvent(new MessageEvent('message', { data: { id: 2, rows: [], rowCount: -1 } }));
  reply(3, 1);
  await expect(failed).rejects.toThrow('Unknown column');
  await expect(malformed).rejects.toThrow('Invalid table worker response');
  await expect(valid).resolves.toMatchObject({ rows: [rows[1]] });
  source.dispose();
});

it('does not enqueue an already cancelled request', async () => {
  const { worker, load, source } = setup();
  const controller = new AbortController();
  controller.abort();
  await expect(load(controller.signal)).rejects.toHaveProperty('name', 'AbortError');
  expect(worker.postMessage).not.toHaveBeenCalled();
  source.dispose();
});

it('rejects every outstanding request if the worker fails', async () => {
  const { worker, load } = setup();
  const requests = [load(), load()];
  worker.dispatchEvent(new Event('error'));
  for (const pending of requests) await expect(pending).rejects.toThrow('Table worker failed');
});
