import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { afterAll, vi } from 'vitest';

// findBy*/waitFor give up after this long: generous under parallel load, instant when the condition holds.
configure({ asyncUtilTimeout: 5000 });

// Component validation imports metadata lazily. Finish those imports before jsdom teardown.
afterAll(() => vi.dynamicImportSettled());
