import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  GripVertical,
  LayoutGrid,
  MoreVertical,
  Pin,
  PinOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { DashboardWidgetSpan } from '../domain/types';
import { getWidgetDefinition } from '../domain/widgets';

interface WidgetCardProps {
  widgetId: string;
  title?: string;
  subtitle?: string;
  badge?: React.ReactNode;
  headerExtra?: React.ReactNode;
  menuExtra?: (closeMenu: () => void) => React.ReactNode;
  onDashboard?: boolean;
  span?: DashboardWidgetSpan;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onChangeSpan?: (span: DashboardWidgetSpan) => void;
  initialSettings?: Record<string, unknown>;
  sortableRef?: React.Ref<HTMLDivElement>;
  sortableStyle?: React.CSSProperties;
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  isDragging?: boolean;
  isOverlay?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const WidgetCard: React.FC<WidgetCardProps> = ({
  widgetId,
  title,
  subtitle,
  badge,
  headerExtra,
  menuExtra,
  onDashboard = false,
  span,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  onChangeSpan,
  initialSettings,
  sortableRef,
  sortableStyle,
  dragHandleProps,
  isDragging = false,
  isOverlay = false,
  className = '',
  bodyClassName = '',
  children,
}) => {
  const { isWidgetPinned, toggleDashboardWidget, setActiveSection } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const def = getWidgetDefinition(widgetId);
  const pinned = isWidgetPinned(widgetId);
  const displayTitle = title ?? def?.titleFa ?? 'ویجت تحلیلی';

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

  const handleTogglePin = async () => {
    setMenuOpen(false);
    await toggleDashboardWidget(widgetId, initialSettings);
  };

  return (
    <div
      ref={sortableRef}
      style={sortableStyle}
      data-widget-id={widgetId}
      className={`glass-panel rounded-2xl border p-5 ${
        isOverlay
          ? 'scale-[1.015] shadow-2xl ring-2 ring-teal-500/75 dark:ring-teal-400/75 cursor-grabbing select-none'
          : isDragging
          ? 'opacity-35 border-dashed border-teal-500/80 bg-teal-50/20 dark:border-teal-400/70 dark:bg-teal-950/20'
          : 'transition-shadow duration-200 hover:shadow-md'
      } ${className}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
        <div className="flex items-start gap-2 min-w-0">
          {onDashboard && (
            <button
              type="button"
              {...dragHandleProps}
              title="برای جابه‌جایی زنده ویجت بکشید"
              aria-label={`جابه‌جایی ویجت ${displayTitle}`}
              className={`mt-0.5 touch-none rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 ${
                isOverlay ? 'cursor-grabbing text-teal-600 dark:text-teal-400' : 'cursor-grab active:cursor-grabbing'
              }`}
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{displayTitle}</h3>
              {badge}
            </div>
            {subtitle && (
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}

          {onDashboard && (
            <div className="hidden sm:flex items-center gap-0.5 rounded-lg border border-slate-200/80 bg-white/60 p-0.5 dark:border-slate-700/80 dark:bg-slate-800/60">
              {canMoveUp && onMoveUp && (
                <button
                  type="button"
                  onClick={onMoveUp}
                  title="انتقال به جایگاه قبل"
                  aria-label="انتقال ویجت به جایگاه قبل"
                  className="rounded p-1 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              {canMoveDown && onMoveDown && (
                <button
                  type="button"
                  onClick={onMoveDown}
                  title="انتقال به جایگاه بعد"
                  aria-label="انتقال ویجت به جایگاه بعد"
                  className="rounded p-1 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Three-dot widget menu */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`منوی تنظیمات ویجت ${displayTitle}`}
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/80 dark:hover:text-white"
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="glass-popover absolute left-0 top-full z-50 mt-1.5 w-60 rounded-2xl p-2 text-xs text-slate-800 dark:text-slate-100"
              >
                {/* Pin / Unpin action */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleTogglePin}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-right font-semibold transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-700/80 dark:hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    {pinned ? (
                      <PinOff className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                    ) : (
                      <Pin className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    )}
                    <span>{pinned ? 'حذف از داشبورد' : 'افزودن به داشبورد'}</span>
                  </span>
                  {pinned && <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
                </button>

                {/* Size & Position Controls ONLY when inside Dashboard */}
                {onDashboard && onChangeSpan && (
                  <div className="mt-1 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                    <div className="px-2 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <LayoutGrid className="h-3 w-3" />
                      <span>اندازه ویجت در گرید:</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 px-1">
                      {(
                        [
                          [1, 'کوچک (۱×)'],
                          [2, 'متوسط (۲×)'],
                          [3, 'تمام‌عرض'],
                        ] as [DashboardWidgetSpan, string][]
                      ).map(([sVal, sLabel]) => (
                        <button
                          key={sVal}
                          type="button"
                          onClick={() => {
                            onChangeSpan(sVal);
                            setMenuOpen(false);
                          }}
                          className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                            span === sVal
                              ? 'bg-teal-700 text-white dark:bg-teal-600'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
                          }`}
                        >
                          {sLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onDashboard && (canMoveUp || canMoveDown) && (
                  <div className="mt-1 flex items-center gap-1 border-t border-slate-200/70 pt-2 px-1 sm:hidden dark:border-slate-700/70">
                    {canMoveUp && onMoveUp && (
                      <button
                        type="button"
                        onClick={() => {
                          onMoveUp();
                          setMenuOpen(false);
                        }}
                        className="flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                      >
                        انتقال به قبل
                      </button>
                    )}
                    {canMoveDown && onMoveDown && (
                      <button
                        type="button"
                        onClick={() => {
                          onMoveDown();
                          setMenuOpen(false);
                        }}
                        className="flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                      >
                        انتقال به بعد
                      </button>
                    )}
                  </div>
                )}

                {/* Widget-specific settings slot */}
                {menuExtra && (
                  <div className="mt-1 border-t border-slate-200/70 pt-2 dark:border-slate-700/70">
                    {menuExtra(() => setMenuOpen(false))}
                  </div>
                )}

                {/* Link to dedicated sub-page when on Dashboard */}
                {onDashboard && def && def.sourceSection !== 'dashboard' && (
                  <div className="mt-1 border-t border-slate-200/70 pt-1.5 dark:border-slate-700/70">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setActiveSection(def.sourceSection);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-right font-medium text-teal-700 transition-colors hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/60 dark:hover:text-teal-200"
                    >
                      <span>مشاهده در {def.sourceSectionLabelFa}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className={`mt-4 ${bodyClassName}`}>{children}</div>
    </div>
  );
};
