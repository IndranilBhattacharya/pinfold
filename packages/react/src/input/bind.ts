import type * as React from 'react';
import type { InputConfig, InputElement } from './types';

/** Connect event-based fields such as Formik getFieldProps or React Hook Form register. */
export function bindInput(field: {
  name: string;
  value?: string;
  ref?: React.Ref<InputElement>;
  onChange: React.ChangeEventHandler<InputElement>;
  onBlur?: React.FocusEventHandler<InputElement>;
}): Pick<InputConfig, 'name' | 'value' | 'slotProps'> {
  const { name, value, ref, onChange, onBlur } = field;
  return { name, value, slotProps: { input: { ref, onChange, ...(onBlur ? { onBlur } : {}) } } };
}
