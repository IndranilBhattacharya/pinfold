import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RowSizes } from '@pinfold/core';
import { Table } from './Table';
import { PausedInput } from './parts';
import { useVirtualRows } from './virtual';

function WindowProbe({ height }: { height: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const { window } = useVirtualRows(true, new RowSizes(1_000_000_000, height, new Map()), ref, 0);
  return <div ref={ref} data-testid="window">{window?.start}</div>;
}

describe('Table stability', () => {
  it('discards interrupted drags and accepts the next drop', () => {
    const reorder = vi.fn();
    const { container } = render(<Table label="Cities" rows={[{ name: 'Rome' }, { name: 'Oslo' }]}
      columns={['name']} reorderableRows onRowReorder={reorder} />);
    const handle = container.querySelector('tbody button')!;
    const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true, value: () => container.querySelector('tr[data-index="1"]'),
    });
    const pointer = { pointerId: 1, button: 0, clientY: 40 };
    function drag() {
      fireEvent.pointerDown(handle, pointer);
      fireEvent.pointerMove(handle, pointer);
    }
    try {
      drag();
      fireEvent.pointerCancel(handle, pointer);
      fireEvent.pointerUp(handle, pointer);
      expect(reorder).not.toHaveBeenCalled();
      drag();
      fireEvent.pointerUp(handle, pointer);
      expect(reorder).toHaveBeenCalledTimes(1);
      expect(reorder).toHaveBeenCalledWith(expect.objectContaining({ from: 0, to: 1 }));
    } finally {
      if (original) Object.defineProperty(document, 'elementFromPoint', original);
      else Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });

  it('uses current row dimensions and releases wheel events at the start', () => {
    const view = render(<WindowProbe height={10} />);
    const el = screen.getByTestId('window');
    expect(fireEvent.wheel(el, { deltaY: -10 })).toBe(true);
    view.rerender(<WindowProbe height={40} />);
    fireEvent.wheel(el, { deltaY: 20, deltaMode: 1 });
    expect(el.textContent).toBe('12');
  });

  it('does not refresh a local search through the remote block cache', () => {
    const rendered = vi.fn();
    const grid = (search: string) => <React.Profiler id="grid" onRender={rendered}>
      <Table label="Cities" rows={[{ name: 'Rome' }]} columns={['name']} search={search} />
    </React.Profiler>;
    const view = render(grid(''));
    rendered.mockClear();
    view.rerender(grid('Oslo'));
    expect(screen.queryByText('Rome')).toBeNull();
    expect(rendered).toHaveBeenCalledTimes(1);
  });

  it('formats individual date parts without inheriting style shortcuts', () => {
    render(<Table label="Dates" rows={[{ day: '2026-11-09' }]}
      columns={[{ key: 'day', type: 'date', format: { year: 'numeric' } }]} />);
    expect(screen.getByText('2026')).toBeTruthy();
  });

  it('cancels a pending search when a new controlled value arrives', async () => {
    const commit = vi.fn();
    const field = (value: string) => <PausedInput aria-label="Search" value={value} onCommit={commit} />;
    const view = render(field('old'));
    const input = await screen.findByRole('textbox');
    vi.useFakeTimers();
    try {
      fireEvent.change(input, { target: { value: 'stale' } });
      view.rerender(field('reset'));
      act(() => { vi.advanceTimersByTime(500); });
      expect(commit).not.toHaveBeenCalled();
      expect((input as HTMLInputElement).value).toBe('reset');
    } finally {
      vi.useRealTimers();
    }
  });
});
