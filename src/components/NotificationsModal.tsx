import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Pencil,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { formatMoney } from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import type { CurrencyCode } from '../types/finance';
import {
  getPhoneNotificationPermission,
  requestPhoneNotificationPermission,
  sendPhoneNotification,
  type AppNotification,
  type PhoneNotificationStatus,
} from '../utils/phoneNotifications';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
}

function formatRelativeTimeFr(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return 'À l’instant';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Il y a ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hier';
  if (diffDays < 7) return `Il y a ${diffDays} j`;
  return new Date(timestamp).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NotificationsModal({ open, onClose }: NotificationsModalProps) {
  const {
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    transactions,
    hideBalances,
    openEditTransaction,
    setActiveTab,
    showToast,
  } = useFinance();

  const [phoneStatus, setPhoneStatus] = useState<PhoneNotificationStatus>(() =>
    getPhoneNotificationPermission()
  );
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    if (open) {
      setPhoneStatus(getPhoneNotificationPermission());
    }
  }, [open]);

  if (!open) return null;

  const handleEnablePhoneNotifications = async () => {
    setRequesting(true);
    try {
      const result = await requestPhoneNotificationPermission();
      setPhoneStatus(result);
      if (result === 'granted') {
        await sendPhoneNotification(
          'RENOVEX BAT · Notifications activées',
          'Vous recevrez une alerte sur votre téléphone à chaque ajout ou modification de dépense ou revenu.',
          'gestion-rb-enabled'
        );
        showToast('Notifications téléphone activées');
      } else if (result === 'denied') {
        showToast('Permission refusée dans les réglages du navigateur', 'error');
      }
    } finally {
      setRequesting(false);
    }
  };

  const handleTestPhoneNotification = async () => {
    const sent = await sendPhoneNotification(
      'RENOVEX BAT · Test de notification',
      'Les notifications sur votre téléphone fonctionnent correctement.',
      `gestion-rb-test-${Date.now()}`
    );
    if (sent) {
      showToast('Notification envoyée au téléphone');
    } else {
      showToast('Impossible d’envoyer la notification sur cet appareil', 'error');
    }
  };

  const handleInspectNotification = (item: AppNotification) => {
    markNotificationRead(item.id);
    onClose();

    const matchedTx =
      transactions.find((t) => t.id === item.txId && t.walletId === item.walletId) ||
      transactions.find((t) => t.id === item.txId);

    if (matchedTx) {
      openEditTransaction(matchedTx);
    } else {
      setActiveTab('transactions');
      showToast('Opération introuvable ou supprimée', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Centre de notifications"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-900/60 text-brand-700 dark:text-gold-400 flex items-center justify-center shrink-0">
              <Bell size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                  Notifications
                </h2>
                {unreadNotificationCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-gold-500 text-white text-[11px] font-bold tabular-nums">
                    {unreadNotificationCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Ajouts et modifications de dépenses &amp; revenus
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                title="Tout marquer comme lu"
                className="min-h-[36px] px-2.5 rounded-xl text-xs font-semibold text-brand-600 dark:text-gold-400 hover:bg-brand-50 dark:hover:bg-brand-900/40 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <CheckCheck size={15} />
                <span className="hidden sm:inline">Tout lire</span>
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={clearNotifications}
                title="Effacer l’historique"
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer les notifications"
              className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Phone Notifications Status / Opt-in Banner */}
        <div className="px-5 py-3 bg-slate-50/90 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800">
          {phoneStatus === 'default' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <Smartphone size={18} className="text-brand-600 dark:text-gold-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Alertes sur votre téléphone
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Recevez une notification mobile à chaque dépense ou revenu ajouté ou modifié.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={requesting}
                onClick={handleEnablePhoneNotifications}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-60"
              >
                <BellRing size={14} />
                <span>{requesting ? 'Activation...' : 'Activer'}</span>
              </button>
            </div>
          )}

          {phoneStatus === 'granted' && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <BellRing size={15} className="shrink-0" />
                <span>Notifications téléphone activées</span>
              </div>
              <button
                type="button"
                onClick={handleTestPhoneNotification}
                className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold text-brand-700 dark:text-gold-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-brand-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Tester
              </button>
            </div>
          )}

          {phoneStatus === 'denied' && (
            <div className="flex items-start gap-2 text-[11px] text-amber-700 dark:text-amber-300">
              <BellOff size={15} className="shrink-0 mt-0.5" />
              <span>
                Les notifications téléphone sont bloquées. Autorisez-les dans les paramètres de votre
                navigateur ou téléphone pour recevoir les alertes mobiles.
              </span>
            </div>
          )}

          {phoneStatus === 'unsupported' && (
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <BellOff size={14} className="shrink-0" />
              <span>
                Notifications système non disponibles sur ce navigateur (consultables ici dans
                l’application).
              </span>
            </div>
          )}
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {notifications.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto mb-3">
                <Bell size={22} />
              </div>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Aucune notification pour le moment
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto">
                Dès qu’une dépense ou un revenu est ajouté ou modifié, la notification apparaîtra ici
                pour la consulter en un clic.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isExpense = item.txType === 'expense';
              const isUpdated = item.action === 'updated';
              const signedAmount = `${isExpense ? '-' : '+'}${formatMoney(
                item.amount,
                item.currency as CurrencyCode
              )}`;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleInspectNotification(item)}
                  className={`w-full px-5 py-3.5 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                    item.read
                      ? 'bg-white dark:bg-[#0E1A2D] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      : 'bg-brand-50/55 dark:bg-brand-900/25 hover:bg-brand-50 dark:hover:bg-brand-900/40'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      isExpense
                        ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                        : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {isUpdated ? (
                      <Pencil size={16} />
                    ) : isExpense ? (
                      <ArrowDownLeft size={17} />
                    ) : (
                      <ArrowUpRight size={17} />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {!item.read && (
                          <span className="w-2 h-2 rounded-full bg-gold-500 shrink-0" />
                        )}
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-bold tabular-nums shrink-0 ${
                          isExpense
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {hideBalances ? '••••' : signedAmount}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                      {item.categoryName} · {item.walletName}
                    </p>

                    <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                      <span className="truncate">
                        {item.authorName ? `Par ${item.authorName}` : 'Appuyer pour consulter'}
                      </span>
                      <span className="shrink-0">{formatRelativeTimeFr(item.timestamp)}</span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
