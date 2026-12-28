import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { composeRefs } from '@pinfold/core';
import { Input, bindInput } from './input';
import { Combobox } from './combobox';
import { DatePicker } from './datepicker';
import { Toggle } from './toggle';
import { Select } from './select';

const options = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe('Native submissions', () => {
  it('blocks an untouched sync error and an empty required multiple choice', () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const { container } = render(<form onSubmit={submit}>
      <Input label="Code" defaultValue="bad" validateOn="submit" validate={v => v === 'ok' ? null : 'Invalid'} />
      <Combobox label="Tags" required multiple items={options} />
    </form>);
    act(() => container.querySelector('form')!.requestSubmit());
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByText('Invalid')).toBeTruthy();
    expect(screen.getByText('Choose at least one.')).toBeTruthy();
  });

  it('drops a previous validation error after an external replacement', () => {
    const field = (value: string) => <form><Input label="Code" value={value} onChange={() => {}}
      validate={v => v === 'ok' ? null : 'Invalid'} /></form>;
    const { container, rerender } = render(field('bad'));
    const form = container.querySelector('form')!;
    fireEvent.submit(form);
    expect(form.checkValidity()).toBe(false);
    rerender(field('ok'));
    expect(form.checkValidity()).toBe(true);
  });

  it('validates the next value on controlled clear', () => {
    function App() {
      const [value, set] = React.useState('hello');
      return <Input label="Name" clearable value={value} onChange={set} validateOn="change" validate={v => v ? null : 'Missing'} />;
    }
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect((screen.getByRole('textbox') as HTMLInputElement).validationMessage).toBe('Missing');
  });

  it('preserves native registration constraints and excludes disabled controls from FormData', () => {
    const registration = { name: 'code', required: true, pattern: '[0-9]+', minLength: 2, maxLength: 4, onChange: vi.fn() };
    const { container } = render(<form><Input label="Code" {...bindInput(registration)} />
      <Input label="Hidden" {...bindInput({ name: 'other', disabled: true, onChange: vi.fn() })} /></form>);
    const form = container.querySelector('form')!;
    const code = form.elements.namedItem('code') as HTMLInputElement;
    expect(code.required).toBe(true);
    expect(code.pattern).toBe('[0-9]+');
    expect([code.minLength, code.maxLength]).toEqual([2, 4]);
    expect(new FormData(form).has('other')).toBe(false);
  });

  it('forwards native events including clear to bound fields', () => {
    const seen: string[] = [];
    render(<Input label="Email" clearable {...bindInput({ name: 'email', onChange: e => seen.push(e.target.name + '=' + e.target.value) })} />);
    change(screen.getByRole('textbox'), 'abc');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(seen).toEqual(['email=abc', 'email=']);
  });

  it('discards pending blur errors even if the next edit delays validation', async () => {
    let finish!: (message: string) => void;
    render(<Input label="Name" validate={() => new Promise<string>(resolve => { finish = resolve; })} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    change(input, 'old');
    fireEvent.blur(input);
    const stale = finish;
    change(input, 'new');
    await act(async () => stale('Old error'));
    expect(input.validationMessage).toBe('');
  });

  it('resets uncontrolled selections and leaves disabled controls out of FormData', async () => {
    const fields = (disabled: boolean) => <form>
      <DatePicker label="Due" disabled={disabled} defaultValue="2026-01-02" name="due" />
      <Toggle label="Mode" disabled={disabled} items={options} name="mode" defaultValue={['a']} />
      <Combobox label="City" disabled={disabled} items={options} name="city" defaultValue="a" />
    </form>;
    const { container, rerender } = render(fields(false));
    const form = container.querySelector('form')!;
    const data = () => Object.fromEntries(new FormData(form));
    change(screen.getByRole('textbox'), '2026-01-03');
    fireEvent.blur(screen.getByRole('textbox'));
    fireEvent.click(screen.getByText('Beta'));
    change(screen.getByRole('combobox'), 'Beta');
    fireEvent.click(screen.getByRole('option', { name: 'Beta' }));
    expect(data()).toEqual({due:'2026-01-03', mode:'b', city:'b'});
    await act(async () => form.reset());
    expect(data()).toEqual({due:'2026-01-02', mode:'a', city:'a'});
    rerender(fields(true));
    expect(data()).toEqual({});
  });

  it('tracks controlled selection changes and label replacements', () => {
    const { rerender } = render(<Combobox label="City" items={options} value="a" />);
    rerender(<Combobox label="City" items={options} value="b" />);
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('Beta');
    rerender(<Combobox label="City" items={[{ value: 'b', label: 'Other' }]} value="b" />);
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('Other');
  });

  it('refetches when a dependent lookup changes', async () => {
    const { rerender } = render(<Combobox label="City" defaultOpen loadItems={() => ['One']} />);
    await screen.findByText('One');
    rerender(<Combobox label="City" defaultOpen loadItems={() => ['Two']} />);
    await screen.findByText('Two');
    expect(screen.queryByText('One')).toBeNull();
  });

  it('invalidates identical queries when a stable loader changes datasets', async () => {
    let city = 'One';
    const loadItems = () => [city];
    const view = render(<Combobox label="City" defaultOpen cacheKey="a" loadItems={loadItems} />);
    await screen.findByText('One');
    city = 'Two';
    view.rerender(<Combobox label="City" defaultOpen cacheKey="b" loadItems={loadItems} />);
    await screen.findByText('Two');
    expect(screen.queryByText('One')).toBeNull();
  });

  it('skips list rendering while closed', async () => {
    const renderList = vi.fn(() => <div>Choices</div>);
    const view = render(<Combobox label="Choice" items={options} renderList={renderList} />);
    expect(renderList).not.toHaveBeenCalled();
    view.rerender(<Combobox label="Choice" items={options} renderList={renderList} open />);
    expect(await screen.findByText('Choices')).toBeTruthy();
  });

  it('keeps unnamed large lists out of the native mirror', () => {
    const { container } = render(<Select label="City" items={Array.from({length:1000}, (_,i) => String(i))} defaultValue="2" />);
    expect(container.querySelectorAll('option')).toHaveLength(2);
  });

  it('rejects short ranges and disabled days between valid endpoints', () => {
    const onChange = vi.fn();
    render(<DatePicker label="Stay" mode="range" minDays={5} disabledDates={['2026-10-12']} onChange={onChange} />);
    const el = screen.getByRole('textbox') as HTMLInputElement;
    for (const range of ['2026-10-14 - 2026-10-15', '2026-10-10 - 2026-10-18']) {
      change(el, range);
      fireEvent.blur(el);
      expect(el.validity.valid).toBe(false);
    }
    expect(onChange).not.toHaveBeenCalled();
    change(el, '2026-10-14 - 2026-10-20');
    fireEvent.blur(el);
    expect(el.validity.valid).toBe(true);
  });

  it('blocks invalid typed times with a previous value and supports date parts on the server', () => {
    expect(renderToString(<DatePicker label="Day" defaultValue="2026-12-19" formatOptions={{day:'numeric',month:'short',year:'numeric'}} />)).toContain('2026');
    render(<DatePicker label="Time" time defaultValue="2026-10-13T10:00" maxTime="17:00" />);
    const el = screen.getByRole('textbox') as HTMLInputElement;
    change(el, '2026-10-13 22:30');
    fireEvent.blur(el);
    expect(el.validity.valid).toBe(false);
  });

  it('respects callback cleanup and traditional null refs together', () => {
    const clean = vi.fn();
    const ref = vi.fn(() => clean);
    const other = vi.fn();
    const attach = composeRefs(ref, other);
    attach(document.body);
    attach(null);
    expect(clean).toHaveBeenCalledTimes(1);
    expect(ref).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenLastCalledWith(null);
  });
});
