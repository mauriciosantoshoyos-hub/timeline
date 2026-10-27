import { randomUUID } from 'node:crypto';
import type { Clock, IdGenerator } from '../services/deps';

export const systemClock: Clock = {
	now: () => Date.now(),
	every: (ms, task) => {
		const handle = setInterval(task, ms);
		return () => clearInterval(handle);
	}
};

export const randomIds: IdGenerator = () => randomUUID();
