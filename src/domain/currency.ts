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
  const decimals = options?.decimals ?? 0;
  const includeUnit = options?.includeUnit ?? true;
  const val = rialToDisplayAmount(amountRial, unit);
  const abs = val.abs();

  if (options?.compact) {
    // Express large Iranian capital market figures clearly in هزار میلیارد (همت) or میلیارد
    const oneTrillion = new Decimal('1000000000000'); // 10^12 (هزار میلیارد)
    const oneBillion = new Decimal('1000000000');     // 10^9 (میلیارد)
    const oneMillion = new Decimal('1000000');        // 10^6 (میلیون)

    if (abs.gte(oneTrillion)) {
      const scaled = val.div(oneTrillion).toFixed(2);
      return `${formatNumberStr(scaled)} همت${includeUnit ? ` ${unitLabelFa(unit)}` : ''}`;
    }
    if (abs.gte(oneBillion)) {
      const scaled = val.div(oneBillion).toFixed(1);
      return `${formatNumberStr(scaled)} میلیارد${includeUnit ? ` ${unitLabelFa(unit)}` : ''}`;
    }
    if (abs.gte(oneMillion)) {
      const scaled = val.div(oneMillion).toFixed(1);
      return `${formatNumberStr(scaled)} میلیون${includeUnit ? ` ${unitLabelFa(unit)}` : ''}`;
    }
  }

  const fixed = val.toFixed(decimals);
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
