import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface HelpTipProps {
  title: string;
  description: string;
  directionHint?: string;
}

export const HelpTip: React.FC<HelpTipProps> = ({ title, description, directionHint }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const handleOutside = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`راهنمای ${title}`}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500/40 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-teal-400"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-3.5 text-right text-xs leading-5 text-slate-700 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="font-bold text-slate-900 dark:text-slate-100">{title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="بستن راهنما"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-2 font-normal text-slate-600 dark:text-slate-300">{description}</p>
          {directionHint && (
            <div className="mt-2 rounded-lg bg-teal-50/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-900 dark:bg-teal-950/40 dark:text-teal-300">
              {directionHint}
            </div>
          )}
        </div>
      )}
    </span>
  );
};
