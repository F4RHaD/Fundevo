import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Star, X } from 'lucide-react';
import { normalizeFaText } from '../domain/widgets';

export interface SymbolSearchOption {
  id: string;
  symbol: string;
  nameFa: string;
  industryLabelFa?: string;
  inWatchlist?: boolean;
}

interface SymbolSearchSelectProps {
  options: SymbolSearchOption[];
  value: string;
  onChange: (id: string) => void;
  id?: string;
  placeholder?: string;
  className?: string;
}

export const SymbolSearchSelect: React.FC<SymbolSearchSelectProps> = ({
  options,
  value,
  onChange,
  id,
  placeholder = 'جستجو و انتخاب نماد...',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.id === value) ?? options[0] ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = normalizeFaText(query).toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${normalizeFaText(o.symbol)} ${normalizeFaText(o.nameFa)} ${normalizeFaText(
        o.industryLabelFa ?? ''
      )}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const handleOpen = () => {
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleSelect = (optionId: string) => {
    onChange(optionId);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => Math.min(filtered.length - 1, idx + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => Math.max(0, idx - 1));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex].id);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : handleOpen())}
        className="flex w-full min-w-[220px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-right text-xs font-bold text-slate-800 transition-colors hover:bg-white dark:border-slate-700 dark:bg-slate-800/85 dark:text-slate-100 dark:hover:bg-slate-700 dark:hover:text-white"
      >
        <span className="flex items-center gap-1.5 truncate">
          {selected?.inWatchlist && <Star className="h-3 w-3 shrink-0 text-amber-500" fill="currentColor" />}
          <span className="truncate">
            {selected
              ? `${selected.symbol} — ${selected.nameFa}${selected.industryLabelFa ? ` (${selected.industryLabelFa})` : ''}`
              : placeholder}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-65" />
      </button>

      {open && (
        <div
          role="listbox"
          className="glass-popover absolute right-0 top-full z-50 mt-1.5 w-full min-w-[280px] max-w-[360px] rounded-2xl p-2"
          onKeyDown={handleKeyDown}
        >
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجوی نماد یا نام شرکت..."
              className="w-full rounded-xl border border-slate-200 bg-white/90 py-1.5 pr-8 pl-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute left-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {filtered.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                نمادی با این عبارت یافت نشد
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.id === value;
                const isHighlighted = idx === activeIndex;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(opt.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-right text-xs transition-colors ${
                      isSelected
                        ? 'bg-teal-700 text-white dark:bg-teal-600 dark:text-white'
                        : isHighlighted
                        ? 'bg-slate-100 text-slate-900 dark:bg-slate-700/80 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-700/80 dark:hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-bold">
                        {opt.inWatchlist && (
                          <Star
                            className={`h-3 w-3 shrink-0 ${isSelected ? 'text-amber-300' : 'text-amber-500'}`}
                            fill="currentColor"
                          />
                        )}
                        <span>{opt.symbol}</span>
                      </div>
                      <div
                        className={`truncate text-[11px] ${
                          isSelected ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.nameFa}
                      </div>
                    </div>
                    {opt.industryLabelFa && (
                      <span
                        className={`shrink-0 text-[10px] ${
                          isSelected ? 'text-teal-100' : 'text-slate-400 dark:text-slate-400'
                        }`}
                      >
                        {opt.industryLabelFa}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
