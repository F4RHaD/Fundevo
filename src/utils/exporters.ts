import type { CurrencyUnit } from '../domain/types';
import { rialToDisplayAmount, unitLabelFa } from '../domain/currency';
import { formatJalaliDate } from '../domain/jalali';

export async function exportRowsToExcel(params: {
  filename: string;
  sheetName: string;
  rows: Record<string, string | number | boolean | null | undefined>[];
}) {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(params.rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, params.sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${params.filename}.xlsx`);
}

export async function exportRowsToCsv(params: {
  filename: string;
  rows: Record<string, string | number | boolean | null | undefined>[];
}) {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(params.rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const bom = '\uFEFF';
  const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${params.filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function moneyExportValue(amountRial: number | null | undefined, unit: CurrencyUnit): number | string {
  if (amountRial === null || amountRial === undefined || !Number.isFinite(amountRial)) {
    return 'ناموجود';
  }
  return rialToDisplayAmount(amountRial, unit).toNumber();
}

export function exportMetadataHeader(unit: CurrencyUnit) {
  return {
    واحد_پول: unitLabelFa(unit),
    تاریخ_گزارش_شمسی: formatJalaliDate(new Date().toISOString().slice(0, 10)),
  };
}
