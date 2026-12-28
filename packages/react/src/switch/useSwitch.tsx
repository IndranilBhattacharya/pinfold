import * as React from 'react';
import { cn, dataAttr, dimensionVars, mergeProps, warnOnce, type PropsBag, radiusProps } from '@pinfold/core';
import { usePinfold } from '../provider';
import { usePinfoldComponent } from '../component';
import { mergeConfig } from '../preset';
import { renderSlot, slotProps } from '../slots';
import { filled, labelContent, renderChoice, renderFieldMessages, useField, validationAttrs } from '../field';
import type { SwitchApi, SwitchComponent, SwitchConfig, SwitchRootProps, SwitchSlot, SwitchState } from './types';

// Both marks are drawn; the input's state picks one in CSS, so it works uncontrolled and before hydration.
const THUMB_ICONS = (
  <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" focusable="false">
    <path className="pinfold-switch__on" d="M4.5 8.5l2.5 2.5 4.5-5" />
    <path className="pinfold-switch__off" d="M5.5 5.5l5 5m0-5l-5 5" />
  </svg>
);

/**
 * An on/off setting, a native checkbox with `role="switch"`, as a hook that hands back a component.
 *
 *   const Alerts = useSwitch({ label: 'Email alerts', defaultChecked: true, onChange: save });
 *   return <Alerts />;
 *
 * Precedence: this config, then `defaults.switch`, then the provider (size, tone), then the library default.
 */
export function useSwitch(input: SwitchConfig): SwitchComponent {
  const ctx = usePinfold();
  const config = ctx.defaults.switch ? mergeConfig<SwitchConfig>(ctx.defaults.switch, input) : input;
  const input_ = () => field.root.current?.querySelector<HTMLInputElement>('input') ?? null;
  const field = useField(config, { value: () => !!input_()?.checked, control: input_ });
  const [own, setOwn] = React.useState(!!config.defaultChecked);
  const checked = config.checked ?? own;
  React.useEffect(() => {
    const form = field.root.current?.closest('form');
    if (!form) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const onReset = () => {
      t = setTimeout(() => setOwn(!!input_()?.checked));
    };
    form.addEventListener('reset', onReset);
    return () => {
      clearTimeout(t);
      form.removeEventListener('reset', onReset);
    };
  }, []);

  if (process.env.NODE_ENV !== 'production') {
    void import('@pinfold/core/meta').then(({ switchMeta, validateConfig }) => {
      for (const problem of validateConfig(switchMeta, input)) warnOnce(true, problem.message);
    });
    warnOnce(!filled(config.label), 'Switch: give it a `label` (`hideLabel` keeps it for screen readers only).');
  }

  const state: SwitchState = { variant: config.variant ?? 'solid', size: config.size ?? ctx.size, tone: config.tone ?? ctx.tone, invalid: field.invalid, checked, disabled: !!config.disabled, status: field.status, validating: field.validating };

  const getRootProps = (props?: PropsBag): PropsBag =>
    mergeProps(
      {
        ...radiusProps(config.radius),
        ref: field.root,
        'data-size': state.size,
        'data-tone': state.tone,
        'data-label-position': config.labelPosition ?? 'end',
        'data-variant': state.variant,
        'data-checked': dataAttr(checked),
        ...validationAttrs(field),
        'data-invalid': dataAttr(field.invalid),
        'data-disabled': dataAttr(config.disabled),
        'data-animate': ctx.disableAnimation || config.animation === 'none' ? undefined : config.animation ?? 'spring',
        'data-unstyled': dataAttr(config.unstyled),
      },
      props,
    );

  const render = (rootProps?: SwitchRootProps): React.ReactElement => {
    const shared: Partial<Record<SwitchSlot, string>> = {
      description: 'pinfold-field__description',
      error: 'pinfold-field__error',
      item: 'pinfold-choice__item',
      input: 'pinfold-choice__input',
      box: 'pinfold-choice__box',
      statusIcon: 'pinfold-field__icon',
      validating: 'pinfold-field__validating',
    };
    let thumb;
    if (config.thumbIcon === undefined) {
      if (state.variant === 'icon') {
        thumb = THUMB_ICONS;
      } else {
        thumb = null;
      }
    } else if (typeof config.thumbIcon === 'function') {
      thumb = config.thumbIcon(state);
    } else {
      thumb = config.thumbIcon;
    }
    const slot = (name: string, content: React.ReactNode, tag: string, base: PropsBag = {}) => {
      const key = name as SwitchSlot;
      return renderSlot(config, key, slotProps(config, key, { className: config.unstyled ? undefined : cn(`pinfold-switch__${name}`, shared[key]), ...base }), state, content, (p, c) => React.createElement(tag, p, c));
    };
    const vars = dimensionVars('switch', config.dimensions);
    const root = slotProps(
      config,
      'root',
      getRootProps(mergeProps({ className: config.unstyled ? config.className : cn('pinfold pinfold-switch pinfold-field', config.className), style: vars || config.style ? { ...vars, ...config.style } : undefined }, rootProps)),
    );
    const content = (
      <>
        {renderChoice({
          slot,
          id: field.controlId,
          row: { label: config.label, disabled: config.disabled },
          labelText: labelContent(config, config.unstyled),
          hideLabel: config.hideLabel,
          indicator: slot('thumb', thumb, 'span'),
          describedBy: field.describedBy,
          input: {
            type: 'checkbox',
            role: 'switch',
            name: config.name,
            value: config.formValue,
            required: config.required || undefined,
            'aria-invalid': field.invalid || undefined,
            onFocus: config.onFocus,
            onKeyDown: config.onKeyDown,
            onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
              field.onBlur(event.currentTarget);
              config.onBlur?.(event);
            },
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
              setOwn(event.target.checked);
              field.revalidate(event.target);
              config.onChange?.(event.target.checked, event);
            },
            onInvalid: field.onInvalid,
            ...(config.checked !== undefined ? { checked: config.checked } : { defaultChecked: config.defaultChecked }),
          },
        })}
        {renderFieldMessages(field, config.description, slot)}
      </>
    );
    return renderSlot(config, 'root', root, state, content, (p, c) => <div {...p}>{c}</div>) as React.ReactElement;
  };

  const api: SwitchApi = { focus: () => input_()?.focus(), ...field.api, getRootProps, render };
  return usePinfoldComponent<SwitchApi, SwitchRootProps>('Switch', api, (props) => render(props));
}
