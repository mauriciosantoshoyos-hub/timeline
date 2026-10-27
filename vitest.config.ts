import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));
const alias = { '#lib': src('lib') };

const FULL_COVERAGE = { lines: 100, branches: 100, functions: 100, statements: 100 };

export default defineConfig({
	test: {
		projects: [
			{
				resolve: { alias },
				test: {
					name: 'server',
					environment: 'node',
					include: ['tests/{domain,services,adapters}/**/*.test.ts']
				}
			},
			{
				// The Svelte testing plugin resolves browser builds, so UI tests run separately.
				plugins: [svelte(), svelteTesting()],
				resolve: { alias },
				test: {
					name: 'ui',
					environment: 'jsdom',
					include: ['tests/ui/**/*.test.ts'],
					setupFiles: ['tests/setup.ts']
				}
			}
		],
		coverage: {
			provider: 'v8',
			include: ['src/lib/domain/**', 'src/lib/services/**', 'src/lib/adapters/**'],
			// deps.ts holds only types; schema.ts only declares tables for Drizzle (its callbacks run in drizzle-kit).
			exclude: ['src/lib/services/deps.ts', 'src/lib/adapters/db/schema.ts'],
			thresholds: {
				'src/lib/domain/**': FULL_COVERAGE,
				'src/lib/services/**': FULL_COVERAGE,
				'src/lib/adapters/**': FULL_COVERAGE
			}
		}
	}
});
