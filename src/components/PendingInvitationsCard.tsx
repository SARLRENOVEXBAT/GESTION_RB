import { useState } from 'react';
import { Check, Eye, Mail, Pencil, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  acceptWalletInvitation,
  declineWalletInvitation,
} from '../services/financeService';
import type { WalletInvitation } from '../types/finance';
import { IconBadge } from './IconBadge';

export function PendingInvitationsCard() {
  const { user, profile, incomingInvitations, showToast } = useFinance();
  const [busyId, setBusyId] = useState<string | null>(null);

  const pending = incomingInvitations.filter((inv) => inv.status === 'pending');
  if (!user || pending.length === 0) return null;

  const displayName = profile?.displayName || user.displayName || user.email || 'Collaborateur';

  const handleAccept = async (inv: WalletInvitation) => {
    if (busyId) return;
    setBusyId(inv.id);
    try {
      await acceptWalletInvitation(inv, user, displayName);
      showToast(`Vous avez rejoint le portefeuille « ${inv.walletName} »`);
    } catch {
      showToast('Impossible d’accepter cette invitation', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (inv: WalletInvitation) => {
    if (busyId) return;
    setBusyId(inv.id);
    try {
      await declineWalletInvitation(inv.id);
      showToast('Invitation refusée');
    } catch {
      showToast('Impossible de refuser cette invitation', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-brand-50/85 dark:bg-brand-900/35 border border-brand-200 dark:border-brand-800/70 rounded-3xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
            <Mail size={16} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Invitation{pending.length > 1 ? 's' : ''} de portefeuille ({pending.length})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Acceptez pour accéder immédiatement au portefeuille partagé
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {pending.map((inv) => {
          const busy = busyId === inv.id;
          return (
            <div
              key={inv.id}
              className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <IconBadge icon={inv.walletIcon} color={inv.walletColor} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {inv.walletName}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({inv.walletCurrency})
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    Invité par <strong className="font-semibold text-slate-700 dark:text-slate-200">{inv.ownerName}</strong> ({inv.ownerEmail})
                  </p>
                  <p className="text-[11px] font-semibold mt-1 inline-flex items-center gap-1 text-brand-700 dark:text-gold-400">
                    {inv.role === 'editor' ? (
                      <>
                        <Pencil size={11} />
                        Autorisation : Peut modifier
                      </>
                    ) : (
                      <>
                        <Eye size={11} />
                        Autorisation : Observateur (lecture seule)
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecline(inv)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <X size={14} />
                  Refuser
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAccept(inv)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Check size={14} />
                  {busy ? 'Connexion...' : 'Accepter'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
