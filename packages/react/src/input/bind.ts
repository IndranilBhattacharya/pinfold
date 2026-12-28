import type * as React from 'react';
import type { InputConfig, InputElement } from './types';

/** Connect event-based fields such as Formik getFieldProps or React Hook Form register. */
export function bindInput(field: {
  name: string;
  value?: string;
  disabled?: boolean;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  ref?: React.Ref<InputElement>;
  onChange: React.ChangeEventHandler<InputElement>;
  onBlur?: React.FocusEventHandler<InputElement>;
}): Pick<InputConfig, 'name' | 'value' | 'slotProps' | 'disabled' | 'required' | 'minLength' | 'maxLength' | 'pattern'> {
  const { name, value, ref, onChange, onBlur } = field;
  const constraints: Partial<InputConfig> = {};
  for (const key of ['disabled', 'required', 'minLength', 'maxLength', 'pattern'] as const) {
    if (field[key] !== undefined) Object.assign(constraints, { [key]: field[key] });
  }
  return { name, value, ...constraints, slotProps: { input: { ref, onChange, ...(onBlur ? { onBlur } : {}) } } };
}
