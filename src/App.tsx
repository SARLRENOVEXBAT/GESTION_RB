import { useState } from 'react';
import {
  Bell,
  Building2,
  Calculator,
  Home,
  ListOrdered,
  Percent,
  Plus,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { AccountingView } from './components/AccountingView';
import { BrandLogo } from './components/BrandLogo';
import { BudgetsView } from './components/BudgetsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { LandingPage } from './components/LandingPage';
import { BudgetModal, RecurringModal, WalletModal } from './components/ManagementModals';
import { NotificationsModal } from './components/NotificationsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ShareWalletModal } from './components/ShareWalletModal';
import { SignInScreen } from './components/SignInScreen';
import { TransactionModal } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import type { AppTab } from './types/finance';

const TAB_TITLES: Record<AppTab, string> = {
  home: 'TDB',
  transactions: 'Transactions',
  accounting: 'Comptabilité',
  budgets: 'Budgets & Factures',
  reports: 'TVA',
  account: 'Portefeuilles & Compte',
};

function AppShell() {
  const {
    authReady,
    user,
    profile,
    dataLoading,
    wallets,
    incomingInvitations,
    canEditWallet,
    activeTab,
    setActiveTab,
    selectedWalletId,
    accountingWalletId,
    openAddTransaction,
    openWalletModal,
    showToast,
    toast,
    unreadNotificationCount,
    isSyncing,
    lastSyncedAt,
    syncNow,
  } = useFinance();

  // Show RENOVEX BAT company landing page on arrival; user can switch to Gestion_RB workspace and back anytime
  const [showLanding, setShowLanding] = useState(true);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] dark:bg-[#070E1A]">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo size="md" />
          <p className="text-sm font-medium text-brand-700 dark:text-slate-300">
            Chargement de RENOVEX BAT · Gestion_RB...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  if (showLanding) {
    return (
      <LandingPage
        isAuthenticated
        userName={profile?.displayName || user.displayName || user.email}
        onEnterApp={() => setShowLanding(false)}
      />
    );
  }

  const pendingInviteCount = incomingInvitations.filter((i) => i.status === 'pending').length;
  const syncTitle = lastSyncedAt
    ? `Synchroniser maintenant (auto toutes les 30 s · dernière : ${new Date(
        lastSyncedAt
      ).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })})`
    : 'Synchroniser maintenant (auto toutes les 30 s)';

  const handlePrimaryPlus = () => {
    if (wallets.length === 0) {
      openWalletModal(null);
      return;
    }
    const viewedWalletId =
      activeTab === 'accounting'
        ? accountingWalletId
        : activeTab === 'transactions' || activeTab === 'reports'
          ? selectedWalletId !== 'all'
            ? selectedWalletId
            : null
          : null;
    const targetWallet =
      viewedWalletId && canEditWallet(viewedWalletId)
        ? wallets.find((w) => w.id === viewedWalletId)
        : wallets.find((w) => canEditWallet(w.id));
    if (!targetWallet) {
      showToast('Créez votre portefeuille ou demandez un accès éditeur pour ajouter une opération', 'error');
      return;
    }
    openAddTransaction('expense', targetWallet.id);
  };

  const desktopNavItems: { id: AppTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'TDB', icon: Home },
    { id: 'transactions', label: 'Transactions', icon: ListOrdered },
    { id: 'accounting', label: 'Comptabilité', icon: Calculator },
    { id: 'reports', label: 'TVA', icon: Percent },
    { id: 'account', label: 'Compte', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#070E1A] text-[#0C1A33] dark:text-[#EEF3FA] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-[#0E1A2D] border-r border-slate-200 dark:border-slate-800 px-4 py-6 z-30">
        <button
          type="button"
          onClick={() => setShowLanding(true)}
          title="Retour à la page d’accueil RENOVEX BAT"
          className="flex items-center gap-2.5 px-2 mb-6 text-left rounded-xl py-1 hover:bg-brand-50/70 dark:hover:bg-brand-900/40 transition-colors cursor-pointer"
        >
          <BrandLogo size="sm" />
          <div className="min-w-0">
            <span className="block font-display text-base font-extrabold tracking-tight text-brand-700 dark:text-white whitespace-nowrap leading-tight">
              RENOVEX <span className="text-gold-500">BAT</span>
            </span>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Gestion_RB
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={handlePrimaryPlus}
          className="w-full min-h-[46px] mb-6 px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <Plus size={18} strokeWidth={2.4} />
          <span className="whitespace-nowrap">Nouvelle transaction</span>
        </button>

        <nav className="space-y-1 flex-1" aria-label="Navigation principale">
          <button
            type="button"
            onClick={() => setShowLanding(true)}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-brand-50 dark:hover:bg-brand-900/40 hover:text-brand-700 dark:hover:text-gold-300 transition-colors cursor-pointer"
          >
            <Building2 size={19} strokeWidth={1.9} className="text-gold-500" />
            <span className="whitespace-nowrap flex-1 text-left">Présentation</span>
          </button>

          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-brand-50 dark:bg-brand-900/60 text-brand-700 dark:text-gold-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon size={19} strokeWidth={active ? 2.2 : 1.9} />
                <span className="whitespace-nowrap flex-1 text-left">{item.label}</span>
                {item.id === 'account' && pendingInviteCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-gold-500 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {pendingInviteCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 px-2 space-y-3">
          <PWAInstallButton variant="sidebar" />
          <div>
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user.displayName || 'Mon compte'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {user.email}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Sticky Top Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 dark:bg-[#0E1A2D]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowLanding(true)}
          aria-label="Accueil RENOVEX BAT"
          className="flex items-center gap-2 min-w-0 cursor-pointer"
        >
          <BrandLogo size="xs" />
          <h1 className="font-display text-base font-bold tracking-tight text-brand-800 dark:text-white truncate">
            {activeTab === 'home' ? 'RENOVEX BAT' : TAB_TITLES[activeTab]}
          </h1>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={() => void syncNow(true)}
            disabled={isSyncing}
            aria-label="Synchroniser"
            title={syncTitle}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-75"
          >
            <RefreshCw
              size={19}
              className={isSyncing ? 'animate-spin text-brand-600 dark:text-gold-400' : ''}
            />
          </button>
          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            aria-label="Notifications"
            title="Notifications"
            className="relative min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Bell size={19} />
            {unreadNotificationCount > 0 && (
              <span className="absolute top-1.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-gold-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-[#0E1A2D]">
                {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('account')}
            aria-label="Portefeuilles et compte"
            title="Paramètres et compte"
            className={`relative min-h-[40px] min-w-[40px] -mr-1.5 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'account'
                ? 'text-brand-600 dark:text-gold-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Settings size={19} />
            {pendingInviteCount > 0 && (
              <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-gold-500 ring-2 ring-white dark:ring-[#0E1A2D]" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-8">
          <div className="hidden lg:flex items-center justify-between mb-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-brand-800 dark:text-white">
              {TAB_TITLES[activeTab]}
            </h1>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void syncNow(true)}
                disabled={isSyncing}
                aria-label="Synchroniser"
                title={syncTitle}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-brand-700 dark:hover:text-gold-400 hover:border-brand-300 dark:hover:border-slate-700 transition-colors cursor-pointer disabled:opacity-75"
              >
                <RefreshCw
                  size={18}
                  className={isSyncing ? 'animate-spin text-brand-600 dark:text-gold-400' : ''}
                />
              </button>
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label="Notifications"
                title="Notifications"
                className="relative min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-brand-700 dark:hover:text-gold-400 hover:border-brand-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
              >
                <Bell size={18} />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gold-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums ring-2 ring-[#F4F6FA] dark:ring-[#070E1A]">
                    {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('account')}
                aria-label="Paramètres"
                title="Paramètres et compte"
                className={`relative min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 flex items-center justify-center transition-colors cursor-pointer ${
                  activeTab === 'account'
                    ? 'text-brand-600 dark:text-gold-400 border-brand-300 dark:border-gold-500/50'
                    : 'text-slate-600 dark:text-slate-300 hover:text-brand-700 dark:hover:text-gold-400 hover:border-brand-300 dark:hover:border-slate-700'
                }`}
              >
                <Settings size={18} />
                {pendingInviteCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-gold-500 ring-2 ring-[#F4F6FA] dark:ring-[#070E1A]" />
                )}
              </button>
            </div>
          </div>

          {dataLoading ? (
            <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
              Synchronisation de vos finances...
            </div>
          ) : (
            <>
              {activeTab === 'home' && <HomeView />}
              {activeTab === 'transactions' && <TransactionsView />}
              {activeTab === 'accounting' && <AccountingView />}
              {activeTab === 'budgets' && <BudgetsView />}
              {activeTab === 'reports' && <ReportsView />}
              {activeTab === 'account' && <SettingsView />}
            </>
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (4 Tabs + Center Add) */}
      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0E1A2D]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 max-w-lg mx-auto px-1">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'home'
                ? 'text-brand-600 dark:text-gold-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home size={21} strokeWidth={activeTab === 'home' ? 2.3 : 1.8} />
            <span className="text-[10px] font-medium whitespace-nowrap">TDB</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'transactions'
                ? 'text-brand-600 dark:text-gold-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <ListOrdered size={21} strokeWidth={activeTab === 'transactions' ? 2.3 : 1.8} />
            <span className="text-[10px] font-medium whitespace-nowrap">Transactions</span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={handlePrimaryPlus}
              aria-label="Ajouter une transaction"
              className="w-12 h-12 -mt-4 rounded-2xl bg-brand-600 hover:bg-brand-700 active:scale-95 text-white ring-2 ring-gold-400/70 shadow-lg shadow-brand-700/30 flex items-center justify-center transition-transform cursor-pointer"
            >
              <Plus size={24} strokeWidth={2.5} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('accounting')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'accounting'
                ? 'text-brand-600 dark:text-gold-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Calculator size={21} strokeWidth={activeTab === 'accounting' ? 2.3 : 1.8} />
            <span className="text-[10px] font-medium whitespace-nowrap">Comptabilité</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'reports'
                ? 'text-brand-600 dark:text-gold-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Percent size={21} strokeWidth={activeTab === 'reports' ? 2.3 : 1.8} />
            <span className="text-[10px] font-medium whitespace-nowrap">TVA</span>
          </button>
        </div>
      </nav>

      {/* Modals & Sheets */}
      <TransactionModal />
      <WalletModal />
      <BudgetModal />
      <RecurringModal />
      <ShareWalletModal />
      <NotificationsModal open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 px-4 py-3 rounded-2xl text-xs font-semibold shadow-lg transition-all ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-brand-700 dark:bg-gold-500 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FinanceProvider>
        <AppShell />
        <OfflineIndicator />
      </FinanceProvider>
    </ErrorBoundary>
  );
}
