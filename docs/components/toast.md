# Toast: spec

Status: **experimental**. Meets [WCAG 2.2.1](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html) and [4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).

## Usage
```tsx
'use client';
import { defineToast } from '@pinfold/react/toast';

export const Toasts = defineToast({ placement: 'bottom-end' });

<Toasts />                                            // once, near the root

Toasts.show({ title: 'Saved', tone: 'success' });     // anywhere, also outside React
Toasts.show({ title: 'Upload failed', tone: 'danger', action: { label: 'Retry', onClick: retry } });

// Update in place
Toasts.show({ id: 'save', title: 'Saving…', duration: 0 });
Toasts.show({ id: 'save', title: 'Saved', tone: 'success' });

// Options
const Toasts = defineToast({ duration: 6000, pauseOnHover: true, pauseOnFocusLoss: true, showProgress: true });
<Toasts />
Toasts.show({ title: 'Report exported', tone: 'success' });           // 6 s, bar empties
Toasts.show({ title: 'Quick note', duration: 2000 });                  // its own time wins
Toasts.show({ id: 'save', title: 'Saving…', duration: 0 });            // stays, no bar
Toasts.show({ id: 'save', title: 'Saved', tone: 'success' });          // same toast, now timed
```
`useToast(config)` gives a region and controller local to one component; `<Toast store={store} />`
takes a store from `createToastStore()`. Precedence: use-site props, the preset, `defaults.toast`,
the library default.

## Config (the region)
| Key | Type | Default |
|---|---|---|
| `placement` | `'top-start' \| 'top' \| 'top-end' \| 'bottom-start' \| 'bottom' \| 'bottom-end'` | `'bottom-end'` |
| `duration` | `number`, ms; `0` = no timer: stays until dismissed. A toast's own `duration` wins | `5000` |
| `max` | `number` on screen at once; the newest always show, older ones wait | `5` |
| `stack` | `boolean`: piled behind the newest; hover or focus fans them out | `true` |
| `visible` | `number` shown at full size when fanned out; more scroll, with no scrollbar | `3` |
| `label` | `string`, the region's name | `'Notifications'` |
| `dismissLabel` | `string` | `'Dismiss'` |
| `swipe` | swipe toward the edge to dismiss (a third of the width or a flick); shorter springs back | `true` |
| `pauseOnHover` | pointer over the region pauses every timer; focus inside always pauses | `true` |
| `pauseOnFocusLoss` | window blur or a hidden tab pauses every timer | `true` |
| `showProgress` | thin bar along each timed toast that empties over its time and stops while paused | `false` |
| `store` | from `createToastStore()` | its own |
| `dimensions` | `width, gap, inset` | `22rem`, theme |
| `radius` | `'none' \| 'sm' \| 'md' \| 'lg' \| 'full'` or a length; a preset rescales every corner inside, a length sets the frame | the theme radius |
| `unstyled`, `className`, `style`, `classNames` / `styles` / `slotProps` / `render` (slots `root list item icon content title description action dismiss progress`) | | |

## A message (`show()`)
| Key | Type | Default |
|---|---|---|
| `id` | `string`; the same id updates in place | generated |
| `title`, `description` | node | none |
| `tone` | a tone | `'neutral'` |
| `icon` | node; `false` removes it | the tone icon |
| `duration` | `number`, ms; 0 stays | the region's; stays for an error or a toast with an action |
| `action` | `ButtonConfig`; closes the toast unless `onClick` returns `false` | none |
| `dismissible` | `boolean` | `true` |
| `onDismiss` | function | none |

Controller: `show()`, `dismiss(id)`, `clear()`.

Piled, the cards behind the newest move onto it, a little smaller, peeking out at the far edge, their
text faded; hover or focus inside fans them out, and the list scrolls past `visible`. A toast that
leaves fades toward the edge while its space closes, so the others glide into place.

## Accessibility
- A leaving toast is `aria-hidden` and has no role for its exit animation.
- Focus inside fans the pile out, so the keyboard reaches every toast's buttons.
- Focus inside the region always pauses, because WCAG 2.2.1 gives keyboard and screen-reader users the time to read and act.
- The region is a named landmark and a polite live region, there from the first render so
  announcements are reliable; an error is `role="alert"`.
- Timers stop while the pointer or focus is inside, and while the tab is hidden. A toast waiting in
  the queue has not started counting. Past `max` the newest show: a toast someone just caused never
  waits behind older ones that stay.
- Errors and toasts with an action stay until dismissed: an action must not vanish first.
- Escape with focus inside a toast dismisses it.
- While a modal dialog is open everything outside it is inert, toasts included: they are shown and
  announced, and their buttons work once it closes.

## Compared with shadcn/ui, HeroUI and MUI
| shadcn/ui (Sonner) | HeroUI | MUI | Pinfold |
|---|---|---|---|
| a separate package | `addToast` | `Snackbar`, one at a time | built in, no dependency |
| `toast.success()` | `color` | `severity` | `tone` |
| `toast.promise()` | `promise` | | `id`: update in place |

## Deliberately excluded
- Vertical swipes: the page scrolls on a vertical drag (`touch-action: pan-y`), so only a sideways
  swipe dismisses.

## Integration notes

A stack stays expanded while it contains keyboard focus or the pointer. Simultaneous dismissals share a layout pass. Keep the notification region mounted while items leave.
