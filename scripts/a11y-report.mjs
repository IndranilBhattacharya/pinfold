#!/usr/bin/env node
/**
 * Accessibility evidence for every built component, from the *built*
 * packages in a real browser (Chromium via Playwright). Run `npm run build` first.
 *
 *   node scripts/a11y-report.mjs            writes a11y-report/ (report.md, report.json, PNGs)
 *
 * - axe-core (WCAG 2.0/2.1/2.2 A and AA, best practices) in light and dark mode, across variants,
 *   disabled rows, RTL, unstyled and a style pack
 * - the keyboard map from the meta, pressed for real
 * - Tab skips the content of closed panels
 * - reduced motion: transitions collapse; forced colours: the focus outline stays visible
 * - snapshots of each mode
 *
 * Exits 1 on any axe violation or failed check. CI uploads the folder per run.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, 'a11y-report');
const require = createRequire(import.meta.url);
const { accordionMeta, buttonMeta, spinnerMeta, separatorMeta, kbdMeta, skeletonMeta, badgeMeta, alertMeta, avatarMeta, cardMeta, progressMeta, tooltipMeta, popoverMeta, dialogMeta, menuMeta, toastMeta, inputMeta, checkboxMeta, radioMeta, switchMeta, toggleMeta, toolbarMeta, sliderMeta, numberMeta, otpMeta, tabsMeta, breadcrumbMeta, paginationMeta, stepperMeta, selectMeta, comboboxMeta, tagsMeta, commandMeta, calendarMeta, datepickerMeta, tableMeta, ratingMeta, timelineMeta, emptyMeta, carouselMeta, resizableMeta, sidebarMeta, navmenuMeta, colorpickerMeta } = await import(pathToFileURL(join(root, 'packages/core/dist/meta.js')).href);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir);

// One page, many accordions: every configuration axe should see.
const app = await build({
  stdin: {
    resolveDir: root,
    contents: `
      import * as React from 'react';
      import { createRoot } from 'react-dom/client';
      import { PinfoldProvider } from '@pinfold/react';
      import { useAccordion } from '@pinfold/react/accordion';
      import { createToastStore } from '@pinfold/core';
      import { Button } from '@pinfold/react/button';
      import { Spinner } from '@pinfold/react/spinner';
      import { Separator } from '@pinfold/react/separator';
      import { Kbd } from '@pinfold/react/kbd';
      import { Skeleton } from '@pinfold/react/skeleton';
      import { Badge } from '@pinfold/react/badge';
      import { Alert } from '@pinfold/react/alert';
      import { Avatar } from '@pinfold/react/avatar';
      import { Card } from '@pinfold/react/card';
      import { Progress } from '@pinfold/react/progress';
      import { Tooltip } from '@pinfold/react/tooltip';
      import { Popover } from '@pinfold/react/popover';
      import { Dialog } from '@pinfold/react/dialog';
      import { Menu } from '@pinfold/react/menu';
      import { Toast } from '@pinfold/react/toast';
      import { Input } from '@pinfold/react/input';
      import { Checkbox } from '@pinfold/react/checkbox';
      import { Radio } from '@pinfold/react/radio';
      import { Switch } from '@pinfold/react/switch';
      import { Toggle } from '@pinfold/react/toggle';
      import { Toolbar } from '@pinfold/react/toolbar';
      import { Slider } from '@pinfold/react/slider';
      import { NumberField } from '@pinfold/react/number';
      import { Otp } from '@pinfold/react/otp';
      import { Tabs } from '@pinfold/react/tabs';
      import { Breadcrumb } from '@pinfold/react/breadcrumb';
      import { Pagination } from '@pinfold/react/pagination';
      import { Stepper } from '@pinfold/react/stepper';
      import { Select } from '@pinfold/react/select';
      import { Combobox } from '@pinfold/react/combobox';
      import { Tags } from '@pinfold/react/tags';
      import { Command } from '@pinfold/react/command';
      import { Calendar } from '@pinfold/react/calendar';
      import { DatePicker } from '@pinfold/react/datepicker';
      import { Table } from '@pinfold/react/table';
      import { Rating } from '@pinfold/react/rating';
      import { Timeline } from '@pinfold/react/timeline';
      import { Empty } from '@pinfold/react/empty';
      import { Carousel } from '@pinfold/react/carousel';
      import { Resizable } from '@pinfold/react/resizable';
      import { Sidebar } from '@pinfold/react/sidebar';
      import { NavMenu } from '@pinfold/react/navmenu';
      import { ColorPicker } from '@pinfold/react/colorpicker';
      import { ScrollArea } from '@pinfold/react/scrollarea';
      import { AppShell } from '@pinfold/react/appshell';
      import { Navbar } from '@pinfold/react/navbar';
      import { Cursor } from '@pinfold/react/cursor';
      import { TreeView } from '@pinfold/react/treeview';
      import { FileUpload } from '@pinfold/react/fileupload';
      import { Tour } from '@pinfold/react/tour';
      // Overlays sit in the page flow here, not the top layer, so axe can measure their contrast.
      delete HTMLElement.prototype.showPopover;
      const toastStores = {};
      function toastStore(pack) {
        if (toastStores[pack]) return toastStores[pack];
        const store = createToastStore();
        for (const tone of ['neutral', 'success', 'warning', 'danger', 'info', 'primary']) store.show({ id: tone, title: 'Toast ' + tone, description: 'A description.', tone, duration: 0, action: { label: 'Undo ' + tone } });
        store.configure({ max: 6 });
        return (toastStores[pack] = store);
      }
      // Buttons: every variant x tone (contrast), plus disabled, loading, icon-only, link, sizes.
      function Buttons({ pack = 'default' }) {
        const first = pack === 'default';
        const e = React.createElement;
        const tones = ['primary', 'neutral', 'success', 'warning', 'danger', 'info'];
        const icon = e('svg', { viewBox: '0 0 16 16', width: 16, height: 16 }, e('path', { d: 'M3 8h10M8 3v10', stroke: 'currentColor' }));
        return e('section', { 'aria-label': 'buttons, ' + pack + ' pack' }, e('h2', null, 'Buttons (' + pack + ')'),
          ...['solid', 'soft', 'outline', 'ghost', 'link'].map((variant) =>
            e('p', { key: variant }, ...tones.map((tone) => e(Button, { key: tone, variant, tone, label: variant + ' ' + tone })))),
          e('p', null,
            e(Button, { label: 'Disabled', disabled: true, slotProps: { root: { id: first ? 'button-disabled' : undefined } } }),
            e(Button, { label: 'Focus probe', slotProps: { root: { id: first ? 'button-solid' : undefined } } }),
            e(Button, { label: 'Save', loading: true, loadingText: 'Saving' }),
            e(Button, { label: 'Add', icon, iconOnly: true }),
            e(Button, { label: 'Add more', icon, iconOnly: true, variant: 'ghost' }),
            e(Button, { label: 'Docs', href: '#top', target: '_blank' }),
            e(Button, { label: 'Small', size: 'sm' }),
            e(Button, { label: 'Large', size: 'lg', endIcon: icon }),
            ...['soft', 'outline'].map((variant) => e(Button, { key: variant, label: 'Saving ' + variant, variant, loading: true }))),
          e('p', null, ...['ring', 'arc', 'dots', 'bars', 'pulse', 'orbit'].map((variant) => e(Spinner, { key: variant, variant, label: 'Loading ' + variant })), e(Spinner, { tone: 'success', label: 'Uploading' }), e(Spinner, { label: '', tone: 'current' }), ' Loading text'),
          e(Separator, { label: 'or', spacing: 'md' }),
          e(Separator, { decorative: false, variant: 'dashed' }),
          e('p', null, 'Search ', ...['outline', 'solid', 'ghost'].map((variant) => e(Kbd, { key: variant, variant, keys: ['mod', 'shift', 'k'] })), ' ', e(Kbd, { keys: ['mod', 'k'], display: 'symbols' })),
          e(Skeleton, { lines: 3, label: 'Loading ' + pack }), e(Skeleton, { direction: 'row', animation: 'stagger', items: [{ variant: 'circle' }, { lines: 2 }] }),
          e('div', { style: { display: 'flex', gap: 12 } }, e(Skeleton, { variant: 'circle' }), e(Skeleton, { variant: 'rect', animation: 'wave' })),
          ...['solid', 'soft', 'outline'].map((variant) => e('p', { key: 'badge-' + variant }, ...tones.map((tone) => e(Badge, { key: tone, variant, tone, label: variant + ' ' + tone })))),
          e('p', null, e(Badge, { count: 120, srLabel: 'unread messages' }), e(Badge, { label: 'Inbox', count: 3 }), e(Badge, { count: 0 }), e(Badge, { dot: true, tone: 'success', label: 'Online' }), e(Badge, { dot: true, tone: 'danger', srLabel: 'Offline' }), e(Badge, { size: 'sm', label: 'Small' }), e(Badge, { size: 'lg', label: 'Large', icon })),
          e('p', null, e(Badge, { count: 3, tone: 'danger', variant: 'solid', srLabel: 'unread', anchor: e(Button, { label: 'Inbox', icon, iconOnly: true, variant: 'ghost' }) }), e(Badge, { dot: true, tone: 'success', anchorShape: 'circle', placement: 'bottom-end', srLabel: 'Online', anchor: e(Avatar, { name: 'Ada Lovelace', tooltip: true }) })),
          ...['soft', 'outline', 'accent'].flatMap((variant) => tones.map((tone) => e(Alert, { key: variant + tone, variant, tone, title: variant + ' ' + tone + ' (' + pack + ')', description: 'Details for this message.', actions: [{ label: 'Retry' }, { label: 'Details' }], dismissible: true }))),
          e(Alert, { tone: 'danger', live: 'assertive', title: 'Live alert ' + pack }),
          e('p', null, e(Avatar, { name: 'Ada Lovelace', status: 'online', tooltip: true }), e(Avatar, { name: 'Grace Hopper', size: 'lg', shape: 'square', status: 'offline' }), e(Avatar, { name: 'Alan Turing', tone: 'danger', size: 'sm' }), e(Avatar, { items: ['Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Katherine Johnson', 'Edsger Dijkstra', 'Barbara Liskov'].map((name) => ({ name })), max: 3, label: 'Members ' + pack })),
          ...['outline', 'elevated', 'filled', 'ghost'].map((variant) => e(Card, { key: variant, variant, title: 'Card ' + variant + ' ' + pack, description: 'A short description.', content: 'Body text.', actions: [{ label: 'Open' }, { label: 'Share' }] })),
          e(Card, { title: 'Linked card ' + pack, description: 'Whole card is a link.', href: '#top', orientation: 'horizontal', image: { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', alt: '' } }),
          ...tones.map((tone) => e(Progress, { key: tone, tone, label: 'Upload ' + tone + ' ' + pack, value: 40, showValue: true })),
          e(Progress, { label: 'Loading ' + pack }), e(Progress, { shape: 'circle', label: 'Ring ' + pack, value: 70, showValue: true }), e(Progress, { kind: 'meter', label: 'Storage ' + pack, value: 16, max: 64 }),
          ...['inverse', 'surface'].map((variant) => e(Tooltip, { key: variant, variant, defaultOpen: true, content: 'Tooltip ' + variant, trigger: { label: 'Hint ' + variant + ' ' + pack, variant: 'outline' } })),
          e(Popover, { defaultOpen: true, arrow: true, title: 'Popover ' + pack, description: 'A description.', content: 'Body text.', actions: [{ label: 'Save' }, { label: 'Close' }], trigger: { label: 'Open popover ' + pack } }),
          e(Menu, { defaultOpen: true, label: 'Menu ' + pack, trigger: { label: 'Open menu ' + pack }, items: [{ label: 'Edit', shortcut: 'E' }, { label: 'Off', disabled: true }, { type: 'submenu', label: 'Move to', items: [{ label: 'Inbox' }] }, { type: 'separator' }, { type: 'checkbox', label: 'Wrap', checked: true }, { type: 'group', label: 'Sort', items: [{ type: 'radio', label: 'Name', checked: true }] }, ...['danger', 'success', 'warning', 'info'].map((tone) => ({ label: 'Row ' + tone, tone }))] }),
          e(Dialog, { defaultOpen: true, modal: false, title: 'Dialog ' + pack, description: 'A description.', content: 'Body text.', actions: [{ label: 'Cancel' }, { label: 'Delete', tone: 'danger' }] }),
          e(Toast, { label: 'Notifications ' + pack, store: toastStore(pack) }),
          ...['outline', 'filled'].map((variant) => e(Input, { key: variant, variant, label: 'Input ' + variant + ' ' + pack, description: 'Help text.', placeholder: 'Placeholder', clearable: true, defaultValue: variant === 'filled' ? 'Value' : undefined })),
          e(Input, { label: 'Invalid ' + pack, error: 'This is wrong.', required: true }), e(Input, { label: 'Read only ' + pack, readOnly: true, defaultValue: 'Fixed' }), e(Input, { label: 'Notes ' + pack, multiline: true, autosize: true }), e(Input, { label: 'Search ' + pack, hideLabel: true, type: 'search' }),
          ...tones.flatMap((tone) => [e(Checkbox, { key: 'c' + tone, tone, label: 'Check ' + tone + ' ' + pack, defaultChecked: true }), e(Switch, { key: 's' + tone, tone, label: 'Switch ' + tone + ' ' + pack, defaultChecked: true })]),
          e(Checkbox, { label: 'Some ' + pack, indeterminate: true }), e(Checkbox, { label: 'Topics ' + pack, variant: 'card', orientation: 'horizontal', description: 'Pick any.', error: 'Pick one.', items: [{ value: 'a', label: 'News', description: 'Weekly' }, { value: 'b', label: 'Tips', disabled: true }] }),
          e(Radio, { label: 'Plan ' + pack, defaultValue: 'a', name: 'plan-' + pack, description: 'Pick one.', items: [{ value: 'a', label: 'Free', description: 'Trying it out' }, { value: 'b', label: 'Pro' }, { value: 'c', label: 'Off', disabled: true }] }), e(Radio, { label: 'Cards ' + pack, variant: 'card', orientation: 'horizontal', error: 'Pick one.', required: true, items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }),
          e(Switch, { label: 'Off switch ' + pack, labelPosition: 'start', description: 'Daily.' }),
          ...['segmented', 'outline', 'ghost'].map((variant) => e(Toggle, { key: 't' + variant, variant, label: 'View ' + variant + ' ' + pack, hideLabel: false, defaultValue: ['b'], items: [{ value: 'a', label: 'List' }, { value: 'b', label: 'Board' }, { value: 'c', label: 'Off', disabled: true }] })),
          e(Toggle, { label: 'Style ' + pack, selection: 'multiple', variant: 'ghost', defaultValue: ['a'], items: [{ value: 'a', label: 'Bold' }, { value: 'b', label: 'Italic' }] }), e(Toggle, { label: 'Pin ' + pack, variant: 'outline', defaultPressed: true }),
          ...['ghost', 'outline', 'soft'].map((variant) => e(Toolbar, { key: 'b' + variant, variant, label: 'Pages ' + variant + ' ' + pack, items: [{ label: 'Previous' }, { label: 'Today', disabled: true }, { label: 'Next' }] })),
          e(Toolbar, { label: 'Format ' + pack, selection: 'multiple', defaultValue: ['b'], items: [{ label: 'Bold', value: 'b' }, { label: 'Italic', value: 'i' }] }),
          e(Slider, { label: 'Volume ' + pack, defaultValue: [40], marks: [{ value: 0, label: '0' }, { value: 100, label: '100' }] }), e(Slider, { label: 'Price ' + pack, defaultValue: [20, 80], showValue: 'tooltip', description: 'Drag either end.' }),
          e(NumberField, { label: 'Quantity ' + pack, defaultValue: 1, min: 1, max: 9, description: 'Up to 9.' }), e(NumberField, { label: 'Price ' + pack, steppers: 'end', variant: 'filled', startContent: '$', error: 'Too low.' }),
          ...['outline', 'filled', 'underline'].map((variant) => e(Otp, { key: 'o' + variant, variant, label: 'Code ' + variant + ' ' + pack, defaultValue: '12', groups: [3, 3] })),
          ...['segmented', 'underline', 'pills', 'soft', 'enclosed'].map((variant) => e(Tabs, { key: 'tb' + variant, variant, label: 'Settings ' + variant + ' ' + pack, defaultValue: 'b', items: [{ id: 'a', label: 'Profile', content: 'Profile panel' }, { id: 'b', label: 'Billing', content: 'Billing panel' }, { id: 'c', label: 'Team', disabled: true }] })),
          e(Tabs, { key: 'tbedit', label: 'Open files ' + pack, placement: 'start', onClose: () => {}, onAdd: () => {}, items: ['index.tsx', 'App.tsx'].map((id) => ({ id, content: 'Source of ' + id })) }),
          ...['plain', 'soft', 'outline', 'pills'].map((variant) => e(Breadcrumb, { key: 'bc' + variant, variant, label: 'Breadcrumb ' + variant + ' ' + pack, maxItems: 4, items: [{ label: 'Home', href: '#h' }, { label: 'Projects', href: '#p', menu: [{ label: 'Atlas', href: '#a' }] }, { label: 'Team', menu: [{ label: 'Design', href: '#d' }] }, { label: 'Pinfold', href: '#f' }, 'Settings'] })),
          e(Breadcrumb, { key: 'bcpath', label: 'Path ' + pack, path: '/projects/user-settings' }),
          ...['soft', 'ghost', 'outline', 'panel'].map((variant) => e(Pagination, { key: 'pg' + variant, variant, label: 'Pages ' + variant + ' ' + pack, total: 230, defaultPage: 6, showEdges: true, showInfo: true, pageSizes: [10, 25], showJump: variant === 'soft' })),
          e(Pagination, { key: 'pgcursor', label: 'More ' + pack, hasNext: true, defaultPage: 3, loading: true }),
          e(Pagination, { key: 'pgcompact', label: 'Compact ' + pack, count: 20, defaultPage: 4, compact: true }),
          ...['circle', 'dot', 'bar'].map((variant) => e(Stepper, { key: 'st' + variant, variant, label: 'Checkout ' + variant + ' ' + pack, defaultValue: 1, onChange: () => {}, items: [{ label: 'Cart' }, { label: 'Shipping', description: 'Address', error: variant === 'circle' }, { label: 'Payment', optional: true }] })),
          e(Stepper, { key: 'stwizard', label: 'Wizard ' + pack, labelPlacement: 'end', defaultValue: 1, items: [{ label: 'Cart', content: 'Two items' }, { label: 'Shipping', content: 'Address form' }, { label: 'Pay', content: 'Card' }] }),
          e(Stepper, { key: 'stvertical', label: 'Vertical ' + pack, orientation: 'vertical', defaultValue: 0, items: [{ label: 'Account', content: 'Email' }, 'Profile'] }),
          ...['outline', 'filled', 'underline'].map((variant) => e(Select, { key: 'se' + variant, variant, label: 'Plan ' + variant + ' ' + pack, description: 'Billed monthly.', defaultValue: 'pro', items: [{ value: 'free', label: 'Free', group: 'Personal' }, { value: 'pro', label: 'Pro', description: '$12 a month', group: 'Personal' }, { value: 'team', label: 'Team', group: 'Business', disabled: true }] })),
          e(Select, { key: 'semulti', label: 'Labels ' + pack, multiple: true, clearable: true, defaultValue: ['bug', 'docs'], items: ['bug', 'docs', 'feature'], error: 'Pick at most two.' }),
          e(Select, { key: 'seopen', label: 'Open select ' + pack, defaultOpen: true, defaultValue: 'b', items: [{ value: 'a', label: 'Alpha', group: 'First' }, { value: 'b', label: 'Beta', description: 'Second letter', group: 'First' }, { value: 'c', label: 'Gamma', disabled: true, group: 'Later' }] }),
          e(Combobox, { key: 'cbopen', label: 'City ' + pack, defaultOpen: true, defaultInputValue: 'os', items: ['Oslo', 'Osaka', 'Boston'], clearable: true }),
          e(Combobox, { key: 'cbtags', label: 'Tags ' + pack, multiple: true, allowCustom: true, defaultValue: ['react'], items: ['react', 'vue'], placeholder: 'Add a tag' }),
          ...['soft', 'solid', 'outline'].map((variant) => e(Tags, { key: 'tg' + variant, variant, label: 'Filters ' + variant + ' ' + pack, onRemove: () => {}, maxVisible: 3, items: ['React', { value: 'Live', tone: 'success' }, { value: 'Beta', tone: 'warning', removable: false }, 'Vue'] })),
          e(Tags, { key: 'tgpick', label: 'Topics ' + pack, selection: 'multiple', defaultValue: ['Code'], onRemove: () => {}, items: ['Design', 'Code', { value: 'Ops', disabled: true }] }),
          ...['soft', 'outline'].map((variant) => e(Tags, { key: 'tgpickp' + variant, variant, label: 'Picks ' + variant + ' ' + pack, selection: 'single', tone: 'primary', defaultValue: ['B'], items: ['A', 'B'] })),
          e(Tags, { key: 'tglinks', label: 'Links ' + pack, items: [{ value: 'docs', href: '#docs' }, { value: 'api', href: '#api' }] }),
          e(Command, { key: 'cmd', label: 'Commands ' + pack, defaultInputValue: 'e', items: [{ label: 'New file', shortcut: '⌘N', group: 'File', description: 'An empty file' }, { label: 'Open recent', group: 'File' }, { label: 'Preferences', keywords: ['settings'], group: 'App' }, { label: 'Sign out', group: 'App', disabled: true }] }),
          e(Calendar, { key: 'calone', label: 'Due date ' + pack, locale: 'en-GB', defaultValue: '2026-11-12', min: '2026-11-03', isDateDisabled: (d) => d.endsWith('-15'), showToday: true }),
          e(Calendar, { key: 'calrange', label: 'Stay ' + pack, mode: 'range', months: 2, locale: 'en-US', defaultValue: { start: '2026-11-20', end: '2026-12-02' } }),
          ...['outline', 'filled', 'underline'].map((variant) => e(DatePicker, { key: 'dp' + variant, variant, label: 'Due date ' + variant + ' ' + pack, locale: 'en-GB', defaultValue: '2026-11-12', clearable: true, description: 'Type it or pick it.' })),
          e(DatePicker, { key: 'dpopen', label: 'Stay ' + pack, mode: 'range', locale: 'en-US', defaultOpen: true, defaultValue: { start: '2026-11-20', end: '2026-11-24' }, error: 'Pick at most a week.' }),
          ...['card', 'plain', 'outline'].map((variant) => e(Table, { key: 'tb' + variant, variant, label: 'Invoices ' + variant + ' ' + pack, striped: variant === 'card', selection: 'multiple', defaultSelected: ['b'], defaultSort: { key: 'amount', direction: 'descending' }, pageSize: 2, rows: [{ id: 'a', customer: 'Acme', amount: 120 }, { id: 'b', customer: 'Globex', amount: 4800 }, { id: 'c', customer: 'Initech', amount: 75 }], columns: ['customer', { key: 'amount', align: 'end', sortable: true }] })),
          // A data grid: toolbar, filter row, selection, details, resizable and pinned columns, totals.
          e(Table, {
            key: 'tbgrid',
            label: 'Orders grid ' + pack,
            toolbar: { search: true, columns: true, export: true },
            sortable: true,
            filterable: true,
            resizableColumns: true,
            selection: 'multiple',
            renderDetail: (r) => e('p', null, 'Ships to ' + r.city),
            defaultExpanded: ['b'],
            pageSize: 2,
            pageSizes: [2, 5],
            rows: [{ id: 'a', customer: { name: 'Acme' }, city: 'Oslo', amount: 120, paid: true }, { id: 'b', customer: { name: 'Globex' }, city: 'Rome', amount: 4800, paid: false }, { id: 'c', customer: { name: 'Initech' }, city: 'Oslo', amount: 75, paid: true }],
            columns: [{ key: 'customer.name', header: 'Customer', pinned: 'start', width: 160 }, { key: 'city', type: 'enum' }, { key: 'amount', type: 'number', aggregate: 'sum' }, 'paid'],
          }),
          e(Table, { key: 'tbgroup', label: 'Grouped ' + pack, groupBy: 'city', rows: [{ id: 'a', city: 'Oslo', amount: 1 }, { id: 'b', city: 'Rome', amount: 2 }], columns: ['city', { key: 'amount', aggregate: 'sum' }] }),
          e(Table, { key: 'tbload', label: 'Loading ' + pack, rows: [], columns: ['a', 'b'], loading: true }),
          e(Table, { key: 'tbempty', label: 'Empty ' + pack, rows: [], columns: ['a'], onRowAction: () => {} }),
          e(Rating, { key: 'rt', label: 'Your rating ' + pack, defaultValue: 3.5, allowHalf: true, showValue: true }),
          e(Rating, { key: 'rtro', label: 'Average ' + pack, value: 4.3, readOnly: true, showValue: true }),
          ...['dot', 'icon', 'card'].map((variant) => e(Timeline, { key: 'tl' + variant, variant, label: 'History ' + variant + ' ' + pack, pending: true, locale: 'en-GB', items: [{ title: 'Ordered', time: '2026-11-02', description: 'Two items' }, { title: 'Shipped', time: '2026-11-04T09:30', tone: 'success' }, 'Out for delivery'] })),
          e(Timeline, { key: 'tlh', label: 'Roadmap ' + pack, orientation: 'horizontal', items: ['Plan', 'Build', 'Ship'] }),
          ...['plain', 'dashed', 'card'].map((variant) => e(Empty, { key: 'em' + variant, variant, title: 'No invoices ' + variant + ' ' + pack, headingLevel: 2, description: 'Create one to get paid.', actions: [{ label: 'New invoice' }, { label: 'Import' }] })),
          e(Carousel, { key: 'crs', label: 'Offers ' + pack, slidesPerView: 2, autoplay: 4000, slides: ['One', 'Two', { label: 'Three', content: 'Three' }, 'Four'].map((s) => typeof s === 'string' ? e('div', { style: { padding: 24 } }, s) : s) }),
          e(Resizable, { key: 'rsz', label: 'Editor ' + pack, handle: 'grip', panels: [{ id: 'a', label: 'Files', defaultSize: 30, content: 'Files' }, { id: 'b', label: 'Code', content: 'Code' }] }),
          e(Resizable, { key: 'rszv', label: 'Stack ' + pack, orientation: 'vertical', panels: [{ id: 'a', content: 'Top' }, { id: 'b', content: 'Bottom' }] }),
          e(Sidebar, { key: 'sb', label: 'Main ' + pack, value: '/p/a', collapsible: true, header: 'Acme', items: [{ label: 'Inbox', href: '#', badge: 4 }, { label: 'Projects', items: [{ label: 'Alpha', href: '/p/a' }, 'Beta'] }, { label: 'Settings', href: '#s', group: 'Account' }] }), e(Sidebar, { key: 'sbr', label: 'Rail ' + pack, variant: 'solid', defaultCollapsed: true, collapsible: true, value: 'Home', items: ['Home', { label: 'Inbox', badge: 2 }] }),
          e(ColorPicker, { key: 'cp', label: 'Brand ' + pack, alpha: true, defaultValue: '#3366cc', swatches: ['#4f46e5', '#16a34a', '#dc2626'], name: 'brand' }),
          e('div', { key: 'nmw', style: { minHeight: 280 } }, e(NavMenu, { label: 'Site ' + pack, value: '/a', open: 'Products', items: [{ label: 'Products', content: 'Featured', items: [{ label: 'Analytics', href: '/a', description: 'Know your traffic' }, 'Changelog'] }, { label: 'Pricing', href: '#p' }] })), e(NavMenu, { key: 'nmu', label: 'Docs ' + pack, variant: 'pills', value: '/d', items: [{ label: 'Docs', href: '/d' }, 'Blog'] }),
          e(ScrollArea, { key: 'sa', label: 'Changelog ' + pack, indicator: 'fade', dimensions: { maxHeight: 120 }, content: e('div', null, ...Array.from({ length: 12 }, (_, n) => e('p', { key: n }, 'Entry ' + (n + 1)))) }),
          e(Navbar, { key: 'nb', label: 'Top ' + pack, brand: { label: 'Acme', href: '#' }, value: '#a', items: [{ label: 'Home', href: '#a' }, { label: 'Pricing', href: '#b' }, { label: 'Blog', href: '#c' }], tools: [{ id: 'gh', label: 'GitHub', icon, href: '#' }], actions: [{ label: 'Sign in' }] }),
          e(TreeView, { key: 'tv', label: 'Files ' + pack, defaultExpanded: ['src'], selectionMode: 'multiple', items: [{ id: 'src', label: 'src', items: [{ id: 'a', label: 'index.ts' }, { id: 'b', label: 'app.tsx' }] }, { id: 'pkg', label: 'package.json' }] }),
          e(FileUpload, { key: 'fu', label: 'Attachments ' + pack, multiple: true, description: 'PNG or PDF up to 5 MB.' }),
          first ? e(Tour, { key: 'tr', open: true, steps: [{ id: 'one', title: 'Welcome', content: 'A quick look around.' }, { id: 'two', title: 'Search', content: 'Find anything.' }] }) : null,
          first ? e(Cursor, { key: 'cur', variant: 'dot-ring' }) : null,
        );
      }
      const items = [
        { id: 'a', title: 'Shipping', description: 'Rates and times', badge: 'New', content: React.createElement('p', null, 'Ships in 2 days. ', React.createElement('a', { href: '#a' }, 'Rates')) },
        { id: 'b', title: 'Returns', content: React.createElement('p', null, '30 days. ', React.createElement('a', { href: '#b', id: 'closed-link' }, 'Policy')) },
        { id: 'c', title: 'Warranty', content: 'Two years.', disabled: true },
      ];
      function Faq(props) {
        // Titles are unique per instance, as on a real page: each open panel is a named region.
        const own = items.map((item) => ({ ...item, title: item.title + ' (' + props.label + ')' }));
        const F = useAccordion({ items: own, defaultValue: ['a'], ...props });
        return React.createElement('section', { 'aria-label': props.label }, React.createElement('h2', null, props.label), React.createElement(F));
      }
      const cases = [
        { label: 'solid', id: 'main' },
        ...['outline', 'separated', 'filled', 'ghost'].map((variant) => ({ label: variant, variant })),
        { label: 'all disabled', disabled: true },
        { label: 'multiple, plus indicator at start', mode: 'multiple', indicator: 'plus', indicatorPosition: 'start' },
        { label: 'unstyled', unstyled: true },
        ...['primary', 'neutral', 'success', 'warning', 'danger', 'info'].map((tone) => ({ label: 'filled ' + tone, variant: 'filled', tone })),
      ];
      function App() {
        // The page frame is an AppShell: its <main> holds the fixture, as on a real page.
        return React.createElement(AppShell, {
          labels: { sidebar: 'Fixture sections' },
          navbar: React.createElement(Navbar, { label: 'Fixture', brand: { label: 'Pinfold', href: '#' }, items: [{ label: 'Docs', href: '#docs' }] }),
          sidebar: React.createElement('p', null, 'Sections'),
          footer: React.createElement('p', null, 'Footer'),
        },
          React.createElement('h1', null, 'Pinfold accordion: accessibility fixture'),
          ...cases.map((c) => React.createElement(Faq, { key: c.label, ...c })),
          React.createElement(PinfoldProvider, { dir: 'rtl', stylePack: 'glass' }, React.createElement(Faq, { label: 'rtl glass', dir: 'rtl' })),
          React.createElement(Buttons),
          ...['glass', 'material', 'noise', 'brutalist'].map((pack) => React.createElement(PinfoldProvider, { key: pack, stylePack: pack }, React.createElement(Buttons, { pack }))),
        );
      }
      createRoot(document.getElementById('root')).render(React.createElement(App));
    `,
  },
  bundle: true,
  write: false,
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: {
    '@pinfold/core': './packages/core/dist/index.js',
    '@pinfold/react': './packages/react/dist/index.js',
    '@pinfold/react/accordion': './packages/react/dist/accordion/index.js',
    '@pinfold/react/button': './packages/react/dist/button/index.js',
    '@pinfold/react/spinner': './packages/react/dist/spinner/index.js',
    '@pinfold/react/separator': './packages/react/dist/separator/index.js',
    '@pinfold/react/kbd': './packages/react/dist/kbd/index.js',
    '@pinfold/react/skeleton': './packages/react/dist/skeleton/index.js',
    '@pinfold/react/badge': './packages/react/dist/badge/index.js',
    '@pinfold/react/alert': './packages/react/dist/alert/index.js',
    '@pinfold/react/avatar': './packages/react/dist/avatar/index.js',
    '@pinfold/react/card': './packages/react/dist/card/index.js',
    '@pinfold/react/progress': './packages/react/dist/progress/index.js',
    '@pinfold/react/tooltip': './packages/react/dist/tooltip/index.js',
    '@pinfold/react/popover': './packages/react/dist/popover/index.js',
    '@pinfold/react/dialog': './packages/react/dist/dialog/index.js',
    '@pinfold/react/menu': './packages/react/dist/menu/index.js',
    '@pinfold/react/toast': './packages/react/dist/toast/index.js',
    '@pinfold/react/input': './packages/react/dist/input/index.js',
    '@pinfold/react/checkbox': './packages/react/dist/checkbox/index.js',
    '@pinfold/react/radio': './packages/react/dist/radio/index.js',
    '@pinfold/react/switch': './packages/react/dist/switch/index.js',
    '@pinfold/react/toggle': './packages/react/dist/toggle/index.js',
    '@pinfold/react/toolbar': './packages/react/dist/toolbar/index.js',
    '@pinfold/react/slider': './packages/react/dist/slider/index.js',
    '@pinfold/react/number': './packages/react/dist/number/index.js',
    '@pinfold/react/otp': './packages/react/dist/otp/index.js',
    '@pinfold/react/tabs': './packages/react/dist/tabs/index.js',
    '@pinfold/react/breadcrumb': './packages/react/dist/breadcrumb/index.js',
    '@pinfold/react/pagination': './packages/react/dist/pagination/index.js',
    '@pinfold/react/stepper': './packages/react/dist/stepper/index.js',
    '@pinfold/react/select': './packages/react/dist/select/index.js',
    '@pinfold/react/combobox': './packages/react/dist/combobox/index.js',
    '@pinfold/react/tags': './packages/react/dist/tags/index.js',
    '@pinfold/react/command': './packages/react/dist/command/index.js',
    '@pinfold/react/calendar': './packages/react/dist/calendar/index.js',
    '@pinfold/react/datepicker': './packages/react/dist/datepicker/index.js',
    '@pinfold/react/table': './packages/react/dist/table/index.js',
    '@pinfold/react/rating': './packages/react/dist/rating/index.js',
    '@pinfold/react/timeline': './packages/react/dist/timeline/index.js',
    '@pinfold/react/empty': './packages/react/dist/empty/index.js',
    '@pinfold/react/carousel': './packages/react/dist/carousel/index.js',
    '@pinfold/react/resizable': './packages/react/dist/resizable/index.js',
    '@pinfold/react/sidebar': './packages/react/dist/sidebar/index.js',
    '@pinfold/react/navmenu': './packages/react/dist/navmenu/index.js',
    '@pinfold/react/colorpicker': './packages/react/dist/colorpicker/index.js',
    '@pinfold/react/scrollarea': './packages/react/dist/scrollarea/index.js',
    '@pinfold/react/appshell': './packages/react/dist/appshell/index.js',
    '@pinfold/react/navbar': './packages/react/dist/navbar/index.js',
    '@pinfold/react/cursor': './packages/react/dist/cursor/index.js',
    '@pinfold/react/treeview': './packages/react/dist/treeview/index.js',
    '@pinfold/react/fileupload': './packages/react/dist/fileupload/index.js',
    '@pinfold/react/tour': './packages/react/dist/tour/index.js',
  },
  logLevel: 'silent',
});

const css = ['all.css'].map((f) => readFileSync(join(root, 'packages/css/dist', f), 'utf8')).join('\n');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pinfold a11y fixture</title>
<style>${css}</style><style>.pinfold-tooltip,.pinfold-popover,.pinfold-menu,.pinfold-dialog,.pinfold-toast{position:static!important;inline-size:auto!important;max-inline-size:100%!important} body{margin:0;padding:24px;max-width:720px;font-family:system-ui;background:var(--pinfold-color-bg);color:var(--pinfold-color-text)} section{margin:24px 0}</style>
</head><body><div id="root"></div><script>${app.outputFiles[0].text}</script></body></html>`;

const browser = await chromium.launch();
const results = { axe: {}, checks: [], snapshots: [] };
const check = (name, pass, detail = '') => {
  results.checks.push({ name, pass, detail });
  console.log(`  ${pass ? 'pass' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`);
};

async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options });
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForSelector('[data-pinfold="accordion"]');
  await settle(page);
  // Floating elements hide while their anchor is off-screen: show the whole fixture at once, so
  // every open tooltip, popover and menu is checked.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 900, height: Math.max(900, height) });
  await settle(page);
  return page;
}

// 1. axe, light and dark.
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
async function settle(page) {
  await page.evaluate(async () => {
    const paint = () => new Promise((resolve) => requestAnimationFrame(resolve));
    await document.fonts.ready;
    await paint();
    await paint();
    // Measure this change only. Live examples can start more transitions
    // while the current palette or panel is settling.
    const durations = document.getAnimations()
      .filter((a) => a instanceof CSSTransition && a.playState === 'running')
      .map((a) => a.effect.getComputedTiming().endTime)
      .filter(Number.isFinite);
    const duration = Math.max(0, ...durations);
    if (duration) await new Promise((resolve) => setTimeout(resolve, duration));
    await paint();
  });
}

for (const scheme of ['light', 'dark']) {
  const page = await open({ colorScheme: scheme });
  await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(() =>
    window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }),
  );
  results.axe[scheme] = {
    passes: res.passes.length,
    violations: res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.length,
      sample: v.nodes[0]?.target,
      why: v.nodes[0]?.failureSummary,
    })),
    incomplete: res.incomplete.map((v) => v.id),
    // Where each "needs review" rule looked: a rule that used to pass and now lands here is a regression.
    incompleteNodes: res.incomplete.map((v) => ({ id: v.id, nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target, why: [...(n.any || []), ...(n.all || []), ...(n.none || [])].map((c) => c.message).join(" | "), html: n.html.slice(0, 160) })) })),
  };
  check(`axe WCAG 2.2 AA + best practices, ${scheme} mode`, res.violations.length === 0, `${res.passes.length} rules pass, ${res.violations.length} violations`);
  // axe only says "needs review" when an open control points at an id that is not in the page: fail on it here.
  const dangling = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-controls]')]
      .filter((el) => el.getAttribute('aria-expanded') === 'true' && el.getAttribute('aria-controls').split(/\s+/).some((id) => !document.getElementById(id)))
      .map((el) => `${el.tagName.toLowerCase()}${el.getAttribute('role') ? '[role=' + el.getAttribute('role') + ']' : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}" -> ${el.getAttribute('aria-controls')}`),
  );
  check(`open controls name a part that exists (aria-controls), ${scheme} mode`, dangling.length === 0, dangling.join('; ') || 'all resolve');
  // Your own colours: the hardest brand colours, applied as a theme, must keep every text readable.
  const { createTheme } = await import(pathToFileURL(join(root, 'packages/core/dist/palette.js')).href);
  const stress = [
    { primary: '#facc15' }, { primary: '#111111' }, { primary: '#f5f5f5' }, { primary: '#808080' }, { primary: '#39ff14' },
    { primary: '#4f46e5', success: '#a3e635', warning: '#facc15', danger: '#f43f5e', info: '#22d3ee' },
  ];
  for (const palette of stress) {
    await page.evaluate((css) => { let s = document.getElementById('stress-theme'); if (!s) { s = document.createElement('style'); s.id = 'stress-theme'; document.head.append(s); } s.textContent = css; }, createTheme(palette).css);
    await settle(page);
    const run = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } }));
    const bad = run.violations.flatMap((v) => v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')}: ${(n.any[0]?.message || '').slice(0, 90)}`));
    check(`your colours ${JSON.stringify(palette)}: text contrast, ${scheme} mode`, bad.length === 0, bad.join(' | ') || `${run.passes[0]?.nodes.length ?? 0} elements pass`);
  }
  await page.evaluate(() => document.getElementById('stress-theme')?.remove());
  await page.screenshot({ path: join(outDir, `${scheme}.png`), fullPage: true });
  results.snapshots.push(`${scheme}.png`);
  await page.close();
}

// The fixture really holds every component (an axe run over a page missing one proves nothing).
{
  const page = await open();
  const names = ['accordion', 'button', 'spinner', 'separator', 'kbd', 'skeleton', 'badge', 'alert', 'avatar', 'card', 'progress', 'tooltip', 'popover', 'dialog', 'menu', 'toast', 'input', 'checkbox', 'radio', 'switch', 'toggle', 'toolbar', 'slider', 'number', 'otp', 'tabs', 'breadcrumb', 'pagination', 'stepper', 'select', 'tags', 'command', 'calendar', 'datepicker', 'table', 'rating', 'timeline', 'empty', 'carousel', 'resizable', 'sidebar', 'navmenu', 'colorpicker', 'scrollarea', 'appshell', 'navbar', 'cursor', 'treeview', 'fileupload', 'tour'];
  const missing = await page.evaluate((list) => list.filter((n) => !document.querySelector(`.pinfold-${n}`)), names);
  if (!await page.locator('.pinfold-select input[role="combobox"]').count()) missing.push('combobox');
  check('Every component is on the page that axe checks', missing.length === 0, missing.join(', '));
  await page.close();
}

// Button: a disabled button stays in the tab order and swallows activation.
{
  const page = await open();
  await page.focus('#button-disabled');
  const focused = await page.evaluate(() => document.activeElement?.id);
  check('Button: disabled stays focusable (aria-disabled, no disabled attribute)', focused === 'button-disabled');
  // Keyboard focus (Tab), so :focus-visible applies; a variant shadow must never replace the ring.
  await page.focus('#button-disabled');
  await page.keyboard.press('Tab');
  // Wait for the condition, not a fixed time: on a long page the transition can take longer.
  await page.waitForFunction(() => /0px 0px 0px [1-9]/.test(getComputedStyle(document.activeElement).boxShadow), null, { timeout: 3000 }).catch(() => {});
  const ring = await page.evaluate(() => ({ id: document.activeElement?.id, shadow: getComputedStyle(document.activeElement).boxShadow }));
  check('Button: a focused solid button shows the focus ring', ring.id === 'button-solid' && /0px 0px 0px [1-9]/.test(ring.shadow), ring.shadow);
  await page.close();
}

// 2. Keyboard map, from the meta, on the first accordion.
{
  const page = await open();
  const triggers = page.locator('[aria-label="solid"] button[aria-controls]');
  const focused = (i) => triggers.nth(i).evaluate((el) => el === document.activeElement);
  const expanded = (i) => triggers.nth(i).getAttribute('aria-expanded');
  await triggers.nth(0).focus();
  await page.keyboard.press('ArrowDown');
  check('ArrowDown moves to the next header', await focused(1));
  await page.keyboard.press('ArrowUp');
  check('ArrowUp moves to the previous header', await focused(0));
  await page.keyboard.press('End');
  check('End moves to the last header', await focused(2));
  await page.keyboard.press('ArrowDown');
  check('ArrowDown wraps to the first header (loop)', await focused(0));
  await page.keyboard.press('Home');
  check('Home moves to the first header', await focused(0));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  check('Enter toggles the focused row', (await expanded(1)) === 'true');
  await page.keyboard.press('Space');
  check('Space toggles the focused row', (await expanded(1)) === 'false');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  check('A disabled row stays focusable and does not open', (await focused(2)) && (await expanded(2)) === 'false');

  // Tab from the last header must skip the closed panels' links.
  await settle(page);
  await triggers.nth(1).focus();
  await page.keyboard.press('Tab');
  const landed = await page.evaluate(() => document.activeElement?.id ?? document.activeElement?.textContent);
  check('Tab skips the content of a closed panel', landed !== 'closed-link', `focus landed on ${JSON.stringify(landed)}`);

  const hidden = await page.locator('[aria-label="solid"] .pinfold-accordion__panel[data-state=closed] > div').first().getAttribute('hidden');
  check('Closed panels carry hidden="until-found" (find-in-page)', hidden === 'until-found');

  // One row open, one shut, to see both.
  const first = page.locator('[aria-label="solid"] button[aria-controls]').first();
  if ((await first.getAttribute('aria-expanded')) !== 'true') await first.evaluate((b) => b.click());
  await settle(page);
  const roles = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[aria-label="solid"] button[aria-controls]')];
    const open = all.find((b) => b.getAttribute('aria-expanded') === 'true');
    const shut = all.find((b) => b.getAttribute('aria-expanded') === 'false');
    const panel = (b) => document.getElementById(b.getAttribute('aria-controls'));
    return {
      heading: open?.parentElement.tagName,
      labelled: !!open && panel(open).getAttribute('aria-labelledby') === open.id,
      role: open && panel(open).getAttribute('role'),
      closedRole: shut ? panel(shut).getAttribute('role') : 'none-closed',
    };
  });
  check(
    'Trigger sits in a heading; an open panel is a region labelled by its trigger; a closed one is no landmark',
    roles.heading === 'H3' && roles.labelled && roles.role === 'region' && roles.closedRole === null,
    JSON.stringify(roles),
  );
  await page.close();
}

// 3. Reduced motion.
{
  const page = await open({ reducedMotion: 'reduce' });
  const duration = await page.locator('[aria-label="solid"] .pinfold-accordion__panel').first().evaluate((el) => getComputedStyle(el).transitionDuration);
  const ms = Math.max(...duration.split(',').map((d) => Number.parseFloat(d) * (d.trim().endsWith('ms') ? 1 : 1000)));
  check('prefers-reduced-motion collapses transitions', ms <= 1, `transition-duration ${duration}`);
  await page.screenshot({ path: join(outDir, 'reduced-motion.png') });
  results.snapshots.push('reduced-motion.png');
  await page.close();
}

// 4. Forced colours.
{
  const page = await open({ forcedColors: 'active' });
  const trigger = page.locator('[aria-label="solid"] button[aria-controls]').nth(1);
  await trigger.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  const outline = await trigger.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: Number.parseFloat(s.outlineWidth), color: s.outlineColor };
  });
  check('forced-colors: the focused trigger shows a solid outline', outline.style === 'solid' && outline.width >= 2, `${outline.style} ${outline.width}px ${outline.color}`);
  await page.screenshot({ path: join(outDir, 'forced-colors.png') });
  results.snapshots.push('forced-colors.png');
  await page.close();
}

await browser.close();

// Report.
const failed = results.checks.filter((c) => !c.pass);
const violations = Object.values(results.axe).flatMap((r) => r.violations);
const md = [
  '# Accessibility report: accordion, button, spinner, separator, kbd, skeleton, badge, alert, avatar, card, progress, tooltip, popover, dialog, menu, toast, input, checkbox, radio, switch, toggle, toolbar, slider, number field, one-time code, tabs, breadcrumb, pagination, stepper, select, combobox, tag group, command, calendar, date picker, table, rating, timeline, empty, carousel, resizable, sidebar, navigation menu, color picker, scroll area, app shell, navbar, cursor, tree view, file upload, tour',
  '',
  `Generated ${new Date().toISOString()} by \`scripts/a11y-report.mjs\` on the built packages, in Chromium.`,
  `Pattern: ${accordionMeta.pattern}`,
  '',
  '## Automated checks',
  '',
  '| Check | Result |',
  '|---|---|',
  ...results.checks.map((c) => `| ${c.name}${c.detail ? ' (' + c.detail + ')' : ''} | ${c.pass ? 'pass' : '**fail**'} |`),
  '',
  '## axe-core',
  '',
  ...Object.entries(results.axe).map(
    ([scheme, r]) =>
      `- ${scheme}: ${r.passes} rules pass, ${r.violations.length} violations${r.violations.length ? ': ' + r.violations.map((v) => v.id + ' (' + v.nodes + ')').join(', ') : ''}; needs review: ${r.incomplete.join(', ') || 'none'}`,
  ),
  '',
  '## APG checklist (from meta)',
  '',
  ...accordionMeta.aria.map((a) => `- ${a}`),
  '',
  '## Keyboard map (from meta, pressed above)',
  '',
  ...accordionMeta.keyboard.map((k) => `- **${k.keys}**: ${k.action}`),
  '',
  ...[buttonMeta, spinnerMeta, separatorMeta, kbdMeta, skeletonMeta, badgeMeta, alertMeta, avatarMeta, cardMeta, progressMeta, tooltipMeta, popoverMeta, dialogMeta, menuMeta, toastMeta, inputMeta, checkboxMeta, radioMeta, switchMeta, toggleMeta, toolbarMeta, sliderMeta, numberMeta, otpMeta, tabsMeta, breadcrumbMeta, paginationMeta, stepperMeta, selectMeta, comboboxMeta, tagsMeta, commandMeta, calendarMeta, datepickerMeta, tableMeta, ratingMeta, timelineMeta, emptyMeta, carouselMeta, resizableMeta, sidebarMeta, navmenuMeta, colorpickerMeta].flatMap((m) => [`## ${m.displayName} (from meta)`, '', `Pattern: ${m.pattern}`, '', ...m.aria.map((a) => `- ${a}`), '']),
  '## Snapshots',
  '',
  ...results.snapshots.map((s) => `- ![${s}](${s})`),
  '',
  'Screen readers are tested by hand: see docs/a11y/screen-readers.md.',
  '',
].join('\n');
writeFileSync(join(outDir, 'report.md'), md);
writeFileSync(join(outDir, 'report.json'), JSON.stringify(results, null, 2));
console.log(`\n  report: ${join('a11y-report', 'report.md')}`);
if (failed.length || violations.length) process.exit(1);
