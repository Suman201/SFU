import { countryOptions, formatOptions, formatExample, timeZoneLabel, timeZoneOptions } from './preference-options';

describe('named regional preferences', () => {
  it('offers worldwide country names while keeping the country codes used by billing', () => {
    const options = countryOptions();
    expect(options.find(option => option.id === 'GB')?.label).toBe('United Kingdom');
    for (const code of ['IN', 'JP', 'US', 'ZA', 'BR', 'NZ']) expect(options.some(option => option.id === code && option.label !== code)).toBeTrue();
    expect(new Set(options.map(option => option.id)).size).toBe(249);
    expect(countryOptions('XK').some(option => option.id === 'XK')).toBeTrue();
  });
  it('shows English format names and examples without discarding an existing non-English formatting preference', () => {
    expect(formatOptions().find(option => option.id === 'en-GB')?.label).toBe('United Kingdom (English)');
    expect(formatExample('en-GB')).toContain('24/11/2026');
    expect(formatExample('en-US')).toContain('11/24/2026');
    expect(formatOptions('fr-FR').some(option => option.id === 'fr-FR' && option.label.includes('French'))).toBeTrue();
    expect(formatExample('not_a_locale')).toBe('Choose a date and number format');
  });
  it('keeps saved IANA aliases selectable under city names without duplicate labels or reset-on-render arrays', () => {
    const options = timeZoneOptions('Asia/Kolkata');
    const selected = options.find(option => option.id === 'Asia/Kolkata')!;
    expect(selected.label).toContain('Kolkata');
    expect(selected.label).not.toContain('Asia/');
    expect(options.filter(option => option.label === selected.label).length).toBe(1);
    expect(timeZoneOptions('Asia/Kolkata')).toBe(options);
    expect(timeZoneLabel('Europe/Paris')).toContain('Paris');
    expect(timeZoneLabel(undefined)).toBe('Not set');
  });
});
