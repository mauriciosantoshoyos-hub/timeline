import type { FileStore } from '../../services/deps';
import { makeDirStore } from './dirStore';

export const makeFileStore = (dir: string): FileStore => makeDirStore(dir);
