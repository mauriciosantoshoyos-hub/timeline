/**
 * Which event-panel sections are collapsed. Remembered in localStorage so the choice applies to
 * every event and survives reloads. Every section starts open.
 */

const STORAGE_KEY = 'timeline:collapsed-sections';

type SectionStorage = Pick<Storage, 'getItem' | 'setItem'>;

const read = (storage: SectionStorage | null): string[] => {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
	} catch {
		return [];
	}
};

export const createSectionState = (storage: SectionStorage | null) => {
	let collapsed = $state<string[]>(read(storage));
	return {
		isOpen: (id: string): boolean => !collapsed.includes(id),
		toggle: (id: string) => {
			collapsed = collapsed.includes(id) ? collapsed.filter((c) => c !== id) : [...collapsed, id];
			storage?.setItem(STORAGE_KEY, JSON.stringify(collapsed));
		}
	};
};

export type SectionState = ReturnType<typeof createSectionState>;

/** localStorage when it is available; null during server rendering. */
export const browserStorage = (): SectionStorage | null =>
	typeof localStorage === 'undefined' ? null : localStorage;
