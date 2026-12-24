import { useMemo, useState } from 'react';
import { format, isToday, isYesterday, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  BarChart3,
  Camera,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Layers,
  ListOrdered,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import {
  formatMoney,
  formatSubCategoryLabel,
  getAmountColorClass,
} from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import {
  getTransactionPhotoIds,
  type Category,
  type CurrencyCode,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import {
  DateRangeFilterBar,
  getDatePeriodLabel,
  matchesDatePeriod,
} from './DateRangeFilterBar';
import { IconBadge } from './IconBadge';
import { WalletActivityReport } from './WalletActivityReport';

type AccountingFilter = 'all' | 'accounted' | 'unaccounted';
type WalletSubTab = 'journal' | 'activity';
type JournalDisplayMode = 'recent' | 'category';

interface SubCategoryGroup {
  key: string;
  name: string;
  category: Category;
  totalAmount: number;
  items: Transaction[];
  rowCurrency: CurrencyCode;
  hasPhoto: boolean;
}

interface ParentCategoryGroup {
  key: string;
  type: TransactionType;
  parentName: string;
  icon: string;
  color: string;
  totalAmount: number;
  txCount: number;
  subCategories: SubCategoryGroup[];
  rowCurrency: CurrencyCode;
  hasPhoto: boolean;
}

function formatTxLineDate(isoDate: string): string {
  const date = parseISO(isoDate);
  const datePart = format(date, 'd MMMM yyyy', { locale: fr });
  if (isToday(date)) return `${datePart}, Aujourd’hui`;
  if (isYesterday(date)) return `${datePart}, Hier`;
  const weekday = format(date, 'EEEE', { locale: fr });
  return `${datePart}, ${weekday}`;
}

function getTxAddedTimestampMs(tx: Transaction): number {
  const createdMs = tx.createdAt?.toMillis?.();
  if (typeof createdMs === 'number' && createdMs > 0) return createdMs;
  if (tx.id.startsWith('tx_')) {
    const parts = tx.id.split('_');
    if (parts.length >= 2) {
      const parsedMs = parseInt(parts[1], 36);
      if (Number.isFinite(parsedMs) && parsedMs > 1_500_000_000_000) {
        return parsedMs;
      }
    }
  }
  const updatedMs = tx.updatedAt?.toMillis?.();
  if (typeof updatedMs === 'number' && updatedMs > 0) return updatedMs;
  const dateMs = Date.parse(`${tx.date}T00:00:00`);
  return Number.isFinite(dateMs) ? dateMs : 0;
}

function formatTxAddedLabel(tx: Transaction): string | null {
  const createdMs = tx.createdAt?.toMillis?.();
  let ms = typeof createdMs === 'number' && createdMs > 0 ? createdMs : 0;
  if (!ms && tx.id.startsWith('tx_')) {
    const parts = tx.id.split('_');
    if (parts.length >= 2) {
      const parsedMs = parseInt(parts[1], 36);
      if (Number.isFinite(parsedMs) && parsedMs > 1_500_000_000_000) {
        ms = parsedMs;
      }
    }
  }
  if (!ms) return null;
  const addedDate = new Date(ms);
  if (Number.isNaN(addedDate.getTime())) return null;
  const timePart = format(addedDate, 'HH:mm', { locale: fr });
  if (isToday(addedDate)) return `Ajouté aujourd’hui à ${timePart}`;
  if (isYesterday(addedDate)) return `Ajouté hier à ${timePart}`;
  return `Ajouté le ${format(addedDate, 'dd/MM/yyyy', { locale: fr })} à ${timePart}`;
}

function compareTransactionsByAddedDesc(a: Transaction, b: Transaction): number {
  const addedDiff = getTxAddedTimestampMs(b) - getTxAddedTimestampMs(a);
  if (addedDiff !== 0) return addedDiff;
  if (a.date !== b.date) return b.date.localeCompare(a.date);
  return b.id.localeCompare(a.id);
}

function getMainCategoryName(cat: Category): string {
  return (cat.parentCategory && cat.parentCategory.trim()) || cat.name.trim() || 'Autre';
}

export function TransactionsView() {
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
    getWalletRole,
    canEditWallet,
    isWalletOwner,
    openAddTransaction,
    openEditTransaction,
    openShareWalletModal,
  } = useFinance();

  const [subTab, setSubTab] = useState<WalletSubTab>('journal');
  const [journalDisplayMode, setJournalDisplayMode] = useState<JournalDisplayMode>('recent');
  // In Journal (category mode): track collapsed parent categories (expanded by default) and expanded sub-categories
  const [collapsedParents, setCollapsedParents] = useState<Record<string, boolean>>({});
  const [expandedSubCategories, setExpandedSubCategories] = useState<Record<string, boolean>>({});

  // Filters used exclusively inside Rapport d'activité
  const [accountingFilter, setAccountingFilter] = useState<AccountingFilter>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const activeWallet = selectedWalletId !== 'all' ? getWalletById(selectedWalletId) : undefined;
  const activeRole = activeWallet ? getWalletRole(activeWallet.id) : null;
  const activeCanEdit = activeWallet
    ? canEditWallet(activeWallet.id)
    : wallets.some((w) => canEditWallet(w.id));
  const displayCurrency = activeWallet?.currency ?? currency;
  const defaultAccountName =
    profile?.displayName || user?.displayName || user?.email || 'Utilisateur';
  const periodLabel = getDatePeriodLabel(dateFilter);

  // Period + Wallet scoped transactions (base for Journal and Activity filters)
  const walletPeriodTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (!matchesDatePeriod(tx.date, dateFilter)) return false;
      if (
        selectedWalletId !== 'all' &&
        tx.walletId !== selectedWalletId &&
        tx.toWalletId !== selectedWalletId
      ) {
        return false;
      }
      return true;
    });
  }, [transactions, dateFilter, selectedWalletId]);

  // Filtered transactions for Rapport d'activité
  const filteredActivityTransactions = useMemo(() => {
    const list = walletPeriodTransactions.filter((tx) => {
      if (accountingFilter === 'accounted' && !tx.isAccounted) return false;
      if (accountingFilter === 'unaccounted' && (tx.type === 'transfer' || tx.isAccounted)) {
        return false;
      }
      const txAuthor = (tx.authorName && tx.authorName.trim()) || defaultAccountName;
      if (accountFilter !== 'all' && txAuthor.toLowerCase() !== accountFilter.toLowerCase()) {
        return false;
      }
      if (categoryFilter !== 'all') {
        if (tx.type === 'transfer') return false;
        const mainName = getMainCategoryName(getCategoryById(tx.categoryId));
        if (mainName.toLowerCase() !== categoryFilter.toLowerCase()) {
          return false;
        }
      }
      return true;
    });

    return [...list].sort((a, b) => b.amount - a.amount);
  }, [
    walletPeriodTransactions,
    accountingFilter,
    accountFilter,
    categoryFilter,
    getCategoryById,
    defaultAccountName,
  ]);

  const summary = useMemo(() => {
    const source = subTab === 'activity' ? filteredActivityTransactions : walletPeriodTransactions;
    let inflow = 0;
    let outflow = 0;
    for (const tx of source) {
      if (tx.type === 'income') {
        inflow += tx.amount;
      } else if (tx.type === 'expense') {
        outflow += tx.amount;
      } else if (tx.type === 'transfer' && selectedWalletId !== 'all') {
        if (tx.toWalletId === selectedWalletId) inflow += tx.amount;
        if (tx.walletId === selectedWalletId) outflow += tx.amount;
      }
    }
    return { inflow, outflow, net: inflow - outflow };
  }, [subTab, walletPeriodTransactions, filteredActivityTransactions, selectedWalletId]);

  // Journal Hierarchy: Parent Category (with global total) -> Sub-categories (with sub-totals grouped below) -> Transactions
  const journalCategoryGroups = useMemo<ParentCategoryGroup[]>(() => {
    const parentMap = new Map<
      string,
      {
        key: string;
        type: TransactionType;
        parentName: string;
        icon: string;
        color: string;
        totalAmount: number;
        txCount: number;
        currencies: Set<CurrencyCode>;
        firstCurrency: CurrencyCode;
        hasPhoto: boolean;
        subMap: Map<
          string,
          {
            key: string;
            name: string;
            category: Category;
            totalAmount: number;
            items: Transaction[];
            currencies: Set<CurrencyCode>;
            firstCurrency: CurrencyCode;
            hasPhoto: boolean;
          }
        >;
      }
    >();

    for (const tx of walletPeriodTransactions) {
      const cat = getCategoryById(tx.categoryId);
      const txCurrency = getWalletById(tx.walletId)?.currency ?? displayCurrency;
      const subName = tx.type === 'transfer' ? 'Dettes' : cat.name.trim() || 'Autre';
      const parentName =
        tx.type === 'transfer'
          ? 'Dettes'
          : (cat.parentCategory && cat.parentCategory.trim()) || subName;

      const parentKey =
        tx.type === 'transfer'
          ? 'transfer:__transfer__'
          : `${tx.type}:${parentName.toLowerCase()}`;
      const subKey = `${parentKey}::${subName.toLowerCase()}`;

      let parent = parentMap.get(parentKey);
      if (!parent) {
        parent = {
          key: parentKey,
          type: tx.type,
          parentName,
          icon: cat.icon,
          color: cat.color,
          totalAmount: 0,
          txCount: 0,
          currencies: new Set<CurrencyCode>(),
          firstCurrency: txCurrency,
          hasPhoto: false,
          subMap: new Map(),
        };
        parentMap.set(parentKey, parent);
      }

      const txPhotoCount = getTransactionPhotoIds(tx).length;
      parent.totalAmount = Math.round((parent.totalAmount + tx.amount) * 100) / 100;
      parent.txCount += 1;
      parent.currencies.add(txCurrency);
      if (txPhotoCount > 0) parent.hasPhoto = true;

      let sub = parent.subMap.get(subKey);
      if (!sub) {
        sub = {
          key: subKey,
          name: subName,
          category: cat,
          totalAmount: 0,
          items: [],
          currencies: new Set<CurrencyCode>(),
          firstCurrency: txCurrency,
          hasPhoto: false,
        };
        parent.subMap.set(subKey, sub);
      }

      sub.totalAmount = Math.round((sub.totalAmount + tx.amount) * 100) / 100;
      sub.items.push(tx);
      sub.currencies.add(txCurrency);
      if (txPhotoCount > 0) sub.hasPhoto = true;
    }

    const groups: ParentCategoryGroup[] = Array.from(parentMap.values()).map((parent) => {
      const subCategories: SubCategoryGroup[] = Array.from(parent.subMap.values())
        .map((sub) => {
          const sortedItems = [...sub.items].sort(compareTransactionsByAddedDesc);
          return {
            key: sub.key,
            name: sub.name,
            category: sub.category,
            totalAmount: sub.totalAmount,
            items: sortedItems,
            rowCurrency: sub.currencies.size === 1 ? sub.firstCurrency : displayCurrency,
            hasPhoto: sub.hasPhoto,
          };
        })
        .sort((a, b) => b.totalAmount - a.totalAmount);

      return {
        key: parent.key,
        type: parent.type,
        parentName: parent.parentName,
        icon: parent.icon,
        color: parent.color,
        totalAmount: parent.totalAmount,
        txCount: parent.txCount,
        subCategories,
        rowCurrency: parent.currencies.size === 1 ? parent.firstCurrency : displayCurrency,
        hasPhoto: parent.hasPhoto,
      };
    });

    groups.sort((a, b) => b.totalAmount - a.totalAmount);
    return groups;
  }, [walletPeriodTransactions, getCategoryById, getWalletById, displayCurrency]);

  // Journal Chronological View: strictly sorted by date d'ajout (createdAt) from newest to oldest
  const recentAddedTransactions = useMemo<Transaction[]>(() => {
    return [...walletPeriodTransactions].sort(compareTransactionsByAddedDesc);
  }, [walletPeriodTransactions]);

  const toggleParentGroup = (key: string) => {
    setCollapsedParents((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSubCategory = (key: string) => {
    setExpandedSubCategories((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const hasActiveActivityFilters =
    accountFilter !== 'all' || categoryFilter !== 'all' || accountingFilter !== 'all';

  const getSignedFlowAmount = (tx: Transaction): number => {
    if (tx.type === 'expense') return -tx.amount;
    if (tx.type === 'transfer') {
      if (!tx.toWalletId) return -tx.amount;
      if (selectedWalletId !== 'all' && tx.walletId === selectedWalletId) {
        return -tx.amount;
      }
    }
    return tx.amount;
  };

  const formatSignedFlow = (tx: Transaction, rowCurrency: CurrencyCode): string => {
    if (tx.type === 'income') {
      return formatMoney(tx.amount, rowCurrency, { hidden: hideBalances, showSign: true });
    }
    if (tx.type === 'expense') {
      return formatMoney(-tx.amount, rowCurrency, { hidden: hideBalances });
    }
    if (!tx.toWalletId || (selectedWalletId !== 'all' && tx.walletId === selectedWalletId)) {
      return formatMoney(-tx.amount, rowCurrency, { hidden: hideBalances });
    }
    return formatMoney(tx.amount, rowCurrency, { hidden: hideBalances });
  };

  const renderJournalTransactionItem = (tx: Transaction, nested = false) => {
    const wallet = getWalletById(tx.walletId);
    const toWallet = tx.toWalletId ? getWalletById(tx.toWalletId) : undefined;
    const txCurrency = wallet?.currency ?? currency;
    const author = (tx.authorName && tx.authorName.trim()) || defaultAccountName;
    const signedAmt = getSignedFlowAmount(tx);

    return (
      <button
        key={tx.id}
        type="button"
        onClick={() => openEditTransaction(tx)}
        className={`w-full py-3 ${
          nested ? 'pl-11 sm:pl-14 pr-4 sm:pr-5' : 'px-4 sm:px-5'
        } flex items-start justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {tx.type === 'transfer' && toWallet
                ? `${wallet?.name ?? 'Portefeuille'} → ${toWallet.name}`
                : formatTxLineDate(tx.date)}
            </p>
            {getTransactionPhotoIds(tx).length > 0 && (
              <span
                title={
                  getTransactionPhotoIds(tx).length > 1
                    ? `${getTransactionPhotoIds(tx).length} photos jointes`
                    : 'Photo jointe'
                }
                aria-label="Photos jointes"
                className="inline-flex items-center gap-0.5 text-brand-600 dark:text-gold-400 shrink-0"
              >
                <Camera size={13} />
                {getTransactionPhotoIds(tx).length > 1 && (
                  <span className="text-[10px] font-bold tabular-nums">
                    {getTransactionPhotoIds(tx).length}
                  </span>
                )}
              </span>
            )}
          </div>

          {tx.type === 'transfer' && toWallet && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {formatTxLineDate(tx.date)}
            </p>
          )}

          {tx.note && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{tx.note}</p>
          )}

          <div className="flex items-center gap-1.5 pt-0.5 min-w-0">
            <span className="w-4 h-4 rounded-full bg-gold-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 uppercase">
              {author.charAt(0)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {author}
              {selectedWalletId === 'all' && wallet ? ` · ${wallet.name}` : ''}
            </span>
          </div>
        </div>

        <span
          className={`text-sm font-bold tabular-nums shrink-0 pt-0.5 ${getAmountColorClass(
            signedAmt
          )}`}
        >
          {formatSignedFlow(tx, txCurrency)}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Wallet Selector + Share/Role + Journal/Activity Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Filtrer par portefeuille"
            value={selectedWalletId}
            onChange={(e) => {
              setSelectedWalletId(e.target.value);
              setAccountFilter('all');
              setCategoryFilter('all');
            }}
            className="min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="all">Tous les portefeuilles</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {w.accessRole === 'viewer'
                  ? ' (Observateur)'
                  : w.accessRole === 'editor'
                    ? ' (Partagé · Éditeur)'
                    : ''}
              </option>
            ))}
          </select>

          {activeWallet && isWalletOwner(activeWallet.id) && (
            <button
              type="button"
              onClick={() => openShareWalletModal(activeWallet)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 hover:border-brand-400 text-xs font-semibold text-brand-700 dark:text-gold-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Share2 size={15} />
              Partager
            </button>
          )}

          {activeWallet && activeRole === 'viewer' && (
            <span className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5">
              <Eye size={14} />
              Observateur · lecture seule
            </span>
          )}
        </div>

        {/* Sub-tab switch: Journal vs Rapport d'activité */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl w-full md:w-fit">
          <button
            type="button"
            onClick={() => setSubTab('journal')}
            className={`flex-1 md:flex-none min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'journal'
                ? 'bg-white dark:bg-[#0E1A2D] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <ListOrdered size={14} />
            Journal
          </button>
          <button
            type="button"
            onClick={() => setSubTab('activity')}
            className={`flex-1 md:flex-none min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'activity'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <BarChart3 size={14} />
            Rapport d’activité
          </button>
        </div>
      </div>

      {/* Flexible Date Period Picker */}
      <DateRangeFilterBar value={dateFilter} onChange={setDateFilter} />

      {/* Period Summary Card — Stacked vertically: Entrées, Sorties, divider, Bilan net */}
      <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Entrées</p>
          <p className={`text-base sm:text-lg font-bold tabular-nums ${getAmountColorClass(summary.inflow)}`}>
            {formatMoney(summary.inflow, displayCurrency, { hidden: hideBalances, showSign: true })}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Sorties</p>
          <p className={`text-base sm:text-lg font-bold tabular-nums ${getAmountColorClass(-summary.outflow)}`}>
            {summary.outflow > 0
              ? formatMoney(-summary.outflow, displayCurrency, { hidden: hideBalances })
              : formatMoney(0, displayCurrency, { hidden: hideBalances })}
          </p>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-700/80 pt-2.5 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Bilan net</p>
          <p
            className={`text-base sm:text-xl font-bold tabular-nums ${getAmountColorClass(
              summary.net
            )}`}
          >
            {formatMoney(summary.net, displayCurrency, { hidden: hideBalances, showSign: true })}
          </p>
        </div>

        {subTab === 'journal' && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setSubTab('activity')}
              className="w-full min-h-[40px] rounded-2xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/50 dark:hover:bg-brand-800/60 text-brand-700 dark:text-gold-300 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Afficher le rapport pour cette période
            </button>
          </div>
        )}
      </div>

      {/* Activity Report View (Filters appear here!) */}
      {subTab === 'activity' ? (
        <div className="space-y-5">
          {/* Status filter & transaction count */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'Statut : Toutes' },
                  { id: 'accounted', label: 'Comptabilisées' },
                  { id: 'unaccounted', label: 'Non comptabilisées' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAccountingFilter(f.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    accountingFilter === f.id
                      ? 'bg-white dark:bg-[#0E1A2D] text-brand-700 dark:text-gold-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              {hasActiveActivityFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountingFilter('all');
                    setAccountFilter('all');
                    setCategoryFilter('all');
                  }}
                  className="text-xs font-semibold text-brand-700 dark:text-gold-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={13} />
                  Réinitialiser
                </button>
              )}
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredActivityTransactions.length} transaction
                {filteredActivityTransactions.length > 1 ? 's' : ''}
              </span>
            </div>
          </div>

          <WalletActivityReport
            transactions={filteredActivityTransactions}
            walletLabel={activeWallet ? activeWallet.name : 'Tous les portefeuilles'}
            periodLabel={periodLabel}
            currency={displayCurrency}
            hideBalances={hideBalances}
            defaultAccountName={defaultAccountName}
            getCategoryById={getCategoryById}
            activeCategoryFilter={categoryFilter}
            activeAccountFilter={accountFilter}
            onClearCategoryFilter={() => setCategoryFilter('all')}
            onClearAccountFilter={() => setAccountFilter('all')}
            onSelectDrilldown={(drill) => {
              if (drill.type === 'account') {
                setAccountFilter(drill.value);
                setCategoryFilter('all');
              } else {
                setCategoryFilter(drill.value);
                setAccountFilter('all');
              }
            }}
          />

          {/* Show matching operations directly when filters are active in Rapport d'activité */}
          {hasActiveActivityFilters && filteredActivityTransactions.length > 0 && (
            <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  Opérations filtrées ({filteredActivityTransactions.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setAccountingFilter('all');
                    setAccountFilter('all');
                    setCategoryFilter('all');
                  }}
                  aria-label="Annuler le filtre et revoir toutes les catégories"
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                >
                  <X size={14} />
                  <span>Annuler le filtre</span>
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredActivityTransactions.map((tx) => {
                  const cat = getCategoryById(tx.categoryId);
                  const wallet = getWalletById(tx.walletId);
                  const toWallet = tx.toWalletId ? getWalletById(tx.toWalletId) : undefined;
                  const rowCurrency = wallet?.currency ?? currency;

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => openEditTransaction(tx)}
                      className="w-full min-h-[60px] py-3 px-4 sm:px-5 flex items-center gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <IconBadge icon={cat.icon} color={cat.color} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {tx.type === 'transfer'
                              ? toWallet
                                ? `${wallet?.name ?? 'Portefeuille'} → ${toWallet.name}`
                                : 'Dettes'
                              : formatSubCategoryLabel(cat)}
                          </p>
                          {getTransactionPhotoIds(tx).length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-brand-600 dark:text-gold-400 shrink-0">
                              <Camera size={12} />
                              {getTransactionPhotoIds(tx).length > 1 && (
                                <span className="text-[10px] font-bold tabular-nums">
                                  {getTransactionPhotoIds(tx).length}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: fr })}
                          {tx.note ? ` · ${tx.note}` : ''} · {wallet?.name ?? 'Portefeuille'}
                          {tx.authorName ? ` · ${tx.authorName}` : ''}
                        </p>
                      </div>
                      <span
                        className={`text-sm font-bold tabular-nums shrink-0 ${getAmountColorClass(
                          getSignedFlowAmount(tx)
                        )}`}
                      >
                        {formatSignedFlow(tx, rowCurrency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* Journal View: Most recent transactions by default, with toggle to category hierarchy */
        <>
          {walletPeriodTransactions.length === 0 ? (
            <div className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Aucune transaction sur cette période ({periodLabel}).
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Changez la période ou enregistrez une nouvelle opération.
              </p>
              {activeCanEdit && (
                <button
                  type="button"
                  onClick={() =>
                    openAddTransaction(
                      'expense',
                      activeWallet && canEditWallet(activeWallet.id) ? activeWallet.id : undefined
                    )
                  }
                  disabled={wallets.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={16} />
                  Nouvelle transaction
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Journal Header & Display Mode Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {journalDisplayMode === 'recent'
                      ? 'Transactions par date d’ajout'
                      : 'Transactions par catégorie'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {walletPeriodTransactions.length} transaction
                    {walletPeriodTransactions.length > 1 ? 's' : ''} ·{' '}
                    {journalDisplayMode === 'recent'
                      ? 'Du plus récent au plus ancien'
                      : periodLabel}
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl w-full sm:w-fit">
                  <button
                    type="button"
                    onClick={() => setJournalDisplayMode('recent')}
                    className={`flex-1 sm:flex-none min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      journalDisplayMode === 'recent'
                        ? 'bg-white dark:bg-[#0E1A2D] text-brand-700 dark:text-gold-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Clock size={13} />
                    Plus récentes
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalDisplayMode('category')}
                    className={`flex-1 sm:flex-none min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      journalDisplayMode === 'category'
                        ? 'bg-white dark:bg-[#0E1A2D] text-brand-700 dark:text-gold-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Layers size={13} />
                    Par catégorie
                  </button>
                </div>
              </div>

              {journalDisplayMode === 'recent' ? (
                <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {recentAddedTransactions.map((tx) => {
                      const cat = getCategoryById(tx.categoryId);
                      const wallet = getWalletById(tx.walletId);
                      const toWallet = tx.toWalletId ? getWalletById(tx.toWalletId) : undefined;
                      const txCurrency = wallet?.currency ?? currency;
                      const author =
                        (tx.authorName && tx.authorName.trim()) || defaultAccountName;
                      const signedAmt = getSignedFlowAmount(tx);
                      const photoCount = getTransactionPhotoIds(tx).length;
                      const addedLabel = formatTxAddedLabel(tx);
                      const parentCatName =
                        tx.type === 'expense' &&
                        cat.parentCategory &&
                        cat.parentCategory.trim().toLowerCase() !==
                          cat.name.trim().toLowerCase()
                          ? cat.parentCategory.trim()
                          : null;

                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => openEditTransaction(tx)}
                          className="w-full px-4 sm:px-5 py-3.5 flex items-start gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                        >
                          <IconBadge icon={cat.icon} color={cat.color} size="sm" />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {tx.type === 'transfer'
                                  ? toWallet
                                    ? `${wallet?.name ?? 'Portefeuille'} → ${toWallet.name}`
                                    : 'Dettes'
                                  : formatSubCategoryLabel(cat)}
                              </p>
                              {photoCount > 0 && (
                                <span
                                  title={
                                    photoCount > 1
                                      ? `${photoCount} photos jointes`
                                      : 'Photo jointe'
                                  }
                                  aria-label="Photos jointes"
                                  className="inline-flex items-center gap-0.5 text-brand-600 dark:text-gold-400 shrink-0"
                                >
                                  <Camera size={12} />
                                  {photoCount > 1 && (
                                    <span className="text-[10px] font-bold tabular-nums">
                                      {photoCount}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: fr })}
                              {parentCatName ? ` · ${parentCatName}` : ''}
                              {tx.note ? ` · ${tx.note}` : ''}
                            </p>

                            <div className="flex items-center gap-1.5 pt-0.5 min-w-0">
                              <span className="w-4 h-4 rounded-full bg-gold-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 uppercase">
                                {author.charAt(0)}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {author}
                                {selectedWalletId === 'all' && wallet ? ` · ${wallet.name}` : ''}
                                {addedLabel ? ` · ${addedLabel}` : ''}
                              </span>
                            </div>
                          </div>

                          <span
                            className={`text-sm font-bold tabular-nums shrink-0 pt-0.5 ${getAmountColorClass(
                              signedAmt
                            )}`}
                          >
                            {formatSignedFlow(tx, txCurrency)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <div className="space-y-4">
                  {journalCategoryGroups.map((group) => {
                const isCollapsed = Boolean(collapsedParents[group.key]);
                const isFlatSingleCategory =
                  group.subCategories.length === 1 &&
                  group.subCategories[0].name.toLowerCase() === group.parentName.toLowerCase();
                const signedParentTotal =
                  group.type === 'expense' ? -group.totalAmount : group.totalAmount;

                return (
                  <section
                    key={group.key}
                    className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden"
                  >
                    {/* Category Header with Global Total */}
                    <button
                      type="button"
                      onClick={() => toggleParentGroup(group.key)}
                      aria-expanded={!isCollapsed}
                      className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left bg-[#F4F6FA]/70 dark:bg-[#091322]/75 border-b border-slate-100 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <IconBadge icon={group.icon} color={group.color} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {group.parentName}
                            </p>
                            {group.hasPhoto && (
                              <Camera
                                size={13}
                                className="text-brand-600 dark:text-gold-400 shrink-0"
                                aria-label="Contient des photos"
                              />
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {!isFlatSingleCategory && (
                              <>
                                {group.subCategories.length} sous-catégorie
                                {group.subCategories.length > 1 ? 's' : ''} ·{' '}
                              </>
                            )}
                            {group.txCount} transaction{group.txCount > 1 ? 's' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-sm sm:text-base font-bold tabular-nums ${getAmountColorClass(
                            signedParentTotal
                          )}`}
                        >
                          {group.type === 'income'
                            ? formatMoney(group.totalAmount, group.rowCurrency, {
                                hidden: hideBalances,
                                showSign: true,
                              })
                            : group.type === 'expense'
                              ? formatMoney(-group.totalAmount, group.rowCurrency, {
                                  hidden: hideBalances,
                                })
                              : formatMoney(group.totalAmount, group.rowCurrency, {
                                  hidden: hideBalances,
                                })}
                        </span>
                        <span className="text-slate-400">
                          {isCollapsed ? <ChevronRight size={17} /> : <ChevronDown size={17} />}
                        </span>
                      </div>
                    </button>

                    {/* Grouped Sub-categories & Sub-totals (or direct transactions if flat category) */}
                    {!isCollapsed &&
                      (isFlatSingleCategory ? (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {group.subCategories[0].items.map((tx) =>
                            renderJournalTransactionItem(tx, false)
                          )}
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {group.subCategories.map((sub) => {
                            const isSubExpanded = Boolean(expandedSubCategories[sub.key]);
                            const signedSubTotal =
                              group.type === 'expense' ? -sub.totalAmount : sub.totalAmount;

                            return (
                              <div key={sub.key}>
                                <button
                                  type="button"
                                  onClick={() => toggleSubCategory(sub.key)}
                                  aria-expanded={isSubExpanded}
                                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <IconBadge
                                      icon={sub.category.icon}
                                      color={sub.category.color}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <p className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                                          {formatSubCategoryLabel(sub.category)}
                                        </p>
                                        {sub.hasPhoto && (
                                          <Camera
                                            size={12}
                                            className="text-brand-600 dark:text-gold-400 shrink-0"
                                            aria-label="Photo jointe"
                                          />
                                        )}
                                      </div>
                                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                        {sub.items.length} transaction
                                        {sub.items.length > 1 ? 's' : ''}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`text-sm font-bold tabular-nums ${getAmountColorClass(
                                        signedSubTotal
                                      )}`}
                                    >
                                      {group.type === 'income'
                                        ? formatMoney(sub.totalAmount, sub.rowCurrency, {
                                            hidden: hideBalances,
                                            showSign: true,
                                          })
                                        : group.type === 'expense'
                                          ? formatMoney(-sub.totalAmount, sub.rowCurrency, {
                                              hidden: hideBalances,
                                            })
                                          : formatMoney(sub.totalAmount, sub.rowCurrency, {
                                              hidden: hideBalances,
                                            })}
                                    </span>
                                    <span className="text-slate-400">
                                      {isSubExpanded ? (
                                        <ChevronDown size={16} />
                                      ) : (
                                        <ChevronRight size={16} />
                                      )}
                                    </span>
                                  </div>
                                </button>

                                {isSubExpanded && (
                                  <div className="bg-[#F4F6FA]/60 dark:bg-[#08111F]/70 border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-200/60 dark:divide-slate-800/70">
                                    {sub.items.map((tx) => renderJournalTransactionItem(tx, true))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                  </section>
                );
              })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
