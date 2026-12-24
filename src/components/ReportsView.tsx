import { useMemo } from 'react';
import { Percent } from 'lucide-react';
import { formatMoney, getAmountColorClass } from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import { computeHtAmount, computeVatAmount } from '../services/financeService';
import {
  DateRangeFilterBar,
  getDatePeriodLabel,
  matchesDatePeriod,
} from './DateRangeFilterBar';

interface VatRateRow {
  rate: number;
  incomeHt: number;
  expenseHt: number;
  incomeVat: number;
  expenseVat: number;
  vatDiff: number;
  count: number;
}

export function ReportsView() {
  const {
    wallets,
    transactions,
    selectedWalletId,
    setSelectedWalletId,
    dateFilter,
    setDateFilter,
    currency,
    hideBalances,
    getWalletById,
  } = useFinance();

  const activeWallet = selectedWalletId !== 'all' ? getWalletById(selectedWalletId) : undefined;
  const displayCurrency =
    activeWallet?.currency ??
    (wallets.length > 0 && wallets.every((w) => w.currency === wallets[0].currency)
      ? wallets[0].currency
      : currency);
  const periodLabel = getDatePeriodLabel(dateFilter);

  // Exact same TVA calculation as AccountingView: accounted non-transfer transactions in scope & period
  const vatCalc = useMemo(() => {
    let incomeVat = 0;
    let expenseVat = 0;
    const byRateMap = new Map<number, VatRateRow>();

    for (const tx of transactions) {
      if (tx.type === 'transfer') continue;
      if (selectedWalletId !== 'all' && tx.walletId !== selectedWalletId) continue;
      if (!matchesDatePeriod(tx.date, dateFilter)) continue;
      if (!tx.isAccounted) continue;

      const vat = computeVatAmount(tx.amount, tx.vatRate, 'ttc');
      const ht = computeHtAmount(tx.amount, tx.vatRate, 'ttc');

      if (tx.type === 'income') {
        incomeVat += vat;
      } else if (tx.type === 'expense') {
        expenseVat += vat;
      }

      const rate = typeof tx.vatRate === 'number' && tx.vatRate > 0 ? tx.vatRate : 0;
      if (rate > 0) {
        const rateRow = byRateMap.get(rate) ?? {
          rate,
          incomeHt: 0,
          expenseHt: 0,
          incomeVat: 0,
          expenseVat: 0,
          vatDiff: 0,
          count: 0,
        };
        rateRow.count += 1;
        if (tx.type === 'income') {
          rateRow.incomeHt += ht;
          rateRow.incomeVat += vat;
        } else if (tx.type === 'expense') {
          rateRow.expenseHt += ht;
          rateRow.expenseVat += vat;
        }
        byRateMap.set(rate, rateRow);
      }
    }

    incomeVat = Math.round(incomeVat * 100) / 100;
    expenseVat = Math.round(expenseVat * 100) / 100;
    const vatDifference = Math.round((incomeVat - expenseVat) * 100) / 100;

    const rateRows = Array.from(byRateMap.values())
      .map((row) => ({
        ...row,
        incomeHt: Math.round(row.incomeHt * 100) / 100,
        expenseHt: Math.round(row.expenseHt * 100) / 100,
        incomeVat: Math.round(row.incomeVat * 100) / 100,
        expenseVat: Math.round(row.expenseVat * 100) / 100,
        vatDiff: Math.round((row.incomeVat - row.expenseVat) * 100) / 100,
      }))
      .sort((a, b) => b.rate - a.rate);

    return {
      incomeVat,
      expenseVat,
      vatDifference,
      rateRows,
    };
  }, [transactions, selectedWalletId, dateFilter]);

  const formatRate = (rate: number) =>
    Number.isInteger(rate) ? `${rate} %` : `${rate.toFixed(1).replace('.', ',')} %`;

  return (
    <div className="space-y-5">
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

      {/* TVA Difference Section (copied from AccountingView) */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-600 dark:text-gold-400 flex items-center justify-center shrink-0">
            <Percent size={17} />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Calcul de la différence de TVA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Différence entre la TVA collectée et la TVA déductible{' '}
              {activeWallet ? `(${activeWallet.name})` : '(tous les portefeuilles)'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322]">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              TVA sur revenus (collectée)
            </p>
            <p
              className={`text-xl font-bold tabular-nums mt-1 ${getAmountColorClass(
                vatCalc.incomeVat
              )}`}
            >
              {formatMoney(vatCalc.incomeVat, displayCurrency, { hidden: hideBalances })}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322]">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              TVA sur dépenses (déductible)
            </p>
            <p
              className={`text-xl font-bold tabular-nums mt-1 ${getAmountColorClass(
                -vatCalc.expenseVat
              )}`}
            >
              {vatCalc.expenseVat > 0
                ? formatMoney(-vatCalc.expenseVat, displayCurrency, { hidden: hideBalances })
                : formatMoney(0, displayCurrency, { hidden: hideBalances })}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-brand-50/75 dark:bg-brand-950/50 border border-brand-200/80 dark:border-brand-800/70">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Différence TVA (Revenus − Dépenses)
            </p>
            <p
              className={`text-xl font-bold tabular-nums mt-1 ${getAmountColorClass(
                vatCalc.vatDifference
              )}`}
            >
              {formatMoney(vatCalc.vatDifference, displayCurrency, {
                hidden: hideBalances,
                showSign: true,
              })}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {vatCalc.vatDifference > 0
                ? 'TVA nette à reverser'
                : vatCalc.vatDifference < 0
                  ? 'Crédit de TVA récupérable'
                  : 'Solde TVA nul'}
            </p>
          </div>
        </div>
      </section>

      {/* Breakdown by VAT Rate */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Percent size={17} className="text-brand-600 dark:text-gold-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ventilation par taux de TVA
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {vatCalc.rateRows.length} taux
          </span>
        </div>

        {vatCalc.rateRows.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aucune opération comptabilisée avec TVA sur cette période.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {vatCalc.rateRows.map((row) => (
              <div key={row.rate} className="px-5 py-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-gold-300 text-xs font-bold tabular-nums">
                      TVA {formatRate(row.rate)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {row.count} opération{row.count > 1 ? 's' : ''}
                    </span>
                  </div>
                  <span
                    className={`text-sm font-bold tabular-nums ${getAmountColorClass(row.vatDiff)}`}
                  >
                    {formatMoney(row.vatDiff, displayCurrency, {
                      hidden: hideBalances,
                      showSign: true,
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[#F4F6FA] dark:bg-[#091322] px-3 py-2">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Collectée (HT {formatMoney(row.incomeHt, displayCurrency, { hidden: hideBalances })})
                    </span>
                    <span
                      className={`font-semibold tabular-nums mt-0.5 block ${getAmountColorClass(
                        row.incomeVat
                      )}`}
                    >
                      {formatMoney(row.incomeVat, displayCurrency, {
                        hidden: hideBalances,
                        showSign: true,
                      })}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#F4F6FA] dark:bg-[#091322] px-3 py-2">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Déductible (HT {formatMoney(row.expenseHt, displayCurrency, { hidden: hideBalances })})
                    </span>
                    <span
                      className={`font-semibold tabular-nums mt-0.5 block ${getAmountColorClass(
                        -row.expenseVat
                      )}`}
                    >
                      {row.expenseVat > 0
                        ? formatMoney(-row.expenseVat, displayCurrency, { hidden: hideBalances })
                        : formatMoney(0, displayCurrency, { hidden: hideBalances })}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
