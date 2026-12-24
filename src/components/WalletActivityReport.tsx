import { useMemo, useState } from 'react';
import { BarChart3, ChevronRight, Layers, User as UserIcon, X } from 'lucide-react';
import { formatMoney, getAmountColorClass } from '../constants/categories';
import type { Category, CurrencyCode, Transaction, TransactionType } from '../types/finance';
import { IconBadge } from './IconBadge';

type ActivityGroupBy = 'account' | 'category';
type ActivitySortOrder =
  | 'date_desc'
  | 'date_asc'
  | 'amount_desc'
  | 'amount_asc'
  | 'account_asc'
  | 'category_asc';

interface ActivityRow {
  key: string;
  label: string;
  category?: Category;
  expense: number;
  income: number;
  net: number;
  count: number;
  metricValue: number;
  sharePct: number;
}

interface WalletActivityReportProps {
  transactions: Transaction[];
  walletLabel: string;
  periodLabel: string;
  currency: CurrencyCode;
  hideBalances: boolean;
  defaultAccountName: string;
  getCategoryById: (id: string) => Category;
  typeFilter?: 'all' | TransactionType;
  sortOrder?: ActivitySortOrder;
  activeCategoryFilter?: string;
  activeAccountFilter?: string;
  onClearCategoryFilter?: () => void;
  onClearAccountFilter?: () => void;
  onSelectDrilldown?: (filter: { type: 'account' | 'category'; value: string }) => void;
}

export function WalletActivityReport({
  transactions,
  walletLabel,
  periodLabel,
  currency,
  hideBalances,
  defaultAccountName,
  getCategoryById,
  typeFilter = 'all',
  sortOrder = 'amount_desc',
  activeCategoryFilter = 'all',
  activeAccountFilter = 'all',
  onClearCategoryFilter,
  onClearAccountFilter,
  onSelectDrilldown,
}: WalletActivityReportProps) {
  const [groupBy, setGroupBy] = useState<ActivityGroupBy>('category');

  const flowScope: 'both' | 'expense' | 'income' =
    typeFilter === 'expense' ? 'expense' : typeFilter === 'income' ? 'income' : 'both';

  const reportData = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let txCount = 0;

    const bucketMap = new Map<
      string,
      { key: string; label: string; category?: Category; expense: number; income: number; count: number }
    >();

    for (const tx of transactions) {
      if (tx.type === 'transfer') continue;
      if (flowScope === 'expense' && tx.type !== 'expense') continue;
      if (flowScope === 'income' && tx.type !== 'income') continue;

      txCount += 1;
      if (tx.type === 'income') totalIncome += tx.amount;
      if (tx.type === 'expense') totalExpense += tx.amount;

      let key: string;
      let label: string;
      let category: Category | undefined;

      if (groupBy === 'account') {
        const cleanAuthor = (tx.authorName && tx.authorName.trim()) || defaultAccountName;
        key = cleanAuthor.toLowerCase();
        label = cleanAuthor;
      } else {
        category = getCategoryById(tx.categoryId);
        const mainName =
          (category.parentCategory && category.parentCategory.trim()) ||
          category.name.trim() ||
          'Autre';
        key = mainName.toLowerCase();
        label = mainName;
      }

      const existing = bucketMap.get(key) ?? {
        key,
        label,
        category,
        expense: 0,
        income: 0,
        count: 0,
      };
      if (tx.type === 'expense') existing.expense += tx.amount;
      if (tx.type === 'income') existing.income += tx.amount;
      existing.count += 1;
      bucketMap.set(key, existing);
    }

    const totalMetricBase =
      flowScope === 'expense'
        ? totalExpense
        : flowScope === 'income'
          ? totalIncome
          : totalExpense + totalIncome;

    const rows: ActivityRow[] = Array.from(bucketMap.values()).map((item) => {
      const expense = Math.round(item.expense * 100) / 100;
      const income = Math.round(item.income * 100) / 100;
      const net = Math.round((income - expense) * 100) / 100;
      const metricValue =
        flowScope === 'expense'
          ? expense
          : flowScope === 'income'
            ? income
            : Math.round((expense + income) * 100) / 100;
      const sharePct =
        totalMetricBase > 0 ? Math.round((metricValue / totalMetricBase) * 1000) / 10 : 0;

      return {
        ...item,
        expense,
        income,
        net,
        metricValue,
        sharePct,
      };
    });

    rows.sort((a, b) => {
      if (sortOrder === 'amount_asc') return a.metricValue - b.metricValue;
      if (sortOrder === 'category_asc' || sortOrder === 'account_asc') {
        return a.label.localeCompare(b.label, 'fr');
      }
      return b.metricValue - a.metricValue;
    });

    return {
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpense: Math.round(totalExpense * 100) / 100,
      net: Math.round((totalIncome - totalExpense) * 100) / 100,
      txCount,
      rows,
    };
  }, [transactions, groupBy, flowScope, sortOrder, defaultAccountName, getCategoryById]);

  const hasDrillFilter = activeCategoryFilter !== 'all' || activeAccountFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* Compact Header + Par catégorie / Par compte Switcher */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-600 dark:text-gold-400 flex items-center justify-center shrink-0">
              <BarChart3 size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                Rapport d’activité — {walletLabel}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {periodLabel} · {reportData.txCount} opération{reportData.txCount > 1 ? 's' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setGroupBy('category')}
              className={`flex-1 sm:flex-none min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                groupBy === 'category'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Layers size={13} />
              Par catégorie
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('account')}
              className={`flex-1 sm:flex-none min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                groupBy === 'account'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <UserIcon size={13} />
              Par compte
            </button>
          </div>
        </div>
      </section>

      {/* Ranked Mobile-Friendly Breakdown List (No Bar Chart) */}
      {reportData.rows.length === 0 ? (
        <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Aucune activité enregistrée sur {periodLabel}.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Modifiez les filtres ou la période pour afficher les résultats.
          </p>
          {hasDrillFilter && (
            <button
              type="button"
              onClick={() => {
                onClearCategoryFilter?.();
                onClearAccountFilter?.();
              }}
              className="mt-2 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X size={14} />
              Afficher toutes les catégories
            </button>
          )}
        </div>
      ) : (
        <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Détail {groupBy === 'account' ? 'par compte' : 'par catégorie'} (
              {reportData.rows.length})
            </h3>

            {/* Active Filter Cancel Chips (X button) so user can immediately see all other categories again */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {activeCategoryFilter !== 'all' && onClearCategoryFilter && (
                <button
                  type="button"
                  onClick={onClearCategoryFilter}
                  aria-label={`Annuler le filtre ${activeCategoryFilter}`}
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/60 dark:hover:bg-brand-800/70 border border-brand-200 dark:border-brand-700 text-brand-700 dark:text-gold-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span className="truncate max-w-[160px]">{activeCategoryFilter}</span>
                  <X size={14} className="shrink-0" />
                </button>
              )}
              {activeAccountFilter !== 'all' && onClearAccountFilter && (
                <button
                  type="button"
                  onClick={onClearAccountFilter}
                  aria-label={`Annuler le filtre ${activeAccountFilter}`}
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/60 dark:hover:bg-brand-800/70 border border-brand-200 dark:border-brand-700 text-brand-700 dark:text-gold-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span className="truncate max-w-[160px]">{activeAccountFilter}</span>
                  <X size={14} className="shrink-0" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {reportData.rows.map((row) => {
              const isSelected =
                (groupBy === 'category' &&
                  activeCategoryFilter !== 'all' &&
                  activeCategoryFilter.toLowerCase() === row.label.toLowerCase()) ||
                (groupBy === 'account' &&
                  activeAccountFilter !== 'all' &&
                  activeAccountFilter.toLowerCase() === row.label.toLowerCase());

              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => {
                    if (isSelected) {
                      if (groupBy === 'category') onClearCategoryFilter?.();
                      else onClearAccountFilter?.();
                    } else {
                      onSelectDrilldown?.({
                        type: groupBy,
                        value: row.label,
                      });
                    }
                  }}
                  className={`w-full px-4 sm:px-5 py-3.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-brand-50/70 dark:bg-brand-900/30 hover:bg-brand-50 dark:hover:bg-brand-900/45'
                      : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {row.category ? (
                      <IconBadge icon={row.category.icon} color={row.category.color} size="sm" />
                    ) : (
                      <span className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-gold-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {row.label.charAt(0).toUpperCase()}
                      </span>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      {/* Row 1: Category/Account Name + Op count & % */}
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {row.label}
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                            {row.count} op. · {row.sharePct.toFixed(1).replace('.', ',')}%
                          </span>
                          {isSelected ? (
                            <span
                              title="Annuler le filtre"
                              className="w-5 h-5 rounded-full bg-brand-600 text-white flex items-center justify-center"
                            >
                              <X size={12} />
                            </span>
                          ) : (
                            <ChevronRight size={15} className="text-slate-400" />
                          )}
                        </div>
                      </div>

                      {/* Row 2: Amounts directly underneath the category/account name (mobile-first!) */}
                      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs sm:text-sm tabular-nums">
                        {flowScope !== 'income' && row.expense > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Dépenses :
                            </span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {formatMoney(-row.expense, currency, { hidden: hideBalances })}
                            </span>
                          </span>
                        )}

                        {flowScope !== 'expense' && row.income > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Revenus :
                            </span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {formatMoney(row.income, currency, {
                                hidden: hideBalances,
                                showSign: true,
                              })}
                            </span>
                          </span>
                        )}

                        {flowScope === 'both' && row.expense > 0 && row.income > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Net :
                            </span>
                            <span className={`font-bold ${getAmountColorClass(row.net)}`}>
                              {formatMoney(row.net, currency, {
                                hidden: hideBalances,
                                showSign: true,
                              })}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Row 3: Share Progress Bar */}
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, row.sharePct)}%`,
                            backgroundColor:
                              row.category?.color ||
                              (flowScope === 'expense' ? '#E11D48' : '#153D7A'),
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
