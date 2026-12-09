import { toJalaali, toGregorian, isValidJalaaliDate as jalaaliIsValid, jalaaliMonthLength as jalaaliGetMonthLength } from 'jalaali-js';
import { toPersianDigits } from './currency';
import type { MarketHoliday, MarketScheduleConfig, MarketStatusCode, MarketStatusResult } from './types';

const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

const WEEKDAYS_FA = [
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
  'شنبه',
];

export const DEFAULT_MARKET_SCHEDULE: MarketScheduleConfig = {
  preOpenStart: '08:45',
  preOpenEnd: '09:00',
  tradeStart: '09:00',
  preCloseStart: '12:20',
  tradeEnd: '12:30',
  tradingDays: [6, 0, 1, 2, 3], // Saturday through Wednesday
};

export function toJalali(isoDate: string): { jy: number; jm: number; jd: number } {
  const datePart = isoDate.slice(0, 10);
  const [gy, gm, gd] = datePart.split('-').map(Number);
  return toJalaali(gy, gm, gd);
}

export function jalaliToGregorianIso(jy: number, jm: number, jd: number): string {
  const g = toGregorian(jy, jm, jd);
  const mm = String(g.gm).padStart(2, '0');
  const dd = String(g.gd).padStart(2, '0');
  return `${g.gy}-${mm}-${dd}`;
}

export function isValidJalaliDate(jy: number, jm: number, jd: number): boolean {
  return jalaaliIsValid(jy, jm, jd);
}

export function jalaaliMonthLength(jy: number, jm: number): number {
  return jalaaliGetMonthLength(jy, jm);
}

export function formatJalaliDate(isoDate: string | null | undefined, longMonth = false): string {
  if (!isoDate) return 'ناموجود';
  try {
    const { jy, jm, jd } = toJalali(isoDate);
    if (longMonth) {
      return toPersianDigits(`${jd} ${JALALI_MONTHS[jm - 1]} ${jy}`);
    }
    return toPersianDigits(`${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`);
  } catch {
    return 'نامعتبر';
  }
}

export function getJalaliMonthName(jm: number): string {
  return JALALI_MONTHS[jm - 1] ?? '';
}

export function getTehranTimeParts(date: Date = new Date()): {
  isoDate: string;
  hour: number;
  minute: number;
  second: number;
  weekdayIndex: number; // 0=Sun..6=Sat
  timeStr: string;
  jalaliDateStr: string;
  jalaliLongStr: string;
  weekdayFa: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  const wkShort = get('weekday');
  const wkMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekdayIndex = wkMap[wkShort] ?? 6;
  const isoDate = `${year}-${month}-${day}`;
  const timeStr = toPersianDigits(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`);
  return {
    isoDate,
    hour,
    minute,
    second,
    weekdayIndex,
    timeStr,
    jalaliDateStr: formatJalaliDate(isoDate, false),
    jalaliLongStr: formatJalaliDate(isoDate, true),
    weekdayFa: WEEKDAYS_FA[weekdayIndex],
  };
}

export function formatJalaliDateTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) return 'ناموجود';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return 'نامعتبر';
  const parts = getTehranTimeParts(d);
  return `${parts.jalaliDateStr} · ${parts.timeStr.slice(0, 5)}`;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export const MARKET_STATUS_LABELS: Record<MarketStatusCode, string> = {
  PRE_OPEN: 'پیش‌گشایش',
  OPEN: 'در حال معامله',
  PRE_CLOSE: 'در آستانه پایان معاملات',
  CLOSED: 'بسته',
  OFFICIAL_HOLIDAY: 'تعطیل رسمی',
  SPECIAL_HALT: 'تعطیلی به علت شرایط خاص',
};

export function computeMarketStatus(
  now: Date,
  schedule: MarketScheduleConfig = DEFAULT_MARKET_SCHEDULE,
  holidays: MarketHoliday[] = [],
  remoteStatus?: MarketStatusCode | null
): MarketStatusResult {
  const tehran = getTehranTimeParts(now);
  const holiday = holidays.find((h) => h.gregorianDate === tehran.isoDate);
  const isRegularTradingDay = schedule.tradingDays.includes(tehran.weekdayIndex);

  const preOpenStartMin = hhmmToMinutes(schedule.preOpenStart);
  const preOpenEndMin = hhmmToMinutes(schedule.preOpenEnd);
  const tradeStartMin = hhmmToMinutes(schedule.tradeStart);
  const preCloseStartMin = hhmmToMinutes(schedule.preCloseStart);
  const tradeEndMin = hhmmToMinutes(schedule.tradeEnd);
  const currentMin = tehran.hour * 60 + tehran.minute;
  const totalSessionMin = Math.max(1, tradeEndMin - preOpenStartMin);

  let code: MarketStatusCode = 'CLOSED';
  let isTradingDay = isRegularTradingDay && !holiday;

  if (holiday) {
    code = holiday.type === 'SPECIAL_HALT' ? 'SPECIAL_HALT' : 'OFFICIAL_HOLIDAY';
    isTradingDay = false;
  } else if (!isRegularTradingDay) {
    code = 'CLOSED';
    isTradingDay = false;
  } else if (currentMin >= preOpenStartMin && currentMin < preOpenEndMin) {
    code = 'PRE_OPEN';
  } else if (currentMin >= tradeStartMin && currentMin < preCloseStartMin) {
    code = 'OPEN';
  } else if (currentMin >= preCloseStartMin && currentMin < tradeEndMin) {
    code = 'PRE_CLOSE';
  } else {
    code = 'CLOSED';
  }

  let elapsedMinutes = 0;
  let remainingMinutes = 0;
  let timelineProgressPct = 0;

  if (isTradingDay) {
    if (currentMin < preOpenStartMin) {
      elapsedMinutes = 0;
      remainingMinutes = totalSessionMin;
      timelineProgressPct = 0;
    } else if (currentMin >= tradeEndMin) {
      elapsedMinutes = totalSessionMin;
      remainingMinutes = 0;
      timelineProgressPct = 100;
    } else {
      elapsedMinutes = currentMin - preOpenStartMin;
      remainingMinutes = tradeEndMin - currentMin;
      timelineProgressPct = Number(((elapsedMinutes / totalSessionMin) * 100).toFixed(1));
    }
  }

  const hasRemoteMismatch = Boolean(remoteStatus && remoteStatus !== code);
  const remoteMismatchNote = hasRemoteMismatch && remoteStatus
    ? `اختلاف وضعیت دریافتی منبع (${MARKET_STATUS_LABELS[remoteStatus]}) با وضعیت محاسبه‌شده از تقویم و ساعت (${MARKET_STATUS_LABELS[code]})`
    : undefined;

  return {
    code,
    labelFa: MARKET_STATUS_LABELS[code],
    tehranTimeStr: tehran.timeStr,
    jalaliDateStr: tehran.jalaliLongStr,
    weekdayFa: tehran.weekdayFa,
    isTradingDay,
    holidayTitle: holiday?.title,
    timelineProgressPct,
    elapsedMinutes,
    remainingMinutes,
    hasRemoteMismatch,
    remoteMismatchNote,
  };
}
