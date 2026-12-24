import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronRight,
  Layers,
  User as UserIcon,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  COLOR_PALETTE,
  formatMoney,
  formatSubCategoryLabel,
  getAmountColorClass,
} from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import { getTransactionPhotoIds, type Transaction } from '../types/finance';
import {
  DateRangeFilterBar,
  getDatePeriodLabel,
  matchesDatePeriod,
} from './DateRangeFilterBar';
import { IconBadge } from './IconBadge';

interface BreakdownGroup {
  id: string;
  label: string;
  amount: number;
  pct: number;
  color: string;
  icon?: string;
  items: Transaction[];
}

interface ActivityReportViewProps {
  onBack: () => void;
}

export function ActivityReportView({ onBack }: ActivityReportViewProps) {
  const {
    user,
    profile,
    wallets,
    transactions,
    selectedWalletId,
    setSelectedWalletId,
    dateFilter,
    setDateFilter,
    currency,
    hideBalances,
    getCategoryById,
    getWalletById,
    openEditTransaction,
  } = useFinance();

  const [breakdownType, setBreakdownType] = useState<'expense' | 'income'>('expense');
  const [breakdownDimension, setBreakdownDimension] = useState<'category' | 'account'>('category');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const activeWallet = selectedWalletId !== 'all' ? getWalletById(selectedWalletId) : undefined;
  const displayCurrency = activeWallet?.currency ?? currency;
  const defaultAccountName =
    profile?.displayName || user?.displayName || user?.email || 'Utilisateur';
  const periodLabel = getDatePeriodLabel(dateFilter);

  const scopedTxs = useMemo(() => {
    return transactions.filter((tx) => {
      if (tx.excludeFromReport || tx.type === 'transfer') return false;
      if (selectedWalletId !== 'all' && tx.walletId !== selectedWalletId) return false;
      return true;
    });
  }, [transactions, selectedWalletId]);

  const periodMetrics = useMemo(() => {
    let income = 0;
    let expense = 0;
    const groupsMap = new Map<
      string,
      {
        id: string;
        label: string;
        amount: number;
        color: string;
        icon?: string;
        items: Transaction[];
      }
    >();

    for (const tx of scopedTxs) {
      if (!matchesDatePeriod(tx.date, dateFilter)) continue;
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') expense += tx.amount;

      if (tx.type === breakdownType) {
        if (breakdownDimension === 'category') {
          const cat = getCategoryById(tx.categoryId);
          const groupLabel = (cat.parentCategory && cat.parentCategory.trim()) || cat.name;
          const groupKey = groupLabel.toLowerCase();
          const existing = groupsMap.get(groupKey);
          if (existing) {
            existing.amount = Math.round((existing.amount + tx.amount) * 100) / 100;
            existing.items.push(tx);
          } else {
            groupsMap.set(groupKey, {
              id: groupKey,
              label: groupLabel,
              amount: Math.round(tx.amount * 100) / 100,
              color: cat.color || COLOR_PALETTE[groupsMap.size % COLOR_PALETTE.length],
              icon: cat.icon,
              items: [tx],
            });
          }
        } else {
          const accLabel = (tx.authorName && tx.authorName.trim()) || defaultAccountName;
          const accKey = accLabel.toLowerCase();
          const existing = groupsMap.get(accKey);
          if (existing) {
            existing.amount = Math.round((existing.amount + tx.amount) * 100) / 100;
            existing.items.push(tx);
          } else {
            groupsMap.set(accKey, {
              id: accKey,
              label: accLabel,
              amount: Math.round(tx.amount * 100) / 100,
              color: COLOR_PALETTE[groupsMap.size % COLOR_PALETTE.length],
              items: [tx],
            });
          }
        }
      }
    }

    const totalForBreakdown = breakdownType === 'expense' ? expense : income;
    const breakdown: BreakdownGroup[] = Array.from(groupsMap.values())
      .map((item) => {
        const sortedItems = [...item.items].sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return b.amount - a.amount;
        });
        return {
          id: item.id,
          label: item.label,
          amount: item.amount,
          pct: totalForBreakdown > 0 ? Math.round((item.amount / totalForBreakdown) * 100) : 0,
          color: item.color,
          icon: item.icon,
          items: sortedItems,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const totalBreakdownCount = breakdown.reduce((sum, g) => sum + g.items.length, 0);

    return {
      breakdown,
      totalForBreakdown,
      totalBreakdownCount,
    };
  }, [scopedTxs, dateFilter, breakdownType, breakdownDimension, getCategoryById, defaultAccountName]);

  const toggleExpanded = (groupId: string) => {
    const key = `${breakdownType}:${breakdownDimension}:${groupId}`;
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-5">
      {/* Back Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour au TDB"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              Rapport d’activité
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Répartition · {periodLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Wallet Selector + Share shortcut */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select
            aria-label="Filtrer par portefeuille"
            value={selectedWalletId}
            onChange={(e) => setSelectedWalletId(e.target.value)}
            className="min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="all">Tous les portefeuilles</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Période : {periodLabel}
        </span>
      </div>

      {/* Flexible Date Period Picker */}
      <DateRangeFilterBar value={dateFilter} onChange={setDateFilter} />

      {/* Breakdown Donut + Interactive Expandable Details (Par catégorie ou Par compte) */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 flex flex-col">
        <div className="space-y-3 mb-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Répartition
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setBreakdownType('expense')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  breakdownType === 'expense'
                    ? 'bg-white dark:bg-[#0E1A2D] text-brand-800 dark:text-gold-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Dépenses
              </button>
              <button
                type="button"
                onClick={() => setBreakdownType('income')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  breakdownType === 'income'
                    ? 'bg-white dark:bg-[#0E1A2D] text-brand-800 dark:text-gold-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Revenus
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setBreakdownDimension('category')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                breakdownDimension === 'category'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Layers size={12} />
              Par catégorie
            </button>
            <button
              type="button"
              onClick={() => setBreakdownDimension('account')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                breakdownDimension === 'account'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <UserIcon size={12} />
              Par compte
            </button>
          </div>
        </div>

        {periodMetrics.breakdown.length === 0 ? (
          <div className="flex-1 flex items-center justify-center py-12 text-sm text-slate-500 dark:text-slate-400">
            Aucune donnée sur cette période.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={periodMetrics.breakdown.map((b) => ({
                      name: b.label,
                      value: b.amount,
                      color: b.color,
                    }))}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {periodMetrics.breakdown.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) =>
                      formatMoney(Number(value) || 0, displayCurrency, { hidden: hideBalances })
                    }
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Total Banner */}
            <div className="rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/80 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Total {breakdownType === 'expense' ? 'des dépenses' : 'des revenus'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {periodMetrics.breakdown.length}{' '}
                  {breakdownDimension === 'category'
                    ? `catégorie${periodMetrics.breakdown.length > 1 ? 's' : ''}`
                    : `compte${periodMetrics.breakdown.length > 1 ? 's' : ''}`}{' '}
                  · {periodMetrics.totalBreakdownCount} opération
                  {periodMetrics.totalBreakdownCount > 1 ? 's' : ''}
                </p>
              </div>
              <p
                className={`text-base sm:text-lg font-bold tabular-nums shrink-0 ${
                  breakdownType === 'income'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {breakdownType === 'income'
                  ? formatMoney(periodMetrics.totalForBreakdown, displayCurrency, {
                      hidden: hideBalances,
                      showSign: true,
                    })
                  : formatMoney(-periodMetrics.totalForBreakdown, displayCurrency, {
                      hidden: hideBalances,
                    })}
              </p>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {breakdownDimension === 'category'
                ? 'Cliquez sur une catégorie pour afficher le détail des opérations.'
                : 'Cliquez sur un compte pour afficher le détail de chaque opération.'}
            </p>

            {/* Clickable & Expandable Category / Account Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
              {periodMetrics.breakdown.map((item) => {
                const compositeKey = `${breakdownType}:${breakdownDimension}:${item.id}`;
                const isExpanded = Boolean(expandedKeys[compositeKey]);

                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggleExpanded(item.id)}
                      aria-expanded={isExpanded}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-sm text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.icon ? (
                          <IconBadge icon={item.icon} color={item.color} size="sm" />
                        ) : (
                          <span
                            className="w-8 h-8 rounded-xl text-white font-bold text-xs flex items-center justify-center shrink-0"
                            style={{ backgroundColor: item.color }}
                          >
                            {item.label.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.items.length} opération{item.items.length > 1 ? 's' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right tabular-nums">
                          <span
                            className={`font-bold block ${getAmountColorClass(
                              breakdownType === 'income' ? item.amount : -item.amount
                            )}`}
                          >
                            {breakdownType === 'income'
                              ? formatMoney(item.amount, displayCurrency, {
                                  hidden: hideBalances,
                                  showSign: true,
                                })
                              : formatMoney(-item.amount, displayCurrency, {
                                  hidden: hideBalances,
                                })}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.pct}%
                          </span>
                        </div>
                        <span className="text-slate-400">
                          {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </span>
                      </div>
                    </button>

                    {/* Expanded Details */}
                    {isExpanded && (
                      <div className="bg-[#F4F6FA]/85 dark:bg-[#091322]/85 border-t border-slate-100 dark:border-slate-800 px-3.5 py-3">
                        {/* Individual Transactions List */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Détail des {breakdownType === 'expense' ? 'dépenses' : 'revenus'} (
                            {item.items.length})
                          </p>
                          <div className="rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                            {item.items.map((tx) => {
                              const txCat = getCategoryById(tx.categoryId);
                              const txWallet = getWalletById(tx.walletId);
                              const txCurrency = txWallet?.currency ?? displayCurrency;
                              const txAuthor =
                                (tx.authorName && tx.authorName.trim()) || defaultAccountName;

                              return (
                                <button
                                  key={tx.id}
                                  type="button"
                                  onClick={() => openEditTransaction(tx)}
                                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                        {formatSubCategoryLabel(txCat)}
                                      </p>
                                      {getTransactionPhotoIds(tx).length > 0 && (
                                        <span className="inline-flex items-center gap-0.5 text-brand-600 dark:text-gold-400 shrink-0">
                                          <Camera size={12} aria-label="Photos jointes" />
                                          {getTransactionPhotoIds(tx).length > 1 && (
                                            <span className="text-[10px] font-bold tabular-nums">
                                              {getTransactionPhotoIds(tx).length}
                                            </span>
                                          )}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                      {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: fr })}
                                      {tx.note ? ` · ${tx.note}` : ''} ·{' '}
                                      {txWallet?.name ?? 'Portefeuille'}
                                      {breakdownDimension === 'category' ? ` · ${txAuthor}` : ''}
                                    </p>
                                  </div>
                                  <span
                                    className={`text-xs sm:text-sm font-bold tabular-nums shrink-0 ${
                                      tx.type === 'income'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {tx.type === 'income'
                                      ? formatMoney(tx.amount, txCurrency, {
                                          hidden: hideBalances,
                                          showSign: true,
                                        })
                                      : formatMoney(-tx.amount, txCurrency, {
                                          hidden: hideBalances,
                                        })}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
