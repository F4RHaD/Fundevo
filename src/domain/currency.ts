import Decimal from 'decimal.js';
import type { CurrencyUnit } from './types';

// Configure Decimal for financial precision
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

/**
 * Central Rial <-> Toman conversion module.
 * All monetary figures are stored internally in Rial (integer / high-precision Decimal).
 * 1 Toman = 10 Rials.
 */
export function rialToDisplayAmount(amountRial: number | string, unit: CurrencyUnit): Decimal {
  const dec = new Decimal(amountRial || 0);
  return unit === 'TOMAN' ? dec.div(10) : dec;
}

export function displayAmountToRial(amountDisplay: number | string, unit: CurrencyUnit): number {
  const dec = new Decimal(amountDisplay || 0);
  return unit === 'TOMAN' ? dec.times(10).round().toNumber() : dec.round().toNumber();
}

export function unitLabelFa(unit: CurrencyUnit): string {
  return unit === 'TOMAN' ? 'تومان' : 'ریال';
}

export function rialToHemmat(amountRial: number | string): Decimal {
  // ۱ همت = ۱٬۰۰۰ میلیارد تومان = ۱۰^۱۲ تومان = ۱۰^۱۳ ریال
  return new Decimal(amountRial || 0).div('10000000000000');
}

export function formatMoney(
  amountRial: number | null | undefined,
  unit: CurrencyUnit,
  options?: {
    decimals?: number;
    compact?: boolean;
    includeUnit?: boolean;
  }
): string {
  if (amountRial === null || amountRial === undefined || !Number.isFinite(amountRial)) {
    return 'ناموجود';
  }
  const includeUnit = options?.includeUnit ?? true;
  const val = rialToDisplayAmount(amountRial, unit);
  const abs = val.abs();

  if (options?.compact) {
    if (unit === 'TOMAN') {
      const oneHemmatToman = new Decimal('1000000000000'); // 10^12 Toman = ۱ همت
      const oneBillion = new Decimal('1000000000');        // 10^9 Toman = ۱ میلیارد تومان
      const oneMillion = new Decimal('1000000');           // 10^6 Toman = ۱ میلیون تومان

      if (abs.gte(oneHemmatToman)) {
        const scaledDec = val.div(oneHemmatToman);
        const dp = scaledDec.abs().gte(100) ? 0 : 1;
        return `${formatNumberStr(scaledDec.toFixed(dp))} همت`;
      }
      if (abs.gte(oneBillion)) {
        const scaledDec = val.div(oneBillion);
        const dp = scaledDec.abs().gte(10) ? 0 : 1;
        return `${formatNumberStr(scaledDec.toFixed(dp))} میلیارد${includeUnit ? ' تومان' : ''}`;
      }
      if (abs.gte(oneMillion)) {
        const scaledDec = val.div(oneMillion);
        return `${formatNumberStr(scaledDec.toFixed(0))} میلیون${includeUnit ? ' تومان' : ''}`;
      }
    } else {
      // unit === 'RIAL': NEVER say "همت ریال"; express cleanly in هزار میلیارد ریال / میلیارد ریال / میلیون ریال
      const oneTrillionRial = new Decimal('1000000000000'); // 10^12 Rial
      const oneBillionRial = new Decimal('1000000000');     // 10^9 Rial
      const oneMillionRial = new Decimal('1000000');        // 10^6 Rial

      if (abs.gte(oneTrillionRial)) {
        const scaledDec = val.div(oneTrillionRial);
        const dp = scaledDec.abs().gte(100) ? 0 : 1;
        return `${formatNumberStr(scaledDec.toFixed(dp))} هزار میلیارد${includeUnit ? ' ریال' : ''}`;
      }
      if (abs.gte(oneBillionRial)) {
        const scaledDec = val.div(oneBillionRial);
        const dp = scaledDec.abs().gte(10) ? 0 : 1;
        return `${formatNumberStr(scaledDec.toFixed(dp))} میلیارد${includeUnit ? ' ریال' : ''}`;
      }
      if (abs.gte(oneMillionRial)) {
        const scaledDec = val.div(oneMillionRial);
        return `${formatNumberStr(scaledDec.toFixed(0))} میلیون${includeUnit ? ' ریال' : ''}`;
      }
    }
  }

  // Standard Iranian currency display strictly has NO decimals (Rial and Toman are integer units)
  const fixed = val.toFixed(0);
  return `${formatNumberStr(fixed)}${includeUnit ? ` ${unitLabelFa(unit)}` : ''}`;
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function formatNumberStr(numStr: string): string {
  const isNeg = numStr.startsWith('-');
  const clean = isNeg ? numStr.slice(1) : numStr;
  const [intPart, decPart] = clean.split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  const combined = decPart !== undefined ? `${withCommas}٫${decPart}` : withCommas;
  return toPersianDigits(isNeg ? `−${combined}` : combined);
}

export function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'ناموجود';
  }
  const dec = new Decimal(value);
  return formatNumberStr(dec.toFixed(decimals));
}

export function formatPct(value: number | null | undefined, decimals = 1, showPlus = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'ناموجود';
  }
  const dec = new Decimal(value);
  const prefix = showPlus && dec.gt(0) ? '+' : '';
  return `${prefix}${formatNumberStr(dec.toFixed(decimals))}٪`;
}

export function formatUsd(amountUsd: number | null | undefined, compact = true): string {
  if (amountUsd === null || amountUsd === undefined || !Number.isFinite(amountUsd)) {
    return 'ناموجود';
  }
  const dec = new Decimal(amountUsd);
  const abs = dec.abs();
  if (compact) {
    if (abs.gte(1e9)) {
      return `${formatNumberStr(dec.div(1e9).toFixed(2))} میلیارد دلار`;
    }
    if (abs.gte(1e6)) {
      return `${formatNumberStr(dec.div(1e6).toFixed(1))} میلیون دلار`;
    }
  }
  return `${formatNumberStr(dec.toFixed(0))} دلار`;
}

/**
 * Formula: Market Cap (USD) = Market Cap (Toman) / USD Rate (Toman)
 * Equivalently, since both are stored in Rial, Market Cap (Rial) / USD Rate (Rial).
 * We normalize both to Toman via Decimal before dividing so the unit pipeline is explicit.
 */
export function computeDollarizedMarketCap(
  marketCapRial: number,
  usdRateRial: number | null | undefined
): number | null {
  if (!usdRateRial || usdRateRial <= 0 || !Number.isFinite(marketCapRial)) {
    return null;
  }
  const capToman = rialToDisplayAmount(marketCapRial, 'TOMAN');
  const fxToman = rialToDisplayAmount(usdRateRial, 'TOMAN');
  if (fxToman.lte(0)) return null;
  return capToman.div(fxToman).toNumber();
}
