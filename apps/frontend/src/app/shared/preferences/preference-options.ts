export interface PreferenceOption { id: string; label: string; }

// ISO 3166-1 alpha-2 codes from the public-domain IANA tzdb country table.
// Names come from the runtime's English display names; no remote lookup is required.
const COUNTRY_CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const REGIONS = new Intl.DisplayNames(['en'], { type: 'region' });
const LANGUAGES = new Intl.DisplayNames(['en'], { type: 'language' });
const countries = COUNTRY_CODES.map(id => ({ id, label: REGIONS.of(id) ?? id })).sort(byName);
const formats: PreferenceOption[] = [
  { id: 'en-GB', label: 'United Kingdom (English)' },
  { id: 'en-US', label: 'United States (English)' },
  { id: 'en-IN', label: 'India (English)' },
  { id: 'en-IE', label: 'Ireland (English)' },
  { id: 'en-CA', label: 'Canada (English)' },
  { id: 'en-AU', label: 'Australia (English)' },
  { id: 'en-NZ', label: 'New Zealand (English)' },
  { id: 'en-SG', label: 'Singapore (English)' },
  { id: 'en-ZA', label: 'South Africa (English)' },
].sort(byName);
const countryCache = new Map<string, PreferenceOption[]>();
const formatCache = new Map<string, PreferenceOption[]>();
const zoneCache = new Map<string, PreferenceOption[]>();
const zoneNames = new Map<string, string>();
let zones: PreferenceOption[] | undefined;
const exampleDate = new Date(Date.UTC(2026, 10, 24, 12));

function byName(left: PreferenceOption, right: PreferenceOption): number { return left.label.localeCompare(right.label, 'en'); }
function includeSaved(base: PreferenceOption[], current: string, label: (value: string) => string, cache: Map<string, PreferenceOption[]>): PreferenceOption[] {
  if (!current || base.some(option => option.id === current)) return base;
  let options = cache.get(current);
  if (!options) { options = [...base, { id: current, label: label(current) }].sort(byName); cache.set(current, options); }
  return options;
}

/** Preserve existing values (including older aliases) until the user explicitly changes them. */
export function countryOptions(current = ''): PreferenceOption[] {
  return includeSaved(countries, current, code => {
    try { return REGIONS.of(code.toUpperCase()) ?? 'Saved country'; } catch { return 'Saved country'; }
  }, countryCache);
}

export function formatOptions(current = ''): PreferenceOption[] {
  return includeSaved(formats, current, locale => {
    try { return LANGUAGES.of(locale) ?? 'Saved date and number format'; } catch { return 'Saved date and number format'; }
  }, formatCache);
}

export function formatExample(locale: string): string {
  try {
    return `${new Intl.DateTimeFormat(locale, { timeZone: 'UTC' }).format(exampleDate)} · ${new Intl.NumberFormat(locale).format(1234.56)}`;
  } catch { return 'Choose a date and number format'; }
}

export function timeZoneLabel(zone?: string | null): string {
  if (!zone) return 'Not set';
  const cached = zoneNames.get(zone); if (cached) return cached;
  let label: string;
  try {
    if (zone === 'UTC' || zone === 'Etc/UTC') label = 'Coordinated Universal Time (UTC)';
    else {
      const name = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(exampleDate).find(part => part.type === 'timeZoneName')?.value;
      const city = zone.split('/').at(-1)!.replaceAll('_', ' ').replace(/^Calcutta$/, 'Kolkata').replace(/^Kiev$/, 'Kyiv');
      label = zone.startsWith('Etc/') ? name ?? city : `${city} — ${name ?? 'Local time'}`;
    }
  } catch { label = 'Saved time zone'; }
  zoneNames.set(zone, label); return label;
}

export function timeZoneOptions(current = ''): PreferenceOption[] {
  zones ??= [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone')])].map(id => ({ id, label: timeZoneLabel(id) })).sort(byName);
  if (current && !zones.some(option => option.id === current)) {
    const cached = zoneCache.get(current); if (cached) return cached;
    // Keep a saved IANA alias as the single choice for that same named zone.
    return includeSaved(zones.filter(option => option.label !== timeZoneLabel(current)), current, timeZoneLabel, zoneCache);
  }
  return zones;
}
