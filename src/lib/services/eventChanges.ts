import type { TimelineEvent } from '../domain/model';
import { removeLinksTo } from '../domain/rules';
import type { StoreChanges } from './deps';

/** Store changes that delete events and strip links pointing at them. */
export const deleteEventsChanges = (
	events: readonly TimelineEvent[],
	deleteIds: ReadonlySet<string>
): StoreChanges => ({
	deleteEventIds: [...deleteIds],
	events: removeLinksTo(events, deleteIds)
});
