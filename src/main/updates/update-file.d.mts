import type { KeyLike } from 'node:crypto';

export interface Update { version: string; file: string; size: number; /** Base64. */ sha512: string; date: string; news: { en: string[]; fa?: string[] } }
export function isLater(one: string, other: string): boolean;
export function checked(update: unknown): Update;
export function signed(update: Update, privateKey: KeyLike): string;
export function opened(json: string, keys: string[]): Update;
export function publicOf(privateKey: KeyLike): string;
export function measured(path: string): Promise<{ sha512: string; size: number }>;
