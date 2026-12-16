/** Dictionary helpers shared by server and client code (no server-only imports). */
export type Dictionary = Record<string, string>;

export function flattenDictionary(source: unknown, prefix = ''): Dictionary {
  const result: Dictionary = {};
  if (!source || typeof source !== 'object') return result;
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') result[path] = value;
    else if (value && typeof value === 'object')
      Object.assign(result, flattenDictionary(value, path));
  }
  return result;
}
