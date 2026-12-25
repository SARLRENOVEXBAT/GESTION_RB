import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  FileText,
  Plus,
  Wallet as WalletIcon,
} from 'lucide-react';
import { formatMoney, getAmountColorClass } from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import {
  computeHtAmount,
  computeVatAmount,
  exportWalletMonthlyPdf,
} from '../services/financeService';
import type { CurrencyCode } from '../types/finance';
import {
  DateRangeFilterBar,
  getDatePeriodLabel,
  matchesDatePeriod,
} from './DateRangeFilterBar';
import { IconBadge } from './IconBadge';

const IBS_RATE = 0.23; // 23% du bénéfice
const TARGET_RATE_STORAGE_KEY = 'gestion_rb_accounting_target_rate';

interface AccountingRecapMetrics {
  totalIncomeHt: number;
  totalExpenseHt: number;
  totalProfit: number;
  profitMarginPct: number;
  totalPurchasesTarget: number;
  remainingPurchaseInvoices: number;
  globalIbs: number;
  incomeVat: number;
  expenseVat: number;
  vatDiff: number;
  netProfit: number;
}

export function AccountingView() {
  const {
    wallets,
    transactions,
    dateFilter,
    setDateFilter,
    currency,
    hideBalances,
    canEditWallet,
    openWalletModal,
    accountingWalletId: activeWalletId,
    setAccountingWalletId: setActiveWalletId,
    getCategoryById,
    showToast,
  } = useFinance();

  const [targetRateStr, setTargetRateStr] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(TARGET_RATE_STORAGE_KEY);
      if (saved !== null && saved.trim() !== '') return saved;
    } catch {
      // Ignore storage read errors
    }
    return '15';
  });

  const handleTargetRateChange = (val: string) => {
    setTargetRateStr(val);
    try {
      window.localStorage.setItem(TARGET_RATE_STORAGE_KEY, val);
    } catch {
      // Ignore storage write errors
    }
  };

  const targetRatePct = useMemo(() => {
    const parsed = parseFloat(targetRateStr.replace(',', '.'));
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(100, Math.max(0, parsed));
  }, [targetRateStr]);

  const activeWallet = useMemo(
    () => (activeWalletId ? wallets.find((w) => w.id === activeWalletId) ?? null : null),
    [wallets, activeWalletId]
  );

  // Per-wallet quick summary (HT for income/expense/profit + TVA difference)
  const walletSummaries = useMemo(() => {
    return wallets.map((w) => {
      let accountedIncome = 0;
      let accountedExpense = 0;
      let incomeVat = 0;
      let expenseVat = 0;
      let accountedCount = 0;
      let pendingCount = 0;

      for (const tx of transactions) {
        if (tx.walletId !== w.id || tx.type === 'transfer') continue;
        if (tx.isAccounted) {
          accountedCount += 1;
          const vat = computeVatAmount(tx.amount, tx.vatRate, 'ttc');
          const ht = computeHtAmount(tx.amount, tx.vatRate, 'ttc');
          if (tx.type === 'income') {
            accountedIncome += ht;
            incomeVat += vat;
          } else if (tx.type === 'expense') {
            accountedExpense += ht;
            expenseVat += vat;
          }
        } else {
          pendingCount += 1;
        }
      }

      accountedIncome = Math.round(accountedIncome * 100) / 100;
      accountedExpense = Math.round(accountedExpense * 100) / 100;
      incomeVat = Math.round(incomeVat * 100) / 100;
      expenseVat = Math.round(expenseVat * 100) / 100;

      const profit = Math.round((accountedIncome - accountedExpense) * 100) / 100;
      const ibs = profit > 0 ? Math.round(profit * IBS_RATE * 100) / 100 : 0;
      const vatDiff = Math.round((incomeVat - expenseVat) * 100) / 100;

      return {
        wallet: w,
        accountedIncome,
        accountedExpense,
        incomeVat,
        expenseVat,
        profit,
        ibs,
        vatDiff,
        accountedCount,
        pendingCount,
      };
    });
  }, [wallets, transactions]);

  // Global accounting recap summing all wallets' accounted HT profit, editable purchase target, IBS, TVA & net profit
  const globalRecap = useMemo<AccountingRecapMetrics>(() => {
    let totalIncomeHt = 0;
    let totalExpenseHt = 0;
    let totalProfit = 0;
    let totalIncomeVat = 0;
    let totalExpenseVat = 0;

    for (const row of walletSummaries) {
      totalIncomeHt += row.accountedIncome;
      totalExpenseHt += row.accountedExpense;
      totalProfit += row.profit;
      totalIncomeVat += row.incomeVat;
      totalExpenseVat += row.expenseVat;
    }

    totalIncomeHt = Math.round(totalIncomeHt * 100) / 100;
    totalExpenseHt = Math.round(totalExpenseHt * 100) / 100;
    totalProfit = Math.round(totalProfit * 100) / 100;
    totalIncomeVat = Math.round(totalIncomeVat * 100) / 100;
    totalExpenseVat = Math.round(totalExpenseVat * 100) / 100;

    const profitMarginPct = totalIncomeHt > 0 ? (totalProfit / totalIncomeHt) * 100 : 0;
    const totalPurchasesTarget =
      Math.round(totalIncomeHt * ((100 - targetRatePct) / 100) * 100) / 100;
    const remainingPurchaseInvoices =
      Math.round((totalPurchasesTarget - totalExpenseHt) * 100) / 100;
    const globalIbs = totalProfit > 0 ? Math.round(totalProfit * IBS_RATE * 100) / 100 : 0;
    const vatDiff = Math.round((totalIncomeVat - totalExpenseVat) * 100) / 100;
    const vatToDeduct = vatDiff > 0 ? vatDiff : 0;
    const netProfit = Math.round((totalProfit - globalIbs - vatToDeduct) * 100) / 100;

    return {
      totalIncomeHt,
      totalExpenseHt,
      totalProfit,
      profitMarginPct,
      totalPurchasesTarget,
      remainingPurchaseInvoices,
      globalIbs,
      incomeVat: totalIncomeVat,
      expenseVat: totalExpenseVat,
      vatDiff,
      netProfit,
    };
  }, [walletSummaries, targetRatePct]);

  const globalCurrency: CurrencyCode =
    wallets.length > 0 && wallets.every((w) => w.currency === wallets[0].currency)
      ? wallets[0].currency
      : currency;

  // Transactions scoped to the selected wallet + flexible date period
  const walletTransactions = useMemo(() => {
    if (!activeWallet) return [];
    return transactions.filter((tx) => {
      if (tx.walletId !== activeWallet.id || tx.type === 'transfer') return false;
      return matchesDatePeriod(tx.date, dateFilter);
    });
  }, [transactions, activeWallet, dateFilter]);

  const walletCalc = useMemo(() => {
    let incomeTtc = 0;
    let expenseTtc = 0;
    let incomeHt = 0;
    let expenseHt = 0;
    let incomeVat = 0;
    let expenseVat = 0;

    for (const tx of walletTransactions) {
      if (!tx.isAccounted) continue;
      const ht = computeHtAmount(tx.amount, tx.vatRate, 'ttc');
      const vat = computeVatAmount(tx.amount, tx.vatRate, 'ttc');
      if (tx.type === 'income') {
        incomeTtc += tx.amount;
        incomeHt += ht;
        incomeVat += vat;
      } else if (tx.type === 'expense') {
        expenseTtc += tx.amount;
        expenseHt += ht;
        expenseVat += vat;
      }
    }

    incomeTtc = Math.round(incomeTtc * 100) / 100;
    expenseTtc = Math.round(expenseTtc * 100) / 100;
    const profitTtc = Math.round((incomeTtc - expenseTtc) * 100) / 100;
    const profitMarginTtcPct = incomeTtc > 0 ? (profitTtc / incomeTtc) * 100 : 0;

    incomeHt = Math.round(incomeHt * 100) / 100;
    expenseHt = Math.round(expenseHt * 100) / 100;
    const profitHt = Math.round((incomeHt - expenseHt) * 100) / 100;
    const profitMarginHtPct = incomeHt > 0 ? (profitHt / incomeHt) * 100 : 0;

    incomeVat = Math.round(incomeVat * 100) / 100;
    expenseVat = Math.round(expenseVat * 100) / 100;
    const vatDiff = Math.round((incomeVat - expenseVat) * 100) / 100;

    const totalPurchasesTarget =
      Math.round(incomeHt * ((100 - targetRatePct) / 100) * 100) / 100;
    const remainingPurchaseInvoices =
      Math.round((totalPurchasesTarget - expenseHt) * 100) / 100;
    const ibsAmount = profitHt > 0 ? Math.round(profitHt * IBS_RATE * 100) / 100 : 0;
    const vatToDeduct = vatDiff > 0 ? vatDiff : 0;
    const netProfit = Math.round((profitHt - ibsAmount - vatToDeduct) * 100) / 100;

    const recap: AccountingRecapMetrics = {
      totalIncomeHt: incomeHt,
      totalExpenseHt: expenseHt,
      totalProfit: profitHt,
      profitMarginPct: profitMarginHtPct,
      totalPurchasesTarget,
      remainingPurchaseInvoices,
      globalIbs: ibsAmount,
      incomeVat,
      expenseVat,
      vatDiff,
      netProfit,
    };

    return {
      incomeTtc,
      expenseTtc,
      profitTtc,
      profitMarginTtcPct,
      incomeHt,
      expenseHt,
      profitHt,
      profitMarginHtPct,
      recap,
    };
  }, [walletTransactions, targetRatePct]);

  const periodLabel = getDatePeriodLabel(dateFilter);

  const handleExportPdf = () => {
    if (!activeWallet) return;
    try {
      const month =
        dateFilter.mode === 'month' && /^\d{4}-\d{2}$/.test(dateFilter.month)
          ? dateFilter.month
          : undefined;
      exportWalletMonthlyPdf(activeWallet, transactions, getCategoryById, month);
      showToast(`Fiche PDF générée pour « ${activeWallet.name} »`);
    } catch {
      showToast('Erreur lors de la génération du PDF', 'error');
    }
  };

  const renderRecapCard = (
    title: string,
    subtitle: string,
    recap: AccountingRecapMetrics,
    recapCurrency: CurrencyCode,
    rateInputId: string
  ) => (
    <section className="bg-brand-800 dark:bg-brand-900 border border-brand-700/80 text-white rounded-3xl p-5 sm:p-6 space-y-4">
      <div>
        <p className="text-xs font-semibold text-gold-300">{title}</p>
        <p className="text-xs text-brand-100/80 mt-0.5">{subtitle}</p>
      </div>

      <div className="space-y-3">
        {/* 1. Bénéfice comptable — Opération de soustraction CA HT - ACHATS HT */}
        <div className="rounded-2xl bg-brand-900/75 dark:bg-brand-950/70 border border-white/10 p-4 sm:p-5 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-gold-300">
            Bénéfice comptable
          </p>

          <div className="space-y-1.5 text-sm tabular-nums">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-brand-100/90">CA HT</span>
              <span
                className={`font-semibold ${getAmountColorClass(recap.totalIncomeHt, {
                  onDark: true,
                })}`}
              >
                {formatMoney(recap.totalIncomeHt, recapCurrency, {
                  hidden: hideBalances,
                })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-brand-100/90">− ACHATS HT</span>
              <span
                className={`font-semibold ${getAmountColorClass(-recap.totalExpenseHt, {
                  onDark: true,
                })}`}
              >
                {recap.totalExpenseHt > 0
                  ? formatMoney(-recap.totalExpenseHt, recapCurrency, {
                      hidden: hideBalances,
                    })
                  : formatMoney(0, recapCurrency, { hidden: hideBalances })}
              </span>
            </div>

            <div className="pt-2.5 mt-1 border-t border-white/15 flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs sm:text-sm font-semibold text-white">
                = Bénéfice comptable
              </span>
              <div className="flex flex-wrap items-baseline justify-end gap-1.5">
                <span
                  className={`text-xl sm:text-2xl font-bold tabular-nums ${getAmountColorClass(
                    recap.totalProfit,
                    { onDark: true }
                  )}`}
                >
                  {formatMoney(recap.totalProfit, recapCurrency, {
                    hidden: hideBalances,
                    showSign: true,
                  })}
                </span>
                <span className="text-xs sm:text-sm font-bold text-gold-300 tabular-nums">
                  (
                  {hideBalances
                    ? '••%'
                    : `${recap.profitMarginPct.toFixed(1).replace('.', ',')} %`}
                  )
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Montant total des achats (avec cadre taux modifiable) */}
        <div className="rounded-2xl bg-brand-900/75 dark:bg-brand-950/70 border border-white/10 p-4 sm:p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-brand-100/85">
              Montant total des achats
            </p>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-brand-950/85 border border-gold-400/50">
              <label
                htmlFor={rateInputId}
                className="text-[11px] font-semibold text-gold-300 whitespace-nowrap"
              >
                Taux
              </label>
              <input
                id={rateInputId}
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.5"
                value={targetRateStr}
                onChange={(e) => handleTargetRateChange(e.target.value)}
                className="w-14 bg-transparent text-right text-xs font-bold text-white tabular-nums focus:outline-none"
              />
              <span className="text-[11px] font-bold text-gold-300">%</span>
            </div>
          </div>

          <p
            className={`text-2xl sm:text-3xl font-bold tabular-nums ${getAmountColorClass(
              recap.totalPurchasesTarget,
              { onDark: true }
            )}`}
          >
            {formatMoney(recap.totalPurchasesTarget, recapCurrency, {
              hidden: hideBalances,
            })}
          </p>

          <p className="text-xs text-brand-200/80 tabular-nums">
            CA HT × (100% −{' '}
            {Number.isInteger(targetRatePct)
              ? `${targetRatePct}%`
              : `${targetRatePct.toFixed(1).replace('.', ',')}%`}
            ) ={' '}
            {Number.isInteger(100 - targetRatePct)
              ? `${100 - targetRatePct}%`
              : `${(100 - targetRatePct).toFixed(1).replace('.', ',')}%`}{' '}
            du CA HT
          </p>
        </div>

        {/* 3. Factures d'achats restants */}
        <div className="rounded-2xl bg-brand-900/75 dark:bg-brand-950/70 border border-white/10 p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-brand-100/85">
              Factures d’achats restants
            </p>
            <span className="text-[11px] font-semibold text-gold-300 shrink-0">
              {recap.remainingPurchaseInvoices > 0
                ? 'À fournir'
                : recap.remainingPurchaseInvoices < 0
                  ? 'Objectif dépassé'
                  : 'Objectif atteint'}
            </span>
          </div>
          <p
            className={`text-2xl sm:text-3xl font-bold tabular-nums ${getAmountColorClass(
              recap.remainingPurchaseInvoices,
              { onDark: true }
            )}`}
          >
            {formatMoney(recap.remainingPurchaseInvoices, recapCurrency, {
              hidden: hideBalances,
              showSign: true,
            })}
          </p>
          <p className="text-xs text-brand-200/80 tabular-nums">
            Montant total des achats :{' '}
            <span
              className={`font-semibold ${getAmountColorClass(recap.totalPurchasesTarget, {
                onDark: true,
              })}`}
            >
              {formatMoney(recap.totalPurchasesTarget, recapCurrency, {
                hidden: hideBalances,
              })}
            </span>{' '}
            · Dépenses (HT) :{' '}
            <span
              className={`font-semibold ${getAmountColorClass(-recap.totalExpenseHt, {
                onDark: true,
              })}`}
            >
              {recap.totalExpenseHt > 0
                ? formatMoney(-recap.totalExpenseHt, recapCurrency, {
                    hidden: hideBalances,
                  })
                : formatMoney(0, recapCurrency, { hidden: hideBalances })}
            </span>
          </p>
        </div>

        {/* 4. Calcul de l'IBS (23% du bénéfice comptable) */}
        <div className="rounded-2xl bg-brand-900/75 dark:bg-brand-950/70 border border-white/10 p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-brand-100/85">Calcul de l’IBS</p>
            <span className="px-2 py-0.5 rounded-lg bg-gold-500/20 border border-gold-400/40 text-[11px] font-bold text-gold-300 tabular-nums shrink-0">
              23 %
            </span>
          </div>
          <p
            className={`text-2xl sm:text-3xl font-bold tabular-nums ${getAmountColorClass(
              -recap.globalIbs,
              { onDark: true }
            )}`}
          >
            {recap.globalIbs > 0
              ? formatMoney(-recap.globalIbs, recapCurrency, {
                  hidden: hideBalances,
                })
              : formatMoney(0, recapCurrency, { hidden: hideBalances })}
          </p>
          <p className="text-xs text-brand-200/80 tabular-nums">
            {recap.totalProfit > 0
              ? 'Bénéfice comptable × 23 %'
              : 'Bénéfice comptable nul ou négatif — IBS 0'}
          </p>
        </div>

        {/* 5. TVA (Différence TVA Revenus − Dépenses) */}
        <div className="rounded-2xl bg-brand-900/75 dark:bg-brand-950/70 border border-white/10 p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-brand-100/85">TVA</p>
            <span className="text-[11px] font-semibold text-gold-300 shrink-0">
              {recap.vatDiff > 0
                ? 'TVA à reverser'
                : recap.vatDiff < 0
                  ? 'Crédit TVA (non déduit)'
                  : 'Solde TVA nul'}
            </span>
          </div>
          <p
            className={`text-2xl sm:text-3xl font-bold tabular-nums ${getAmountColorClass(
              recap.vatDiff,
              { onDark: true }
            )}`}
          >
            {formatMoney(recap.vatDiff, recapCurrency, {
              hidden: hideBalances,
              showSign: true,
            })}
          </p>
          <p className="text-xs text-brand-200/80 tabular-nums">
            Différence TVA (Revenus − Dépenses) · Collectée :{' '}
            <span
              className={`font-semibold ${getAmountColorClass(recap.incomeVat, {
                onDark: true,
              })}`}
            >
              {formatMoney(recap.incomeVat, recapCurrency, { hidden: hideBalances })}
            </span>{' '}
            · Déductible :{' '}
            <span
              className={`font-semibold ${getAmountColorClass(-recap.expenseVat, {
                onDark: true,
              })}`}
            >
              {recap.expenseVat > 0
                ? formatMoney(-recap.expenseVat, recapCurrency, { hidden: hideBalances })
                : formatMoney(0, recapCurrency, { hidden: hideBalances })}
            </span>
          </p>
        </div>

        {/* 6. Bénéfice net (Bénéfice comptable − IBS − TVA si TVA > 0) */}
        <div className="rounded-2xl bg-brand-900/90 dark:bg-brand-950/90 border border-gold-400/35 p-4 sm:p-5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-gold-300">Bénéfice net</p>
            <span className="text-[11px] font-medium text-brand-200/85">
              {recap.vatDiff > 0
                ? 'Bénéfice comptable − IBS − TVA'
                : 'Bénéfice comptable − IBS'}
            </span>
          </div>
          <p
            className={`text-2xl sm:text-3xl font-bold tabular-nums ${getAmountColorClass(
              recap.netProfit,
              { onDark: true }
            )}`}
          >
            {formatMoney(recap.netProfit, recapCurrency, {
              hidden: hideBalances,
              showSign: true,
            })}
          </p>
          {recap.vatDiff <= 0 && (
            <p className="text-xs text-brand-200/80">
              TVA négative ou nulle : considérée comme nulle dans le calcul du bénéfice net
            </p>
          )}
        </div>
      </div>
    </section>
  );

  // STEP 1: Global Recap + Wallet Selection List inside Comptabilité tab
  if (!activeWallet) {
    return (
      <div className="space-y-5">
        {/* Global Accounting Recap across all wallets */}
        {wallets.length > 0 &&
          renderRecapCard(
            'Récapitulatif global · Tous les portefeuilles',
            `Synthèse comptable HT, achats, IBS, TVA et bénéfice net sur vos ${wallets.length} portefeuille${
              wallets.length > 1 ? 's' : ''
            }`,
            globalRecap,
            globalCurrency,
            'global-target-profit-rate'
          )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Choisissez un portefeuille
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Ouvrez un portefeuille pour consulter son récapitulatif TTC, HT, achats, IBS, TVA et
              bénéfice net.
            </p>
          </div>
        </div>

        {wallets.length === 0 ? (
          <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-900/50 text-brand-600 dark:text-gold-400 flex items-center justify-center mx-auto">
              <WalletIcon size={24} />
            </div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Aucun portefeuille existant.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Créez d’abord un portefeuille pour accéder à sa comptabilité.
            </p>
            <button
              type="button"
              onClick={() => openWalletModal(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus size={16} />
              Créer un portefeuille
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {walletSummaries.map(
              ({
                wallet,
                accountedIncome,
                accountedExpense,
                profit,
                ibs,
                vatDiff,
                accountedCount,
                pendingCount,
              }) => (
                <button
                  key={wallet.id}
                  type="button"
                  onClick={() => setActiveWalletId(wallet.id)}
                  className="text-left bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:border-brand-400 dark:hover:border-gold-500/60 rounded-3xl p-5 space-y-4 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <IconBadge icon={wallet.icon} color={wallet.color} size="md" />
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-brand-700 dark:group-hover:text-gold-300 transition-colors">
                          {wallet.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {accountedCount} comptabilisée{accountedCount > 1 ? 's' : ''} ·{' '}
                          {pendingCount} à pointer
                          {wallet.accessRole === 'viewer'
                            ? ' · Observateur'
                            : wallet.accessRole === 'editor'
                              ? ' · Partagé'
                              : ''}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      size={18}
                      className="text-slate-400 group-hover:text-brand-600 dark:group-hover:text-gold-400 shrink-0 transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400">Revenus HT</span>
                      <span
                        className={`font-semibold tabular-nums mt-0.5 block truncate ${getAmountColorClass(
                          accountedIncome
                        )}`}
                      >
                        {formatMoney(accountedIncome, wallet.currency, { hidden: hideBalances })}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-500 dark:text-slate-400">Dépenses HT</span>
                      <span
                        className={`font-semibold tabular-nums mt-0.5 block truncate ${getAmountColorClass(
                          -accountedExpense
                        )}`}
                      >
                        {accountedExpense > 0
                          ? formatMoney(-accountedExpense, wallet.currency, { hidden: hideBalances })
                          : formatMoney(0, wallet.currency, { hidden: hideBalances })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-slate-500 dark:text-slate-400">Diff. TVA</span>
                      <span
                        className={`font-semibold tabular-nums mt-0.5 block truncate ${getAmountColorClass(
                          vatDiff
                        )}`}
                      >
                        {formatMoney(vatDiff, wallet.currency, {
                          hidden: hideBalances,
                          showSign: true,
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      Bénéfice HT · IBS{' '}
                      <strong
                        className={`font-semibold tabular-nums ${getAmountColorClass(-ibs)}`}
                      >
                        {ibs > 0
                          ? formatMoney(-ibs, wallet.currency, { hidden: hideBalances })
                          : formatMoney(0, wallet.currency, { hidden: hideBalances })}
                      </strong>
                    </span>
                    <span className={`font-bold tabular-nums ${getAmountColorClass(profit)}`}>
                      {formatMoney(profit, wallet.currency, {
                        hidden: hideBalances,
                        showSign: true,
                      })}
                    </span>
                  </div>
                </button>
              )
            )}
          </div>
        )}
      </div>
    );
  }

  // STEP 2: Selected Wallet Accounting View (TTC Card + HT Card + Wallet Recap Card)
  const wCurrency = activeWallet.currency ?? currency;
  const walletEditable = canEditWallet(activeWallet.id);

  return (
    <div className="space-y-5">
      {/* Back Header + Wallet Identity + PDF Export / Role */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setActiveWalletId(null)}
            aria-label="Retour à la liste des portefeuilles"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <IconBadge icon={activeWallet.icon} color={activeWallet.color} size="md" />
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              {activeWallet.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Comptabilité du portefeuille · {periodLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleExportPdf}
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileText size={15} />
            Fiche PDF
          </button>
          {!walletEditable && (
            <span className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5">
              <Eye size={14} />
              Observateur · lecture seule
            </span>
          )}
        </div>
      </div>

      {/* Flexible Date Period Picker */}
      <DateRangeFilterBar value={dateFilter} onChange={setDateFilter} />

      {/* Cadre 1: Revenus comptabilisés (TTC) − Dépenses comptabilisées (TTC) */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-gold-400">
          Montants comptabilisés en TTC
        </p>

        <div className="space-y-2 text-sm tabular-nums">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Revenus comptabilisés (TTC)
            </span>
            <span className={`font-semibold ${getAmountColorClass(walletCalc.incomeTtc)}`}>
              {formatMoney(walletCalc.incomeTtc, wCurrency, {
                hidden: hideBalances,
                showSign: true,
              })}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              − Dépenses comptabilisées (TTC)
            </span>
            <span className={`font-semibold ${getAmountColorClass(-walletCalc.expenseTtc)}`}>
              {walletCalc.expenseTtc > 0
                ? formatMoney(-walletCalc.expenseTtc, wCurrency, { hidden: hideBalances })
                : formatMoney(0, wCurrency, { hidden: hideBalances })}
            </span>
          </div>

          <div className="pt-2.5 mt-1 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
              = Solde comptabilisé (TTC)
            </span>
            <div className="flex flex-wrap items-baseline justify-end gap-1.5">
              <span
                className={`text-xl sm:text-2xl font-bold tabular-nums ${getAmountColorClass(
                  walletCalc.profitTtc
                )}`}
              >
                {formatMoney(walletCalc.profitTtc, wCurrency, {
                  hidden: hideBalances,
                  showSign: true,
                })}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                (
                {hideBalances
                  ? '••%'
                  : `${walletCalc.profitMarginTtcPct.toFixed(1).replace('.', ',')} %`}
                )
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Cadre 2: Revenus comptabilisés (HT) − Dépenses comptabilisées (HT) */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-gold-400">
          Montants comptabilisés en HT
        </p>

        <div className="space-y-2 text-sm tabular-nums">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Revenus comptabilisés (HT)
            </span>
            <span className={`font-semibold ${getAmountColorClass(walletCalc.incomeHt)}`}>
              {formatMoney(walletCalc.incomeHt, wCurrency, {
                hidden: hideBalances,
                showSign: true,
              })}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              − Dépenses comptabilisées (HT)
            </span>
            <span className={`font-semibold ${getAmountColorClass(-walletCalc.expenseHt)}`}>
              {walletCalc.expenseHt > 0
                ? formatMoney(-walletCalc.expenseHt, wCurrency, { hidden: hideBalances })
                : formatMoney(0, wCurrency, { hidden: hideBalances })}
            </span>
          </div>

          <div className="pt-2.5 mt-1 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
              = Bénéfice comptable (HT)
            </span>
            <div className="flex flex-wrap items-baseline justify-end gap-1.5">
              <span
                className={`text-xl sm:text-2xl font-bold tabular-nums ${getAmountColorClass(
                  walletCalc.profitHt
                )}`}
              >
                {formatMoney(walletCalc.profitHt, wCurrency, {
                  hidden: hideBalances,
                  showSign: true,
                })}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                (
                {hideBalances
                  ? '••%'
                  : `${walletCalc.profitMarginHtPct.toFixed(1).replace('.', ',')} %`}
                )
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Cadre 3: Même récapitulatif que Récapitulatif global mais pour le portefeuille sélectionné */}
      {renderRecapCard(
        `Récapitulatif comptable · ${activeWallet.name}`,
        `Synthèse comptable HT, achats, IBS, TVA et bénéfice net · ${periodLabel}`,
        walletCalc.recap,
        wCurrency,
        'wallet-target-profit-rate'
      )}
    </div>
  );
}
