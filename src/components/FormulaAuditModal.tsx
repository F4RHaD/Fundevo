import React from 'react';
import { X, Calculator } from 'lucide-react';
import { FORMULA_REGISTRY } from '../domain/auditRegistry';
import { toPersianDigits } from '../domain/currency';
import { useApp } from '../context/AppContext';

export const FormulaAuditModal: React.FC = () => {
  const { auditFormulaKey, setAuditFormulaKey } = useApp();
  if (!auditFormulaKey) return null;

  const meta = FORMULA_REGISTRY[auditFormulaKey];
  if (!meta) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="formula-audit-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h3 id="formula-audit-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                {meta.nameFa}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {meta.id} · {meta.nameEn} · نسخه {toPersianDigits(meta.version)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuditFormulaKey(null)}
            aria-label="بستن پنجره ممیزی فرمول"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">تعریف و فرمول محاسبه</div>
            <p className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 leading-7 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {meta.definition}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">فیلدهای ورودی</div>
              <div className="mt-1 font-mono-num text-xs text-slate-700 dark:text-slate-300" dir="ltr">
                {meta.inputFields.join(', ')}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">واحد ورودی / خروجی</div>
              <div className="mt-1 text-slate-800 dark:text-slate-200">
                {meta.inputUnits} ← {meta.outputUnit}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">کاربرد صنعتی</div>
              <div className="mt-1 text-slate-800 dark:text-slate-200">{meta.industryApplicability}</div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">دوره محاسبه</div>
              <div className="mt-1 text-slate-800 dark:text-slate-200">{meta.calculationPeriod}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">قانون داده ناقص</div>
              <p className="mt-1 text-xs leading-6 text-slate-700 dark:text-slate-300">{meta.missingDataRules}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">قانون اعتبارسنجی</div>
              <p className="mt-1 text-xs leading-6 text-slate-700 dark:text-slate-300">{meta.validationRules}</p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={() => setAuditFormulaKey(null)}
            className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
