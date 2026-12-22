import React, { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpLeft,
  Calculator,
  ExternalLink,
  GripVertical,
  LayoutGrid,
  Pin,
  PinOff,
  RotateCcw,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataFreshnessBadge } from '../components/DataFreshnessBadge';
import { HelpTip } from '../components/HelpTip';
import { SourceHealthBanner } from '../components/SourceHealthBanner';
import { WidgetCard } from '../components/WidgetCard';
import {
  TradingValueCategoryPanel,
  loadStoredTradingValueCategories,
  saveStoredTradingValueCategories,
} from '../components/TradingValueCategoryPanel';
import { computeAssetComparison } from '../domain/assets';
import {
  computeDollarizedMarketCap,
  formatMoney,
  formatNumber,
  formatPct,
  formatUsd,
  rialToHemmat,
  toPersianDigits,
  unitLabelFa,
} from '../domain/currency';
import { formatJalaliDate, formatJalaliDateTime } from '../domain/jalali';
import { computeGoldMacroGauge, simulateFxIndustrySensitivity } from '../domain/macroAndFx';
import type { DashboardWidgetConfig } from '../domain/types';
import { computeSensitivityMatrix } from '../domain/valuation';
import {
  aggregateMarketHistoryByRange,
  getGranularityForRange,
  mergeFxHistorySeries,
} from '../domain/marketSeries';
import {
  buildTradingValueSeries,
  formatCompactVolumeFa,
  type TradingValueCategoryKey,
  type TradingValueHistoryDataset,
} from '../domain/tradingValueCategories';
import {
  WIDGET_CATALOG,
  type MarketChartTimeRange,
  type WidgetDefinition,
  getWidgetDefinition,
  resolveDashboardWidgets,
} from '../domain/widgets';

let cachedTradingValueDataset: TradingValueHistoryDataset | null = null;
let tradingValueDatasetPromise: Promise<TradingValueHistoryDataset> | null = null;

function fetchTradingValueDatasetOnce(): Promise<TradingValueHistoryDataset> {
  if (cachedTradingValueDataset) return Promise.resolve(cachedTradingValueDataset);
  if (tradingValueDatasetPromise) return tradingValueDatasetPromise;
  tradingValueDatasetPromise = fetch('/api/market/trading-value-history')
    .then(async (res) => {
      if (!res.ok) throw new Error('خطا در دریافت تاریخچه ۱۰ ساله ارزش معاملات');
      const data = (await res.json()) as TradingValueHistoryDataset;
      cachedTradingValueDataset = data;
      return data;
    })
    .catch((err) => {
      tradingValueDatasetPromise = null;
      throw err;
    });
  return tradingValueDatasetPromise;
}

type ChartMetric = 'MARKET_CAP_USD' | 'MARKET_CAP_LOCAL' | 'MARKET_PE' | 'INDICES' | 'TRADING_FLOW';

interface DashTooltipItem {
  name?: string;
  color?: string;
  value?: number;
  payload?: {
    jalaliTooltipLabel?: string;
    isMissingData?: boolean;
    isMissingFlow?: boolean;
    missingReasonFa?: string;
    missingFlowReasonFa?: string;
    granularity?: 'DAILY' | 'MONTHLY';
    totalValHemmat?: number;
    avgDailyVolume?: number;
    totalVolume?: number;
    activeDaysCount?: number;
    tradingDaysCount?: number;
    isLiveFallback?: boolean;
  };
}

const DashGlassTooltip: React.FC<{
  active?: boolean;
  payload?: DashTooltipItem[];
  label?: string;
  isFlowChart?: boolean;
  valueFormatter: (val: number, name: string) => [string, string];
}> = ({ active, payload, label, isFlowChart = false, valueFormatter }) => {
  if (!active || !payload || payload.length === 0) return null;
  const rowPayload = payload[0]?.payload;
  const displayLabel = rowPayload?.jalaliTooltipLabel ?? (label !== undefined ? String(label) : '');
  const showMissingWarning = isFlowChart
    ? Boolean(rowPayload?.isMissingFlow || rowPayload?.isMissingData)
    : Boolean(rowPayload?.isMissingData);
  const warningText = isFlowChart
    ? rowPayload?.missingFlowReasonFa || rowPayload?.missingReasonFa || 'داده واقعی برای این بازه در دسترس نیست.'
    : rowPayload?.missingReasonFa || 'داده تاریخی واقعی برای این بازه موجود نبوده است.';

  return (
    <div
      dir="rtl"
      className="glass-tooltip pointer-events-none max-w-[285px] min-w-[215px] rounded-xl px-3 py-2 text-[11px] text-slate-800 dark:text-slate-100"
    >
      {displayLabel !== '' && (
        <div className="mb-1 border-b border-slate-200/70 pb-1 font-bold text-slate-900 dark:border-slate-700/70 dark:text-slate-50">
          {toPersianDigits(displayLabel)}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const [formattedVal, labelName] = valueFormatter(
            Number(entry.value ?? 0),
            String(entry.name ?? '')
          );
          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: showMissingWarning ? '#d97706' : entry.color || '#0f766e' }}
                />
                <span className="text-slate-600 dark:text-slate-300">{labelName}</span>
              </div>
              <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                {formattedVal}
              </span>
            </div>
          );
        })}

        {isFlowChart && !showMissingWarning && rowPayload && (
          <>
            {rowPayload.granularity === 'MONTHLY' &&
              rowPayload.totalValHemmat !== undefined &&
              rowPayload.totalValHemmat > 0 && (
                <div className="flex items-center justify-between gap-3 border-t border-slate-200/60 pt-1 dark:border-slate-700/60">
                  <span className="text-slate-500 dark:text-slate-400">مجموع کل ماه</span>
                  <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatNumber(rowPayload.totalValHemmat, 1)} همت
                  </span>
                </div>
              )}
            {rowPayload.avgDailyVolume !== undefined && rowPayload.avgDailyVolume > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {rowPayload.granularity === 'DAILY' ? 'حجم معاملات روز' : 'میانگین حجم روزانه'}
                </span>
                <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                  {formatCompactVolumeFa(rowPayload.avgDailyVolume)} برگه
                </span>
              </div>
            )}
            {rowPayload.isLiveFallback && (
              <div className="pt-0.5 text-[10px] text-teal-700 dark:text-teal-400">
                ثبت‌شده از نمای زنده TSETMC
              </div>
            )}
          </>
        )}
      </div>
      {showMissingWarning && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-400/60 bg-amber-50/90 px-2 py-1.5 text-[10px] leading-4 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{warningText}</span>
        </div>
      )}
    </div>
  );
};

interface MissingDotProps {
  cx?: number;
  cy?: number;
  payload?: { isMissingData?: boolean };
  normalRadius?: number;
  fill?: string;
}

const MissingWarningDot: React.FC<MissingDotProps> = ({
  cx,
  cy,
  payload,
  normalRadius = 0,
  fill = '#0f766e',
}) => {
  if (cx === undefined || cy === undefined || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  if (payload?.isMissingData) {
    return (
      <g className="cursor-help">
        <circle cx={cx} cy={cy - 8} r={6.5} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.2} />
        <text
          x={cx}
          y={cy - 4.5}
          textAnchor="middle"
          fontSize={9}
          fontWeight={800}
          fill="#0f172a"
        >
          !
        </text>
        <circle cx={cx} cy={cy} r={2.5} fill="#d97706" />
      </g>
    );
  }
  if (normalRadius > 0) {
    return <circle cx={cx} cy={cy} r={normalRadius} fill={fill} />;
  }
  return null;
};

interface TradingFlowBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: { isMissingFlow?: boolean; isMissingData?: boolean };
  compactMode?: boolean;
}

const TradingFlowBarShape: React.FC<TradingFlowBarShapeProps> = ({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  fill = '#0f766e',
  payload,
  compactMode = false,
}) => {
  const isMissing = Boolean(payload?.isMissingFlow || payload?.isMissingData);
  const safeW = Math.max(0, width);
  if (isMissing) {
    const cx = x + safeW / 2;
    const baseY = y + height;
    const badgeR = compactMode ? 4.5 : 6.5;
    return (
      <g className="cursor-help">
        {/* Transparent taller hit area so hovering a 0 bar triggers the warning tooltip effortlessly */}
        <rect x={x} y={baseY - 22} width={safeW} height={24} fill="transparent" />
        {/* Subtle amber baseline representing 0 */}
        <rect x={x} y={baseY - 2} width={safeW} height={2.5} rx={1} fill="#f59e0b" fillOpacity={0.85} />
        {/* Circular warning ! marker above 0 */}
        <circle cx={cx} cy={baseY - 9} r={badgeR} fill="#f59e0b" stroke="#ffffff" strokeWidth={compactMode ? 0.8 : 1.2} />
        {!compactMode && (
          <text
            x={cx}
            y={baseY - 5.5}
            textAnchor="middle"
            fontSize={9}
            fontWeight={800}
            fill="#0f172a"
          >
            !
          </text>
        )}
      </g>
    );
  }
  if (height <= 0) return null;
  const r = Math.min(4, safeW / 2, height / 2);
  return <rect x={x} y={y} width={safeW} height={height} rx={r} ry={r} fill={fill} />;
};

interface SortableWidgetInjectedProps {
  sortableRef: React.Ref<HTMLDivElement>;
  sortableStyle: React.CSSProperties;
  dragHandleProps: React.HTMLAttributes<HTMLButtonElement>;
  isDragging: boolean;
}

const SortableWidgetSlot: React.FC<{
  id: string;
  children: (injected: SortableWidgetInjectedProps) => React.ReactNode;
}> = ({ id, children }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const sortableStyle: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: transition || 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
    zIndex: isDragging ? 20 : undefined,
  };
  return (
    <>
      {children({
        sortableRef: setNodeRef,
        sortableStyle,
        dragHandleProps: {
          ...attributes,
          ...listeners,
        } as React.HTMLAttributes<HTMLButtonElement>,
        isDragging,
      })}
    </>
  );
};

const CATEGORY_TABS: { key: 'ALL' | WidgetDefinition['category']; labelFa: string }[] = [
  { key: 'ALL', labelFa: 'همه ویجت‌ها' },
  { key: 'MARKET', labelFa: 'شاخص و بازار' },
  { key: 'VALUATION', labelFa: 'ارزش‌گذاری و غربالگری' },
  { key: 'MACRO', labelFa: 'ارز و طلا' },
  { key: 'ANALYTICS', labelFa: 'تحلیل بنیادی و دارایی‌ها' },
  { key: 'PORTFOLIO', labelFa: 'پرتفوی و تقویم' },
];

export const DashboardPage: React.FC = () => {
  const {
    data,
    selectedCompanyId,
    openCompanyDetail,
    setAuditFormulaKey,
    setActiveSection,
    isWidgetPinned,
    toggleDashboardWidget,
    moveDashboardWidget,
    reorderDashboardWidgets,
    updateDashboardWidgetSpan,
    updateDashboardWidgetSettings,
    resetDashboardWidgets,
  } = useApp();

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogCategory, setCatalogCategory] = useState<'ALL' | WidgetDefinition['category']>('ALL');
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const marketHistory = data?.marketHistory ?? [];
  const analyzedCompanies = data?.analyzedCompanies ?? [];
  const dividendEvents = data?.dividendEvents ?? [];
  const watchlist = data?.watchlist ?? [];
  const unit = data?.settings.currencyUnit ?? 'TOMAN';

  const resolvedWidgets = useMemo(
    () => resolveDashboardWidgets(data?.settings.dashboardWidgets),
    [data?.settings.dashboardWidgets]
  );

  const widgetIds = useMemo(() => resolvedWidgets.map((w) => w.id), [resolvedWidgets]);
  const activeDragWidget = activeDragId
    ? resolvedWidgets.find((w) => w.id === activeDragId) ?? null
    : null;
  const activeDragDef = activeDragWidget ? getWidgetDefinition(activeDragWidget.id) : undefined;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over || active.id === over.id) return;
    await reorderDashboardWidgets(String(active.id), String(over.id));
  };

  const handleDragCancel = () => {
    setActiveDragId(null);
  };

  const historyWidget = resolvedWidgets.find((w) => w.id === 'dash-market-history');
  const chartMetric = (historyWidget?.settings?.metric as ChartMetric) || 'MARKET_CAP_USD';
  const timeRange = (historyWidget?.settings?.timeRange as MarketChartTimeRange) || '1Y';
  const usdBasis = (historyWidget?.settings?.usdBasis as 'FREE' | 'CENTER') || 'FREE';
  const chartGranularity = getGranularityForRange(timeRange);

  const [tvDataset, setTvDataset] = useState<TradingValueHistoryDataset | null>(
    () => cachedTradingValueDataset
  );
  const [tvLoading, setTvLoading] = useState<boolean>(!cachedTradingValueDataset);
  const [tvError, setTvError] = useState<string | null>(null);
  const [selectedTvCategories, setSelectedTvCategories] = useState<TradingValueCategoryKey[]>(() =>
    loadStoredTradingValueCategories()
  );

  useEffect(() => {
    if (cachedTradingValueDataset) {
      setTvDataset(cachedTradingValueDataset);
      setTvLoading(false);
      return;
    }
    let active = true;
    setTvLoading(true);
    fetchTradingValueDatasetOnce()
      .then((dataset) => {
        if (!active) return;
        setTvDataset(dataset);
        setTvError(null);
      })
      .catch((err) => {
        if (!active) return;
        setTvError(err instanceof Error ? err.message : 'خطا در بارگذاری تاریخچه ارزش معاملات');
      })
      .finally(() => {
        if (active) setTvLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleChangeTvCategories = (next: TradingValueCategoryKey[]) => {
    setSelectedTvCategories(next);
    saveStoredTradingValueCategories(next);
  };

  const filteredHistory = useMemo(() => {
    const aggregated = aggregateMarketHistoryByRange(marketHistory, timeRange);
    return aggregated.map((pt) => {
      const totalCapRial = pt.bourseCapRial + pt.farabourseCapRial;
      const usdRate = usdBasis === 'FREE' ? pt.freeUsdRial : pt.centerUsdRial;
      const usdCapBillions = pt.isMissingData
        ? 0
        : (computeDollarizedMarketCap(totalCapRial, usdRate) ?? 0) / 1e9;
      const hasFlow = pt.dailyValueRial !== null && pt.dailyValueRial > 0;
      return {
        ...pt,
        totalCapHemmat: pt.isMissingData ? 0 : Number(rialToHemmat(totalCapRial).toFixed(1)),
        usdCapBillions: Number(usdCapBillions.toFixed(1)),
        // Missing flow plots as 0 (never dropped!) with isMissingFlow=true warning badge & hover tooltip
        dailyValHemmat: hasFlow ? Number(rialToHemmat(pt.dailyValueRial!).toFixed(2)) : 0,
        retailFlowHemmat:
          pt.retailNetFlowRial !== null ? Number(rialToHemmat(pt.retailNetFlowRial).toFixed(2)) : 0,
      };
    });
  }, [marketHistory, timeRange, usdBasis]);

  const tradingValueResult = useMemo(() => {
    if (!tvDataset) return null;
    const liveExtras = marketHistory
      .filter((h) => h.dailyValueSource === 'TSETMC' && h.dailyValueRial && h.dailyValueRial > 0)
      .map((h) => ({
        date: h.date,
        dailyValueRial: h.dailyValueRial,
        dailyValueSource: h.dailyValueSource,
      }));
    return buildTradingValueSeries({
      dataset: tvDataset,
      categories: selectedTvCategories,
      range: timeRange,
      liveExtras,
    });
  }, [tvDataset, selectedTvCategories, timeRange, marketHistory]);

  const missingDataBucketsCount = useMemo(
    () => filteredHistory.filter((pt) => pt.isMissingData).length,
    [filteredHistory]
  );
  const missingFlowBucketsCount = useMemo(() => {
    if (tradingValueResult) return tradingValueResult.missingBucketsCount;
    return filteredHistory.filter((pt) => pt.isMissingFlow || pt.isMissingData).length;
  }, [tradingValueResult, filteredHistory]);

  const topOpportunities = useMemo(() => {
    const base =
      watchlist.length > 0
        ? analyzedCompanies.filter((a) => watchlist.includes(a.company.id))
        : analyzedCompanies;
    const list = base.length > 0 ? base : analyzedCompanies;
    return [...list]
      .sort(
        (a, b) =>
          b.quality.qualityScore +
          (b.valuation.marginOfSafetyPct ?? -50) -
          (a.quality.qualityScore + (a.valuation.marginOfSafetyPct ?? -50))
      )
      .slice(0, 6);
  }, [analyzedCompanies, watchlist]);

  const upcomingDividends = useMemo(
    () => dividendEvents.filter((d) => d.paymentStatus !== 'PAID').slice(0, 5),
    [dividendEvents]
  );

  const selectedCompany = useMemo(
    () => analyzedCompanies.find((c) => c.company.id === selectedCompanyId) ?? analyzedCompanies[0],
    [analyzedCompanies, selectedCompanyId]
  );

  const fxChartData = useMemo(() => {
    const freeUsdSeries = data?.assetSeries.find((s) => s.id === 'free_usd');
    return mergeFxHistorySeries(data?.exchangeRates ?? [], freeUsdSeries, unit, 30);
  }, [data?.exchangeRates, data?.assetSeries, unit]);

  const fxSensRows = useMemo(() => {
    if (!data) return [];
    const baseUsd = data.latestRates.freeUsd?.rateValueRial || 1_000_000;
    return simulateFxIndustrySensitivity({
      baseUsdRial: baseUsd,
      simulatedUsdRial: Math.round(baseUsd * 1.2),
      marketUniverse: data.marketUniverse ?? [],
      analyzedCompanies,
    }).slice(0, 7);
  }, [data, analyzedCompanies]);

  const assetComp = useMemo(() => {
    const seriesList = data?.assetSeries ?? [];
    if (seriesList.length === 0) return { rows: [], chartSeries: [] };
    const allDates = seriesList.flatMap((s) => s.points.map((p) => p.date)).sort();
    const endDate = allDates[allDates.length - 1] ?? '2026-03-20';
    const startDate = allDates[0] ?? '2021-03-21';
    return computeAssetComparison({
      seriesList,
      startDate,
      endDate,
      initialCapitalRial: 1_000_000_000,
    });
  }, [data?.assetSeries]);

  const goldGaugeEval = useMemo(() => {
    if (!data?.goldMacro) return null;
    return computeGoldMacroGauge(data.goldMacro);
  }, [data?.goldMacro]);

  const goldBubbleRows = useMemo(() => {
    if (!data?.goldMacro?.goldUsdPerOz || !data?.latestRates.freeUsd?.rateValueRial) return [];
    const ozGrams = 31.1034768;
    const freeUsdRial = data.latestRates.freeUsd.rateValueRial;
    const gold18k = data.assetSeries.find((s) => s.id === 'gold_18k');
    const coin = data.assetSeries.find((s) => s.id === 'emami_coin');
    const spot18k = gold18k?.points[gold18k.points.length - 1]?.value ?? null;
    const spotCoin = coin?.points[coin.points.length - 1]?.value ?? null;
    const intrinsic18k = Math.round((data.goldMacro.goldUsdPerOz / ozGrams) * 0.75 * freeUsdRial);
    const intrinsicCoin = Math.round((data.goldMacro.goldUsdPerOz / ozGrams) * 8.133 * 0.9 * freeUsdRial);
    return [
      {
        labelFa: 'طلای ۱۸ عیار (۱ گرم)',
        spot: spot18k,
        intrinsic: intrinsic18k,
        bubblePct: spot18k !== null && intrinsic18k > 0 ? ((spot18k - intrinsic18k) / intrinsic18k) * 100 : null,
      },
      {
        labelFa: 'سکه امامی',
        spot: spotCoin,
        intrinsic: intrinsicCoin,
        bubblePct: spotCoin !== null && intrinsicCoin > 0 ? ((spotCoin - intrinsicCoin) / intrinsicCoin) * 100 : null,
      },
    ];
  }, [data]);

  if (!data) return null;
  const { marketOverview, latestRates, fxAlerts } = data;

  const peVs10yPct =
    marketOverview.aggregatePE !== null && marketOverview.historical10yAvgPE > 0
      ? ((marketOverview.aggregatePE - marketOverview.historical10yAvgPE) /
          marketOverview.historical10yAvgPE) *
        100
      : 0;
  const peDiscountLabel =
    marketOverview.aggregatePE === null
      ? 'در حال محاسبه'
      : peVs10yPct <= -15
      ? 'ارزنده نسبت به میانگین ۱۰ ساله'
      : peVs10yPct >= 15
      ? 'گران‌تر از میانگین ۱۰ ساله'
      : 'نزدیک به میانگین تاریخی';

  const filteredCatalog =
    catalogCategory === 'ALL'
      ? WIDGET_CATALOG
      : WIDGET_CATALOG.filter((w) => w.category === catalogCategory);

  const renderWidget = (w: DashboardWidgetConfig, idx: number, injected: SortableWidgetInjectedProps) => {
    const colSpanClass =
      w.span === 1 ? 'lg:col-span-4' : w.span === 2 ? 'lg:col-span-6' : 'lg:col-span-12';

    const commonProps = {
      widgetId: w.id,
      onDashboard: true,
      span: w.span,
      canMoveUp: idx > 0,
      canMoveDown: idx < resolvedWidgets.length - 1,
      onMoveUp: () => moveDashboardWidget(w.id, 'UP'),
      onMoveDown: () => moveDashboardWidget(w.id, 'DOWN'),
      onChangeSpan: (s: 1 | 2 | 3) => updateDashboardWidgetSpan(w.id, s),
      sortableRef: injected.sortableRef,
      sortableStyle: injected.sortableStyle,
      dragHandleProps: injected.dragHandleProps,
      isDragging: injected.isDragging,
      className: colSpanClass,
    };

    switch (w.id) {
      case 'dash-market-cap':
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            badge={
              <DataFreshnessBadge
                observedAt={marketOverview.lastLiveSyncAt}
                label="اطلاعات کلان بازار"
                source="TSETMC"
              />
            }
            headerExtra={
              <button
                type="button"
                onClick={() => setAuditFormulaKey('MARKET_CAP_USD')}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-teal-700 transition-colors hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/60 dark:hover:text-teal-200"
              >
                <Calculator className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">ممیزی فرمول ارزش دلاری</span>
              </button>
            }
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  ارزش کل بورس و فرابورس
                </div>
                <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
                  {formatMoney(marketOverview.totalMarketCapRial, unit, { compact: true })}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>بورس: {formatMoney(marketOverview.bourseCapRial, unit, { compact: true, includeUnit: false })}</span>
                  <span>·</span>
                  <span>فرابورس: {formatMoney(marketOverview.farabourseCapRial, unit, { compact: true, includeUnit: false })}</span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>ارزش دلاری بازار (دلار آزاد)</span>
                  <HelpTip
                    title="ارزش دلاری بازار سرمایه"
                    description="کل ارزش بازار سهام بر نرخ روز دلار تقسیم می‌شود تا اندازه واقعی بورس فارغ از تورم ریالی مقایسه شود."
                    directionHint="ارزش دلاری پایین‌تر نسبت به میانگین تاریخی می‌تواند نشانه ارزندگی کل بازار باشد."
                  />
                  <DataFreshnessBadge
                    observedAt={latestRates.freeUsd?.observedAt}
                    label="دلار آزاد"
                    source={latestRates.freeUsd?.source}
                  />
                </div>
                <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-teal-700 dark:text-teal-400">
                  {formatUsd(marketOverview.dollarizedFreeUsd)}
                </div>
                <div className="mt-2 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  مبنا: {latestRates.freeUsd ? formatMoney(latestRates.freeUsd.rateValueRial, unit) : 'ناموجود'} ·{' '}
                  {latestRates.freeUsd?.source ?? 'نامشخص'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>ارزش دلاری (حواله مرکز مبادله)</span>
                  <DataFreshnessBadge
                    observedAt={latestRates.centerRemittanceUsd?.observedAt}
                    label="حواله مرکز مبادله"
                    source={latestRates.centerRemittanceUsd?.source}
                  />
                </div>
                <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
                  {formatUsd(marketOverview.dollarizedCenterUsd)}
                </div>
                <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  مبنا:{' '}
                  {latestRates.centerRemittanceUsd
                    ? formatMoney(latestRates.centerRemittanceUsd.rateValueRial, unit)
                    : 'ناموجود'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-4 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  ارزش معاملات روزانه و میانگین ۳۰ روزه
                </div>
                <div className="mt-2 whitespace-nowrap font-mono-num text-xl font-bold text-slate-900 dark:text-slate-50">
                  {marketOverview.dailyTradingValueRial !== null
                    ? formatMoney(marketOverview.dailyTradingValueRial, unit, { compact: true })
                    : 'ناموجود'}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    میانگین ۳۰ روزه:{' '}
                    {marketOverview.avg30dTradingValueRial !== null
                      ? formatMoney(marketOverview.avg30dTradingValueRial, unit, { compact: true, includeUnit: false })
                      : 'ناموجود'}
                  </span>
                  <span>·</span>
                  <span>{formatNumber(marketOverview.activeSymbolsCount, 0)} نماد فعال</span>
                </div>
              </div>
            </div>
          </WidgetCard>
        );

      case 'dash-market-valuation':
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            headerExtra={
              <button
                type="button"
                onClick={() => setAuditFormulaKey('MARKET_AGGREGATE_PE')}
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
              >
                روش محاسبه P/E
              </button>
            }
          >
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>P/E تجمیعی کل بازار</span>
                  <HelpTip
                    title="نسبت قیمت به سود کل بازار (Market P/E)"
                    description="از تقسیم مجموع ارزش بازار کل شرکت‌ها بر مجموع سود خالص دوازده‌ماهه آن‌ها به دست می‌آید."
                    directionHint="عدد پایین‌تر نسبت به میانگین ۵ و ۱۰ ساله نشان‌دهنده ارزندگی عمومی بورس است."
                  />
                </div>
                <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-50">
                  {formatNumber(marketOverview.aggregatePE, 2)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {marketOverview.peSourceNote || 'مجموع ارزش بازار ÷ مجموع سود خالص'}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>P/E بدون شرکت‌های زیان‌ده</span>
                  <HelpTip
                    title="P/E تعدیل‌شده بدون زیان‌ده‌ها"
                    description="در این شاخص شرکت‌های دارای سود خالص منفی حذف می‌شوند تا P/E کل بازار به‌صورت مصنوعی متورم نشود."
                    directionHint="مقایسه این عدد با P/E کل بازار عمق زیان شرکت‌های مشکل‌دار بازار را نشان می‌دهد."
                  />
                </div>
                <div className="mt-1 font-mono-num text-2xl font-bold text-teal-700 dark:text-teal-400">
                  {formatNumber(marketOverview.exLossPE, 2)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  P/E فوروارد برآوردی: {formatNumber(marketOverview.forwardMarketPE, 1)}
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800/80 dark:bg-slate-950/45">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  جایگاه فعلی P/E در مقایسه تاریخی
                </span>
                <span
                  className={`font-mono-num font-bold ${
                    peVs10yPct <= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {formatPct(peVs10yPct, 1, true)} نسبت به میانگین ۱۰ ساله
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded-lg bg-slate-100/80 px-2 py-1.5 dark:bg-slate-900/70">
                  <div className="text-slate-500 dark:text-slate-400">فعلی</div>
                  <div className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                    {formatNumber(marketOverview.aggregatePE, 2)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-100/80 px-2 py-1.5 dark:bg-slate-900/70">
                  <div className="text-slate-500 dark:text-slate-400">میانگین ۵ ساله</div>
                  <div className="font-mono-num font-bold text-slate-800 dark:text-slate-200">
                    {formatNumber(marketOverview.historical5yAvgPE, 2)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-100/80 px-2 py-1.5 dark:bg-slate-900/70">
                  <div className="text-slate-500 dark:text-slate-400">میانگین ۱۰ ساله</div>
                  <div className="font-mono-num font-bold text-slate-800 dark:text-slate-200">
                    {formatNumber(marketOverview.historical10yAvgPE, 2)}
                  </div>
                </div>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                جمع‌بندی ارزندگی کل بازار: <span className="font-semibold">{peDiscountLabel}</span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 text-xs dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <span>نسبت P/S بازار</span>
                  <HelpTip
                    title="نسبت قیمت به فروش کل بازار (P/S)"
                    description="حاصل تقسیم مجموع ارزش بازار بورس بر مجموع درآمد فروش سالانه شرکت‌های بورسی است."
                    directionHint="عدد کمتر نشان‌دهنده ارزان‌تر بودن هر واحد فروش در بورس است."
                  />
                </span>
                <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                  {formatNumber(marketOverview.marketPriceToSales, 2)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <span>ارزش بازار به GDP</span>
                  <HelpTip
                    title="شاخص بافت (Market Cap / GDP)"
                    description="نسبت ارزش کل بازار سهام به تولید ناخالص داخلی اسمی کشور."
                    directionHint="مقادیر پایین‌تر از میانگین تاریخی نشانگر جا ماندن بازار سهام از تورم اسمی است."
                  />
                </span>
                <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                  {formatPct(marketOverview.marketCapToGdpPct, 1)}
                </span>
              </div>
            </div>
          </WidgetCard>
        );

      case 'dash-market-flow': {
        const buyCap = marketOverview.retailBuyPerCapitaRial ?? 0;
        const sellCap = marketOverview.retailSellPerCapitaRial ?? 0;
        const sumCap = buyCap + sellCap;
        const buySharePct = sumCap > 0 ? Math.max(10, Math.min(90, (buyCap / sumCap) * 100)) : 50;
        const sellSharePct = 100 - buySharePct;
        const ratio = marketOverview.buyerToSellerPowerRatio;
        const buyersStronger = ratio !== null && ratio >= 1;

        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            subtitle={`${formatNumber(marketOverview.listedCompaniesCount, 0)} نماد تابلو${
              marketOverview.lastLiveSyncAt
                ? ` · آخرین همگام‌سازی: ${formatJalaliDateTime(marketOverview.lastLiveSyncAt)}`
                : ''
            }`}
            badge={
              <DataFreshnessBadge
                observedAt={marketOverview.lastLiveSyncAt}
                label="اطلاعات معاملات بازار"
                source="TSETMC"
              />
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">شاخص کل</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                    {formatNumber(marketOverview.tedpix, 0)}
                  </div>
                  <div
                    className={`mt-0.5 font-mono-num text-xs font-semibold ${
                      marketOverview.tedpixDailyChangePct >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatPct(marketOverview.tedpixDailyChangePct, 2, true)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">شاخص کل هم‌وزن</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                    {formatNumber(marketOverview.equalWeightedIndex, 0)}
                  </div>
                  <div
                    className={`mt-0.5 font-mono-num text-xs font-semibold ${
                      marketOverview.equalWeightedDailyChangePct >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatPct(marketOverview.equalWeightedDailyChangePct, 2, true)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">ارزش معاملات کل</div>
                  <div className="mt-1 whitespace-nowrap font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                    {marketOverview.dailyTradingValueRial !== null
                      ? formatMoney(marketOverview.dailyTradingValueRial, unit, { compact: true })
                      : 'ناموجود'}
                  </div>
                  <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                    خرید حقیقی:{' '}
                    {formatMoney(marketOverview.retailBuyValueRial, unit, { compact: true, includeUnit: false })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>پول حقیقی</span>
                    <HelpTip
                      title="خالص ورود یا خروج پول حقیقی"
                      description="اختلاف ارزش خرید و فروش معامله‌گران حقیقی در کل سهام و حق‌تقدم بازار."
                      directionHint="عدد مثبت یعنی حقیقی‌ها خریدار خالص بوده‌اند."
                    />
                  </div>
                  <div
                    className={`mt-1 whitespace-nowrap font-mono-num text-base font-bold ${
                      marketOverview.retailNetMoneyFlowRial >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatMoney(marketOverview.retailNetMoneyFlowRial, unit, { compact: true })}
                  </div>
                  <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                    فروش حقیقی:{' '}
                    {formatMoney(marketOverview.retailSellValueRial, unit, { compact: true, includeUnit: false })}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3.5 dark:border-slate-800/80 dark:bg-slate-950/45">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                    <span>ترازوی قدرت خریدار به فروشنده</span>
                    <HelpTip
                      title="سرانه خرید/فروش و قدرت خریدار"
                      description="تقسیم سرانه خرید حقیقی بر سرانه فروش حقیقی."
                      directionHint="نسبت بالای ۱ یعنی دست خریدار قوی‌تر از فروشنده است."
                    />
                  </div>
                  <div
                    className={`font-mono-num font-bold ${
                      buyersStronger
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    قدرت خریدار: {ratio !== null ? formatNumber(ratio, 2) : 'ناموجود'} (
                    {ratio !== null ? (buyersStronger ? 'غلبه خریدار' : 'غلبه فروشنده') : 'بدون داده'})
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">سرانه خرید: </span>
                    <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                      {marketOverview.retailBuyPerCapitaRial !== null
                        ? formatMoney(marketOverview.retailBuyPerCapitaRial, unit, { compact: true })
                        : 'ناموجود'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">سرانه فروش: </span>
                    <span className="font-mono-num font-bold text-rose-700 dark:text-rose-400">
                      {marketOverview.retailSellPerCapitaRial !== null
                        ? formatMoney(marketOverview.retailSellPerCapitaRial, unit, { compact: true })
                        : 'ناموجود'}
                    </span>
                  </div>
                </div>

                <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className="h-full bg-emerald-600 transition-all dark:bg-emerald-500"
                    style={{ width: `${buySharePct.toFixed(1)}%` }}
                  />
                  <div
                    className="h-full bg-rose-600 transition-all dark:bg-rose-500"
                    style={{ width: `${sellSharePct.toFixed(1)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 text-xs sm:grid-cols-4 dark:border-slate-800">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">مثبت / منفی</div>
                  <div className="mt-1 font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatNumber(marketOverview.positiveSymbolsCount, 0)} /{' '}
                    {formatNumber(marketOverview.negativeSymbolsCount, 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">صف خرید / فروش</div>
                  <div className="mt-1 font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatNumber(marketOverview.buyQueuesCount, 0)} /{' '}
                    {formatNumber(marketOverview.sellQueuesCount, 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">ارزش صف‌ها</div>
                  <div className="mt-1 font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatMoney(marketOverview.buyQueuesValueRial, unit, { compact: true, includeUnit: false })} /{' '}
                    <span className="text-rose-700 dark:text-rose-400">
                      {formatMoney(marketOverview.sellQueuesValueRial, unit, { compact: true, includeUnit: false })}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">بالای MA50 / MA200</div>
                  <div className="mt-1 font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPct(marketOverview.aboveMa50Pct, 0)} / {formatPct(marketOverview.aboveMa200Pct, 0)}
                  </div>
                </div>
              </div>
            </div>
          </WidgetCard>
        );
      }

      case 'dash-market-history': {
        const isDaily = chartGranularity === 'DAILY';
        const activeFlowData = tradingValueResult?.points ?? [];
        const activeLen =
          chartMetric === 'TRADING_FLOW' && tradingValueResult
            ? activeFlowData.length
            : filteredHistory.length;
        const xInterval = timeRange === '1W' ? 0 : 'preserveStartEnd';
        const xMinTickGap = timeRange === '1W' ? 4 : isDaily ? 18 : 22;
        const granularityText = isDaily
          ? `نمای روزانه (${toPersianDigits(activeLen)} روز معاملاتی)`
          : `نمای ماهانه (${toPersianDigits(activeLen)} ماه · ${
              chartMetric === 'TRADING_FLOW' ? 'میانگین روزانه هر ماه' : 'مقدار پایان ماه'
            })`;

        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            badge={
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {isDaily ? 'روزانه' : 'ماهانه'}
              </span>
            }
            subtitle={`${granularityText} · ${
              chartMetric === 'MARKET_CAP_USD'
                ? `مبنا: ${usdBasis === 'FREE' ? 'دلار آزاد' : 'حواله مرکز مبادله'}`
                : chartMetric === 'MARKET_CAP_LOCAL' || chartMetric === 'TRADING_FLOW'
                ? chartMetric === 'TRADING_FLOW'
                  ? `${toPersianDigits(selectedTvCategories.length)} دسته فعال · ۱ همت = ۱٬۰۰۰ میلیارد تومان`
                  : '۱ همت = ۱٬۰۰۰ میلیارد تومان'
                : `واحد: ${unitLabelFa(unit)}`
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
                {(
                  [
                    ['MARKET_CAP_USD', 'ارزش دلاری'],
                    ['MARKET_CAP_LOCAL', 'ارزش بازار'],
                    ['MARKET_PE', 'P/E بازار'],
                    ['INDICES', 'شاخص کل و هم‌وزن'],
                    ['TRADING_FLOW', 'ارزش معاملات'],
                  ] as [ChartMetric, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateDashboardWidgetSettings('dash-market-history', { metric: key })}
                    className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      chartMetric === key
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {chartMetric === 'MARKET_CAP_USD' && (
                  <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
                    <button
                      type="button"
                      onClick={() => updateDashboardWidgetSettings('dash-market-history', { usdBasis: 'FREE' })}
                      className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        usdBasis === 'FREE'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                      }`}
                    >
                      دلار آزاد
                    </button>
                    <button
                      type="button"
                      onClick={() => updateDashboardWidgetSettings('dash-market-history', { usdBasis: 'CENTER' })}
                      className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        usdBasis === 'CENTER'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                      }`}
                    >
                      مرکز مبادله
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
                  {(
                    [
                      ['1W', '۱ هفته'],
                      ['1M', '۱ ماه'],
                      ['1Y', '۱ سال'],
                      ['3Y', '۳ سال'],
                      ['5Y', '۵ سال'],
                      ['10Y', '۱۰ سال'],
                    ] as [MarketChartTimeRange, string][]
                  ).map(([tr, trLabel]) => (
                    <button
                      key={tr}
                      type="button"
                      onClick={() => updateDashboardWidgetSettings('dash-market-history', { timeRange: tr })}
                      className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                        timeRange === tr
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white'
                      }`}
                    >
                      {trLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {((chartMetric === 'TRADING_FLOW' && missingFlowBucketsCount > 0) ||
              (chartMetric !== 'TRADING_FLOW' && missingDataBucketsCount > 0)) && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[10px] font-extrabold text-slate-950">
                  !
                </span>
                <span>
                  {chartMetric === 'TRADING_FLOW' && selectedTvCategories.length === 0 ? (
                    'هیچ دسته‌ای از زیر نمودار انتخاب نشده است؛ حداقل یک مورد را تیک بزنید.'
                  ) : (
                    <>
                      {toPersianDigits(
                        chartMetric === 'TRADING_FLOW' ? missingFlowBucketsCount : missingDataBucketsCount
                      )}{' '}
                      {isDaily ? 'روز' : 'ماه'}{' '}
                      {chartMetric === 'TRADING_FLOW'
                        ? 'بدون معامله برای دسته‌های انتخاب‌شده با مقدار '
                        : 'بدون داده واقعی با مقدار '}
                      <strong className="font-mono-num">۰</strong> و علامت اخطار مشخص شده است؛ برای مشاهده علت روی نقطه یا ستون هاور کنید.
                    </>
                  )}
                </span>
              </div>
            )}

            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                {chartMetric === 'MARKET_CAP_USD' ? (
                  <AreaChart data={filteredHistory} margin={{ top: 14, right: 24, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} interval={xInterval} minTickGap={xMinTickGap} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${toPersianDigits(v)}B$`} />
                    <Tooltip
                      wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                      content={
                        <DashGlassTooltip
                          valueFormatter={(value) => [`${formatNumber(value, 1)} میلیارد دلار`, 'ارزش دلاری بازار']}
                        />
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="usdCapBillions"
                      name="ارزش دلاری بازار"
                      stroke="#0f766e"
                      fill="#0f766e"
                      fillOpacity={0.14}
                      strokeWidth={2}
                      dot={(props) => (
                        <MissingWarningDot
                          key={props.index}
                          cx={props.cx}
                          cy={props.cy}
                          payload={props.payload}
                          normalRadius={isDaily && filteredHistory.length <= 32 ? 2.5 : 0}
                          fill="#0f766e"
                        />
                      )}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                ) : chartMetric === 'MARKET_CAP_LOCAL' ? (
                  <AreaChart data={filteredHistory} margin={{ top: 14, right: 24, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} interval={xInterval} minTickGap={xMinTickGap} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(v)} />
                    <Tooltip
                      wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                      content={
                        <DashGlassTooltip
                          valueFormatter={(value) => [`${formatNumber(value, 1)} همت`, 'ارزش کل بازار']}
                        />
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="totalCapHemmat"
                      name="ارزش کل بازار"
                      stroke="#0284c7"
                      fill="#0284c7"
                      fillOpacity={0.14}
                      strokeWidth={2}
                      dot={(props) => (
                        <MissingWarningDot
                          key={props.index}
                          cx={props.cx}
                          cy={props.cy}
                          payload={props.payload}
                          normalRadius={isDaily && filteredHistory.length <= 32 ? 2.5 : 0}
                          fill="#0284c7"
                        />
                      )}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                ) : chartMetric === 'MARKET_PE' ? (
                  <LineChart data={filteredHistory} margin={{ top: 14, right: 24, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} interval={xInterval} minTickGap={xMinTickGap} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => toPersianDigits(v)} />
                    <Tooltip
                      wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                      content={<DashGlassTooltip valueFormatter={(val, name) => [formatNumber(val, 2), name]} />}
                    />
                    <Line
                      type="monotone"
                      dataKey="marketPE"
                      name="P/E کل بازار"
                      stroke="#0f766e"
                      strokeWidth={2.5}
                      dot={(props) => (
                        <MissingWarningDot
                          key={props.index}
                          cx={props.cx}
                          cy={props.cy}
                          payload={props.payload}
                          normalRadius={filteredHistory.length <= 40 ? 2.5 : 0}
                          fill="#0f766e"
                        />
                      )}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="exLossPE"
                      name="P/E بدون زیان‌ده"
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={filteredHistory.length <= 40 ? { r: 2 } : false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                ) : chartMetric === 'INDICES' ? (
                  <LineChart data={filteredHistory} margin={{ top: 14, right: 24, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} interval={xInterval} minTickGap={xMinTickGap} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatNumber(Number(v), 0)} />
                    <Tooltip
                      wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                      content={<DashGlassTooltip valueFormatter={(val, name) => [formatNumber(val, 0), name]} />}
                    />
                    <Line
                      type="monotone"
                      dataKey="tedpix"
                      name="شاخص کل"
                      stroke="#0f766e"
                      strokeWidth={2.5}
                      dot={(props) => (
                        <MissingWarningDot
                          key={props.index}
                          cx={props.cx}
                          cy={props.cy}
                          payload={props.payload}
                          normalRadius={isDaily && filteredHistory.length <= 20 ? 2.5 : 0}
                          fill="#0f766e"
                        />
                      )}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="equalWeighted"
                      name="هم‌وزن"
                      stroke="#6366f1"
                      strokeWidth={2}
                      dot={isDaily && filteredHistory.length <= 20 ? { r: 2 } : false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                ) : (
                  <BarChart data={activeFlowData} margin={{ top: 18, right: 24, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="jalaliLabel" tick={{ fontSize: 11 }} interval={xInterval} minTickGap={xMinTickGap} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      width={52}
                      tickFormatter={(v) => formatNumber(Number(v), Number(v) >= 100 ? 0 : 1)}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 118, 110, 0.08)', radius: 6 }}
                      wrapperStyle={{ pointerEvents: 'none', zIndex: 30, outline: 'none' }}
                      content={
                        <DashGlassTooltip
                          isFlowChart
                          valueFormatter={(val, name) => [`${formatNumber(val, 2)} همت`, name]}
                        />
                      }
                    />
                    <Bar
                      dataKey="dailyValHemmat"
                      name={isDaily ? 'ارزش معاملات روز (همت)' : 'میانگین روزانه معاملات ماه (همت)'}
                      fill="#0f766e"
                      shape={(shapeProps: unknown) => (
                        <TradingFlowBarShape
                          {...(shapeProps as TradingFlowBarShapeProps)}
                          compactMode={activeFlowData.length > 36}
                        />
                      )}
                      isAnimationActive={false}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>

            {chartMetric === 'TRADING_FLOW' && (
              <TradingValueCategoryPanel
                selectedCategories={selectedTvCategories}
                onChangeCategories={handleChangeTvCategories}
                summary={tradingValueResult?.summary ?? null}
                isDaily={isDaily}
                loading={tvLoading}
                error={tvError}
                tradingDaysCount={tvDataset?.tradingDaysCount}
                updatedAt={tvDataset?.updatedAt}
              />
            )}
          </WidgetCard>
        );
      }

      case 'dash-watchlist-opportunities':
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            title={watchlist.length > 0 ? 'منتخب واچ‌لیست و ارزش‌گذاری بنیادی' : 'منتخب تحلیل بنیادی شرکت‌ها'}
            headerExtra={
              <button
                type="button"
                onClick={() => setActiveSection('screener')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
              >
                <span>ماتریس چهارگانه</span>
                <ArrowUpLeft className="h-3.5 w-3.5" />
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 font-medium">نماد / شرکت</th>
                    <th className="py-2 font-medium">کیفیت</th>
                    <th className="py-2 font-medium">قیمت ({unitLabelFa(unit)})</th>
                    <th className="py-2 font-medium">ارزش ذاتی</th>
                    <th className="py-2 font-medium">حاشیه امنیت</th>
                    <th className="py-2 font-medium">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {topOpportunities.map((item) => (
                    <tr key={item.company.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCompanyDetail(item.company.id)}
                            className="text-right font-bold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
                          >
                            {item.company.symbol}
                          </button>
                          <DataFreshnessBadge observedAt={item.company.provenance?.observedAt} label={item.company.symbol} />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.company.nameFa}</div>
                      </td>
                      <td className="py-2.5 font-mono-num font-semibold">{formatNumber(item.quality.qualityScore, 0)}</td>
                      <td className="py-2.5 font-mono-num">
                        {formatMoney(item.company.currentPriceRial, unit, { includeUnit: false })}
                      </td>
                      <td className="py-2.5 font-mono-num font-semibold">
                        {formatMoney(item.valuation.primaryIntrinsicPerShareRial, unit, { includeUnit: false })}
                      </td>
                      <td
                        className={`py-2.5 font-mono-num font-semibold ${
                          (item.valuation.marginOfSafetyPct ?? 0) >= 25
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : (item.valuation.marginOfSafetyPct ?? 0) < 10
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {formatPct(item.valuation.marginOfSafetyPct, 1, true)}
                      </td>
                      <td className="py-2.5 text-slate-700 dark:text-slate-300">{item.quadrantLabelFa}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WidgetCard>
        );

      case 'dash-upcoming-dividends':
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            headerExtra={
              <button
                type="button"
                onClick={() => setActiveSection('calendar')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
              >
                <span>تقویم شمسی</span>
                <ArrowUpLeft className="h-3.5 w-3.5" />
              </button>
            }
          >
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
              {upcomingDividends.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  مجمع یا تقسیم سود فعالی ثبت نشده است.
                </div>
              ) : (
                upcomingDividends.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {ev.symbol} · {ev.companyNameFa}
                      </div>
                      <div className="mt-1 text-slate-500 dark:text-slate-400">
                        آخرین خرید: {formatJalaliDate(ev.lastTradingDateBeforeHalt)} · مجمع: {formatJalaliDate(ev.agmDate)}
                      </div>
                    </div>
                    <div className="shrink-0 text-left">
                      <div className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                        {formatMoney(ev.approvedDpsRial, unit)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.paymentStatus === 'SCHEDULED'
                          ? 'پیش‌رو'
                          : ev.paymentStatus === 'ANNOUNCED'
                          ? 'اعلام برنامه پرداخت'
                          : 'در حال واریز'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </WidgetCard>
        );

      case 'screener-quadrants': {
        const counts = {
          HIGH_QUALITY_UNDERVALUED: analyzedCompanies.filter((a) => a.quadrant === 'HIGH_QUALITY_UNDERVALUED').length,
          HIGH_QUALITY_OVERVALUED: analyzedCompanies.filter((a) => a.quadrant === 'HIGH_QUALITY_OVERVALUED').length,
          LOW_QUALITY_UNDERVALUED: analyzedCompanies.filter((a) => a.quadrant === 'LOW_QUALITY_UNDERVALUED').length,
          NEEDS_REVIEW: analyzedCompanies.filter((a) => a.quadrant === 'NEEDS_REVIEW').length,
        };
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              {[
                ['باکیفیت و ارزان', counts.HIGH_QUALITY_UNDERVALUED, 'text-emerald-700 dark:text-emerald-400'],
                ['باکیفیت و گران', counts.HIGH_QUALITY_OVERVALUED, 'text-amber-700 dark:text-amber-400'],
                ['ضعیف و ارزان', counts.LOW_QUALITY_UNDERVALUED, 'text-sky-700 dark:text-sky-400'],
                ['نیازمند بررسی بیشتر', counts.NEEDS_REVIEW, 'text-slate-700 dark:text-slate-300'],
              ].map(([lbl, cnt, cls]) => (
                <button
                  key={String(lbl)}
                  type="button"
                  onClick={() => setActiveSection('screener')}
                  className="rounded-xl border border-slate-200/70 bg-white/60 p-3 text-right transition-colors hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800/80 dark:hover:text-white"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl}</div>
                  <div className={`mt-1 font-mono-num text-xl font-bold ${cls}`}>
                    {formatNumber(Number(cnt), 0)} نماد
                  </div>
                </button>
              ))}
            </div>
          </WidgetCard>
        );
      }

      case 'screener-scatter': {
        const scatterData = analyzedCompanies.slice(0, 60).map((a) => ({
          id: a.company.id,
          symbol: a.company.symbol,
          quality: Number(a.quality.qualityScore.toFixed(1)),
          mos: Number((a.valuation.marginOfSafetyPct ?? 0).toFixed(1)),
          mcap: Math.max(10, Math.round(a.valuation.marketCapRial / 1e12)),
          quadrant: a.quadrant,
        }));
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" dataKey="quality" name="کیفیت" domain={[20, 100]} tick={{ fontSize: 11 }} />
                  <YAxis type="number" dataKey="mos" name="حاشیه امنیت" tick={{ fontSize: 11 }} />
                  <ZAxis type="number" dataKey="mcap" range={[50, 260]} />
                  <ReferenceLine x={70} stroke="#0f766e" strokeDasharray="4 4" />
                  <ReferenceLine y={25} stroke="#0f766e" strokeDasharray="4 4" />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as (typeof scatterData)[number];
                      return (
                        <div dir="rtl" className="glass-tooltip rounded-xl px-3 py-2 text-[11px]">
                          <div className="font-bold text-slate-900 dark:text-white">{pt.symbol}</div>
                          <div>کیفیت: {formatNumber(pt.quality, 1)}</div>
                          <div>حاشیه امنیت: {formatPct(pt.mos, 1, true)}</div>
                        </div>
                      );
                    }}
                  />
                  <Scatter
                    data={scatterData}
                    fill="#0f766e"
                    onClick={(pt) => {
                      const raw = pt as unknown as { id?: string; payload?: { id?: string } };
                      const cid = raw?.payload?.id ?? raw?.id;
                      if (cid) openCompanyDetail(String(cid));
                    }}
                    className="cursor-pointer"
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>
        );
      }

      case 'screener-table': {
        const rows = [...analyzedCompanies]
          .sort(
            (a, b) =>
              b.quality.qualityScore +
              (b.valuation.marginOfSafetyPct ?? -50) -
              (a.quality.qualityScore + (a.valuation.marginOfSafetyPct ?? -50))
          )
          .slice(0, 8);
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2">نماد</th>
                    <th className="py-2">کیفیت</th>
                    <th className="py-2">P/E تابلو</th>
                    <th className="py-2">بازده سود نقدی</th>
                    <th className="py-2">ارزش ذاتی</th>
                    <th className="py-2">MOS٪</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {rows.map((a) => (
                    <tr key={a.company.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                      <td className="py-2 font-bold">
                        <button
                          type="button"
                          onClick={() => openCompanyDetail(a.company.id)}
                          className="text-teal-700 hover:underline dark:text-teal-400 dark:hover:text-teal-300"
                        >
                          {a.company.symbol}
                        </button>
                      </td>
                      <td className="py-2 font-mono-num">{formatNumber(a.quality.qualityScore, 0)}</td>
                      <td className="py-2 font-mono-num">{formatNumber(a.valuation.trailingPE, 2)}</td>
                      <td className="py-2 font-mono-num text-teal-700 dark:text-teal-400">
                        {formatPct(a.valuation.dividendYieldPct, 1)}
                      </td>
                      <td className="py-2 font-mono-num">
                        {formatMoney(a.valuation.primaryIntrinsicPerShareRial, unit, { includeUnit: false })}
                      </td>
                      <td className="py-2 font-mono-num font-semibold">
                        {formatPct(a.valuation.marginOfSafetyPct, 1, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WidgetCard>
        );
      }

      case 'company-valuation-summary':
        if (!selectedCompany) return null;
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            title={`ارزش‌گذاری و مضارب ${selectedCompany.company.symbol}`}
            badge={
              <DataFreshnessBadge
                observedAt={selectedCompany.company.provenance?.observedAt}
                label={selectedCompany.company.symbol}
              />
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
              {[
                ['ارزش ذاتی', formatMoney(selectedCompany.valuation.primaryIntrinsicPerShareRial, unit)],
                ['قیمت بازار', formatMoney(selectedCompany.company.currentPriceRial, unit)],
                ['حاشیه امنیت', formatPct(selectedCompany.valuation.marginOfSafetyPct, 1, true)],
                ['P/E تابلو (TTM)', formatNumber(selectedCompany.valuation.trailingPE, 2)],
                ['P/E نرمال‌شده', formatNumber(selectedCompany.valuation.normalizedPE, 2)],
                ['بازده سود نقدی', formatPct(selectedCompany.valuation.dividendYieldPct, 2)],
                ['EV / EBITDA', formatNumber(selectedCompany.valuation.evToEbitda, 2)],
                ['نسبت P/B', formatNumber(selectedCompany.valuation.priceToBook, 2)],
                ['نسبت P/S', formatNumber(selectedCompany.valuation.priceToSales, 2)],
              ].map(([lbl, val]) => (
                <div
                  key={lbl}
                  className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{lbl}</div>
                  <div className="mt-1 font-mono-num font-bold text-slate-900 dark:text-slate-100">{val}</div>
                </div>
              ))}
            </div>
          </WidgetCard>
        );

      case 'company-football-field': {
        if (!selectedCompany) return null;
        const rows = [
          { name: 'قیمت بازار', value: selectedCompany.company.currentPriceRial, color: '#64748b' },
          { name: 'ارزش ذاتی DCF', value: selectedCompany.valuation.dcfIntrinsicPerShareRial, color: '#0f766e' },
          { name: 'P/E نسبی', value: selectedCompany.valuation.peRelativePerShareRial, color: '#0284c7' },
          { name: 'مدل DDM', value: selectedCompany.valuation.ddmPerShareRial, color: '#6366f1' },
          { name: 'سناریوی نزولی', value: selectedCompany.scenarioValues.bearPerShareRial, color: '#e11d48' },
          { name: 'سناریوی صعودی', value: selectedCompany.scenarioValues.bullPerShareRial, color: '#16a34a' },
        ]
          .filter((r) => r.value !== null && r.value > 0)
          .map((r) => ({
            ...r,
            displayVal: unit === 'TOMAN' ? Math.round((r.value ?? 0) / 10) : r.value ?? 0,
          }));
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            title={`مقایسه روش‌های ارزش‌گذاری (${selectedCompany.company.symbol})`}
          >
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} layout="vertical" margin={{ top: 5, right: 20, left: 30, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => formatNumber(Number(v), 0)} />
                  <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
                  <Tooltip
                    content={
                      <DashGlassTooltip
                        valueFormatter={(val) => [`${formatNumber(val, 0)} ${unitLabelFa(unit)}`, 'ارزش هر سهم']}
                      />
                    }
                  />
                  <Bar dataKey="displayVal" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                    {rows.map((r, i) => (
                      <Cell key={i} fill={r.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>
        );
      }

      case 'company-sensitivity-matrix': {
        if (!selectedCompany) return null;
        const baseWacc = selectedCompany.company.valuationParams.waccPct;
        const baseG = selectedCompany.company.valuationParams.terminalGrowthPct;
        const matrix = computeSensitivityMatrix({
          company: selectedCompany.company,
          baseFxRateRial: latestRates.freeUsd?.rateValueRial ?? 1_000_000,
          waccValuesPct: [baseWacc - 2, baseWacc, baseWacc + 2],
          terminalGrowthValuesPct: [Math.max(5, baseG - 2), baseG, baseG + 2],
        });
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            title={`حساسیت WACC × g (${selectedCompany.company.symbol})`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2">WACC ↓ / g →</th>
                    {matrix[0]?.cells.map((c) => (
                      <th key={c.g} className="py-2 font-mono-num">
                        {formatPct(c.g, 1)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {matrix.map((row) => (
                    <tr key={row.wacc}>
                      <td className="py-2 font-mono-num font-bold text-slate-700 dark:text-slate-300">
                        {formatPct(row.wacc, 1)}
                      </td>
                      {row.cells.map((cell) => (
                        <td key={cell.g} className="py-2 font-mono-num">
                          {formatMoney(cell.valuePerShareRial, unit, { includeUnit: false })}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WidgetCard>
        );
      }

      case 'company-quality-pillars': {
        if (!selectedCompany) return null;
        const p = selectedCompany.quality.pillarScores;
        const pillarData = [
          { name: 'سودآوری', score: p.profitability },
          { name: 'ثبات رشد', score: p.growthStability },
          { name: 'FCF و کیفیت سود', score: p.fcfAndEarningsQuality },
          { name: 'سلامت ترازنامه', score: p.balanceSheetHealth },
          { name: 'مزیت رقابتی', score: p.economicMoat },
          { name: 'تخصیص سرمایه', score: p.capitalAllocation },
          { name: 'گزارش حسابرس', score: p.auditQuality },
        ];
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            title={`۷ محور کیفیت کسب‌وکار (${selectedCompany.company.symbol}: ${formatNumber(selectedCompany.quality.qualityScore, 0)})`}
          >
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pillarData} layout="vertical" margin={{ top: 5, right: 20, left: 25, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip
                    content={
                      <DashGlassTooltip valueFormatter={(val) => [`${formatNumber(val, 1)} از ۱۰۰`, 'امتیاز']} />
                    }
                  />
                  <Bar dataKey="score" fill="#0f766e" radius={[0, 4, 4, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>
        );
      }

      case 'company-liquidity-summary':
        if (!selectedCompany) return null;
        return (
          <WidgetCard
            key={w.id}
            {...commonProps}
            title={`نقدشوندگی (${selectedCompany.company.symbol})`}
          >
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">امتیاز نقدشوندگی</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-teal-700 dark:text-teal-400">
                  {formatNumber(selectedCompany.liquidity.score, 0)} از ۱۰۰
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">میانگین معاملات ۲۰ روزه</div>
                <div className="mt-1 font-mono-num font-bold">
                  {formatMoney(selectedCompany.liquidity.avgValue20dRial, unit, { compact: true })}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">گردش سهام شناور (۲۰ روزه)</div>
                <div className="mt-1 font-mono-num font-bold">
                  {formatPct(selectedCompany.liquidity.freeFloatTurnover20d, 2)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">روزهای قفل صف (۶۰ روزه)</div>
                <div className="mt-1 font-mono-num font-bold">
                  {formatNumber(
                    selectedCompany.liquidity.lockedBuyQueueDays60d +
                      selectedCompany.liquidity.lockedSellQueueDays60d,
                    0
                  )}{' '}
                  روز
                </div>
              </div>
            </div>
          </WidgetCard>
        );

      case 'fx-rates-overview': {
        const freeVal = latestRates.freeUsd?.rateValueRial ?? 0;
        const centerVal = latestRates.centerRemittanceUsd?.rateValueRial ?? 0;
        const gapPct = freeVal > 0 && centerVal > 0 ? ((freeVal - centerVal) / centerVal) * 100 : null;
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3.5 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
                  <span>دلار بازار آزاد</span>
                  <DataFreshnessBadge observedAt={latestRates.freeUsd?.observedAt} label="دلار آزاد" />
                </div>
                <div className="mt-1.5 font-mono-num text-lg font-bold text-teal-700 dark:text-teal-400">
                  {latestRates.freeUsd ? formatMoney(latestRates.freeUsd.rateValueRial, unit) : 'ناموجود'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3.5 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="flex items-center justify-between gap-1 text-slate-500 dark:text-slate-400">
                  <span>حواله مرکز مبادله</span>
                  <DataFreshnessBadge observedAt={latestRates.centerRemittanceUsd?.observedAt} label="حواله مرکز" />
                </div>
                <div className="mt-1.5 font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                  {latestRates.centerRemittanceUsd
                    ? formatMoney(latestRates.centerRemittanceUsd.rateValueRial, unit)
                    : 'ناموجود'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3.5 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-slate-500 dark:text-slate-400">شکاف آزاد و حواله</div>
                <div className="mt-1.5 font-mono-num text-lg font-bold text-amber-700 dark:text-amber-400">
                  {formatPct(gapPct, 1)}
                </div>
              </div>
            </div>
          </WidgetCard>
        );
      }

      case 'fx-history-chart':
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={fxChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="jalaliDate" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatNumber(Number(v), 0)} />
                  <Tooltip
                    content={
                      <DashGlassTooltip
                        valueFormatter={(val, name) => [`${formatNumber(val, 0)} ${unitLabelFa(unit)}`, name]}
                      />
                    }
                  />
                  <Line type="monotone" dataKey="FREE" name="دلار آزاد" stroke="#0f766e" strokeWidth={2.5} dot={false} connectNulls isAnimationActive={false} />
                  <Line type="monotone" dataKey="CENTER" name="حواله مرکز مبادله" stroke="#d97706" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>
        );

      case 'fx-sensitivity-chart':
        return (
          <WidgetCard key={w.id} {...commonProps} subtitle="برآورد اثر رشد ۲۰٪ نرخ ارز بر سود خالص صنایع">
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fxSensRows} layout="vertical" margin={{ top: 5, right: 20, left: 30, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `${toPersianDigits(v)}٪`} />
                  <YAxis type="category" dataKey="labelFa" width={120} tick={{ fontSize: 10 }} />
                  <Tooltip
                    content={
                      <DashGlassTooltip
                        valueFormatter={(val) => [formatPct(val, 1, true), 'تغییر سود']}
                      />
                    }
                  />
                  <Bar dataKey="estimatedProfitImpactPct" name="تغییر سود" fill="#0f766e" radius={[0, 4, 4, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>
        );

      case 'gold-macro-gauge':
        if (!goldGaugeEval) return null;
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">امتیاز کلان چشم‌انداز طلا</div>
                <div className="mt-1 font-mono-num text-3xl font-extrabold text-amber-600 dark:text-amber-400">
                  {formatNumber(goldGaugeEval.score, 0)} <span className="text-sm font-normal text-slate-500">از ۱۰۰</span>
                </div>
                <div className="mt-1 text-xs font-bold text-slate-800 dark:text-slate-200">
                  {goldGaugeEval.regimeLabelFa}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200/70 bg-white/55 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/45">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">اونس جهانی</div>
                  <div className="font-mono-num font-bold">
                    {data.goldMacro.goldUsdPerOz ? `${formatNumber(data.goldMacro.goldUsdPerOz, 0)} $` : '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/70 bg-white/55 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/45">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">شاخص دلار DXY</div>
                  <div className="font-mono-num font-bold">
                    {formatNumber(data.goldMacro.dxyIndex, 2)}
                  </div>
                </div>
              </div>
            </div>
          </WidgetCard>
        );

      case 'gold-bubble-table':
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2">دارایی</th>
                    <th className="py-2">قیمت بازار</th>
                    <th className="py-2">ارزش ذاتی</th>
                    <th className="py-2">حباب٪</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {goldBubbleRows.map((row) => (
                    <tr key={row.labelFa}>
                      <td className="py-2.5 font-semibold text-slate-800 dark:text-slate-200">{row.labelFa}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.spot, unit)}</td>
                      <td className="py-2.5 font-mono-num">{formatMoney(row.intrinsic, unit)}</td>
                      <td
                        className={`py-2.5 font-mono-num font-bold ${
                          (row.bubblePct ?? 0) > 5
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatPct(row.bubblePct, 1, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WidgetCard>
        );

      case 'assets-comparison-chart': {
        const seriesIds = (data.assetSeries ?? []).slice(0, 5);
        const palette = ['#0f766e', '#0284c7', '#d97706', '#6366f1', '#e11d48'];
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={assetComp.chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="jalaliDate" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${toPersianDigits(v)}٪`} />
                  <Tooltip
                    content={
                      <DashGlassTooltip valueFormatter={(val, name) => [formatPct(val, 1, true), name]} />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {seriesIds.map((s, idx) => (
                    <Line
                      key={s.id}
                      type="monotone"
                      dataKey={`${s.id}_pct`}
                      name={s.nameFa}
                      stroke={palette[idx % palette.length]}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </WidgetCard>
        );
      }

      case 'calendar-agm-timeline':
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2">نماد</th>
                    <th className="py-2">آخرین خرید</th>
                    <th className="py-2">تاریخ مجمع</th>
                    <th className="py-2">سود مصوب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {dividendEvents.slice(0, 6).map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 font-bold">{ev.symbol}</td>
                      <td className="py-2 font-mono-num">{formatJalaliDate(ev.lastTradingDateBeforeHalt)}</td>
                      <td className="py-2 font-mono-num">{formatJalaliDate(ev.agmDate)}</td>
                      <td className="py-2 font-mono-num text-teal-700 dark:text-teal-400">
                        {formatMoney(ev.approvedDpsRial, unit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WidgetCard>
        );

      case 'portfolio-summary-kpis': {
        const companyById = new Map(analyzedCompanies.map((a) => [a.company.id, a]));
        let totalCost = 0;
        let totalValue = 0;
        let totalDiv = 0;
        for (const h of data.portfolio ?? []) {
          const ac = companyById.get(h.companyId);
          const curPrice = ac?.company.currentPriceRial ?? h.avgBuyPriceRial;
          totalCost += h.shares * h.avgBuyPriceRial;
          totalValue += h.shares * curPrice;
          totalDiv += h.receivedDividendsRial;
        }
        const totalReturnPct = totalCost > 0 ? ((totalValue + totalDiv - totalCost) / totalCost) * 100 : 0;
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">ارزش روز پرتفوی</div>
                <div className="mt-1 font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(totalValue, unit, { compact: true })}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">بهای تمام‌شده</div>
                <div className="mt-1 font-mono-num text-base font-bold text-slate-800 dark:text-slate-200">
                  {formatMoney(totalCost, unit, { compact: true })}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">سود نقدی دریافتی</div>
                <div className="mt-1 font-mono-num text-base font-bold text-teal-700 dark:text-teal-400">
                  {formatMoney(totalDiv, unit, { compact: true })}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-slate-800 dark:bg-slate-950/45">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">بازده کل</div>
                <div
                  className={`mt-1 font-mono-num text-base font-bold ${
                    totalReturnPct >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatPct(totalReturnPct, 1, true)}
                </div>
              </div>
            </div>
          </WidgetCard>
        );
      }

      default:
        return (
          <WidgetCard key={w.id} {...commonProps}>
            <div className="py-4 text-xs text-slate-500 dark:text-slate-400">
              {getWidgetDefinition(w.id)?.descriptionFa ?? 'ویجت آماده نمایش'}
            </div>
          </WidgetCard>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            داشبورد تحلیلی و مدیریتی بازار
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            ساختار ویجت‌محور — قابلیت جابه‌جایی با کشیدن (Drag)، تغییر اندازه و افزودن ویجت از تمام بخش‌ها
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>افزودن و مدیریت ویجت‌ها ({toPersianDigits(resolvedWidgets.length)})</span>
          </button>

          <button
            type="button"
            onClick={resetDashboardWidgets}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>بازگشت به چیدمان پیش‌فرض</span>
          </button>
        </div>
      </div>

      {/* Live Source Health Errors (TSETMC / Codal) — No Silent Fallbacks */}
      <SourceHealthBanner />

      {/* FX Divergence Alert */}
      {fxAlerts.length > 0 && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/75 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
          <div>
            <span className="font-bold">هشدار نرخ ارز: </span>
            <span>{fxAlerts[0]}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('fx')}
            className="whitespace-nowrap font-semibold underline hover:no-underline dark:hover:text-amber-100"
          >
            بررسی در مدیریت نرخ ارز
          </button>
        </div>
      )}

      {/* Modular 12-Column Responsive Widget Grid */}
      {resolvedWidgets.length === 0 ? (
        <div className="glass-panel rounded-2xl border p-10 text-center space-y-3">
          <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
            هیچ ویجتی در داشبورد فعال نیست
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            از دکمه «افزودن و مدیریت ویجت‌ها» یا «بازگشت به چیدمان پیش‌فرض» برای چیدن داشبورد استفاده کنید.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              انتخاب ویجت‌ها
            </button>
            <button
              type="button"
              onClick={resetDashboardWidgets}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              بازگشت به پیش‌فرض
            </button>
          </div>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <SortableContext items={widgetIds} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {resolvedWidgets.map((w, idx) => (
                <SortableWidgetSlot key={w.id} id={w.id}>
                  {(injected) => renderWidget(w, idx, injected)}
                </SortableWidgetSlot>
              ))}
            </div>
          </SortableContext>

          <DragOverlay
            adjustScale={false}
            dropAnimation={{
              duration: 240,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {activeDragWidget && activeDragDef ? (
              <div
                dir="rtl"
                className="glass-popover w-80 max-w-[calc(100vw-2rem)] rounded-2xl border-2 border-teal-500/80 bg-white/95 p-4 shadow-2xl ring-4 ring-teal-500/15 dark:border-teal-400/80 dark:bg-slate-900/95 cursor-grabbing select-none"
              >
                <div className="flex items-center gap-2.5">
                  <GripVertical className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeDragDef.titleFa}
                      </span>
                      <span className="shrink-0 rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                        {activeDragWidget.span === 1
                          ? 'کوچک (۱×)'
                          : activeDragWidget.span === 2
                          ? 'متوسط (۲×)'
                          : 'تمام‌عرض'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {activeDragDef.descriptionFa}
                    </p>
                  </div>
                </div>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* Widget Catalog Modal */}
      {catalogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="کاتالوگ و مدیریت ویجت‌های داشبورد"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setCatalogOpen(false)}
        >
          <div
            className="glass-popover max-h-[86vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200/80 shadow-2xl dark:border-slate-700 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  افزودن و مدیریت ویجت‌های داشبورد ({toPersianDigits(WIDGET_CATALOG.length)} ویجت)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  ویجت‌های دلخواه خود را از صفحات تحلیلی مختلف به داشبورد پین یا از آن حذف کنید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                aria-label="بستن پنجره ویجت‌ها"
                className="rounded-xl p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/70 px-5 py-3 dark:border-slate-800">
              {CATEGORY_TABS.map((tab) => {
                const active = catalogCategory === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCatalogCategory(tab.key)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
                    }`}
                  >
                    {tab.labelFa}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 overflow-y-auto p-5 sm:grid-cols-2">
              {filteredCatalog.map((def) => {
                const pinned = isWidgetPinned(def.id);
                return (
                  <div
                    key={def.id}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-4 text-xs ${
                      pinned
                        ? 'border-teal-500/60 bg-teal-50/50 dark:border-teal-600/60 dark:bg-teal-950/30'
                        : 'border-slate-200/80 bg-white/70 dark:border-slate-800 dark:bg-slate-900/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{def.titleFa}</div>
                        <span className="shrink-0 rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {def.sourceSectionLabelFa}
                        </span>
                      </div>
                      <p className="mt-1.5 leading-5 text-slate-600 dark:text-slate-300">{def.descriptionFa}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/60 pt-2.5 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setCatalogOpen(false);
                          setActiveSection(def.sourceSection);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-300"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>رفتن به صفحه</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleDashboardWidget(def.id, def.defaultSettings)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold transition-colors ${
                          pinned
                            ? 'border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/70 dark:hover:text-white'
                            : 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500'
                        }`}
                      >
                        {pinned ? (
                          <>
                            <PinOff className="h-3.5 w-3.5" />
                            <span>حذف از داشبورد</span>
                          </>
                        ) : (
                          <>
                            <Pin className="h-3.5 w-3.5" />
                            <span>افزودن به داشبورد</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200/70 px-5 py-3 text-xs dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">
                تعداد ویجت‌های فعال: {toPersianDigits(resolvedWidgets.length)}
              </span>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                className="rounded-xl bg-slate-900 px-4 py-1.5 font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
