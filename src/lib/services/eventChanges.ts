import { detachChildrenOf } from '../domain/hierarchy';
import type { TimelineEvent } from '../domain/model';
import type { StoreChanges } from './deps';

/** Store changes that delete events; their remaining sub-events lose their Parent Event. */
export const deleteEventsChanges = (
	events: readonly TimelineEvent[],
	deleteIds: ReadonlySet<string>
): StoreChanges => ({
	deleteEventIds: [...deleteIds],
	events: detachChildrenOf(events, deleteIds)
});
