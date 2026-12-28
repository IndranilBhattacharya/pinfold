import * as React from 'react';
import { it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { defineInput } from './input';
import { defineSelect } from './select';
import { defineSwitch } from './switch';
import { defineCombobox } from './combobox';

const Name = defineInput({ label: 'Name' });
const City = defineSelect({ label: 'City', items: ['Kolkata', 'Tokyo'] });
const Cities = defineSelect({ label: 'Cities', items: ['Kolkata', 'Tokyo'], multiple: true });
const Alerts = defineSwitch({ label: 'Alerts' });
const Lookup = defineCombobox({ label: 'Lookup' });

export function Check(): React.ReactElement {
  const Field = defineInput({ type: 'email' });
  // @ts-expect-error no label on either the preset or the field
  const missing = <Field />;
  // @ts-expect-error requires a list of selected IDs
  const wrong = <Cities value="Tokyo" />;
  // @ts-expect-error single values must be strings
  const invalid = <City value={2} />;
  return <><Name /><City value="Tokyo" /><Cities value={['Kolkata']} />
    <Alerts checked /><Lookup items={['Tokyo']} />{missing}{wrong}{invalid}</>;
}

it('accepts a supplied label and lets a caller override it', () => {
  expect(renderToString(<Name />)).toContain('Name');
  expect(renderToString(<Name label="Alias" />)).toContain('Alias');
});
