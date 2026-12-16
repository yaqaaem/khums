/** Copy owned record data before freezing; never freeze caller-owned inputs. */
export function immutableCopy<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item: unknown) => immutableCopy(item))) as T;
  }
  const copy = Object.create(Object.getPrototypeOf(value)) as Record<string, unknown>;
  for (const [key, item] of Object.entries(value)) copy[key] = immutableCopy(item);
  return Object.freeze(copy) as T;
}
