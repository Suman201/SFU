export interface ActiveFilterChip {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

export interface FilterChipSpec<T extends object> {
  readonly key: keyof T & string;
  readonly label: string;
  readonly defaultValue?: unknown;
  readonly formatValue?: (value: unknown) => string;
}

/**
 * Builds active filter chips from a filter object and field specs, skipping
 * empty values and entries matching their default value.
 */
export function buildActiveFilterChips<T extends object>(
  values: T,
  specs: readonly FilterChipSpec<T>[],
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  for (const spec of specs) {
    const raw = values[spec.key];
    const defaultVal = spec.defaultValue ?? '';
    if (raw === undefined || raw === null || raw === defaultVal) {
      continue;
    }
    const text = typeof raw === 'string' ? raw.trim() : String(raw);
    if (!text || text === String(defaultVal)) {
      continue;
    }
    chips.push({
      key: spec.key,
      label: spec.label,
      value: spec.formatValue ? spec.formatValue(raw) : text,
    });
  }
  return chips;
}

/**
 * Counts how many keys in a filter object differ from their default values.
 */
export function countNonDefaultFilters<T extends object>(
  values: T,
  keys: readonly (keyof T & string)[],
  defaults: Partial<Record<keyof T & string, unknown>> = {},
): number {
  let count = 0;
  for (const key of keys) {
    const raw = values[key];
    const def = defaults[key] ?? '';
    const normalized = typeof raw === 'string' ? raw.trim() : raw;
    if (normalized !== undefined && normalized !== null && normalized !== '' && normalized !== def) {
      count += 1;
    }
  }
  return count;
}
