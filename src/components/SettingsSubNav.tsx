import React from 'react';
import { Database, DollarSign, Sliders } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavSection } from '../types/api';

const TABS: {
  id: Extract<NavSection, 'settings' | 'fx' | 'data-management'>;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'settings',
    label: 'تنظیمات پایه و آستانه‌ها',
    subtitle: 'واحد پول، تم، ساعات بازار و تقویم',
    icon: Sliders,
  },
  {
    id: 'fx',
    label: 'مدیریت نرخ ارز',
    subtitle: 'دلار آزاد، حواله و اسکناس ICE',
    icon: DollarSign,
  },
  {
    id: 'data-management',
    label: 'مدیریت داده، انتخاب سهام و تورم',
    subtitle: 'کل بورس، واچ‌لیست و آمار تورم',
    icon: Database,
  },
];

export const SettingsSubNav: React.FC = () => {
  const { activeSection, setActiveSection } = useApp();

  return (
    <div
      className="glass-panel flex flex-wrap items-center gap-1.5 rounded-2xl border p-1.5"
      role="tablist"
      aria-label="زیربخش‌های تنظیمات"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = activeSection === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => setActiveSection(tab.id)}
            className={`flex flex-1 min-w-[180px] items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              active
                ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/80 dark:hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
};
