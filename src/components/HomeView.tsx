import { useMemo, useState } from 'react';
import { ChevronRight, Eye, EyeOff, Plus, Sparkles, Wallet as WalletIcon } from 'lucide-react';
import { formatMoney, getAmountColorClass, getMonthLabel } from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import { seedDemoData } from '../services/financeService';
import { ActivityReportView } from './ActivityReportView';
import { IconBadge } from './IconBadge';
import { PendingInvitationsCard } from './PendingInvitationsCard';

export function HomeView() {
  const {
    user,
    profile,
    wallets,
    transactions,
    currency,
    hideBalances,
    toggleHideBalances,
    selectedMonth,
    setSelectedWalletId,
    setActiveTab,
    openWalletModal,
    showToast,
  } = useFinance();

  const [seeding, setSeeding] = useState(false);
  const [showActivityReport, setShowActivityReport] = useState(false);

  const totalBalance = useMemo(
    () => wallets.filter((w) => w.includeInTotal).reduce((sum, w) => sum + w.balance, 0),
    [wallets]
  );

  const monthStats = useMemo(() => {
    let income = 0;
    let expense = 0;

    for (const tx of transactions) {
      if (!tx.date.startsWith(selectedMonth) || tx.excludeFromReport) continue;
      if (tx.type === 'income') {
        income += tx.amount;
      } else if (tx.type === 'expense') {
        expense += tx.amount;
      }
    }

    return { income, expense, net: income - expense };
  }, [transactions, selectedMonth]);

  // Rank wallets by usage count (number of transactions), breaking ties by most recent date
  const { topWallets, otherWallets } = useMemo(() => {
    const usageCount = new Map<string, number>();
    const lastUsedDate = new Map<string, string>();

    for (const tx of transactions) {
      const ids = tx.toWalletId && tx.toWalletId !== tx.walletId
        ? [tx.walletId, tx.toWalletId]
        : [tx.walletId];
      for (const id of ids) {
        usageCount.set(id, (usageCount.get(id) ?? 0) + 1);
        const prevDate = lastUsedDate.get(id) ?? '';
        if (tx.date > prevDate) {
          lastUsedDate.set(id, tx.date);
        }
      }
    }

    const sorted = [...wallets].sort((a, b) => {
      const countDiff = (usageCount.get(b.id) ?? 0) - (usageCount.get(a.id) ?? 0);
      if (countDiff !== 0) return countDiff;
      const dateA = lastUsedDate.get(a.id) ?? '';
      const dateB = lastUsedDate.get(b.id) ?? '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return 0;
    });

    return {
      topWallets: sorted.slice(0, 3),
      otherWallets: sorted.slice(3),
    };
  }, [wallets, transactions]);

  const defaultAuthor = profile?.displayName || user?.displayName || user?.email || 'Utilisateur';

  const handleSeedDemo = async () => {
    if (!user || seeding) return;
    setSeeding(true);
    try {
      await seedDemoData(user.uid, currency, defaultAuthor);
      showToast('Données d’exemple chargées avec succès');
    } catch {
      showToast('Impossible de charger les données d’exemple', 'error');
    } finally {
      setSeeding(false);
    }
  };

  // First-time onboarding when user has no wallets yet
  if (wallets.length === 0) {
    return (
      <div className="max-w-2xl mx-auto py-6 sm:py-12 space-y-5">
        <PendingInvitationsCard />
        <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-brand-50 dark:bg-brand-900/50 text-brand-600 dark:text-gold-400 flex items-center justify-center mx-auto">
            <WalletIcon size={28} />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-brand-800 dark:text-white [text-wrap:balance]">
              Bienvenue sur Gestion_RB
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Créez votre premier portefeuille (Espèces, Compte bancaire ou Épargne) ou chargez un
              jeu d’exemple pour explorer toutes les fonctionnalités immédiatement.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => openWalletModal(null)}
              className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus size={18} />
              Créer un portefeuille
            </button>
            {!profile?.hasSeededDemo && (
              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={seeding}
                className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Sparkles size={16} className="text-gold-500 dark:text-gold-400" />
                {seeding ? 'Chargement...' : 'Charger des données d’exemple'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (showActivityReport) {
    return <ActivityReportView onBack={() => setShowActivityReport(false)} />;
  }

  const maxFlow = Math.max(monthStats.income, monthStats.expense, 1);

  return (
    <div className="space-y-6">
      <PendingInvitationsCard />

      {/* 1. Solde total — Clean without Dépense / Revenu / Transfert action buttons */}
      <section className="bg-brand-800 dark:bg-brand-900 text-white rounded-3xl p-6 border border-brand-700/80 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-gold-600 via-gold-400 to-gold-600" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-gold-300">Solde total</p>
            <p
              className={`text-3xl sm:text-4xl font-bold tracking-tight tabular-nums mt-1.5 ${getAmountColorClass(
                totalBalance,
                { onDark: true }
              )}`}
            >
              {formatMoney(totalBalance, currency, { hidden: hideBalances })}
            </p>
            <p className="text-xs text-brand-200/85 mt-2">
              {wallets.filter((w) => w.includeInTotal).length} portefeuille
              {wallets.filter((w) => w.includeInTotal).length > 1 ? 's' : ''} inclus ·{' '}
              {getMonthLabel(selectedMonth)}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleHideBalances}
            aria-label={hideBalances ? 'Afficher les montants' : 'Masquer les montants'}
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/12 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            {hideBalances ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>
      </section>

      {/* 2. Portefeuilles existants + Bouton Créer un portefeuille */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Mes portefeuilles
          </h2>
          <button
            type="button"
            onClick={() => openWalletModal(null)}
            className="min-h-[42px] px-4 py-2 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Plus size={16} />
            Créer un portefeuille
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {topWallets.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                setSelectedWalletId(w.id);
                setActiveTab('transactions');
              }}
              className="text-left bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-gold-500/60 rounded-2xl p-4 flex items-center gap-3.5 transition-colors cursor-pointer"
            >
              <IconBadge icon={w.icon} color={w.color} size="md" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {w.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {w.accessRole === 'viewer'
                    ? `${w.currency} · Observateur`
                    : w.accessRole === 'editor'
                      ? `${w.currency} · Partagé · Éditeur`
                      : w.includeInTotal
                        ? w.currency
                        : `${w.currency} · Hors total`}
                </p>
              </div>
              <p
                className={`text-sm font-bold tabular-nums shrink-0 ${getAmountColorClass(
                  w.balance
                )}`}
              >
                {formatMoney(w.balance, w.currency, { hidden: hideBalances })}
              </p>
            </button>
          ))}
        </div>

        {otherWallets.length > 0 && (
          <div className="pt-1">
            <label htmlFor="home-other-wallets" className="sr-only">
              Autres portefeuilles
            </label>
            <select
              id="home-other-wallets"
              value=""
              onChange={(e) => {
                const walletId = e.target.value;
                if (!walletId) return;
                setSelectedWalletId(walletId);
                setActiveTab('transactions');
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-gold-500/60 text-sm font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
            >
              <option value="">
                Autres portefeuilles ({otherWallets.length}) — Sélectionner pour consulter
              </option>
              {otherWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} — {formatMoney(w.balance, w.currency, { hidden: hideBalances })}
                  {w.accessRole === 'viewer'
                    ? ' (Observateur)'
                    : w.accessRole === 'editor'
                      ? ' (Partagé)'
                      : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {/* 3. Rapport d'activité */}
      <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Rapport d’activité
          </h2>
          <button
            type="button"
            onClick={() => setShowActivityReport(true)}
            className="text-xs font-medium text-brand-700 dark:text-gold-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
          >
            Voir rapport
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="space-y-4 my-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600 dark:text-slate-400">Revenus</span>
              <span
                className={`font-semibold tabular-nums ${getAmountColorClass(monthStats.income)}`}
              >
                {formatMoney(monthStats.income, currency, { hidden: hideBalances, showSign: true })}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.min(100, (monthStats.income / maxFlow) * 100)}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600 dark:text-slate-400">Dépenses</span>
              <span
                className={`font-semibold tabular-nums ${getAmountColorClass(-monthStats.expense)}`}
              >
                {monthStats.expense > 0
                  ? formatMoney(-monthStats.expense, currency, { hidden: hideBalances })
                  : formatMoney(0, currency, { hidden: hideBalances })}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-rose-500 transition-all duration-300"
                style={{ width: `${Math.min(100, (monthStats.expense / maxFlow) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400">Bilan net</span>
          <span
            className={`text-base font-bold tabular-nums ${getAmountColorClass(monthStats.net)}`}
          >
            {formatMoney(monthStats.net, currency, { hidden: hideBalances, showSign: true })}
          </span>
        </div>
      </section>
    </div>
  );
}
