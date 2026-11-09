import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';

export default function cleanup() {
	const directory = process.env.TIMELINE_E2E_DATA_DIR;
	const scratch = resolve(tmpdir());
	if (
		directory &&
		dirname(resolve(directory)) === scratch &&
		basename(directory).startsWith('timeline-e2e-')
	)
		rmSync(directory, { recursive: true, force: true });
}
