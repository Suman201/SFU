import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { DEFAULT_CURRENCY, isCurrencyCode, type CurrencyCode } from '@native-sfu/contracts';

export function chargeCurrencies(config: ConfigService): CurrencyCode[] {
  const codes = config.get<string>('BOOKING_CHARGE_CURRENCIES', 'EUR,GBP,USD');
  return [...new Set(codes.split(',').map(code => code.trim()).filter(isCurrencyCode))];
}

export function teacherPricing(config: ConfigService, teacher: { pricingCurrency?: CurrencyCode }) {
  const currencies = chargeCurrencies(config);
  const preferred = config.get<string>('DEFAULT_CURRENCY', DEFAULT_CURRENCY);
  const fallback = isCurrencyCode(preferred) && currencies.includes(preferred) ? preferred : currencies[0];
  if (!fallback) throw new ServiceUnavailableException('No pricing currencies are enabled.');
  // If a saved currency is later disabled, require a new choice instead of relabelling prices.
  return { currency: teacher.pricingCurrency ?? fallback, currencies };
}

export function newPriceCurrency(config: ConfigService, teacher: { pricingCurrency?: CurrencyCode }, expected?: CurrencyCode) {
  const { currency, currencies } = teacherPricing(config, teacher);
  if (!currencies.includes(currency)) throw new BadRequestException('Choose an enabled pricing currency in Account settings first.');
  checkPriceCurrency(currency, expected);
  return currency;
}

// Client currency is an assertion about the unit used in the form, never an override.
export function checkPriceCurrency(currency: CurrencyCode, expected?: CurrencyCode): void {
  if (expected !== undefined && expected !== currency) {
    throw new ConflictException('Pricing currency does not match. Reload and check the amount in ' + currency + '.');
  }
}
