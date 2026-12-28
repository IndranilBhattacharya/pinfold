import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createTableWorkerSource } from '@pinfold/core';
import { Table } from './Table';

const rows = Array.from({ length: 6 }, (_, i) => ({
  id: String(i + 1), name: 'Item ' + (i + 1), team: i % 2 ? 'B' : 'A',
}));

describe('Table interactions', () => {
  it('accepts a worker source directly and reports a single row', async () => {
    const worker = Object.assign(new EventTarget(), { postMessage: vi.fn(), terminate: vi.fn() });
    const source = createTableWorkerSource<typeof rows[number]>(worker as unknown as Worker, 1);
    const warn = vi.spyOn(console, 'warn');
    try {
      const { unmount } = render(<Table label="Worker" dimensions={{ height: 360 }} dataSource={source} columns={['name']} />);
      expect(await screen.findByText('1 row')).toBeTruthy();
      const [{ id }] = worker.postMessage.mock.calls[0];
      await act(async () => {
        worker.dispatchEvent(new MessageEvent('message', { data: { id, rows: [rows[0]], rowCount: 1 } }));
      });
      expect(await screen.findByText('Item 1')).toBeTruthy();
      expect(warn).not.toHaveBeenCalled();
      unmount();
    } finally {
      warn.mockRestore();
      source.dispose();
    }
  });

  it.each([
    { options: { pageSize: 3, page: 2 }, expected: ['4', '5', '6'] },
    { options: { groupBy: 'team' as const }, expected: ['1', '3', '5'] },
  ])('selects a range in display order with $options', ({ options, expected }) => {
    const onSelectionChange = vi.fn();
    const { container } = render(<Table label="Choice" rows={rows} columns={['name', 'team']}
      selection="multiple" onSelectionChange={onSelectionChange} {...options} />);
    const boxes = container.querySelectorAll('tbody input[type=checkbox]');
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[2], { shiftKey: true });
    expect(onSelectionChange).toHaveBeenLastCalledWith(expected);
  });

  it('keeps a newer draft when an older save finishes', async () => {
    let finish!: () => void;
    const saved = new Promise<void>((resolve) => { finish = resolve; });
    render(<Table label="Edits" rows={rows} columns={[{ key: 'name', editable: true }]} onCellEdit={() => saved} />);
    fireEvent.doubleClick(screen.getByText('Item 1'));
    const editor = screen.getByRole('textbox');
    fireEvent.change(editor, { target: { value: 'Changed' } });
    fireEvent.keyDown(editor, { key: 'Enter' });
    fireEvent.doubleClick(screen.getByText('Item 2'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    await act(async () => { finish(); await saved; });
    expect(screen.getByDisplayValue('Draft')).toBeTruthy();
  });

  it('retries a failed source only on request', async () => {
    const getRows = vi.fn().mockImplementationOnce(() => { throw new Error('offline'); }).mockResolvedValue(rows);
    const grid = () => <Table label="Remote" dataSource={{ rowCount: 6, getRows }} columns={['name']} />;
    const view = render(grid());
    const retry = await screen.findByText('Load failed. Retry');
    view.rerender(grid());
    expect(getRows).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    expect(await screen.findByText('Item 1')).toBeTruthy();
    expect(getRows).toHaveBeenCalledTimes(2);
  });
});
