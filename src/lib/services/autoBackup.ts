import type { BackupService } from './backups';
import type { Clock } from './deps';

type Deps = {
	clock: Clock;
	backups: Pick<BackupService, 'runBackups'>;
	intervalMs: number;
	log: (message: string) => void;
};

/** Runs backups on an interval, skipping a tick while the previous run is still going. */
export const startAutoBackup = ({ clock, backups, intervalMs, log }: Deps): (() => void) => {
	const state = { running: false };
	const tick = async () => {
		if (state.running) return;
		state.running = true;
		try {
			await backups.runBackups();
		} catch (error) {
			log(`Auto backup failed: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			state.running = false;
		}
	};
	return clock.every(intervalMs, () => void tick());
};
