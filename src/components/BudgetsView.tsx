import { useMemo, useState } from 'react';
import { format, getDaysInMonth, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { CalendarClock, Check, ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import {
  formatMoney,
  formatSubCategoryLabel,
  getAmountColorClass,
  getMonthLabel,
  shiftYearMonth,
} from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import { payRecurringBill } from '../services/financeService';
import { IconBadge } from './IconBadge';

const FREQ_LABELS = {
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
  yearly: 'Annuel',
} as const;

export function BudgetsView() {
  const {
    user,
    profile,
    wallets,
    budgets,
    transactions,
    recurringBills,
    selectedMonth,
    setSelectedMonth,
    currency,
    hideBalances,
    getCategoryById,
    getWalletById,
    openBudgetModal,
    openRecurringModal,
    showToast,
  } = useFinance();

  const [section, setSection] = useState<'budgets' | 'recurring'>('budgets');
  const [payingId, setPayingId] = useState<string | null>(null);

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.month === selectedMonth),
    [budgets, selectedMonth]
  );

  const budgetRows = useMemo(() => {
    return monthBudgets.map((b) => {
      const spent = transactions
        .filter((tx) => {
          if (tx.type !== 'expense' || tx.excludeFromReport) return false;
          if (!tx.date.startsWith(b.month)) return false;
          if (b.categoryId !== 'all' && tx.categoryId !== b.categoryId) return false;
          if (b.walletId !== 'all' && tx.walletId !== b.walletId) return false;
          return true;
        })
        .reduce((sum, tx) => sum + tx.amount, 0);

      const remaining = b.amount - spent;
      const pct = b.amount > 0 ? Math.round((spent / b.amount) * 100) : 0;
      const category = getCategoryById(b.categoryId);
      const wallet = b.walletId === 'all' ? undefined : getWalletById(b.walletId);

      return { budget: b, spent, remaining, pct, category, wallet };
    });
  }, [monthBudgets, transactions, getCategoryById, getWalletById]);

  const totals = useMemo(() => {
    const totalLimit = budgetRows.reduce((s, r) => s + r.budget.amount, 0);
    const totalSpent = budgetRows.reduce((s, r) => s + r.spent, 0);
    const remaining = totalLimit - totalSpent;

    const [y, m] = selectedMonth.split('-').map(Number);
    const daysInMonth = getDaysInMonth(new Date(y, m - 1, 1));
    const now = new Date();
    const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
    const daysLeft = isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : daysInMonth;
    const dailyAllowance = remaining > 0 ? remaining / daysLeft : 0;

    return { totalLimit, totalSpent, remaining, daysLeft, dailyAllowance };
  }, [budgetRows, selectedMonth]);

  const handlePay = async (billId: string) => {
    if (!user || payingId) return;
    const bill = recurringBills.find((b) => b.id === billId);
    if (!bill) return;
    setPayingId(billId);
    try {
      const author = profile?.displayName || user.displayName || user.email || 'Utilisateur';
      await payRecurringBill(user.uid, bill, author);
      showToast(`"${bill.title}" marqué comme payé`);
    } catch {
      showToast('Impossible de valider cette échéance', 'error');
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Sub-Tab Switcher + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl w-fit">
          <button
            type="button"
            onClick={() => setSection('budgets')}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              section === 'budgets'
                ? 'bg-white dark:bg-[#0E1A2D] text-brand-800 dark:text-gold-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Budgets mensuels
          </button>
          <button
            type="button"
            onClick={() => setSection('recurring')}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              section === 'recurring'
                ? 'bg-white dark:bg-[#0E1A2D] text-brand-800 dark:text-gold-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Factures récurrentes ({recurringBills.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            section === 'budgets' ? openBudgetModal(null) : openRecurringModal(null)
          }
          disabled={section === 'recurring' && wallets.length === 0}
          className="min-h-[44px] px-4 py-2 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus size={16} />
          {section === 'budgets' ? 'Nouveau budget' : 'Nouvelle facture'}
        </button>
      </div>

      {section === 'budgets' ? (
        <>
          {/* Month Switcher */}
          <div className="flex items-center justify-between sm:justify-start gap-2 bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-2xl p-1 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setSelectedMonth(shiftYearMonth(selectedMonth, -1))}
              aria-label="Mois précédent"
              className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="px-3 text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {getMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth(shiftYearMonth(selectedMonth, 1))}
              aria-label="Mois suivant"
              className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          {/* Summary Card */}
          {budgetRows.length > 0 && (
            <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Reste à dépenser ce mois
                  </p>
                  <p
                    className={`text-3xl font-bold tabular-nums mt-1 ${getAmountColorClass(
                      totals.remaining
                    )}`}
                  >
                    {formatMoney(totals.remaining, currency, { hidden: hideBalances })}
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {totals.daysLeft} jour{totals.daysLeft > 1 ? 's' : ''} restant
                  {totals.daysLeft > 1 ? 's' : ''} · Conseil :{' '}
                  <strong className={getAmountColorClass(totals.dailyAllowance)}>
                    {formatMoney(totals.dailyAllowance, currency, { hidden: hideBalances })}/jour
                  </strong>
                </p>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    totals.totalSpent > totals.totalLimit
                      ? 'bg-rose-500'
                      : totals.totalSpent / Math.max(totals.totalLimit, 1) >= 0.8
                        ? 'bg-gold-500'
                        : 'bg-brand-600'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((totals.totalSpent / Math.max(totals.totalLimit, 1)) * 100))}%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-4 pt-1 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">
                    Total budgété
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${getAmountColorClass(
                      totals.totalLimit
                    )}`}
                  >
                    {formatMoney(totals.totalLimit, currency, { hidden: hideBalances })}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">
                    Déjà dépensé
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${getAmountColorClass(
                      -totals.totalSpent
                    )}`}
                  >
                    {totals.totalSpent > 0
                      ? formatMoney(-totals.totalSpent, currency, { hidden: hideBalances })
                      : formatMoney(0, currency, { hidden: hideBalances })}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Budget List */}
          {budgetRows.length === 0 ? (
            <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Aucun budget configuré pour {getMonthLabel(selectedMonth)}.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Définissez des plafonds mensuels par catégorie (Courses, Alimentation, Loisirs…)
                pour contrôler vos dépenses au quotidien.
              </p>
              <button
                type="button"
                onClick={() => openBudgetModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={16} />
                Créer un budget
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {budgetRows.map(({ budget, spent, remaining, pct, category, wallet }) => {
                const isOver = remaining < 0;
                const isWarn = !isOver && pct >= 80;
                const barColor = isOver
                  ? 'bg-rose-500'
                  : isWarn
                    ? 'bg-gold-500'
                    : 'bg-brand-600';
                const statusLabel = isOver
                  ? `Dépassé de ${formatMoney(Math.abs(remaining), wallet?.currency ?? currency, { hidden: hideBalances })}`
                  : isWarn
                    ? `Attention (${pct}%) · Reste ${formatMoney(remaining, wallet?.currency ?? currency, { hidden: hideBalances })}`
                    : `Dans le budget · Reste ${formatMoney(remaining, wallet?.currency ?? currency, { hidden: hideBalances })}`;

                return (
                  <button
                    key={budget.id}
                    type="button"
                    onClick={() => openBudgetModal(budget)}
                    className="text-left bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-gold-500/60 rounded-3xl p-5 space-y-4 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <IconBadge icon={category.icon} color={category.color} size="md" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {formatSubCategoryLabel(category)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {wallet ? wallet.name : 'Tous les portefeuilles'}
                          </p>
                        </div>
                      </div>
                      <p
                        className={`text-sm font-bold tabular-nums shrink-0 ${getAmountColorClass(
                          budget.amount
                        )}`}
                      >
                        {formatMoney(budget.amount, wallet?.currency ?? currency, { hidden: hideBalances })}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`font-medium ${getAmountColorClass(remaining)}`}>
                          {statusLabel}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          Dépensé :{' '}
                          <span className={`font-semibold ${getAmountColorClass(-spent)}`}>
                            {spent > 0
                              ? formatMoney(-spent, wallet?.currency ?? currency, {
                                  hidden: hideBalances,
                                })
                              : formatMoney(0, wallet?.currency ?? currency, {
                                  hidden: hideBalances,
                                })}
                          </span>
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Recurring Bills Tab */
        <section className="space-y-4">
          {recurringBills.length === 0 ? (
            <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-900/50 text-brand-600 dark:text-gold-400 flex items-center justify-center mx-auto">
                <CalendarClock size={22} />
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Aucune facture ou transaction récurrente.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Planifiez votre loyer, abonnements, internet ou salaire pour les enregistrer en un
                seul clic à chaque échéance.
              </p>
              <button
                type="button"
                onClick={() => openRecurringModal(null)}
                disabled={wallets.length === 0}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={16} />
                Planifier une facture
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {recurringBills.map((bill) => {
                const cat = getCategoryById(bill.categoryId);
                const wallet = getWalletById(bill.walletId);
                const rowCurrency = wallet?.currency ?? currency;

                return (
                  <div
                    key={bill.id}
                    className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <IconBadge icon={cat.icon} color={cat.color} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {bill.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {FREQ_LABELS[bill.frequency]} · {wallet?.name ?? 'Portefeuille'} ·{' '}
                            {bill.active ? 'Actif' : 'En pause'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-sm font-bold tabular-nums shrink-0 ${
                          bill.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {bill.type === 'income'
                          ? formatMoney(bill.amount, rowCurrency, { hidden: hideBalances, showSign: true })
                          : formatMoney(-bill.amount, rowCurrency, { hidden: hideBalances })}
                      </span>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Prochaine échéance :{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {format(parseISO(bill.nextDueDate), 'd MMM yyyy', { locale: fr })}
                        </strong>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRecurringModal(bill)}
                          aria-label="Modifier la facture"
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Pencil size={15} />
                        </button>
                        {bill.active && (
                          <button
                            type="button"
                            disabled={payingId === bill.id}
                            onClick={() => handlePay(bill.id)}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Check size={14} />
                            {payingId === bill.id ? '...' : bill.type === 'income' ? 'Encaisser' : 'Payer'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
