import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { newPriceCurrency, teacherPricing } from './teacher-pricing';

describe('Teacher pricing currency', () => {
  const config = new ConfigService({ BOOKING_CHARGE_CURRENCIES: 'JPY, KWD,JPY', DEFAULT_CURRENCY: 'KWD' });

  it('uses the enabled platform default for a teacher without a saved preference', () => {
    expect(teacherPricing(config, {})).toEqual({ currency: 'KWD', currencies: ['JPY', 'KWD'] });
  });

  it('falls back to the first enabled unit only when the account has no saved choice', () => {
    const restricted = new ConfigService({ BOOKING_CHARGE_CURRENCIES: 'JPY', DEFAULT_CURRENCY: 'EUR' });
    expect(newPriceCurrency(restricted, {})).toBe('JPY');
    expect(teacherPricing(restricted, { pricingCurrency: 'EUR' }).currency).toBe('EUR');
    expect(() => newPriceCurrency(restricted, { pricingCurrency: 'EUR' })).toThrow(BadRequestException);
  });

  it('treats a submitted currency as a consistency check and rejects stale prices', () => {
    const teacher = { pricingCurrency: 'JPY' } as const;
    expect(newPriceCurrency(config, teacher)).toBe('JPY');
    expect(newPriceCurrency(config, teacher, 'JPY')).toBe('JPY');
    expect(() => newPriceCurrency(config, teacher, 'KWD')).toThrow(ConflictException);
  });

  it('blocks pricing when the platform has no enabled currencies', () => {
    expect(() => newPriceCurrency(new ConfigService({ BOOKING_CHARGE_CURRENCIES: '' }), {}))
      .toThrow(ServiceUnavailableException);
  });
});
