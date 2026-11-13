import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// Whole-workspace runs (pnpm test) load the machine heavily: give async queries more room than the 1 s default.
configure({ asyncUtilTimeout: 5000 });
