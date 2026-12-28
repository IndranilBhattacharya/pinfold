# Compatibility

Supported targets. Shipped: `@pinfold/react` declares `react >=18` and builds ES2018
ESM + CJS + `.d.ts`, with `typesVersions` and a stub folder per subpath.

- **React** — 18.x, 19.x, and canary (verified via CI matrix across both versions with and without the React Compiler).
- **Language & Types** — TypeScript (4.7+ published `.d.ts` files) and plain JavaScript (Next.js `.jsx`, webpack CJS, runtime config validator).
- **Module formats** — Native ESM and CJS (`exports` with `import`/`require` conditions; `typesVersions` and stub subpaths for legacy bundlers like webpack 4).
- **Bundlers** — Vite, webpack 5, webpack 4, Turbopack, Rspack, esbuild, and Parcel.
- **Test runners** — Vitest and Jest (JavaScript never imports CSS, so no CSS mock transformers needed).
- **Package managers** — npm, pnpm (strict), Yarn (classic and PnP), and bun (zero runtime dependencies).
- **Node & Operating Systems** — Node 20, 22, 24 on Windows, macOS, and Linux.
- **SSR and RSC** — Next.js App Router (Server Components, ISR, streaming), Next.js Pages Router, Remix / React Router 7, Vite SSR, Gatsby, and Astro islands.
- **Styling** — Plain CSS, Tailwind v3 and v4, CSS Modules, and fully `unstyled`.
- **Browsers** — Baseline 2023: Chrome & Edge 111+, Firefox 113+, Safari 16.4+ (`@layer`, `color-mix()`, container queries, and OKLCH with sRGB hex fallbacks).
- **Overlays** — Popover API top layer where available (Chrome/Edge 114+, Firefox 125+, Safari 17+), fixed positioning fallback, and native `<dialog>` across all supported browsers.
- **Progressive enhancement** — `hidden="until-found"` and glass refraction where supported, gracefully degrading on other engines.

## Not supported
- **React 16 and 17.** `npx pinfold doctor` detects them and links to the upgrade guide.
- **Browsers without `@layer`.** Every rule inside a layer is ignored there, so components would render unstyled.
- **Script tags with a UMD bundle.** An ESM CDN such as esm.sh works instead.

## React form and query libraries

Use the [Input adapter](components/input.md#formik-and-react-hook-form) for Formik getFieldProps and React Hook Form register. With Controller, forward the field ref to the native slot for focus management. For a TanStack Query result, pass its current array to Table.

```tsx
<Controller name="email" control={form.control}
  render={({ field: { ref, ...field } }) =>
    <Input label="Email" {...field} slotProps={{ input: { ref } }} />
  } />
<Table label="Results" rows={query.data ?? []} columns={['title']} />
```

Replace arrays immutably. Keep query keys scoped to the current dataset and pass a matching string cacheKey for remote Combobox or Table loaders.

## Forms and queries

[Live Formik, React Hook Form and TanStack Query examples](https://pinfold.indranildev.in/docs/integrations). Each example includes its imports and setup. Install only the library your app uses. Pinfold has no runtime dependency on these packages.

- Formik 2 and React Hook Form 7 use event handlers for text inputs. Pass getFieldProps or register through bindInput. Keep controlled strings initialized to an empty string.
- For controls that report values directly, use setFieldValue or Controller. Use checked for a boolean, null for an empty single choice and an array for multiple selections. Connect blur and focus to the interactive element when the form requires them.
- TanStack Query 5 can supply rows or items. Include the dataset and active search, sort and page in the key. Forward the abort signal to fetch. Keep a single cache owner for each list.

Field presets can supply labels and items once. Parameters missing from the preset remain required when rendering the field.
