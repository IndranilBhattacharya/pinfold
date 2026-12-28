import * as React from 'react';
import {
  aggregate,
  blocksFor,
  clampWidth,
  cn,
  dataAttr,
  dimensionVars,
  distinctValues,
  filterIsBlank,
  filterMatcher,
  filterRowIndices,
  flattenTree,
  getPath,
  groupRowIndices,
  headerFromKey,
  inactiveTableOptions,
  inferColumnType,
  mergeProps,
  moveItem,
  nextSorts,
  orderColumns,
  pinOffsets,
  radiusProps,
  RowSizes,
  sortRowIndices,
  toCsv,
  toText,
  treeOrder,
  warnOnce,
  watchScrollEdges,
  type GridColumnRule,
  type GridFilter,
  type GridFilterOp,
  type GridGroup,
  type PropsBag,
  type TableSort,
} from '@pinfold/core';
import { useControllableState, useEvent, useId, useIsomorphicLayoutEffect } from '../hooks';
import { usePinfold } from '../provider';
import { usePinfoldComponent } from '../component';
import { mergeConfig } from '../preset';
import { ITEM, renderSlot, slotProps } from '../slots';
import { VISUALLY_HIDDEN } from '../a11y';
import { Pagination } from '../pagination/Pagination';

import { CellEditor, FilterControl, PausedInput } from './parts';
import { CheckMark } from '../checkmark';
import { SubSelect, type SubSelectProps } from '../subcontrols';
import { ColumnMenu, ColumnsPanel, ICON } from './menu';
import { useVirtualRows } from './virtual';
import type { TableApi, TableCellContext, TableColumn, TableColumnState, TableComponent, TableConfig, TableItemContext, TableResolvedColumn, TableRootProps, TableRowContext, TableSlot, TableState } from './types';

import { trackPointer } from '../trackPointer';

const Pager = React.memo(Pagination);
const PageSize = React.memo(SubSelect);

type Row = Record<string, unknown>;
type Col = TableResolvedColumn<Row>;
type Entry = { kind: 'row'; index: number; pos: number } | { kind: 'detail'; index: number; pos: number } | { kind: 'group'; group: GridGroup } | { kind: 'remote'; pos: number };

const EMPTY: readonly Row[] = [];
const ROW_HEIGHT = { compact: 36, normal: 44, relaxed: 52 } as const;
/** In a fixed layout, a column with no width gets one that suits its type; text shares the rest. */
const TYPE_WIDTH: Record<string, number | undefined> = { number: 120, date: 170, boolean: 100, enum: 150 };
/** Lead (utility) columns and their widths. */
const LEAD_WIDTH = { handle: 36, select: 44, expand: 40 } as const;
type Lead = keyof typeof LEAD_WIDTH;
const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
    <path d={d} />
  </svg>
);
const SORT_BOTH = icon('m8 9 4-4 4 4M16 15l-4 4-4-4');
const SORT_UP = icon('m6 15 6-6 6 6');
const SORT_DOWN = icon('m6 9 6 6 6-6');
const CHEVRON = icon('m9 6 6 6-6 6');
function asSorts(s: TableSort | readonly TableSort[] | null | undefined): readonly TableSort[] {
  if (!s) return [];
  return Array.isArray(s) ? s : [s as TableSort];
}
const px = (w: number | string | undefined) => (typeof w === 'number' ? `${w}px` : w);

/**
 * A data grid: your rows (or a server's, a block at a time) with typed columns; sorting by one key
 * or several; filters by type on values and on paths into objects; a quick search; pages or a
 * virtual body for any number of rows; columns that resize, reorder, pin and hide; rows that resize,
 * expand and group with totals; cells you draw and edit. A hook that hands back a component and its
 * controller.
 *
 *   const Orders = useTable({ label: 'Orders', rows, columns: ['id', 'customer.name', { key: 'total', aggregate: 'sum' }], sortable: true, filterable: true, pageSize: 25 });
 *   return <Orders />;
 *
 * Precedence: this config, then `defaults.table`, then the provider (size, tone), then the library default.
 */
export function useTable<T extends object>(input: TableConfig<T>): TableComponent {
  return useTableState(input);
}

// A tag receives a loader identity from its parent. A hook may create an inline function on each internal update.
export function useTableState<T extends object>(input: TableConfig<T>, scope?: unknown): TableComponent {
  const ctx = usePinfold();
  const own = input as unknown as TableConfig<Row>;
  const config = ctx.defaults.table ? mergeConfig<TableConfig<Row>>(ctx.defaults.table as TableConfig<Row>, own) : own;
  const base = useId();
  const source = config.dataSource;
  // Rows under rows: flattened once per data change (the reader may be a new function each render).
  const subRows = React.useRef(config.getSubRows);
  subRows.current = config.getSubRows;
  const nested = !!config.getSubRows && !source;
  const tree = React.useMemo(() => (nested ? flattenTree(config.rows ?? EMPTY, (row) => subRows.current?.(row)) : null), [nested, config.rows]);
  const rows = tree ? tree.rows : config.rows ?? EMPTY;
  const L = config.labels ?? {};
  const scroller = React.useRef<HTMLDivElement | null>(null);
  const thead = React.useRef<HTMLTableSectionElement | null>(null);
  const tableRef = React.useRef<HTMLTableElement | null>(null);
  const headerBox = React.useRef<HTMLInputElement | null>(null);

  const controlledSort = React.useMemo(() => config.sort === undefined ? undefined : asSorts(config.sort), [config.sort]);
  const [sorts, setSortState] = useControllableState<readonly TableSort[]>({ value: controlledSort, defaultValue: asSorts(config.defaultSort) });
  const [filters, setFiltersState] = useControllableState<readonly GridFilter[]>({ value: config.filters, defaultValue: config.defaultFilters ?? [] });
  const [search, setSearchState] = useControllableState<string>({ value: config.search, defaultValue: config.defaultSearch ?? '' });
  const [selected, setSelectedState] = useControllableState<readonly string[]>({ value: config.selected, defaultValue: config.defaultSelected ?? [] });
  const [expanded, setExpandedState] = useControllableState<readonly string[]>({ value: config.expanded, defaultValue: config.defaultExpanded ?? [] });
  const [page, setPageState] = useControllableState<number>({ value: config.page, defaultValue: config.defaultPage ?? 1 });
  // A size picked from `pageSizes` holds until the config's pageSize changes (or, with onPageSizeChange, the config decides).
  const [picked, setPicked] = React.useState<{ size: number; from: number | undefined } | null>(null);
  const pageSize = !config.onPageSizeChange && picked && picked.from === config.pageSize ? picked.size : config.pageSize ?? 0;
  const [colState, setColStateState] = useControllableState<TableColumnState>({ value: config.columnState, defaultValue: config.defaultColumnState ?? {} });
  const [rowHeights, setRowHeights] = React.useState<Record<string, number>>({});
  const [detailHeights, setDetailHeights] = React.useState<Record<string, number>>({});
  const [collapsed, setCollapsed] = React.useState<readonly string[]>([]);
  const toggleGroup = (key: string) => {
    setCollapsed(current => current.includes(key) ? current.filter(k => k !== key) : [...current, key]);
  };
  const [groupKey, setGroupKeyState] = useControllableState<string | null>({ value: config.groupBy === undefined ? undefined : (config.groupBy as string | null), defaultValue: (config.defaultGroupBy as string | undefined) ?? null });
  const [menuKey, setMenuKey] = React.useState<string | null>(null);
  const [columnsOpen, setColumnsOpen] = React.useState(false);
  const [rowDrag, setRowDrag] = React.useState<{ from: number; over: number; after: boolean } | null>(null);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const columnsButton = React.useRef<HTMLButtonElement | null>(null);
  const [editing, setEditing] = React.useState<{ rowKey: string; key: string } | null>(null);
  const [editError, setEditError] = React.useState<string | null>(null);
  const [focus, setFocus] = React.useState<{ r: number; c: number }>({ r: -1, c: 0 });
  const [announce, setAnnounce] = React.useState('');
  const [headerHeight, setHeaderHeight] = React.useState(0);
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);
  const moveFocus = React.useRef(false);
  const anchor = React.useRef<string | null>(null);
  const editId = React.useRef(0);
  const [drag, setDrag] = React.useState<{ key: string; over?: string; after?: boolean } | null>(null);
  // The column being dragged, read by the drop handlers before React has re-rendered.
  const dragKey = React.useRef<string | null>(null);

  if (process.env.NODE_ENV !== 'production') {
    void import('@pinfold/core/meta').then(({ tableMeta, validateConfig }) => {
      for (const problem of validateConfig(tableMeta, input)) warnOnce(true, problem.message);
      const inactive = inactiveTableOptions(config);
      for (const key in inactive) warnOnce((input as unknown as Record<string, unknown>)[key] !== undefined, `Table: \`${key}\` has no visible effect here. ${inactive[key]}`);
    });
    warnOnce(!config.label, 'Table: give it a `label`: it is the caption that names the table.');
    warnOnce(!!(config.virtual || source) && !config.dimensions?.height && !config.dimensions?.maxHeight, 'Table: a virtual table needs a height (`dimensions.height` or `dimensions.maxHeight`).');
  }

  // Remembered state (after mount: the server has no storage)
  const storeKey = config.autoSaveId ? `pinfold-table:${config.autoSaveId}` : null;
  React.useEffect(() => {
    if (!storeKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? 'null') as { columns?: TableColumnState; sort?: TableSort[]; filters?: GridFilter[] } | null;
      if (!saved) return;
      if (saved.columns && config.columnState === undefined) setColStateState(saved.columns);
      if (saved.sort && config.sort === undefined) setSortState(saved.sort);
      if (saved.filters && config.filters === undefined) setFiltersState(saved.filters);
    } catch {
      // Storage blocked or a bad entry: start from the defaults.
    }
  }, [storeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!storeKey) return;
    try {
      localStorage.setItem(storeKey, JSON.stringify({ columns: colState, sort: sorts, filters }));
    } catch {
      // Storage full or blocked: nothing to keep.
    }
  }, [storeKey, colState, sorts, filters]);

  // Data source blocks
  const blockSize = source?.blockSize ?? 100;
  const failedBlocks = React.useRef(new Set<number>());
  const blocks = React.useRef(new Map<number, readonly Row[]>());
  const pending = React.useRef(new Map<number, AbortController>());
  const [srcCount, setSrcCount] = React.useState(source?.rowCount ?? 0);
  // Local filtering is already handled by the memoized row pipeline.
  const query = source ? JSON.stringify([sorts, filters, search]) : null;
  React.useEffect(() => {
    if (query === null && !pending.current.size && !blocks.current.size && !failedBlocks.current.size) return;
    for (const c of pending.current.values()) c.abort();
    pending.current.clear();
    blocks.current.clear();
    failedBlocks.current.clear();
    setSrcCount(source?.rowCount ?? 0);
    refresh();
  }, [query, source?.cacheKey ?? scope, source?.rowCount, blockSize]);
  // Unmounted: nothing may answer into a table that is gone.
  React.useEffect(
    () => () => {
      for (const c of pending.current.values()) c.abort();
      pending.current.clear();
    },
    [],
  );

  // Columns
  const sample = React.useMemo(() => {
    if (!source) return rows.slice(0, 25);
    const first = blocks.current.values().next();
    if (!first.done) return first.value.slice(0, 25);
    return EMPTY;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, source, blocks.current.size]);
  const resolved: Col[] = React.useMemo(() => {
    const first = sample[0];
    const defs: Array<TableColumn<Row>> = (config.columns ?? (first ? (Object.keys(first) as string[]) : [])).map((c) => (typeof c === 'string' ? { key: c } : (c as TableColumn<Row>)));
    return defs.map((c) => {
      const key = c.key as string;
      const read = c.value ?? ((row: Row) => getPath(row, key));
      const type = c.type ?? (c.options ? 'enum' : inferColumnType(sample.map(read)));
      return { ...c, key, type, align: c.align ?? (type === 'number' ? 'end' : 'start'), title: typeof c.header === 'string' ? c.header : headerFromKey(key.replace(/\./g, ' ')), read } as Col;
    });
  }, [config.columns, sample]);
  const pins: Record<string, 'start' | 'end' | undefined> = {};
  for (const c of resolved) pins[c.key] = colState.pinned && c.key in colState.pinned ? colState.pinned[c.key] : c.pinned;
  const hidden = new Set(colState.hidden ?? resolved.filter((c) => c.hidden).map((c) => c.key));
  const columns = orderColumns(
    resolved.filter((c) => !hidden.has(c.key)),
    colState.order,
    pins,
  );
  const rules: GridColumnRule<Row>[] = React.useMemo(
    () =>
      resolved.map((c) => {
        let filterFn = c.filterFn;
        if (!filterFn && c.filterKey) {
          // A value list keyed by identity: lists compare that identity, conditions the value as usual.
          const id = c.filterKey;
          // Reuse the same membership test for every row in this filter pass.
          const memberships = new WeakMap<GridFilter, Set<string>>();
          filterFn = (row, f) => {
            const v = c.read(row);
            if (f.op !== 'in' && f.op !== 'notIn') return filterMatcher(f, c.type)(v);
            let values = memberships.get(f);
            if (!values) {
              values = new Set((Array.isArray(f.value) ? f.value : [f.value]).map(toText));
              memberships.set(f, values);
            }
            const blank = v === null || v === undefined || v === '';
            const has = values.has(blank ? '' : id(v, row));
            return f.op === 'in' ? has : !has;
          };
        }
        return { key: c.key, type: c.type, value: c.read, compare: c.compare, filterFn, searchable: c.searchable };
      }),
    [resolved, filters],
  );
  const sortable = (c: Col) => c.sortable ?? !!config.sortable;
  const filterable = (c: Col) => c.filterable ?? !!config.filterable;
  const resizable = (c: Col) => c.resizable ?? !!config.resizableColumns;
  const optionsOf = (c: Col) => {
    if (c.options) return c.options.map((o) => (typeof o === 'string' ? { value: o, label: o } : { value: o.value, label: o.label ?? o.value }));
    if (c.type !== 'enum') return [];
    const seen = new Set<string>();
    for (const r of rows) {
      const v = c.read(r);
      for (const x of Array.isArray(v) ? v : [v]) if (x != null && x !== '') seen.add(toText(x));
      if (seen.size >= 100) break;
    }
    return [...seen].sort((left, right) => Number(left > right) - Number(left < right)).map((v) => ({ value: v, label: v }));
  };

  // The pipeline (client rows): filter, sort, page, group
  const filtered = React.useMemo(
    () => (source || config.manualFilter ? rows.map((_, i) => i) : filterRowIndices(rows, { filters, logic: config.filterLogic, search, columns: rules })),
    [rows, source, config.manualFilter, filters, search, config.filterLogic, rules],
  );
  const ordered = React.useMemo(() => (source || config.manualSort || !sorts.length ? filtered : sortRowIndices(rows, filtered, sorts, rules)), [rows, source, config.manualSort, filtered, sorts, rules]);
  const virtual = !!(config.virtual || source);
  const keyOf = (row: Row | undefined, i: number): string => {
    if (!row) return '#' + i;
    if (typeof config.rowKey === 'function') return config.rowKey(row, i);
    if (config.rowKey) return toText(getPath(row, config.rowKey));
    return row.id !== undefined ? toText(row.id) : String(i);
  };
  const groupBy = source || tree ? null : groupKey;
  const groupCol = groupBy ? resolved.find((c) => c.key === groupBy) : undefined;
  const groupRead = groupCol?.read ?? (groupBy ? (r: Row) => getPath(r, groupBy) : null);
  const expandedSet = React.useMemo(() => new Set(expanded), [expanded]);
  const hasDetail = !!(config.renderDetail || config.subTable);
  // Tree rows on screen: parents of matches stay, children follow their parent, shut parents hide theirs.
  const shown = React.useMemo(
    () => (tree ? treeOrder(tree, ordered, (i) => expandedSet.has(keyOf(rows[i], i))) : ordered),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tree, ordered, expandedSet, rows, config.rowKey],
  );
  // Grouped rows: every filtered row is grouped (the groups follow the sort), then the grouped list is paged.
  const grouped = React.useMemo(() => (groupRead && !source ? groupRowIndices(rows, ordered, groupRead) : null), [groupRead, source, rows, ordered]);
  // Flat virtual tables need entries only for the rows in the window.
  const flat = virtual && !source && !grouped && !hasDetail && !Object.keys(rowHeights).length;
  const all: Entry[] = React.useMemo(() => {
    if (source || flat) return [];
    const out: Entry[] = [];
    let pos = 0;
    const push = (index: number) => {
      out.push({ kind: 'row', index, pos });
      if (hasDetail && expandedSet.has(keyOf(rows[index], index))) out.push({ kind: 'detail', index, pos });
      pos++;
    };
    if (grouped) {
      for (const g of grouped) {
        out.push({ kind: 'group', group: g });
        if (!collapsed.includes(g.key)) for (const i of g.indices) push(i);
      }
    } else for (const i of shown) push(i);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, flat, shown, grouped, collapsed, expandedSet, hasDetail, rows, config.rowKey]);
  const paged = pageSize > 0 && !virtual && config.total === undefined;
  // A page holds pageSize rows; group headers and detail panels ride along with their rows.
  const pageStarts = React.useMemo(() => {
    if (!paged) return [0];
    const starts: number[] = [];
    let rowsSeen = 0;
    all.forEach((e, i) => {
      // A row counts; so does a folded group's header (nothing follows it). An open group's header
      // rides with its first row; details ride with their row.
      const folded = e.kind === 'group' && collapsed.includes(e.group.key);
      if (e.kind !== 'row' && !folded) return;
      if (rowsSeen % pageSize === 0) starts.push(e.kind === 'row' && i > 0 && all[i - 1].kind === 'group' && !collapsed.includes((all[i - 1] as { group: GridGroup }).group.key) ? i - 1 : i);
      rowsSeen++;
    });
    return starts.length ? starts : [0];
  }, [paged, all, pageSize, collapsed]);
  const pages = config.total !== undefined && pageSize > 0 ? Math.ceil(config.total / pageSize) : pageStarts.length;
  const pageCount = pageSize > 0 ? Math.max(1, pages) : 1;
  const current = Math.min(Math.max(1, page), pageCount);
  const entries = React.useMemo(() => paged ? all.slice(pageStarts[current - 1] ?? 0, pageStarts[current] ?? all.length) : all, [paged, all, pageStarts, current]);
  const onPage = paged ? entries.filter((e): e is Extract<Entry, { kind: 'row' }> => e.kind === 'row').map((e) => e.index) : shown;
  const localCount = flat ? shown.length : entries.length;
  const count = source ? srcCount : localCount;
  const entryAt = (i: number): Entry => {
    if (source) return { kind: 'remote', pos: i };
    if (flat) return { kind: 'row', index: shown[i], pos: i };
    return entries[i];
  };
  const rowOf = (e: Entry): Row | undefined => {
    if (e.kind === 'group') return undefined;
    if (e.kind === 'remote') return blocks.current.get(Math.floor(e.pos / blockSize))?.[e.pos % blockSize];
    return rows[e.index];
  };
  const keyOfEntry = (e: Entry) => {
    if (e.kind === 'group') return 'group:' + e.group.key;
    return e.kind === 'remote' ? keyOf(rowOf(e), e.pos) : keyOf(rows[e.index], e.index);
  };

  // Heights and the virtual window
  const density = config.density ?? 'normal';
  const rowHeight = config.rowHeight ?? ROW_HEIGHT[density];
  const sizes = React.useMemo(() => {
    const own = new Map<number, number>();
    if (virtual && !source && (Object.keys(rowHeights).length || entries.some((e) => e.kind === 'detail'))) {
      entries.forEach((e, i) => {
        const rowIndex = () => {
          if (e.kind === 'group') return i;
          if (e.kind === 'remote') return e.pos;
          return e.index;
        };
        const k = keyOf(rowOf(e), rowIndex());
        if (e.kind === 'detail') own.set(i, detailHeights[k] ?? 180);
        else if (e.kind === 'row' && rowHeights[k]) own.set(i, rowHeights[k]);
      });
    } else if (source) for (const [k, h] of Object.entries(rowHeights)) if (k.startsWith('#')) own.set(Number(k.slice(1)), h);
    return new RowSizes(count, rowHeight, own);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, rowHeight, entries, rowHeights, detailHeights, virtual, source]);
  const vr = useVirtualRows(virtual, sizes, scroller, headerHeight);
  useIsomorphicLayoutEffect(() => {
    if (thead.current && thead.current.offsetHeight !== headerHeight) setHeaderHeight(thead.current.offsetHeight);
  });
  const win = vr.window;
  const start = win ? win.start : 0;
  const end = win ? win.end : count;

  // Fetch the blocks the window needs; drop requests it no longer needs.
  React.useEffect(() => {
    if (!source) return;
    const want = new Set(blocksFor(start, Math.min(end, srcCount), blockSize));
    for (const [b, c] of pending.current)
      if (!want.has(b)) {
        c.abort();
        pending.current.delete(b);
      }
    for (const b of want) {
      if (failedBlocks.current.has(b) || blocks.current.has(b) || pending.current.has(b)) continue;
      const controller = new AbortController();
      pending.current.set(b, controller);
      const from = b * blockSize;
      void Promise.resolve().then(() => controller.signal.aborted ? [] : source.getRows({ start: from, end: Math.min(from + blockSize, srcCount), sort: [...sorts], filters: [...filters], search, signal: controller.signal }))
        .then((res) => {
          if (controller.signal.aborted) return;
          const list = Array.isArray(res) ? (res as readonly Row[]) : (res as { rows: readonly Row[] }).rows;
          const total = Array.isArray(res) ? undefined : (res as { rowCount?: number }).rowCount;
          blocks.current.set(b, list);
          // Keep memory flat while scrolling far: a few hundred blocks at most.
          if (blocks.current.size > 300) blocks.current.delete(blocks.current.keys().next().value as number);
          if (total !== undefined) setSrcCount(total);
          refresh();
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          failedBlocks.current.add(b);
          refresh();
        })
        .finally(() => {
          if (pending.current.get(b) === controller) pending.current.delete(b);
        });
    }
  });

  // State setters with events
  const setSort = (next: readonly TableSort[]) => {
    setSortState(next);
    config.onSortChange?.([...next]);
    vr.reset();
    const first = next[0];
    const title = first ? resolved.find((c) => c.key === first.key)?.title ?? first.key : '';
    const additionalSorts = next.length > 1 ? ', then ' + (next.length - 1) + ' more' : '';
    setAnnounce(first ? `${title}, ${first.direction}${additionalSorts}` : 'Not sorted');
  };
  // The latest filters, so two controls committing in one tick both count.
  const latestFilters = React.useRef(filters);
  latestFilters.current = filters;
  const setFilters = (next: readonly GridFilter[]) => {
    latestFilters.current = next;
    setFiltersState(next);
    config.onFiltersChange?.([...next]);
    setPage(1);
    vr.reset();
  };
  const setFilter = (key: string, value: unknown, op?: GridFilterOp) => {
    const rest = latestFilters.current.filter((f) => f.key !== key);
    setFilters(value === undefined || value === null || value === '' ? rest : [...rest, { key, op, value }]);
  };
  const setSearch = (next: string) => {
    setSearchState(next);
    config.onSearchChange?.(next);
    setPage(1);
    vr.reset();
  };
  const setSelected = (next: string[]) => {
    setSelectedState(next);
    config.onSelectionChange?.(next);
  };
  const setExpanded = (next: string[]) => {
    setExpandedState(next);
    config.onExpandedChange?.(next);
  };
  const toggleExpanded = (rowKey: string) => setExpanded(expandedSet.has(rowKey) ? expanded.filter((k) => k !== rowKey) : [...expanded, rowKey]);
  const setGroupBy = (key: string | null) => {
    setGroupKeyState(key);
    config.onGroupByChange?.(key);
    setCollapsed([]);
    setPage(1);
  };
  const setPage = useEvent((p: number) => {
    setPageState(p);
    if (p !== page) config.onPageChange?.(p);
  });
  const pageChoices = React.useMemo(() => config.pageSizes?.map((n) => ({ value: String(n), label: String(n) })), [config.pageSizes]);
  const chooseSize = useEvent((value: string) => {
    const n = Number(value);
    setPicked({ size: n, from: config.pageSize });
    config.onPageSizeChange?.(n);
    setPage(1);
  });
  const setColState = (next: TableColumnState) => {
    setColStateState(next);
    config.onColumnStateChange?.(next);
  };
  const widthOf = (c: Col): number | undefined => colState.widths?.[c.key] ?? (typeof c.width === 'number' ? c.width : undefined);

  // Selection: Shift picks the span from the last row picked.
  const selection = config.selection ?? 'none';
  const selectedKeys = React.useMemo(() => new Set(selected), [selected]);
  const visibleKeys = React.useMemo(() => {
    if (selection !== 'multiple' || source) return [];
    if (flat) return shown.map((i) => keyOf(rows[i], i));
    const keys: string[] = [];
    for (const entry of entries) {
      if (entry.kind === 'row') keys.push(keyOf(rows[entry.index], entry.index));
    }
    return keys;
  }, [selection, source, flat, shown, entries, rows, config.rowKey]);
  const boxState = React.useMemo(() => {
    if (!visibleKeys.length || !selectedKeys.size) return 'none';
    let count = 0;
    for (const key of visibleKeys) if (selectedKeys.has(key)) count++;
    if (count === visibleKeys.length) return 'all';
    return count ? 'some' : 'none';
  }, [visibleKeys, selectedKeys]);
  const toggleAll = () => {
    const visible = new Set(visibleKeys);
    setSelected(boxState === 'all' ? selected.filter((k) => !visible.has(k)) : [...new Set([...selected, ...visible])]);
  };
  React.useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = boxState === 'some';
  });
  const toggleRow = (key: string, span: boolean) => {
    if (selection === 'single') return setSelected(selectedKeys.has(key) ? [] : [key]);
    const from = span && anchor.current !== null ? visibleKeys.indexOf(anchor.current) : -1;
    const to = from < 0 ? -1 : visibleKeys.indexOf(key);
    if (to >= 0) {
      const keys = visibleKeys.slice(Math.min(from, to), Math.max(from, to) + 1);
      setSelected([...new Set([...selected, ...keys])]);
    } else setSelected(selectedKeys.has(key) ? selected.filter((k) => k !== key) : [...selected, key]);
    anchor.current = key;
  };

  // Editing
  const startEdit = (row: Row, c: Col, rowKey: string) => {
    const can = typeof c.editable === 'function' ? c.editable(row) : c.editable;
    if (!can || !config.onCellEdit) return;
    setEditError(null);
    editId.current++;
    setEditing({ rowKey, key: c.key });
  };
  const commitEdit = (row: Row, c: Col, rowKey: string, value: unknown) => {
    const attempt = ++editId.current;
    const previous = c.read(row);
    if (value === previous || (toText(value) === toText(previous) && typeof value === typeof previous)) {
      setEditing(null);
      return;
    }
    const problem = c.validate?.(value, row);
    if (problem) {
      setEditError(problem);
      return;
    }
    const finish = (ok: unknown) => {
      if (attempt !== editId.current) return;
      if (ok === false) setEditError(L.notSaved ?? 'Not saved');
      else {
        setEditing(null);
        setEditError(null);
        moveFocus.current = true;
      }
    };
    try {
      const res = config.onCellEdit?.({ row, rowKey, key: c.key, value, previous });
      if (res && typeof (res as Promise<unknown>).then === 'function') (res as Promise<unknown>).then(finish, () => finish(false));
      else finish(res);
    } catch {
      setEditError(L.notSaved ?? 'Not saved');
    }
  };

  // Columns: resize, reorder
  const snapshotWidths = (): Record<string, number> => {
    const out: Record<string, number> = { ...colState.widths };
    tableRef.current?.querySelectorAll<HTMLElement>('thead th[data-key]').forEach((th) => {
      const k = th.dataset.key!;
      out[k] ??= th.offsetWidth;
    });
    return out;
  };
  const resizeTo = (c: Col, width: number, widths = colState.widths ?? {}) => setColState({ ...colState, widths: { ...widths, [c.key]: clampWidth(width, c.minWidth ?? 64, c.maxWidth) } });
  const onResizeStart = (c: Col) => (event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const th = handle.closest('th') as HTMLElement;
    const widths = snapshotWidths();
    const startX = event.clientX;
    const startW = th.offsetWidth;
    const flip = ctx.dir === 'rtl' ? -1 : 1;
    trackPointer(event, (e) => resizeTo(c, startW + (e.clientX - startX) * flip, widths));
  };
  const reorder = (from: string, to: string, after: boolean) => {
    if (from === to) return;
    const keys = columns.map((c) => c.key);
    const fromAt = keys.indexOf(from);
    let toAt = keys.indexOf(to) + (after ? 1 : 0);
    if (fromAt < toAt) toAt--;
    const next = moveItem(keys, fromAt, toAt);
    const order = [...next, ...resolved.map((c) => c.key).filter((k) => !next.includes(k))];
    setColState({ ...colState, order });
    setAnnounce(`${resolved.find((c) => c.key === from)?.title}: ${toAt + 1} of ${keys.length}`);
  };

  // Formatting
  const formatters = React.useMemo(() => {
    const out = new Map<string, (v: unknown, row: Row) => React.ReactNode>();
    for (const c of resolved) {
      if (typeof c.format === 'function') {
        out.set(c.key, c.format as (v: unknown, row: Row) => React.ReactNode);
        continue;
      }
      const opts = c.format && typeof c.format === 'object' ? c.format : undefined;
      if (c.type === 'number') {
        const nf = new Intl.NumberFormat(undefined, opts as Intl.NumberFormatOptions);
        out.set(c.key, (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '' : nf.format(Number(v))));
      } else if (c.type === 'date') {
        const dates = opts as Intl.DateTimeFormatOptions | undefined;
        const individual = dates && Object.keys(dates).some((key) =>
          ['weekday', 'era', 'year', 'month', 'day', 'hour', 'minute', 'second', 'fractionalSecondDigits', 'dayPeriod', 'timeZoneName'].includes(key));
        const day = new Intl.DateTimeFormat(undefined, { dateStyle: individual ? undefined : 'medium', timeZone: 'UTC', ...dates });
        const at = new Intl.DateTimeFormat(undefined, { dateStyle: individual ? undefined : 'medium', timeStyle: individual ? undefined : 'short', ...dates });
        out.set(c.key, (v) => {
          if (v === null || v === undefined || v === '') return '';
          const dateInput = typeof v === 'string' && v.length === 10 ? v + 'T00:00:00Z' : (v as string | number);
          const d = v instanceof Date ? v : new Date(dateInput);
          if (Number.isNaN(d.getTime())) return toText(v);
          return typeof v === 'string' && v.length === 10 ? day.format(d) : at.format(d);
        });
      } else if (c.type === 'boolean') out.set(c.key, (v) => {
        if (v === null || v === undefined) {
          return '';
        }
        if (v) {
          return 'Yes';
        }
        return 'No';
      });
      else if (c.options) {
        const labels = new Map(optionsOf(c).map((o) => [o.value, o.label]));
        out.set(c.key, (v) => labels.get(toText(v)) ?? toText(v));
      } else out.set(c.key, (v) => toText(v));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved]);
  const total = (c: Col, indices: readonly number[]): React.ReactNode => {
    if (!c.aggregate) return null;
    if (typeof c.aggregate === 'function') return c.aggregate(indices.map((i) => rows[i]));
    const n = aggregate(rows, indices, c.read, c.aggregate, c.type);
    if (Number.isNaN(n)) return '';
    return c.aggregate === 'count' || c.aggregate === 'countDistinct' ? new Intl.NumberFormat().format(n) : formatters.get(c.key)!(n, {});
  };

  // The grid's keyboard (interactive tables)
  const editableAny = resolved.some((c) => c.editable);
  // Rows drag only while the view is the data's own order: no sort, filter, search, group or tree.
  const canReorderRows = !!config.reorderableRows && !!config.onRowReorder && !source && !tree && !groupRead;
  const orderIsData = !sorts.length && !search && !filters.some((f) => !filterIsBlank(f));
  const grid = virtual || selection !== 'none' || !!config.onRowAction || hasDetail || !!tree || editableAny || !!groupRead || !!config.reorderableColumns || !!config.resizableColumns || canReorderRows;
  const leads: Lead[] = [...(canReorderRows ? (['handle'] as const) : []), ...(selection !== 'none' ? (['select'] as const) : []), ...(hasDetail ? (['expand'] as const) : [])];
  const leadAt = (name: Lead) => leads.indexOf(name);
  const lead = leads.length;
  const moveRow = (from: number, to: number) => {
    if (from === to || !config.onRowReorder) return;
    const next = moveItem(rows as Row[], from, to);
    config.onRowReorder({ row: rows[from], rowKey: keyOf(rows[from], from), from, to, rows: next } as never);
    setAnnounce(`${toText(columns[0]?.read(rows[from]))}: ${to + 1} of ${rows.length}`);
  };
  const startRowResize = (event: React.PointerEvent<HTMLElement>, heightKey: string) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const tr = event.currentTarget.closest('tr');
    if (!tr) return;
    const y = event.clientY;
    const height = tr.offsetHeight;
    tr.dataset.resizing = '';
    trackPointer(event, (e) => {
      const size = Math.max(rowHeight * 0.75, Math.round(height + e.clientY - y));
      setRowHeights((m) => ({ ...m, [heightKey]: size }));
    }, () => delete tr.dataset.resizing);
  };
  const startRowDrag = (event: React.PointerEvent<HTMLElement>, index: number) => {
    if (!orderIsData || event.button !== 0) return;
    event.preventDefault();
    const doc = event.currentTarget.ownerDocument;
    let target: { over: number; after: boolean } | null = null;
    trackPointer(event, (e) => {
      const tr = doc.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('tr[data-index]');
      if (!tr || !tableRef.current?.contains(tr)) return;
      const box = tr.getBoundingClientRect();
      target = { over: Number(tr.dataset.index), after: e.clientY > box.top + box.height / 2 };
      setRowDrag({ from: index, ...target });
    }, (commit) => {
      setRowDrag(null);
      if (!commit || !target) return;
      const to = target.over + Number(target.after);
      moveRow(index, index < to ? to - 1 : to);
    });
    setRowDrag({ from: index, over: index, after: false });
  };
  const cellCount = lead + columns.length;
  React.useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    tableRef.current?.querySelector<HTMLElement>(`[data-r="${focus.r}"][data-c="${focus.c}"]`)?.focus();
  });
  const go = (r: number, c: number, from = r) => {
    let rr = Math.max(-1, Math.min(count - 1, r));
    // Detail panels are not cells: step over them in the direction of travel.
    const step = rr >= from ? 1 : -1;
    while (rr >= 0 && rr < count && entryAt(rr).kind === 'detail') rr += step;
    if (rr >= count || rr < -1) rr = from;
    const cc = Math.max(0, Math.min(cellCount - 1, c));
    setFocus({ r: rr, c: cc });
    moveFocus.current = true;
    if (rr >= 0) vr.scrollToRow(rr);
  };
  const rowAction = (r: number, c: number, col: Col | undefined, event: React.KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    const mod = event.ctrlKey || event.metaKey;
    const e = entryAt(r);
    const row = rowOf(e);
    const rowKey = keyOfEntry(e);
    if (e.kind === 'group' && (key === 'Enter' || key === ' ')) toggleGroup(e.group.key);
    else if (!row || e.kind === 'detail') return false;
    else if (key === ' ' && selection !== 'none') toggleRow(rowKey, event.shiftKey);
    else if ((key === 'Enter' || key === 'F2') && col && col.editable && config.onCellEdit) startEdit(row, col, rowKey);
    else if (key === 'Enter' && hasDetail && c === leadAt('expand')) toggleExpanded(rowKey);
    else if (key === 'Enter' && tree && e.kind === 'row' && tree.children[e.index] > 0 && c === lead) toggleExpanded(rowKey);
    else if (key === 'Enter' && config.onRowAction) config.onRowAction(row, event);
    else if (mod && key.toLowerCase() === 'c' && col) void navigator.clipboard?.writeText(toText(col.read(row))).catch(() => undefined);
    else return false;
    return true;
  };

  const headerAction = (c: number, col: Col, target: HTMLElement, event: React.KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    const flip = ctx.dir === 'rtl' ? -1 : 1;
    const mod = event.ctrlKey || event.metaKey;
    if ((key === 'Enter' || key === ' ') && sortable(col)) {
      setSort(nextSorts(sorts, col.key, event.shiftKey && config.multiSort !== false));
      return true;
    }
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return false;
    const dir = (key === 'ArrowRight' ? 1 : -1) * flip;
    if (mod && event.shiftKey && config.reorderableColumns) {
      const at = c - lead + dir;
      if (at >= 0 && at < columns.length) {
        reorder(col.key, columns[at].key, dir > 0);
        go(-1, c + dir);
      }
      return true;
    }
    if (!event.altKey || !resizable(col)) return false;
    resizeTo(col, target.offsetWidth + 16 * dir, snapshotWidths());
    return true;
  };

  const onGridKey = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!grid || editing) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-c]');
    if (!target || target !== event.target) return;
    const r = Number(target.dataset.r);
    const c = Number(target.dataset.c);
    const flip = ctx.dir === 'rtl' ? -1 : 1;
    const mod = event.ctrlKey || event.metaKey;
    const col = columns[c - lead];
    const page = Math.max(1, Math.floor(((scroller.current?.clientHeight ?? 400) - headerHeight) / rowHeight) - 1);
    const key = event.key;
    let used = true;
    if (r === -1 && col && headerAction(c, col, target, event)) return event.preventDefault();
    if (key === 'ArrowRight') go(r, c + flip);
    else if (key === 'ArrowLeft') go(r, c - flip);
    else if (key === 'ArrowDown') go(r + 1, c, r);
    else if (key === 'ArrowUp') go(r - 1, c, r);
    else if (key === 'Home') go(mod ? 0 : r, 0);
    else if (key === 'End') go(mod ? count - 1 : r, cellCount - 1);
    else if (key === 'PageDown') go(r + page, c);
    else if (key === 'PageUp') go(Math.max(0, r - page), c);
    else used = r >= 0 && rowAction(r, c, col, event);
    if (used) event.preventDefault();
  };

  // Edges that hide rows or columns: attributes on the scroller, no re-render
  useIsomorphicLayoutEffect(() => {
    const el = scroller.current;
    if (!el || (config.scrollIndicator ?? 'shadow') === 'none') return;
    return watchScrollEdges(el);
  }, [config.scrollIndicator]);

  // Column menus
  const anySortable = resolved.some((c) => c.sortable ?? !!config.sortable);
  const anyFilterable = resolved.some((c) => c.filterable ?? !!config.filterable);
  const filterRowMode = config.filterMode === 'row';
  const groupable = (c: Col) => !source && !tree && (c.groupable ?? !!config.groupable);
  const menus = config.columnMenu ?? (anySortable || (anyFilterable && !filterRowMode) || resolved.some(groupable) || !!config.toolbar);
  const headerOf = (key: string) => tableRef.current?.querySelector<HTMLElement>(`thead th[data-key="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key}"]`) ?? null;
  const pinColumn = (key: string, pin: 'start' | 'end' | undefined) => setColState({ ...colState, pinned: { ...colState.pinned, [key]: pin } });
  const showColumn = (key: string, on: boolean) => {
    const next = new Set(hidden);
    if (on) next.delete(key);
    else next.add(key);
    setColState({ ...colState, hidden: [...next] });
  };
  /** A filter in a few words, for its chip. */
  const describeFilter = (f: GridFilter): string => {
    const c = resolved.find((x) => x.key === f.key);
    const show = (v: unknown) => {
      if (v === '' || v === null || v === undefined) return L.blanks ?? '(Blanks)';
      try {
        const shownAs = c && typeof c.format !== 'function' ? formatters.get(c.key)?.(v, {}) : null;
        return typeof shownAs === 'string' && shownAs ? shownAs : toText(v);
      } catch {
        return toText(v);
      }
    };
    const defaultOperator = () => {
      if (Array.isArray(f.value)) return 'in' as const;
      if (c?.type === 'text' || !c) return 'contains' as const;
      return 'equals' as const;
    };
    const op = f.op ?? (defaultOperator());
    if (op === 'empty') return L.operators?.empty ?? 'is empty';
    if (op === 'notEmpty') return L.operators?.notEmpty ?? 'is not empty';
    if (op === 'between') {
      const [a, b] = (f.value as unknown[]) ?? [];
      return `${a === '' || a === undefined ? '…' : show(a)} – ${b === '' || b === undefined ? '…' : show(b)}`;
    }
    if (op === 'in' || op === 'notIn') {
      const list = Array.isArray(f.value) ? f.value : [f.value];
      const text = list.slice(0, 2).map(show).join(', ') + (list.length > 2 ? ` +${list.length - 2}` : '');
      return op === 'notIn' ? `≠ ${text}` : text;
    }
    const sign: Record<string, string> = { gt: '> ', gte: '≥ ', lt: '< ', lte: '≤ ', notEquals: '≠ ', notContains: '≠ ', startsWith: '', endsWith: '', contains: '', equals: '' };
    return `${sign[op] ?? ''}${show(f.value)}${op === 'startsWith' ? '…' : ''}`;
  };

  // State for render overrides and the root
  const state: TableState = { variant: config.variant ?? 'card', size: config.size ?? ctx.size, tone: config.tone ?? ctx.tone, density, loading: !!config.loading, sort: sorts, filters, search };
  const getRootProps = (props?: PropsBag): PropsBag =>
    mergeProps(
      {
        ...radiusProps(config.radius),
        ref: rootRef,
        'data-variant': state.variant,
        'data-density': density,
        'data-size': state.size,
        'data-tone': state.tone,
        'data-striped': dataAttr(config.striped),
        'data-lines': config.lines ?? 'rows',
        'data-hoverable': dataAttr(config.hoverable !== false),
        'data-scroll-indicator': config.scrollIndicator ?? 'shadow',
        'data-sticky': dataAttr(config.stickyHeader || virtual),
        'data-virtual': dataAttr(virtual),
        'data-grid': dataAttr(grid),
        'data-loading': dataAttr(state.loading),
        'data-animate': dataAttr(!ctx.disableAnimation),
        'data-unstyled': dataAttr(config.unstyled),
      },
      props,
    );

  const exportCsv = () => {
    let list: readonly number[];
    if (source) {
      list = [];
    } else if (tree) {
      list = shown;
    } else {
      list = ordered;
    }
    return toCsv(rows, list, columns.map((c) => ({ header: c.title, value: c.read })));
  };
  const downloadCsv = (name?: string) => {
    const tableName = typeof config.label === 'string' ? config.label : 'table';
    const file = name ?? (typeof config.toolbar === 'object' && typeof config.toolbar.export === 'string' ? config.toolbar.export : `${tableName}.csv`);
    const url = URL.createObjectURL(new Blob([exportCsv()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.endsWith('.csv') ? file : `${file}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const render = (rootProps?: TableRootProps): React.ReactElement => {
    const cls = (name: string) => (config.unstyled ? undefined : name);
    const slot = (name: TableSlot, content: React.ReactNode, tag: string, own: PropsBag = {}) =>
      renderSlot(config, name, slotProps(config, name, { className: cls(`pinfold-table__${name}`), ...own }), state, content, (p, c) => React.createElement(tag, p, c));
    const vars = dimensionVars('table', config.dimensions);
    const fixedLayout = virtual || !!config.resizableColumns || resolved.some((c) => (colState.pinned && c.key in colState.pinned ? colState.pinned[c.key] : c.pinned) || c.width !== undefined || colState.widths?.[c.key] !== undefined);
    const root = slotProps(
      config,
      'root',
      getRootProps(mergeProps({ className: config.unstyled ? config.className : cn('pinfold pinfold-table', config.className), style: vars || config.style ? { ...vars, ...config.style } : undefined, 'data-fixed': dataAttr(fixedLayout) }, rootProps)),
    );
    const name = typeof config.label === 'string' ? config.label : 'Table';
    const tabFor = (r: number, c: number) => {
      if (grid) {
        if (focus.r === r && focus.c === c) {
          return 0;
        }
        return -1;
      }
      return undefined;
    };
    const cellNav = (r: number, c: number) => (grid ? { 'data-r': r, 'data-c': c, tabIndex: tabFor(r, c), onFocus: () => (focus.r !== r || focus.c !== c) && setFocus({ r, c }) } : {});

    // Pinned columns stick: start ones after the utility columns, end ones from the end.
    const fixed = virtual || !!config.resizableColumns || columns.some((c) => pins[c.key] || widthOf(c) !== undefined || typeof c.width === 'string');
    // In a fixed layout every column has a basis: its width, else one that suits its type; text shares what is left.
    const basis = (c: Col): number | undefined => widthOf(c) ?? (pins[c.key] ? 160 : TYPE_WIDTH[c.type]);
    const widths = columns.map((c) => basis(c) ?? 0);
    const offsets = pinOffsets(columns.map((c) => basis(c) ?? 160), columns.map((c) => pins[c.key]));
    const anyStart = columns.some((c) => pins[c.key] === 'start');
    const leadWidth = leads.reduce((sum, name) => sum + LEAD_WIDTH[name], 0);
    const leadOffset = (name: Lead) => leads.slice(0, leadAt(name)).reduce((sum, n) => sum + LEAD_WIDTH[n], 0);
    const stick = (c: Col, i: number): React.CSSProperties | undefined => {
      const pin = pins[c.key];
      if (!pin) return undefined;
      return pin === 'start' ? { insetInlineStart: offsets[i]! + leadWidth } : { insetInlineEnd: offsets[i]! };
    };
    const known = widths.reduce((a, w) => a + w, 0) + leadWidth;
    const allKnown = columns.every((c) => widthOf(c) !== undefined);
    const tableStyle: React.CSSProperties | undefined = fixed ? { tableLayout: 'fixed', inlineSize: allKnown ? known : '100%', minInlineSize: known + columns.filter((c) => basis(c) === undefined).length * 160 } : undefined;
    const lastPinStart = columns.reduce((at, c, i) => (pins[c.key] === 'start' ? i : at), -1);
    const firstPinEnd = columns.findIndex((c) => pins[c.key] === 'end');
    const pinAttrs = (c: Col, i: number) => ({ 'data-pinned': pins[c.key], 'data-pin-edge': dataAttr(i === lastPinStart || i === firstPinEnd), style: stick(c, i) });
    // Utility columns stay with start-pinned columns.
    const leadPin = (name: Lead) => (anyStart ? { 'data-pinned': 'start', style: { insetInlineStart: leadOffset(name) } } : {});
    const leadCell = (name: Lead, tag: 'td' | 'th', r: number, content: React.ReactNode, extra: PropsBag = {}) =>
      React.createElement(tag, { key: name, className: cn(cls('pinfold-table__lead'), name === 'select' ? cls('pinfold-table__select') : undefined), 'data-lead': name, ...(tag === 'th' ? { scope: 'col' } : {}), ...leadPin(name), ...(r >= -1 ? cellNav(r, leadAt(name)) : {}), ...extra }, content);

    // Toolbar
    const tb = config.toolbar === true ? { search: true, columns: true } : config.toolbar || null;
    const active = filters.filter((f) => !filterIsBlank(f));
    const chips =
      tb && tb.chips !== false && active.length
        ? slot(
            'chips',
            <>
              {active.map((f) => {
                const title = resolved.find((c) => c.key === f.key)?.title ?? f.key;
                return (
                  <span key={f.key} className={cls('pinfold-table__chip')}>
                    <button type="button" className={cls('pinfold-table__chipText')} onClick={() => setMenuKey(f.key)} disabled={undefined} aria-label={`${title}: ${describeFilter(f)}`}>
                      <b>{title}</b> {describeFilter(f)}
                    </button>
                    <button type="button" className={cls('pinfold-table__chipRemove')} aria-label={`${L.clearFilter ?? 'Clear filter'}: ${title}`} onClick={() => setFilter(f.key, undefined)}>
                      {ICON.close}
                    </button>
                  </span>
                );
              })}
              {active.length > 1 ? (
                <button type="button" className={cls('pinfold-table__chipClear')} onClick={() => setFilters([])}>
                  {L.clearFilters ?? 'Clear all'}
                </button>
              ) : null}
            </>,
            'div',
            { role: 'group', 'aria-label': 'Filters' },
          )
        : null;
    const renderToolbar = () => {
      if (!tb) return null;
      const columnsButtonProps = { ref: columnsButton, type: 'button' as const, 'aria-haspopup': 'dialog' as const, 'aria-expanded': columnsOpen, onClick: () => setColumnsOpen(!columnsOpen) };
      const parts = {
        search:
          tb.search !== false ? (
            <span className={cls('pinfold-table__searchBox')}>
              {slot('search', null, PausedInput as unknown as string, {
                type: 'search',
                tone: state.tone,
                startContent: ICON.search,
                'aria-label': L.search ?? 'Search',
                placeholder: L.search ?? 'Search',
                value: search,
                onCommit: setSearch,
              })}
            </span>
          ) : null,
        selected: selection !== 'none' && selected.length ? <span className={cls('pinfold-table__selectedCount')}>{L.selectedCount ? L.selectedCount(selected.length) : `${selected.length} selected`}</span> : null,
        columns:
          tb.columns !== false ? (
            <button {...columnsButtonProps} className={cls('pinfold-table__tool')}>
              {ICON.columns}
              <span>{L.columns ?? 'Columns'}</span>
            </button>
          ) : null,
        export: tb.export ? (
          <button type="button" className={cls('pinfold-table__tool')} onClick={() => downloadCsv()}>
            {ICON.download}
            <span>{L.export ?? 'Export CSV'}</span>
          </button>
        ) : null,
      };
      return slot(
        'toolbar',
        tb.render ? (
          tb.render({ search, setSearch, selectedCount: selected.length, filters: active, clearFilters: () => setFilters([]), columnsButtonProps, exportCsv, downloadCsv, parts })
        ) : (
          <>
            {parts.search}
            {parts.selected}
            {tb.start}
            <span className={cls('pinfold-table__tools')}>
              {parts.columns}
              {parts.export}
              {tb.end}
            </span>
          </>
        ),
        'div',
        { role: 'toolbar', 'aria-label': `${name} tools`, 'aria-controls': `${base}-table` },
      );
    };
    const toolbar = renderToolbar();

    // Head
    const headerCells = columns.map((c, i) => {
      const at = sorts.findIndex((s) => s.key === c.key);
      const sort = at >= 0 ? sorts[at] : null;
      const filter = filters.find((f) => f.key === c.key) ?? null;
      const label = typeof c.header === 'function' ? c.header({ column: c, sort: sort ? { direction: sort.direction, index: at } : null, filter }) : c.header ?? c.title;
      const ci = lead + i;
      let indicator;
      if (sort) {
        if (sort.direction === 'ascending') {
          indicator = SORT_UP;
        } else {
          indicator = SORT_DOWN;
        }
      } else {
        indicator = SORT_BOTH;
      }
      const press = (event: React.MouseEvent) => setSort(nextSorts(sorts, c.key, event.shiftKey && config.multiSort !== false));
      const columnDropSide = () => {
        if (drag?.over === c.key && drag.key !== c.key) {
          if (drag.after) return 'after' as const;
          return 'before' as const;
        }
        return undefined;
      };
      const dragProps = config.reorderableColumns
        ? {
            draggable: true,
            onDragStart: (e: React.DragEvent) => {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', c.key);
              dragKey.current = c.key;
              setDrag({ key: c.key });
            },
            onDragOver: (e: React.DragEvent<HTMLElement>) => {
              const from = dragKey.current;
              if (!from) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              const after = (e.clientX - box.left > box.width / 2) !== (ctx.dir === 'rtl');
              if (drag?.over !== c.key || drag?.after !== after) setDrag({ key: from, over: c.key, after });
            },
            onDrop: (e: React.DragEvent<HTMLElement>) => {
              e.preventDefault();
              const from = dragKey.current;
              const box = e.currentTarget.getBoundingClientRect();
              const after = (e.clientX - box.left > box.width / 2) !== (ctx.dir === 'rtl');
              if (from) reorder(from, c.key, after);
              dragKey.current = null;
              setDrag(null);
            },
            onDragEnd: () => {
              dragKey.current = null;
              setDrag(null);
            },
            'data-drop': columnDropSide(),
          }
        : {};
      const sortDirection = () => {
        if (sort) return sort.direction;
        if (sortable(c)) return 'none' as const;
        return undefined;
      };
      const menuIcon = filter && !filterIsBlank(filter) ? ICON.funnel : ICON.more;
      return (
        <React.Fragment key={c.key}>
          {slot(
            'header',
            <>
              {sortable(c)
                ? slot(
                    'sort',
                    <>
                      <span className={cls('pinfold-table__title')}>{label}</span>
                      <span className={cls('pinfold-table__sortIcon')}>{indicator}</span>
                      {sort && sorts.length > 1 ? <span className={cls('pinfold-table__sortIndex')}>{at + 1}</span> : null}
                    </>,
                    'button',
                    // A button does not start a drag by itself: it takes part in reordering explicitly.
                    { type: 'button', tabIndex: grid ? -1 : undefined, 'data-direction': sort?.direction, onClick: press, draggable: config.reorderableColumns ? true : undefined },
                  )
                : <span className={cls('pinfold-table__title')}>{label}</span>}
              {menus
                ? slot('menuButton', menuIcon, 'button', {
                    type: 'button',
                    tabIndex: grid ? -1 : undefined,
                    'aria-label': L.columnMenu ? L.columnMenu(c.title) : `${c.title} column`,
                    'aria-haspopup': 'dialog',
                    'aria-expanded': menuKey === c.key,
                    'data-filtered': dataAttr(filter && !filterIsBlank(filter)),
                    'data-open': dataAttr(menuKey === c.key),
                    // Not a drag handle and not a sort press.
                    draggable: false,
                    onClick: (event: React.MouseEvent) => {
                      event.stopPropagation();
                      setMenuKey(menuKey === c.key ? null : c.key);
                    },
                  })
                : null}
              {resizable(c)
                ? slot('resizer', null, 'span', {
                    role: 'separator',
                    'aria-orientation': 'vertical',
                    'aria-label': `${L.resize ?? 'Resize column'} ${c.title}`,
                    'aria-valuenow': widthOf(c),
                    'aria-valuemin': c.minWidth ?? 64,
                    'aria-valuemax': c.maxWidth,
                    // Pointer only: the keyboard resizes from the header (Alt + arrows), so the handle is a plain separator.
                    onPointerDown: onResizeStart(c),
                    onDoubleClick: () => {
                      // Fit the widest drawn cell of this column.
                      let w = 64;
                      tableRef.current?.querySelectorAll<HTMLElement>(`[data-col="${CSS.escape(c.key)}"] > *`).forEach((el) => (w = Math.max(w, el.scrollWidth + 28)));
                      resizeTo(c, w, snapshotWidths());
                    },
                    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
                      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                      e.preventDefault();
                      const th = e.currentTarget.closest('th') as HTMLElement;
                      resizeTo(c, th.offsetWidth + (e.key === 'ArrowRight' ? 16 : -16) * (ctx.dir === 'rtl' ? -1 : 1), snapshotWidths());
                    },
                  })
                : null}
            </>,
            'th',
            {
              [ITEM]: { column: c } satisfies TableItemContext<Row>,
              scope: 'col',
              'data-key': c.key,
              'data-align': c.align === 'start' ? undefined : c.align,
              'data-sorted': sort ? '' : undefined,
              'data-filtered': dataAttr(filter && !filterIsBlank(filter)),
              'data-menu': dataAttr(menus),
              'aria-sort': sortDirection(),
              ...pinAttrs(c, i),
              ...cellNav(-1, ci),
              ...dragProps,
            },
          )}
        </React.Fragment>
      );
    });
    const filterRow = filterRowMode && columns.some(filterable) ? (
      <tr className={cls('pinfold-table__filters')}>
        {leads.map((name) => leadCell(name, 'td', -2, null))}
        {columns.map((c, i) => {
          const filter = filters.find((f) => f.key === c.key) ?? null;
          const label = L.filter ? L.filter(c.title) : `Filter ${c.title}`;
          const setter = (value: unknown, op?: GridFilterOp) => setFilter(c.key, value, op);
          const renderFilter = () => {
            if (!filterable(c)) return null;
            if (c.filter) {
              return (
                c.filter({ column: c, filter, setFilter: setter })
              );
            }
            return (
              <FilterControl
                type={c.type}
                tone={state.tone}
                label={label}
                filter={filter}
                options={optionsOf(c)}
                setFilter={setter}
                className={cls}
                labels={{ any: 'Any', yes: 'Yes', no: 'No', from: 'from', to: 'to', placeholder: 'Filter…' }}
              />
            );
          };
          return (
            <React.Fragment key={c.key}>
              {slot(
                'filter',
                renderFilter(),
                'td',
                { [ITEM]: { column: c } satisfies TableItemContext<Row>, ...pinAttrs(c, i) },
              )}
            </React.Fragment>
          );
        })}
      </tr>
    ) : null;
    const head = slot(
      'head',
      <>
        <tr aria-rowindex={virtual ? 1 : undefined}>
          {leads.map((name) => {
            const leadLabel = () => {
              if (name === 'select') return 'Select' as const;
              if (name === 'expand') return L.expand ?? 'Show details';
              return L.reorder ?? 'Drag to reorder';
            };
            return leadCell(
              name,
              'th',
              -1,
              name === 'select' && selection === 'multiple' && !source ? (
                <CheckMark
                  ref={headerBox}
                  tone={state.tone}
                  tabIndex={grid ? -1 : undefined}
                  aria-label={L.selectAll ?? 'Select all rows'}
                  checked={boxState === 'all'}
                  disabled={!visibleKeys.length}
                  onChange={toggleAll}
                />
              ) : (
                <span style={VISUALLY_HIDDEN}>{leadLabel()}</span>
              ),
            );
          },
          )}
          {headerCells}
        </tr>
        {filterRow}
      </>,
      'thead',
      { ref: thead },
    );

    // Body
    const span = cellCount;
    const expandButton = (rowCtx: TableRowContext<Row>, rowKey: string, open: boolean, controls: string | undefined) =>
      slot('expand', typeof config.expandIcon === 'function' ? config.expandIcon(rowCtx) : config.expandIcon ?? CHEVRON, 'button', {
        type: 'button',
        tabIndex: grid ? -1 : undefined,
        'aria-label': L.expand ?? 'Show details',
        'aria-expanded': open,
        'aria-controls': open ? controls : undefined,
        'data-open': dataAttr(open),
        onClick: (event: React.MouseEvent) => {
          event.stopPropagation();
          toggleExpanded(rowKey);
        },
      });
    // A table under a row: it wears this table's look unless its own config says otherwise.
    const subConfig = (row: Row): React.ReactNode => {
      const sub = config.subTable?.(row);
      if (!sub) return null;
      return <SubTable config={{ variant: 'plain', density, size: state.size, tone: state.tone, lines: config.lines, striped: config.striped, hideLabel: true, ...sub } as TableConfig<Row>} />;
    };
    const rowDropSide = rowDrag?.after ? 'after' : 'before';
    const drawRow = (e: Entry, r: number): React.ReactNode => {
      const height = virtual ? sizes.size(r) : undefined;
      if (e.kind === 'group') {
        const g = e.group;
        const shut = collapsed.includes(g.key);
        const value = groupCol ? formatters.get(groupCol.key)!(g.value, rows[g.indices[0]]) : toText(g.value);
        const item: TableItemContext<Row> = { group: { key: g.key, value: g.value, count: g.indices.length, collapsed: shut } };
        return (
          <React.Fragment key={`g:${g.key}`}>
            {slot(
              'group',
              <>
                {columns.map((c, i) => {
                  const first = i === 0;
                  return (
                    <td
                      key={c.key}
                      colSpan={first ? lead + 1 : undefined}
                      className={cls('pinfold-table__cell')}
                      data-align={!first && c.align !== 'start' ? c.align : undefined}
                      {...pinAttrs(c, i)}
                      {...(first ? cellNav(r, 0) : {})}
                    >
                      {first ? (
                        <button
                          type="button"
                          tabIndex={grid ? -1 : undefined}
                          className={cls('pinfold-table__groupToggle')}
                          aria-expanded={!shut}
                          onClick={() => toggleGroup(g.key)}
                        >
                          {CHEVRON}
                          <span>{value || '—'}</span>
                          <span className={cls('pinfold-table__groupCount')}>{g.indices.length}</span>
                        </button>
                      ) : (
                        total(c, g.indices)
                      )}
                    </td>
                  );
                })}
              </>,
              'tr',
              { [ITEM]: item, 'data-group': '', 'aria-rowindex': virtual ? r + 2 : undefined, style: height ? { blockSize: height } : undefined },
            )}
          </React.Fragment>
        );
      }
      const row = rowOf(e);
      const index = e.kind === 'remote' ? e.pos : e.index;
      const rowKey = keyOfEntry(e);
      if (e.kind === 'detail')
        return (
          <React.Fragment key={`d:${rowKey}`}>
            {slot(
              'detail',
              <td colSpan={span}>
                <div
                  className={cls('pinfold-table__detailBody')}
                  ref={(el) => {
                    // Virtual tables need the panel's real height for the rows below it.
                    if (!el || !virtual) return;
                    const h = el.offsetHeight + 1;
                    if (detailHeights[rowKey] !== h) setDetailHeights((m) => ({ ...m, [rowKey]: h }));
                  }}
                >
                  {config.renderDetail?.(row as Row)}
                  {subConfig(row as Row)}
                </div>
              </td>,
              'tr',
              { [ITEM]: { row, rowKey, rowIndex: e.pos, expanded: true } satisfies TableItemContext<Row>, id: `${base}-detail-${rowKey}`, 'aria-rowindex': virtual ? r + 2 : undefined },
            )}
          </React.Fragment>
        );
      if (!row) {
        const block = Math.floor(r / blockSize);
        if (failedBlocks.current.has(block)) {
          return (
            <tr key={r} aria-rowindex={r + 2} style={{ blockSize: height }}>
              <td colSpan={span}>
                {r === Math.max(start, block * blockSize) && (
                  <button type="button" onClick={() => { failedBlocks.current.delete(block); refresh(); }}>
                    {L.retry ?? 'Load failed. Retry'}
                  </button>
                )}
              </td>
            </tr>
          );
        }
        // A server row still on its way.
        return (
          <tr key={`p:${index}`} aria-rowindex={r + 2} aria-busy="true" style={{ blockSize: height }} className={cls('pinfold-table__pending')}>
            {Array.from({ length: span }, (_, j) => (
              <td key={j} className={cls('pinfold-table__cell')}>
                {slot('loading', null, 'span')}
              </td>
            ))}
          </tr>
        );
      }
      const on = selectedKeys.has(rowKey);
      const open = expandedSet.has(rowKey);
      const depth = tree && e.kind === 'row' ? tree.depth[e.index] : 0;
      const kids = tree && e.kind === 'row' ? tree.children[e.index] : 0;
      const rowCtx: TableRowContext<Row> = { row, rowKey, rowIndex: e.pos, selected: on, expanded: open, depth, expandable: hasDetail || kids > 0 };
      const pos = e.pos;
      const action = config.onRowAction;
      const ownHeight = rowHeights[source ? `#${index}` : rowKey];
      // Row resizing: a strip on the bottom edge of every cell, so the whole row edge is the handle,
      // whatever is pinned, reordered or hidden. Double click goes back to the table's row height.
      const heightKey = source ? `#${index}` : rowKey;
      const resizer = config.resizableRows ? (
        <span
          aria-hidden="true"
          className={cls('pinfold-table__rowResizer')}
          onPointerEnter={(event) => event.currentTarget.closest('tr')?.setAttribute('data-resize-hover', '')}
          onPointerLeave={(event) => event.currentTarget.closest('tr')?.removeAttribute('data-resize-hover')}
          onDoubleClick={(event) => {
            event.stopPropagation();
            setRowHeights((m) => {
              const rest = { ...m };
              delete rest[heightKey];
              return rest;
            });
          }}
          onPointerDown={(event) => startRowResize(event, heightKey)}
        />
      ) : null;
      const withResizer = (node: React.ReactNode) => (resizer ? <>{node}{resizer}</> : node);
      const renderLead = (leadName: Lead) => {
        if (leadName === 'select') {
          return (
            <CheckMark
              type={selection === 'single' ? 'radio' : 'checkbox'}
              tone={state.tone}
              name={selection === 'single' ? `${base}-row` : undefined}
              tabIndex={grid ? -1 : undefined}
              aria-label={L.selectRow ? L.selectRow(toText(columns[0]?.read(row))) : `Select ${toText(columns[0]?.read(row))}`}
              checked={on}
              onChange={() => undefined}
              onClick={(event) => {
                event.stopPropagation();
                toggleRow(rowKey, event.shiftKey);
              }}
            />
          );
        }
        if (leadName === 'expand') {
          return (
            expandButton(rowCtx, rowKey, open, `${base}-detail-${rowKey}`)
          );
        }
        return (
          slot('handle', ICON.grip, 'button', {
            type: 'button',
            tabIndex: grid ? -1 : undefined,
            'aria-label': `${L.reorder ?? 'Drag to reorder'}: ${toText(columns[0]?.read(row))}`,
            'aria-disabled': orderIsData ? undefined : true,
            title: orderIsData ? undefined : 'Clear sorting and filters to reorder rows',
            onKeyDown: (event: React.KeyboardEvent) => {
              if (!orderIsData || !event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
              event.preventDefault();
              event.stopPropagation();
              const to = index + (event.key === 'ArrowDown' ? 1 : -1);
              if (to < 0 || to >= rows.length) return;
              moveRow(index, to);
              setFocus({ r: r + (event.key === 'ArrowDown' ? 1 : -1), c: leadAt('handle') });
              moveFocus.current = true;
            },
            onPointerDown: (event: React.PointerEvent<HTMLElement>) => startRowDrag(event, index),
          })
        );
      };
      return (
        <React.Fragment key={rowKey}>
          {slot(
            'row',
            <>
              {leads.map((leadName) => leadCell(leadName, 'td', r, withResizer(renderLead(leadName))))}
              {columns.map((c, i) => {
                const value = c.read(row);
                const formatted = formatters.get(c.key)!(value, row);
                const isEditing = editing?.rowKey === rowKey && editing.key === c.key;
                const can = !!config.onCellEdit && (typeof c.editable === 'function' ? c.editable(row) : !!c.editable);
                const errorId = `${base}-edit-error`;
                let content: React.ReactNode;
                if (isEditing) {
                  const commit = (v: unknown) => commitEdit(row, c, rowKey, v);
                  const cancel = () => {
                    editId.current++;
                    setEditing(null);
                    setEditError(null);
                    moveFocus.current = true;
                  };
                  content = (
                    <>
                      {typeof c.editor === 'function'
                        ? c.editor({ row, value, column: c, commit, cancel, error: editError })
                        : slot(
                            'editor',
                            <CellEditor type={c.type} editor={c.editor} tone={state.tone} label={`${c.title}`} value={value} options={optionsOf(c)} error={editError} errorId={errorId} commit={commit} cancel={cancel} className={cls('pinfold-table__editorInput')} />,
                            'span',
                          )}
                      {editError ? (
                        <span id={errorId} role="alert" className={cls('pinfold-table__editError')}>
                          {editError}
                        </span>
                      ) : null}
                    </>
                  );
                }
                const cellCtx: TableCellContext<Row> = { row, value, formatted, rowKey, rowIndex: pos, column: c, selected: on, edit: () => startEdit(row, c, rowKey), depth, expanded: open, toggleExpanded: () => toggleExpanded(rowKey) };
                if (!isEditing) content = c.cell ? c.cell(cellCtx) : formatted;
                // Tree rows: the first column indents by depth and carries the toggle.
                if (tree && i === 0)
                  content = (
                    <span className={cls('pinfold-table__tree')} style={{ paddingInlineStart: `calc(${depth} * var(--pinfold-tbl-indent, 1.25rem))` }}>
                      {kids > 0 ? expandButton(rowCtx, rowKey, open, undefined) : <span className={cls('pinfold-table__treeLeaf')} aria-hidden="true" />}
                      <span className={cls('pinfold-table__treeText')}>{content}</span>
                    </span>
                  );
                const extra = typeof c.className === 'function' ? c.className(row) : c.className;
                const ownCell = config.cellProps?.(cellCtx);
                return (
                  <React.Fragment key={c.key}>
                    {slot(
                      'cell',
                      <>
                        {content}
                        {resizer}
                      </>,
                      'td',
                      mergeProps(
                        {
                          [ITEM]: { row, rowKey, rowIndex: pos, column: c, value, selected: on, expanded: open, depth } satisfies TableItemContext<Row>,
                          className: cn(cls('pinfold-table__cell'), extra),
                          'data-col': c.key,
                          'data-align': c.align === 'start' ? undefined : c.align,
                          'data-editable': dataAttr(can),
                          'data-editing': dataAttr(isEditing),
                          ...pinAttrs(c, i),
                          ...cellNav(r, lead + i),
                          ...(can ? { onDoubleClick: () => startEdit(row, c, rowKey) } : null),
                          ...(config.onCellClick ? { onClick: (event: React.MouseEvent) => config.onCellClick!(cellCtx, event) } : null),
                        },
                        ownCell,
                      ),
                    )}
                  </React.Fragment>
                );
              })}
            </>,
            'tr',
            mergeProps({
              [ITEM]: { row, rowKey, rowIndex: pos, selected: on, expanded: open, depth } satisfies TableItemContext<Row>,
              className: cn(cls('pinfold-table__row'), config.rowClassName?.(row, pos)),
              'aria-selected': selection === 'none' ? undefined : on,
              'aria-rowindex': virtual ? r + 2 : undefined,
              'aria-level': tree ? depth + 1 : undefined,
              'aria-expanded': tree && kids > 0 ? open : undefined,
              'data-row-key': rowKey,
              'data-index': index,
              'data-depth': tree ? depth : undefined,
              'data-selected': dataAttr(on),
              'data-expanded': dataAttr(open),
              'data-dragging': dataAttr(rowDrag?.from === index),
              'data-drop': rowDrag?.over === index && rowDrag.from !== index ? rowDropSide : undefined,
              style: ownHeight || height ? { blockSize: ownHeight ?? height } : undefined,
              ...(action
                ? {
                    'data-action': '',
                    tabIndex: grid ? undefined : 0,
                    onClick: (event: React.MouseEvent) => {
                      if ((event.target as HTMLElement).closest('button, input, select, a, [data-editing]')) return;
                      action(row, event);
                    },
                    onKeyDown: grid
                      ? undefined
                      : (event: React.KeyboardEvent) => {
                          if (event.key === 'Enter' && event.target === event.currentTarget) action(row, event);
                        },
                  }
                : null),
            }, config.rowProps?.(rowCtx)),
          )}
        </React.Fragment>
      );
    };
    const renderBody = () => {
      if (!count && config.loading)
        return Array.from({ length: Math.min(pageSize || 5, 5) }, (_, i) => (
          <tr key={i} role="presentation">
            {Array.from({ length: span }, (_, j) => (
              <td key={j} className={cls('pinfold-table__cell')}>
                {slot('loading', null, 'span')}
              </td>
            ))}
          </tr>
        ));
      if (!count)
        return (
          <tr>
            {slot('empty', config.emptyText ?? 'Nothing to show', 'td', { colSpan: span })}
          </tr>
        );
      const list: React.ReactNode[] = [];
      for (let r = start; r < end; r++) list.push(drawRow(entryAt(r), r));
      const spacer = (h: number, key: string) => (h > 0 ? <tr key={key} role="presentation" className={cls('pinfold-table__spacer')} style={{ blockSize: h }}><td colSpan={span} /></tr> : null);
      return (
        <>
          {win ? spacer(win.before, 'before') : null}
          {list}
          {win ? spacer(win.after, 'after') : null}
        </>
      );
    };
    const bodyRows = renderBody();
    const totals = columns.some((c) => c.aggregate) && !source ? (
      slot(
        'totals',
        <tr>
          {leads.map((leadName) => leadCell(leadName, 'td', -2, null))}
          {columns.map((c, i) => (
            <td key={c.key} className={cls('pinfold-table__cell')} data-align={c.align === 'start' ? undefined : c.align} {...pinAttrs(c, i)}>
              {total(c, ordered)}
            </td>
          ))}
        </tr>,
        'tfoot',
      )
    ) : null;

    // Footer: pages, page size, the range
    const rowTotal = source ? srcCount : config.total ?? ordered.length;
    const formatRange = () => {
      const fmtN = new Intl.NumberFormat();
      const paged = pageSize > 0 && !virtual;
      const from = paged ? (current - 1) * pageSize + 1 : 1;
      const to = paged ? Math.min(rowTotal, current * pageSize) : rowTotal;
      if (L.range) return L.range(from, to, rowTotal);
      if (!virtual) return `${fmtN.format(rowTotal ? from : 0)}–${fmtN.format(to)} of ${fmtN.format(rowTotal)}`;
      const unit = rowTotal === 1 ? 'row' : 'rows';
      return `${fmtN.format(rowTotal)} ${unit}`;
    };
    const rangeText = formatRange();
    const renderFooter = () => {
      const showFooter = (pageSize > 0 && !virtual) || virtual || !!config.pageSizes;
      return showFooter
        ? slot(
            'footer',
            <>
              <span className={cls('pinfold-table__info')} aria-live="polite">
                {rangeText}
              </span>
              {config.pageSizes && !virtual ? (
                <div className={cls('pinfold-table__pageSize')}>
                  <span aria-hidden="true">{L.pageSize ?? 'Rows per page'}</span>
                  {renderSlot(
                    config,
                    'pageSize',
                    slotProps(config, 'pageSize', {
                      label: L.pageSize ?? 'Rows per page',
                      value: String(pageSize),
                      options: pageChoices,
                      onChange: chooseSize,
                    }),
                    state,
                    null,
                    (p) => <PageSize {...(p as unknown as SubSelectProps)} tone={state.tone} className={cls('pinfold-table__pageSizeSelect')} />,
                  )}
                </div>
              ) : null}
              {pageSize > 0 && !virtual && pageCount > 1 ? (
                <Pager
                  count={pageCount}
                  page={current}
                  size="sm"
                  variant="ghost"
                  tone={state.tone}
                  loading={state.loading}
                  label={`${name} pages`}
                  onChange={setPage}
                />
              ) : null}
            </>,
            'div',
          )
        : null;
    };
    const footer = renderFooter();

    const content = (
      <>
        {toolbar}
        {chips}
        {slot(
          'scroll',
          slot(
            'table',
            <>
              {slot('caption', config.label, 'caption', config.hideLabel ? { style: VISUALLY_HIDDEN } : {})}
              {fixed ? (
                <colgroup>
                  {leads.map((leadName) => (
                    <col key={leadName} style={{ inlineSize: LEAD_WIDTH[leadName] }} />
                  ))}
                  {columns.map((c) => (
                    <col key={c.key} style={{ inlineSize: px(widthOf(c) ?? (typeof c.width === 'string' ? c.width : basis(c))) }} />
                  ))}
                </colgroup>
              ) : null}
              {head}
              {slot('body', bodyRows, 'tbody')}
              {totals}
            </>,
            'table',
            {
              ref: tableRef,
              id: `${base}-table`,
              role: grid ? 'grid' : undefined,
              style: tableStyle,
              'aria-busy': state.loading || undefined,
              'aria-rowcount': virtual || config.total !== undefined ? rowTotal + 1 : undefined,
              'aria-colcount': grid ? cellCount : undefined,
              'aria-multiselectable': grid && selection === 'multiple' ? true : undefined,
              onKeyDown: onGridKey,
            },
          ),
          'div',
          // Scrolls on its own when wider (or, virtual, taller) than its box; a keyboard user can reach it.
          { ref: scroller, tabIndex: grid ? undefined : 0, role: 'region', 'aria-label': name },
        )}
        {footer}
        {menus
          ? columns.map((c) => {
              if (menuKey !== c.key) return null;
              const filter = filters.find((f) => f.key === c.key) ?? null;
              const at = sorts.findIndex((x) => x.key === c.key);
              const canFilter = filterable(c) && !filterRowMode;
              const setter = (value: unknown, op?: GridFilterOp) => setFilter(c.key, value, op);
              const listed = Array.isArray(c.read(rows[0] ?? {}));
              return (
                <ColumnMenu
                  key={c.key}
                  title={c.title}
                  type={c.type}
                  cls={cls}
                  labels={L}
                  anchor={() => headerOf(c.key)}
                  open
                  onClose={() => setMenuKey(null)}
                  sort={at >= 0 ? sorts[at].direction : null}
                  onSort={sortable(c) ? (direction) => setSort(direction ? [{ key: c.key, direction }] : sorts.filter((x) => x.key !== c.key)) : undefined}
                  pinned={pins[c.key]}
                  onPin={c.pinnable === false ? undefined : (pin) => pinColumn(c.key, pin)}
                  onHide={c.hideable === false || columns.length === 1 ? undefined : () => showColumn(c.key, false)}
                  grouped={groupBy === c.key}
                  onGroup={groupable(c) ? (onNow) => setGroupBy(onNow ? c.key : null) : undefined}
                  filter={filter}
                  setFilter={canFilter ? setter : undefined}
                  custom={canFilter && c.filter ? c.filter({ column: c, filter, setFilter: setter }) : undefined}
                  renderCondition={config.render?.filterCondition ? (p) => renderSlot(config, 'filterCondition', slotProps(config, 'filterCondition', p as unknown as PropsBag), state, null, () => null) : undefined}
                  values={
                    canFilter && !source
                      ? () => distinctValues(rows, filterRowIndices(rows, { filters: filters.filter((f) => f.key !== c.key), logic: config.filterLogic, search, columns: rules }), c.read, c.type, c.filterKey)
                      : undefined
                  }
                  renderValue={(d) => {
                    const row = rows[d.index];
                    const formatted = formatters.get(c.key)!(d.value, row);
                    if (c.filterItem) return c.filterItem({ value: d.value, row, count: d.count, column: c, formatted });
                    // A list value (tags) is one entry per tag; everything else reads exactly as its cell does.
                    if (!c.cell || listed) return formatted;
                    return c.cell({ row, value: d.value, formatted, rowKey: keyOf(row, d.index), rowIndex: d.index, column: c, selected: false, edit: () => undefined, depth: 0, expanded: false, toggleExpanded: () => undefined });
                  }}
                />
              );
            })
          : null}
        {tb && tb.columns !== false ? (
          <ColumnsPanel
            cls={cls}
            labels={L}
            anchor={() => columnsButton.current}
            open={columnsOpen}
            onClose={() => setColumnsOpen(false)}
            columns={resolved.map((c) => ({ key: c.key, title: c.title, hidden: hidden.has(c.key), locked: c.hideable === false || (!hidden.has(c.key) && columns.length === 1), pinned: c.pinnable === false ? undefined : pins[c.key] }))}
            onToggle={showColumn}
            onPin={pinColumn}
            onReset={() => setColState({})}
          />
        ) : null}
        <span role="status" style={VISUALLY_HIDDEN}>
          {announce}
        </span>
      </>
    );
    return renderSlot(config, 'root', root, state, content, (p, c) => <div {...p}>{c}</div>) as React.ReactElement;
  };

  const filteredRows = React.useMemo(() => source ? [] : ordered.map((i) => rows[i]), [source, ordered, rows]);
  const api: TableApi = {
    visibleRows: React.useMemo(() => onPage === ordered || source ? filteredRows : onPage.map((i) => rows[i]), [source, onPage, ordered, filteredRows, rows]),
    filteredRows,
    sort: sorts,
    filters,
    search,
    selected,
    columnState: colState,
    groupBy,
    expanded,
    setExpanded: (k) => setExpanded([...k]),
    expandAll: () => setExpanded(source ? [] : rows.map((row, i) => keyOf(row, i)).filter((_, i) => hasDetail || (tree ? tree.children[i] > 0 : false))),
    collapseAll: () => setExpanded([]),
    setGroupBy,
    openColumnMenu: setMenuKey,
    setSort: (s) => setSort(asSorts(s)),
    setFilters: (f) => setFilters(f),
    setFilter,
    setSearch,
    setSelected: (k) => setSelected([...k]),
    setColumnState: setColState,
    exportCsv,
    downloadCsv,
    scrollToRow: (i) => vr.scrollToRow(i),
    getRootProps,
    render,
  };
  return usePinfoldComponent<TableApi, TableRootProps>('Table', api, (props) => render(props));
}

/** A table under a row: its own instance, state and ids. */
function SubTable({ config }: { config: TableConfig<Row> }): React.ReactElement {
  return useTable(config).render();
}
