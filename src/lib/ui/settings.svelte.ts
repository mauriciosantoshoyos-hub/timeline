/**
 * Display preferences (theme and UI scale), stored in localStorage and applied to <html>.
 * app.html applies the stored values before first paint so there is no flash.
 */

export type Theme = 'system' | 'light' | 'dark';

export const SCALE_STEPS = [0.85, 0.925, 1, 1.1, 1.2, 1.35, 1.5] as const;
export const DEFAULT_SCALE = 1;
const STORAGE_KEY = 'timeline:display';

type Stored = { theme: Theme; scale: number };

const isTheme = (v: unknown): v is Theme => v === 'system' || v === 'light' || v === 'dark';

const read = (): Stored => {
	try {
		const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
		const scale = Number(raw.scale);
		return {
			theme: isTheme(raw.theme) ? raw.theme : 'system',
			scale: scale >= SCALE_STEPS[0] && scale <= SCALE_STEPS.at(-1)! ? scale : DEFAULT_SCALE
		};
	} catch {
		return { theme: 'system', scale: DEFAULT_SCALE };
	}
};

const apply = ({ theme, scale }: Stored) => {
	const root = document.documentElement;
	if (theme === 'system') delete root.dataset.theme;
	else root.dataset.theme = theme;
	root.style.setProperty('--ui-scale', String(scale));
};

const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

export const createSettings = () => {
	const initial = typeof localStorage === 'undefined' ? null : read();
	const state = $state<Stored>(initial ?? { theme: 'system', scale: DEFAULT_SCALE });
	let osDark = $state(typeof matchMedia === 'undefined' ? false : systemDark());

	if (typeof matchMedia !== 'undefined') {
		matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
			osDark = e.matches;
		});
	}

	const save = () => {
		apply(state);
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	};

	const stepIndex = () => {
		const i = SCALE_STEPS.findIndex((s) => s >= state.scale - 0.001);
		return i === -1 ? SCALE_STEPS.length - 1 : i;
	};

	return {
		get theme() {
			return state.theme;
		},
		set theme(theme: Theme) {
			state.theme = theme;
			save();
		},
		/** The theme actually in effect, resolving "system". */
		get resolvedTheme(): 'light' | 'dark' {
			return state.theme === 'system' ? (osDark ? 'dark' : 'light') : state.theme;
		},
		get scale() {
			return state.scale;
		},
		set scale(scale: number) {
			state.scale = scale;
			save();
		},
		get canGrow() {
			return stepIndex() < SCALE_STEPS.length - 1;
		},
		get canShrink() {
			return stepIndex() > 0;
		},
		grow() {
			this.scale = SCALE_STEPS[Math.min(stepIndex() + 1, SCALE_STEPS.length - 1)];
		},
		shrink() {
			this.scale = SCALE_STEPS[Math.max(stepIndex() - 1, 0)];
		},
		resetScale() {
			this.scale = DEFAULT_SCALE;
		},
		toggleTheme() {
			this.theme = this.resolvedTheme === 'dark' ? 'light' : 'dark';
		}
	};
};

export type Settings = ReturnType<typeof createSettings>;
