import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, BellRing, Download, Plus, Star, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { SymbolSearchSelect } from '../components/SymbolSearchSelect';
import { WidgetCard } from '../components/WidgetCard';
import {
  displayAmountToRial,
  formatMoney,
  formatNumber,
  formatPct,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { formatJalaliDate } from '../domain/jalali';
import { exportRowsToExcel, moneyExportValue } from '../utils/exporters';

type WatchSortCol = 'SYMBOL' | 'QUALITY' | 'PRICE' | 'INTRINSIC' | 'THRESHOLD' | 'MOS';
type PortSortCol = 'SYMBOL' | 'SHARES' | 'PRICE' | 'VALUE' | 'DIVIDENDS' | 'RETURN' | 'MOS' | 'DATE';

export const PortfolioPage: React.FC = () => {
  const {
    data,
    openCompanyDetail,
    toggleWatchlist,
    savePortfolioHolding,
    deletePortfolioHolding,
    setActiveSection,
  } = useApp();

  const [companyId, setCompanyId] = useState<string>('foolad');
  const [shares, setShares] = useState<string>('');
  const [avgBuyPriceDisplay, setAvgBuyPriceDisplay] = useState<string>('');
  const [buyDate, setBuyDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [receivedDividendsDisplay, setReceivedDividendsDisplay] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [watchSort, setWatchSort] = useState<{ col: WatchSortCol; dir: 'asc' | 'desc' }>({ col: 'MOS', dir: 'desc' });
  const [portSort, setPortSort] = useState<{ col: PortSortCol; dir: 'asc' | 'desc' }>({ col: 'VALUE', dir: 'desc' });

  const unit = data?.settings.currencyUnit ?? 'TOMAN';
  const analyzedCompanies = data?.analyzedCompanies ?? [];
  const watchlist = data?.watchlist ?? [];
  const portfolio = data?.portfolio ?? [];

  const companyMap = useMemo(() => {
    const m = new Map(analyzedCompanies.map((a) => [a.company.id, a]));
    return m;
  }, [analyzedCompanies]);

  const symbolOptions = useMemo(
    () =>
      analyzedCompanies.map((a) => ({
        id: a.company.id,
        symbol: a.company.symbol,
        nameFa: a.company.nameFa,
        industryLabelFa: a.company.industryLabelFa,
        inWatchlist: watchlist.includes(a.company.id),
      })),
    [analyzedCompanies, watchlist]
  );

  const watchlistItems = useMemo(() => {
    const items = analyzedCompanies.filter((a) => watchlist.includes(a.company.id));
    const mul = watchSort.dir === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      switch (watchSort.col) {
        case 'SYMBOL':
          return mul * a.company.symbol.localeCompare(b.company.symbol, 'fa');
        case 'QUALITY':
          return mul * (a.quality.qualityScore - b.quality.qualityScore);
        case 'PRICE':
          return mul * (a.company.currentPriceRial - b.company.currentPriceRial);
        case 'INTRINSIC':
          return mul * ((a.valuation.primaryIntrinsicPerShareRial ?? 0) - (b.valuation.primaryIntrinsicPerShareRial ?? 0));
        case 'THRESHOLD':
          return mul * ((a.valuation.buyPriceThresholdRial ?? 0) - (b.valuation.buyPriceThresholdRial ?? 0));
        case 'MOS':
        default:
          return mul * ((a.valuation.marginOfSafetyPct ?? -999) - (b.valuation.marginOfSafetyPct ?? -999));
      }
    });
  }, [analyzedCompanies, watchlist, watchSort]);

  const enrichedPortfolio = useMemo(() => {
    const rows = portfolio.map((h) => {
      const analyzed = companyMap.get(h.companyId);
      const currentPriceRial = analyzed?.company.currentPriceRial ?? h.avgBuyPriceRial;
      const intrinsicRial = analyzed?.valuation.primaryIntrinsicPerShareRial ?? null;
      const mosPct = analyzed?.valuation.marginOfSafetyPct ?? null;
      const costBasisRial = h.shares * h.avgBuyPriceRial;
      const marketValueRial = h.shares * currentPriceRial;
      const totalGainRial = marketValueRial + h.receivedDividendsRial - costBasisRial;
      const totalReturnPct = costBasisRial > 0 ? (totalGainRial / costBasisRial) * 100 : 0;

      return {
        holding: h,
        analyzed,
        currentPriceRial,
        intrinsicRial,
        mosPct,
        costBasisRial,
        marketValueRial,
        totalGainRial,
        totalReturnPct,
      };
    });
    const mul = portSort.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      switch (portSort.col) {
        case 'SYMBOL':
          return mul * a.holding.symbol.localeCompare(b.holding.symbol, 'fa');
        case 'SHARES':
          return mul * (a.holding.shares - b.holding.shares);
        case 'PRICE':
          return mul * (a.currentPriceRial - b.currentPriceRial);
        case 'DIVIDENDS':
          return mul * (a.holding.receivedDividendsRial - b.holding.receivedDividendsRial);
        case 'RETURN':
          return mul * (a.totalReturnPct - b.totalReturnPct);
        case 'MOS':
          return mul * ((a.mosPct ?? -999) - (b.mosPct ?? -999));
        case 'DATE':
          return mul * a.holding.buyDate.localeCompare(b.holding.buyDate);
        case 'VALUE':
        default:
          return mul * (a.marketValueRial - b.marketValueRial);
      }
    });
    return rows;
  }, [portfolio, companyMap, portSort]);

  const totals = useMemo(() => {
    const totalCost = enrichedPortfolio.reduce((s, r) => s + r.costBasisRial, 0);
    const totalValue = enrichedPortfolio.reduce((s, r) => s + r.marketValueRial, 0);
    const totalDividends = enrichedPortfolio.reduce((s, r) => s + r.holding.receivedDividendsRial, 0);
    const totalGain = totalValue + totalDividends - totalCost;
    const totalReturnPct = totalCost > 0 ? (totalGain / totalCost) * 100 : 0;
    const weightedMos =
      totalValue > 0
        ? enrichedPortfolio.reduce((s, r) => s + (r.mosPct ?? 0) * r.marketValueRial, 0) / totalValue
        : null;
    return { totalCost, totalValue, totalDividends, totalGain, totalReturnPct, weightedMos };
  }, [enrichedPortfolio]);

  if (!data) return null;
  const { settings } = data;

  const handleAddHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedShares = Number(shares);
    const parsedPrice = Number(avgBuyPriceDisplay);
    const parsedDiv = Number(receivedDividendsDisplay || '0');

    if (!companyId) {
      setFormError('لطفاً نماد شرکت را انتخاب کنید.');
      return;
    }
    if (!Number.isFinite(parsedShares) || parsedShares <= 0) {
      setFormError('تعداد سهام باید عددی مثبت باشد.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFormError(`میانگین قیمت خرید به ${unitLabelFa(unit)} باید عددی مثبت باشد.`);
      return;
    }
    if (!Number.isFinite(parsedDiv) || parsedDiv < 0) {
      setFormError('مبلغ سود تقسیمی دریافتی نمی‌تواند منفی باشد.');
      return;
    }

    const selected = companyMap.get(companyId);
    if (!selected) {
      setFormError('شرکت انتخاب‌شده معتبر نیست.');
      return;
    }

    setSubmitting(true);
    try {
      await savePortfolioHolding({
        companyId,
        symbol: selected.company.symbol,
        shares: Math.round(parsedShares),
        avgBuyPriceRial: displayAmountToRial(parsedPrice, unit),
        buyDate: buyDate || new Date().toISOString().slice(0, 10),
        receivedDividendsRial: displayAmountToRial(parsedDiv, unit),
        notes: notes.trim(),
      });
      setShares('');
      setAvgBuyPriceDisplay('');
      setReceivedDividendsDisplay('0');
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'خطا در ثبت دارایی');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    const rows = enrichedPortfolio.map((r) => ({
      نماد: r.holding.symbol,
      شرکت: r.analyzed?.company.nameFa ?? r.holding.symbol,
      تعداد_سهم: r.holding.shares,
      قیمت_خرید: moneyExportValue(r.holding.avgBuyPriceRial, unit),
      قیمت_روز: moneyExportValue(r.currentPriceRial, unit),
      ارزش_روز: moneyExportValue(r.marketValueRial, unit),
      سود_تقسیمی_دریافتی: moneyExportValue(r.holding.receivedDividendsRial, unit),
      بازده_کل_درصد: Number(r.totalReturnPct.toFixed(2)),
      حاشیه_امنیت_درصد: r.mosPct ?? 'ناموجود',
      واحد_پول: unitLabelFa(unit),
      تاریخ_خرید_شمسی: formatJalaliDate(r.holding.buyDate),
    }));
    exportRowsToExcel({ filename: 'fundevo-portfolio', sheetName: 'پرتفوی سرمایه‌گذاری', rows });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            پرتفوی سرمایه‌گذاری بلندمدت و فهرست پیگیری (Watchlist)
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            پایش فاصله قیمت بازار تا ارزش ذاتی، محاسبه بازده کل با احتساب سود تقسیمی دریافتی، و هشدار ورود به منطقه خرید
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <Download className="h-3.5 w-3.5" />
          <span>خروجی Excel پرتفوی</span>
        </button>
      </div>

      {/* Summary KPIs wrapped in WidgetCard */}
      <WidgetCard
        widgetId="portfolio-summary-kpis"
        title="خلاصه پرتفوی شخصی و سود و زیان"
        subtitle={`جمع ارزش ${toPersianDigits(enrichedPortfolio.length)} موقعیت فعال در سبد`}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">ارزش روز سهام پرتفوی</div>
            <div className="mt-2 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMoney(totals.totalValue, unit, { compact: true })}
            </div>
            <div className="mt-1 font-mono-num text-xs text-slate-500 dark:text-slate-400">
              بهای تمام‌شده: {formatMoney(totals.totalCost, unit, { compact: true })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">سود نقدی (DPS) دریافتی</div>
            <div className="mt-2 font-mono-num text-xl font-bold text-teal-700 dark:text-teal-400">
              {formatMoney(totals.totalDividends, unit, { compact: true })}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">لحاظ‌شده در بازده کل</div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">بازده کل (قیمتی + نقدی)</div>
            <div
              className={`mt-2 font-mono-num text-xl font-bold ${
                totals.totalGain >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatPct(totals.totalReturnPct, 1, true)}
            </div>
            <div className="mt-1 font-mono-num text-xs text-slate-500 dark:text-slate-400">
              {formatMoney(totals.totalGain, unit, { compact: true })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800/80 dark:bg-slate-950/45">
            <div className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>حاشیه امنیت وزنی پرتفوی</span>
              <HelpTip
                title="حاشیه امنیت وزنی پرتفوی"
                description="میانگین وزنی حاشیه امنیت سهم‌های موجود در سبد شما بر اساس ارزش روز هر سهم."
              />
            </div>
            <div className="mt-2 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatPct(totals.weightedMos, 1, true)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              آستانه خرید مطلوب: {toPersianDigits(settings.quadrantThresholds.undervaluedMosMinPct)}٪+
            </div>
          </div>
        </div>
      </WidgetCard>

      {/* Watchlist with Buy-Zone Alerts */}
      <div className="glass-panel rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            فهرست پیگیری و هشدارهای منطقه خرید ({toPersianDigits(watchlistItems.length)} نماد)
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              هشدار خودکار هنگام رسیدن حاشیه امنیت به آستانه ارزش‌گذاری
            </span>
            <button
              type="button"
              onClick={() => setActiveSection('data-management')}
              className="rounded-xl border border-teal-700/30 bg-teal-50/75 px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/60 dark:hover:text-teal-200"
            >
              انتخاب سهم از {toPersianDigits(data.marketUniverse.length)} نماد بورس
            </button>
          </div>
        </div>

        {watchlistItems.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            هیچ نمادی در فهرست پیگیری وجود ندارد. از صفحه «مدیریت داده و انتخاب سهام» زیر تنظیمات یا «غربالگری» نمادهای دلخواه خود را به واچ‌لیست اضافه کنید.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {(
                    [
                      ['SYMBOL', 'نماد'],
                      ['QUALITY', 'کیفیت / نقدشوندگی'],
                      ['PRICE', `قیمت روز (${unitLabelFa(unit)})`],
                      ['INTRINSIC', 'ارزش ذاتی'],
                      ['THRESHOLD', 'سقف خرید با MOS'],
                      ['MOS', 'حاشیه امنیت فعلی'],
                    ] as [WatchSortCol, string][]
                  ).map(([col, label]) => (
                    <th key={col} className="py-2.5 font-medium">
                      <button
                        type="button"
                        onClick={() =>
                          setWatchSort((prev) =>
                            prev.col === col
                              ? { col, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
                              : { col, dir: col === 'SYMBOL' ? 'asc' : 'desc' }
                          )
                        }
                        className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        <span>{label}</span>
                        {watchSort.col === col ? (
                          watchSort.dir === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                          ) : (
                            <ArrowUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-45" />
                        )}
                      </button>
                    </th>
                  ))}
                  <th className="py-2.5 font-medium">وضعیت هشدار</th>
                  <th className="py-2.5 font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {watchlistItems.map((item) => {
                  const mos = item.valuation.marginOfSafetyPct;
                  const inBuyZone =
                    mos !== null &&
                    mos >= settings.quadrantThresholds.undervaluedMosMinPct;
                  return (
                    <tr key={item.company.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCompanyDetail(item.company.id)}
                            className="font-bold text-teal-700 hover:underline dark:text-teal-400"
                          >
                            {item.company.symbol}
                          </button>
                          <DataFreshnessBadge
                            observedAt={item.company.epsUpdatedAt ?? item.company.provenance.observedAt}
                            label={`داده ${item.company.symbol}`}
                            source={item.company.provenance.source}
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.company.nameFa}</div>
                      </td>
                      <td className="py-3 font-mono-num">
                        کیفیت {toPersianDigits(item.quality.qualityScore)} · {item.liquidity.statusLabelFa}
                      </td>
                      <td className="py-3 font-mono-num">
                        {formatMoney(item.company.currentPriceRial, unit, { includeUnit: false })}
                      </td>
                      <td className="py-3 font-mono-num font-semibold">
                        {formatMoney(item.valuation.primaryIntrinsicPerShareRial, unit, { includeUnit: false })}
                      </td>
                      <td className="py-3 font-mono-num">
                        {formatMoney(item.valuation.buyPriceThresholdRial, unit, { includeUnit: false })}
                      </td>
                      <td
                        className={`py-3 font-mono-num font-bold ${
                          inBuyZone ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {formatPct(mos, 1, true)}
                      </td>
                      <td className="py-3">
                        {inBuyZone ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <BellRing className="h-3.5 w-3.5" />
                            <span>در محدوده خرید ارزشی</span>
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">در انتظار اصلاح قیمت</span>
                        )}
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => toggleWatchlist(item.company.id)}
                          aria-label={`حذف ${item.company.symbol} از پیگیری`}
                          className="text-amber-500 hover:text-slate-400"
                        >
                          <Star className="h-4 w-4" fill="currentColor" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Portfolio Holdings + Add Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAddHolding}
          className="glass-panel lg:col-span-4 rounded-2xl border p-5 space-y-3.5"
        >
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">افزودن دارایی به پرتفوی</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ارقام قیمت بر مبنای {unitLabelFa(unit)} وارد و با دقت Decimal در پایگاه داده ذخیره می‌شوند.
            </p>
          </div>

          <div>
            <label htmlFor="port-company" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              نماد شرکت
            </label>
            <SymbolSearchSelect
              id="port-company"
              options={symbolOptions}
              value={companyId}
              onChange={setCompanyId}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="port-shares" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                تعداد سهام
              </label>
              <input
                id="port-shares"
                type="number"
                min="1"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                placeholder={`مثلاً ${toPersianDigits('10000')}`}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label htmlFor="port-price" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                قیمت خرید ({unitLabelFa(unit)})
              </label>
              <input
                id="port-price"
                type="number"
                min="0.1"
                step="0.1"
                value={avgBuyPriceDisplay}
                onChange={(e) => setAvgBuyPriceDisplay(e.target.value)}
                placeholder={`مثلاً ${toPersianDigits('480')}`}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="port-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                تاریخ خرید (میلادی)
              </label>
              <input
                id="port-date"
                type="date"
                value={buyDate}
                onChange={(e) => setBuyDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                معادل شمسی: {formatJalaliDate(buyDate)}
              </div>
            </div>

            <div>
              <label htmlFor="port-div" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                سود نقدی دریافتی ({unitLabelFa(unit)})
              </label>
              <input
                id="port-div"
                type="number"
                min="0"
                step="1"
                value={receivedDividendsDisplay}
                onChange={(e) => setReceivedDividendsDisplay(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-num text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label htmlFor="port-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              یادداشت سرمایه‌گذاری
            </label>
            <input
              id="port-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="تز سرمایه‌گذاری یا شرط خروج..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {formError && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:hover:bg-teal-600 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            <span>{submitting ? 'در حال ثبت...' : 'ثبت دارایی در پرتفوی'}</span>
          </button>
        </form>

        <div className="glass-panel lg:col-span-8 rounded-2xl border p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              موقعیت‌های فعال پرتفوی ({toPersianDigits(enrichedPortfolio.length)})
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              واحد نمایش: {unitLabelFa(unit)}
            </span>
          </div>

          {enrichedPortfolio.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              پرتفوی شما خالی است. از فرم مقابل اولین موقعیت بلندمدت خود را ثبت کنید.
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {(
                      [
                        ['SYMBOL', 'نماد'],
                        ['SHARES', 'تعداد سهم'],
                        ['PRICE', 'خرید / روز'],
                        ['VALUE', 'ارزش روز'],
                        ['DIVIDENDS', 'سود نقدی'],
                        ['RETURN', 'بازده کل'],
                        ['MOS', 'حاشیه امنیت'],
                        ['DATE', 'تاریخ خرید'],
                      ] as [PortSortCol, string][]
                    ).map(([col, label]) => (
                      <th key={col} className="py-2.5 font-medium">
                        <button
                          type="button"
                          onClick={() =>
                            setPortSort((prev) =>
                              prev.col === col
                                ? { col, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
                                : { col, dir: col === 'SYMBOL' ? 'asc' : 'desc' }
                            )
                          }
                          className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          <span>{label}</span>
                          {portSort.col === col ? (
                            portSort.dir === 'desc' ? (
                              <ArrowDown className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                            ) : (
                              <ArrowUp className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-45" />
                          )}
                        </button>
                      </th>
                    ))}
                    <th className="py-2.5 font-medium">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {enrichedPortfolio.map((row) => (
                    <tr key={row.holding.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => openCompanyDetail(row.holding.companyId)}
                          className="font-bold text-teal-700 hover:underline dark:text-teal-400"
                        >
                          {row.holding.symbol}
                        </button>
                        {row.holding.notes && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                            {row.holding.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 font-mono-num">{formatNumber(row.holding.shares, 0)}</td>
                      <td className="py-3 font-mono-num">
                        <div>{formatMoney(row.holding.avgBuyPriceRial, unit, { includeUnit: false })}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          روز: {formatMoney(row.currentPriceRial, unit, { includeUnit: false })}
                        </div>
                      </td>
                      <td className="py-3 font-mono-num font-semibold">
                        {formatMoney(row.marketValueRial, unit, { compact: true })}
                      </td>
                      <td className="py-3 font-mono-num text-teal-700 dark:text-teal-400">
                        {formatMoney(row.holding.receivedDividendsRial, unit, { compact: true })}
                      </td>
                      <td
                        className={`py-3 font-mono-num font-bold ${
                          row.totalReturnPct >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(row.totalReturnPct, 1, true)}
                      </td>
                      <td className="py-3 font-mono-num">{formatPct(row.mosPct, 1, true)}</td>
                      <td className="py-3 font-mono-num text-slate-500 dark:text-slate-400">
                        {formatJalaliDate(row.holding.buyDate)}
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => deletePortfolioHolding(row.holding.id)}
                          aria-label={`حذف دارایی ${row.holding.symbol}`}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
