import { makeAuthHandle } from '#lib/server/authHandle.ts';
import { getAuthentication } from '#lib/server/main.ts';

export const handle = makeAuthHandle(getAuthentication);
