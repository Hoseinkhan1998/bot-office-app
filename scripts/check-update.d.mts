import type { Update } from '../src/main/updates/update-file.mjs';
export function checkUpdate(version: string, json: string, installer: string, yml: string, keys?: string[]): Promise<Update>;
