import { addDays, differenceInCalendarDays, format, getDaysInMonth, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { getMonthLabel, getTodayIso, shiftYearMonth } from '../constants/categories';
import type { DatePeriodFilter, DatePeriodMode } from '../types/finance';

export function matchesDatePeriod(isoDate: string, filter: DatePeriodFilter): boolean {
  if (!isoDate) return false;
  if (filter.mode === 'all') return true;
  if (filter.mode === 'day') return isoDate === filter.day;
  if (filter.mode === 'month') return isoDate.startsWith(filter.month);
  // custom period
  const start = filter.startDate <= filter.endDate ? filter.startDate : filter.endDate;
  const end = filter.startDate <= filter.endDate ? filter.endDate : filter.startDate;
  if (start && isoDate < start) return false;
  if (end && isoDate > end) return false;
  return true;
}

export function getDatePeriodLabel(filter: DatePeriodFilter): string {
  if (filter.mode === 'all') return 'Tous les temps';
  if (filter.mode === 'day') {
    try {
      const text = format(parseISO(filter.day), 'EEEE d MMM yyyy', { locale: fr });
      return text.charAt(0).toUpperCase() + text.slice(1);
    } catch {
      return filter.day;
    }
  }
  if (filter.mode === 'month') {
    return getMonthLabel(filter.month);
  }
  const start = filter.startDate <= filter.endDate ? filter.startDate : filter.endDate;
  const end = filter.startDate <= filter.endDate ? filter.endDate : filter.startDate;
  try {
    const s = start ? format(parseISO(start), 'dd/MM/yyyy', { locale: fr }) : '…';
    const e = end ? format(parseISO(end), 'dd/MM/yyyy', { locale: fr }) : '…';
    return `Du ${s} au ${e}`;
  } catch {
    return `${start} — ${end}`;
  }
}

export function getDatePeriodDayCount(
  filter: DatePeriodFilter,
  scopedDates?: string[]
): number {
  if (filter.mode === 'day') return 1;
  if (filter.mode === 'month') {
    const [y, m] = filter.month.split('-').map(Number);
    const now = new Date();
    if (now.getFullYear() === y && now.getMonth() + 1 === m) {
      return Math.max(1, now.getDate());
    }
    return getDaysInMonth(new Date(y, m - 1, 1));
  }
  if (filter.mode === 'custom') {
    try {
      const start = filter.startDate <= filter.endDate ? filter.startDate : filter.endDate;
      const end = filter.startDate <= filter.endDate ? filter.endDate : filter.startDate;
      return Math.max(1, differenceInCalendarDays(parseISO(end), parseISO(start)) + 1);
    } catch {
      return 1;
    }
  }
  // all time
  if (!scopedDates || scopedDates.length === 0) return 1;
  let minD = scopedDates[0];
  let maxD = scopedDates[0];
  for (const d of scopedDates) {
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
  }
  try {
    return Math.max(1, differenceInCalendarDays(parseISO(maxD), parseISO(minD)) + 1);
  } catch {
    return 1;
  }
}

function shiftIsoDay(iso: string, delta: number): string {
  try {
    return format(addDays(parseISO(iso), delta), 'yyyy-MM-dd');
  } catch {
    return getTodayIso();
  }
}

interface DateRangeFilterBarProps {
  value: DatePeriodFilter;
  onChange: (next: DatePeriodFilter) => void;
  compact?: boolean;
}

const MODES: { id: DatePeriodMode; label: string }[] = [
  { id: 'all', label: 'Tous les temps' },
  { id: 'day', label: 'Par jour' },
  { id: 'month', label: 'Par mois' },
  { id: 'custom', label: 'Personnalisée' },
];

export function DateRangeFilterBar({ value, onChange, compact = false }: DateRangeFilterBarProps) {
  const today = getTodayIso();

  const handleModeChange = (mode: DatePeriodMode) => {
    onChange({ ...value, mode });
  };

  return (
    <div
      className={`bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      } space-y-3`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        {/* Mode switcher */}
        <div
          role="tablist"
          aria-label="Mode de sélection de période"
          className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl overflow-x-auto no-scrollbar w-full md:w-fit"
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={value.mode === m.id}
              onClick={() => handleModeChange(m.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex-1 md:flex-none ${
                value.mode === m.id
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Mode-specific controls */}
        {value.mode === 'day' && (
          <div className="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap">
            <div className="flex items-center gap-1 bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 rounded-2xl p-1">
              <button
                type="button"
                onClick={() => onChange({ ...value, day: shiftIsoDay(value.day, -1) })}
                aria-label="Jour précédent"
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <input
                type="date"
                aria-label="Choisir le jour"
                value={value.day}
                onChange={(e) => {
                  if (e.target.value) onChange({ ...value, day: e.target.value });
                }}
                className="bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 px-1.5 focus:outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={() => onChange({ ...value, day: shiftIsoDay(value.day, 1) })}
                aria-label="Jour suivant"
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            {value.day !== today && (
              <button
                type="button"
                onClick={() => onChange({ ...value, day: today })}
                className="min-h-[36px] px-2.5 py-1 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/50 text-brand-700 dark:text-gold-300 text-xs font-semibold cursor-pointer"
              >
                Aujourd’hui
              </button>
            )}
          </div>
        )}

        {value.mode === 'month' && (
          <div className="flex items-center justify-between sm:justify-end gap-1.5">
            <div className="flex items-center gap-1 bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 rounded-2xl p-1 w-full sm:w-auto justify-between">
              <button
                type="button"
                onClick={() => onChange({ ...value, month: shiftYearMonth(value.month, -1) })}
                aria-label="Mois précédent"
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="px-2.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {getMonthLabel(value.month)}
              </span>
              <button
                type="button"
                onClick={() => onChange({ ...value, month: shiftYearMonth(value.month, 1) })}
                aria-label="Mois suivant"
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {value.mode === 'all' && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 px-1">
            <Calendar size={14} className="text-brand-600 dark:text-gold-400 shrink-0" />
            <span>Historique complet affiché</span>
          </div>
        )}

        {value.mode === 'custom' && (
          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-1.5 bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Du</span>
              <input
                type="date"
                aria-label="Date de début"
                value={value.startDate}
                onChange={(e) => {
                  if (e.target.value) onChange({ ...value, startDate: e.target.value });
                }}
                className="bg-transparent font-semibold text-slate-900 dark:text-slate-100 focus:outline-none tabular-nums"
              />
            </label>
            <label className="flex items-center gap-1.5 bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Au</span>
              <input
                type="date"
                aria-label="Date de fin"
                value={value.endDate}
                onChange={(e) => {
                  if (e.target.value) onChange({ ...value, endDate: e.target.value });
                }}
                className="bg-transparent font-semibold text-slate-900 dark:text-slate-100 focus:outline-none tabular-nums"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
