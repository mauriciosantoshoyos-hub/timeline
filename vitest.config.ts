import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

const FULL_COVERAGE = { lines: 100, branches: 100, functions: 100, statements: 100 };

export default defineConfig({
	plugins: [svelte(), svelteTesting()],
	resolve: {
		alias: { '#lib': src('lib'), $lib: src('lib') }
	},
	test: {
		include: ['tests/**/*.test.ts'],
		exclude: ['tests/e2e/**'],
		setupFiles: ['tests/setup.ts'],
		coverage: {
			provider: 'v8',
			include: ['src/lib/domain/**', 'src/lib/services/**', 'src/lib/adapters/**'],
			thresholds: {
				'src/lib/domain/**': FULL_COVERAGE,
				'src/lib/services/**': FULL_COVERAGE,
				'src/lib/adapters/**': FULL_COVERAGE
			}
		}
	}
});
