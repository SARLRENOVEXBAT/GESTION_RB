import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Check,
  Clock,
  Copy,
  Eye,
  Mail,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { db } from '../firebase';
import {
  cancelWalletInvitation,
  revokeWalletMember,
  sendWalletInvitation,
  updatePendingInvitationRole,
  updateWalletMemberRole,
} from '../services/financeService';
import {
  SCHEMA_LIMITS,
  type WalletInvitation,
  type WalletMember,
  type WalletMemberRole,
} from '../types/finance';
import { IconBadge } from './IconBadge';

function buildMailtoUrl(params: {
  inviteeEmail: string;
  ownerName: string;
  walletName: string;
  role: WalletMemberRole;
}): string {
  const roleText =
    params.role === 'editor'
      ? 'Éditeur (vous pouvez consulter, ajouter et modifier les transactions)'
      : 'Observateur (consultation en lecture seule)';
  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const subject = `Invitation Gestion_RB — Portefeuille « ${params.walletName} »`;
  const body = [
    `Bonjour,`,
    ``,
    `${params.ownerName} vous invite à rejoindre le portefeuille « ${params.walletName} » sur Gestion_RB.`,
    `Autorisation attribuée : ${roleText}.`,
    ``,
    `Pour accepter l'invitation, connectez-vous sur Gestion_RB avec l'adresse ${params.inviteeEmail} :`,
    appUrl,
    ``,
    `À bientôt sur Gestion_RB !`,
  ].join('\n');

  return `mailto:${encodeURIComponent(params.inviteeEmail)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
}

export function ShareWalletModal() {
  const {
    user,
    profile,
    legacyTransactions,
    sentInvitations,
    shareWalletModalState,
    closeShareWalletModal,
    showToast,
  } = useFinance();

  const { open, wallet } = shareWalletModalState;

  const [inviteeEmail, setInviteeEmail] = useState('');
  const [role, setRole] = useState<WalletMemberRole>('viewer');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<{
    email: string;
    role: WalletMemberRole;
  } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const [members, setMembers] = useState<WalletMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const ownerName = profile?.displayName || user?.displayName || 'Propriétaire';
  const ownerEmail = profile?.email || user?.email || '';

  // Reset form on open/wallet change
  useEffect(() => {
    if (!open) return;
    setInviteeEmail('');
    setRole('viewer');
    setError(null);
    setLastCreated(null);
    setCopiedEmail(null);
  }, [open, wallet?.id]);

  const walletId = wallet?.id ?? null;
  const walletOwnerId = wallet?.userId ?? null;
  const currentUserId = user?.uid ?? null;

  // Live subscription to active members of this owned wallet
  useEffect(() => {
    if (!open || !walletId || !walletOwnerId || !currentUserId || walletOwnerId !== currentUserId) {
      setMembers([]);
      return;
    }

    setLoadingMembers(true);
    const membersPath = `users/${walletOwnerId}/wallets/${walletId}/members`;
    const unsub = onSnapshot(
      query(collection(db, membersPath), where('ownerId', '==', walletOwnerId), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WalletMember, 'id'>),
        }));
        list.sort((a, b) => a.memberName.localeCompare(b.memberName, 'fr'));
        setMembers(list);
        setLoadingMembers(false);
      },
      () => {
        setLoadingMembers(false);
      }
    );

    return unsub;
  }, [open, walletId, walletOwnerId, currentUserId]);

  const pendingInvitations = useMemo<WalletInvitation[]>(() => {
    if (!wallet) return [];
    return sentInvitations.filter(
      (inv) => inv.walletId === wallet.id && inv.status === 'pending'
    );
  }, [sentInvitations, wallet]);

  if (!open || !wallet || !user) return null;

  const isOwner = wallet.userId === user.uid;
  if (!isOwner) return null;

  const handleCopyInviteText = async (email: string, invRole: WalletMemberRole) => {
    const roleLabel = invRole === 'editor' ? 'Peut modifier' : 'Observateur (lecture seule)';
    const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const msg = `Bonjour, ${ownerName} vous a invité(e) sur le portefeuille « ${wallet.name} » dans Gestion_RB (${roleLabel}). Connectez-vous avec ${email} sur ${appUrl} pour accepter l'invitation.`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedEmail(email);
      showToast('Message d’invitation copié');
      setTimeout(() => setCopiedEmail(null), 2500);
    } catch {
      showToast('Impossible de copier automatiquement', 'error');
    }
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const normalized = inviteeEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (normalized === ownerEmail.trim().toLowerCase()) {
      setError('Vous êtes déjà propriétaire de ce portefeuille.');
      return;
    }
    if (members.some((m) => m.memberEmail.toLowerCase() === normalized)) {
      setError('Ce compte a déjà accès à ce portefeuille. Modifiez ses droits ci-dessous.');
      return;
    }
    if (pendingInvitations.some((inv) => inv.inviteeEmail.toLowerCase() === normalized)) {
      setError('Une invitation est déjà en attente pour cette adresse e-mail.');
      return;
    }

    setSubmitting(true);
    try {
      await sendWalletInvitation({
        ownerUid: user.uid,
        ownerName,
        ownerEmail,
        wallet,
        inviteeEmail: normalized,
        role,
        legacyTransactions,
      });
      setLastCreated({ email: normalized, role });
      setInviteeEmail('');
      showToast(`Invitation envoyée à ${normalized}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer l’invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMemberRole = async (member: WalletMember, nextRole: WalletMemberRole) => {
    if (member.role === nextRole || busyId) return;
    setBusyId(member.memberUid);
    try {
      await updateWalletMemberRole(user.uid, wallet.id, member, nextRole);
      showToast(
        nextRole === 'editor'
          ? `${member.memberName} peut désormais modifier ce portefeuille`
          : `${member.memberName} est désormais observateur (lecture seule)`
      );
    } catch {
      showToast('Impossible de modifier les autorisations', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeMember = async (member: WalletMember) => {
    if (busyId) return;
    setBusyId(member.memberUid);
    try {
      await revokeWalletMember(user.uid, wallet.id, member);
      showToast(`Accès retiré pour ${member.memberName}`);
    } catch {
      showToast('Impossible de retirer ce membre', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdatePendingRole = async (inv: WalletInvitation, nextRole: WalletMemberRole) => {
    if (inv.role === nextRole || busyId) return;
    setBusyId(inv.id);
    try {
      await updatePendingInvitationRole(inv.id, nextRole);
      showToast(
        nextRole === 'editor'
          ? 'Invitation mise à jour : Peut modifier'
          : 'Invitation mise à jour : Observateur'
      );
    } catch {
      showToast('Impossible de modifier le rôle de l’invitation', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelPending = async (inv: WalletInvitation) => {
    if (busyId) return;
    setBusyId(inv.id);
    try {
      await cancelWalletInvitation(inv.id);
      showToast(`Invitation annulée pour ${inv.inviteeEmail}`);
    } catch {
      showToast('Impossible d’annuler l’invitation', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Partager ${wallet.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeShareWalletModal();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Mobile Drag Handle */}
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <IconBadge icon={wallet.icon} color={wallet.color} size="md" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                Partager « {wallet.name} »
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Invitez par e-mail et contrôlez les autorisations de modification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeShareWalletModal}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Invite Form */}
          <form
            onSubmit={handleInvite}
            className="p-4 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/80 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <UserPlus size={15} className="text-brand-600 dark:text-gold-400" />
              <span>Inviter un compte par e-mail</span>
            </div>

            <div>
              <label
                htmlFor="share-invite-email"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Adresse e-mail du compte invité
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  id="share-invite-email"
                  type="email"
                  required
                  maxLength={SCHEMA_LIMITS.emailMaxLength}
                  value={inviteeEmail}
                  onChange={(e) => setInviteeEmail(e.target.value)}
                  placeholder="collaborateur@exemple.com"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>

            {/* Role Decision Cards */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Autorisation accordée par le propriétaire
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRole('viewer')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    role === 'viewer'
                      ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-900/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1A2D]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <Eye size={14} className="text-slate-500 dark:text-slate-300" />
                      Observateur
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        role === 'viewer'
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {role === 'viewer' && <Check size={10} />}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                    Lecture seule : consulte le solde, les transactions et le rapport sans modifier.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('editor')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    role === 'editor'
                      ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-900/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1A2D]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <Pencil size={14} className="text-brand-600 dark:text-gold-400" />
                      Peut modifier
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        role === 'editor'
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {role === 'editor' && <Check size={10} />}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                    Peut ajouter, modifier et supprimer des dépenses/revenus dans ce portefeuille.
                  </p>
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !inviteeEmail.trim()}
              className="w-full min-h-[44px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <UserPlus size={16} />
              {submitting ? 'Création de l’invitation...' : 'Envoyer l’invitation'}
            </button>
          </form>

          {/* Post-invite quick email notification helper */}
          {lastCreated && (
            <div className="p-3.5 rounded-2xl bg-brand-50/85 dark:bg-brand-900/40 border border-brand-200 dark:border-brand-800/70 space-y-2.5">
              <p className="text-xs font-medium text-brand-900 dark:text-brand-100 leading-relaxed">
                Invitation enregistrée pour{' '}
                <strong className="font-bold">{lastCreated.email}</strong>. Elle apparaîtra
                automatiquement dès sa connexion sur Gestion_RB. Vous pouvez aussi lui envoyer un
                e-mail de notification :
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={buildMailtoUrl({
                    inviteeEmail: lastCreated.email,
                    ownerName,
                    walletName: wallet.name,
                    role: lastCreated.role,
                  })}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Mail size={14} />
                  Ouvrir mon application e-mail
                </a>
                <button
                  type="button"
                  onClick={() => handleCopyInviteText(lastCreated.email, lastCreated.role)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-brand-200 dark:border-brand-700 text-brand-800 dark:text-gold-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedEmail === lastCreated.email ? <Check size={14} /> : <Copy size={14} />}
                  {copiedEmail === lastCreated.email ? 'Copié' : 'Copier le message'}
                </button>
              </div>
            </div>
          )}

          {/* Active Collaborators */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Users size={14} className="text-brand-600 dark:text-gold-400" />
                Membres actifs ({members.length})
              </h3>
              <span className="text-[11px] text-slate-400">Modifiable à tout moment</span>
            </div>

            {loadingMembers ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Chargement des membres...
              </p>
            ) : members.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Aucun membre n’a encore rejoint ce portefeuille.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 px-3.5">
                {members.map((m) => {
                  const busy = busyId === m.memberUid;
                  return (
                    <div
                      key={m.memberUid}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {m.memberName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {m.memberEmail}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleMemberRole(m, 'viewer')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              m.role === 'viewer'
                                ? 'bg-white dark:bg-[#0E1A2D] text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Observateur
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleMemberRole(m, 'editor')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              m.role === 'editor'
                                ? 'bg-brand-600 text-white shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Peut modifier
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRevokeMember(m)}
                          aria-label={`Retirer ${m.memberName}`}
                          title="Retirer l’accès"
                          className="min-h-[34px] min-w-[34px] rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Pending Invitations */}
          {pendingInvitations.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Clock size={14} className="text-amber-600" />
                Invitations en attente ({pendingInvitations.length})
              </h3>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 px-3.5">
                {pendingInvitations.map((inv) => {
                  const busy = busyId === inv.id;
                  return (
                    <div
                      key={inv.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {inv.inviteeEmail}
                        </p>
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                          En attente d’acceptation
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpdatePendingRole(inv, 'viewer')}
                            className={`min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              inv.role === 'viewer'
                                ? 'bg-white dark:bg-[#0E1A2D] text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Observateur
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpdatePendingRole(inv, 'editor')}
                            className={`min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              inv.role === 'editor'
                                ? 'bg-brand-600 text-white shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Peut modifier
                          </button>
                        </div>

                        <a
                          href={buildMailtoUrl({
                            inviteeEmail: inv.inviteeEmail,
                            ownerName,
                            walletName: wallet.name,
                            role: inv.role,
                          })}
                          aria-label={`Relancer ${inv.inviteeEmail} par e-mail`}
                          title="Envoyer par e-mail"
                          className="min-h-[32px] min-w-[32px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-brand-600 flex items-center justify-center transition-colors"
                        >
                          <Mail size={14} />
                        </a>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCancelPending(inv)}
                          aria-label={`Annuler l'invitation pour ${inv.inviteeEmail}`}
                          title="Annuler l’invitation"
                          className="min-h-[32px] min-w-[32px] rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck size={14} className="text-brand-600 dark:text-gold-400 shrink-0 mt-0.5" />
            <span>
              Seul le propriétaire peut modifier les autorisations, retirer un membre ou supprimer
              le portefeuille. Les changements de rôle s’appliquent immédiatement.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
