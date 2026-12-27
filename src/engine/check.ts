/** A small JSON-schema subset. Used for office tools and for everything the renderer sends. */
export interface Schema {
  type: 'object' | 'string' | 'number' | 'boolean' | 'array';
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, Schema>;
  required?: readonly string[];
  items?: Schema;
  maxLength?: number;
  minLength?: number;
  maxItems?: number;
  minItems?: number;
  minimum?: number;
  maximum?: number;
}

/** All missing and unknown fields at once, then the first wrong value. Models correct one message much faster than several. */
export function problemsWith(schema: Schema, value: Record<string, unknown>): string | null {
  const known = Object.keys(schema.properties ?? {});
  const missing = (schema.required ?? []).filter((key) => value[key] === undefined);
  const strange = Object.keys(value).filter((key) => !known.includes(key));
  if (!missing.length && !strange.length) return problemWith(schema, value);
  const fields = known.map((key) => `${key}${schema.required?.includes(key) ? '' : ' (optional)'}: ${schema.properties![key]!.enum?.join('|') ?? schema.properties![key]!.type}`);
  return `${[missing.length && `missing: ${missing.join(', ')}`, strange.length && `unknown: ${strange.join(', ')}`].filter(Boolean).join('; ')}. The fields are ${fields.join(', ')}`;
}

/** Returns the first problem in words a model can act on, or null. */
export function problemWith(schema: Schema, value: unknown, at = 'input'): string | null {
  const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (kind !== schema.type) return `${at} must be ${schema.type}, got ${kind}`;
  if (typeof value === 'string') {
    if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of: ${schema.enum.join(', ')}`;
    if (schema.minLength && value.trim().length < schema.minLength) return `${at} must not be empty`;
    if (value.length > (schema.maxLength ?? 20_000)) return `${at} is too long (limit ${schema.maxLength ?? 20_000} characters)`;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `${at} must be a finite number`;
    if (schema.minimum !== undefined && value < schema.minimum) return `${at} must be at least ${schema.minimum}`;
    if (schema.maximum !== undefined && value > schema.maximum) return `${at} must be at most ${schema.maximum}`;
  }
  if (Array.isArray(value)) {
    if (value.length > (schema.maxItems ?? 100)) return `${at} has too many items`;
    if (value.length < (schema.minItems ?? 0)) return `${at} needs at least ${schema.minItems} items`;
    for (const [i, item] of value.entries()) {
      const problem = schema.items && problemWith(schema.items, item, `${at}[${i}]`);
      if (problem) return problem;
    }
  } else if (schema.type === 'object') {
    const record = value as Record<string, unknown>;
    const known = schema.properties ?? {};
    for (const key of schema.required ?? []) if (record[key] === undefined) return `${at}.${key} is missing`;
    for (const [key, item] of Object.entries(record)) {
      if (!Object.hasOwn(known, key)) return `${at}.${key} is not a known field`;
      if (item === undefined) continue;
      const problem = problemWith(known[key]!, item, `${at}.${key}`);
      if (problem) return problem;
    }
  }
  return null;
}
