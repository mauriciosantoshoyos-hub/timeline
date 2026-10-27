import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_DEV_PORT = 5173;

export default defineConfig(({ mode }) => {
	// HOST and PORT from .env (or the shell) apply to the dev server too.
	// The --host and --port flags still override them.
	const env = loadEnv(mode, process.cwd(), '');
	const server = {
		host: env.HOST || DEFAULT_HOST,
		port: Number(env.PORT) || DEFAULT_DEV_PORT,
		strictPort: true
	};
	return {
		server,
		preview: server,
		plugins: [
			sveltekit({
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter()
			})
		]
	};
});
