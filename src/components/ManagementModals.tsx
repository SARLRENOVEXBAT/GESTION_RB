import { useEffect, useState, type FormEvent } from 'react';
import { Eye, Mail, Pencil, Share2, Trash2, X } from 'lucide-react';
import {
  CURRENCIES,
  formatSubCategoryLabel,
  getTodayIso,
  WALLET_TYPES,
} from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import {
  createBudget,
  createRecurringBill,
  createWallet,
  deleteBudget,
  deleteRecurringBill,
  deleteWallet,
  sendWalletInvitation,
  updateBudget,
  updateRecurringBill,
  updateWallet,
} from '../services/financeService';
import {
  SCHEMA_LIMITS,
  type CurrencyCode,
  type RecurringFrequency,
  type Wallet,
  type WalletMemberRole,
  type WalletType,
} from '../types/finance';
import { CalculatorAmountInput } from './CalculatorAmountInput';

export function WalletModal() {
  const {
    user,
    profile,
    currency,
    activeTab,
    walletModalState,
    closeWalletModal,
    openShareWalletModal,
    showToast,
  } = useFinance();
  const { open, editing } = walletModalState;

  const [name, setName] = useState('');
  const [type, setType] = useState<WalletType>('bank');
  const [walletCurrency, setWalletCurrency] = useState<CurrencyCode>(currency);
  const [balanceStr, setBalanceStr] = useState('0');
  const [includeInTotal, setIncludeInTotal] = useState(true);
  const [shareOnCreate, setShareOnCreate] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<WalletMemberRole>('viewer');
  const [shareError, setShareError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const canOfferShareOnCreate = !editing && activeTab === 'home';

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setShareOnCreate(false);
    setShareEmail('');
    setShareRole('viewer');
    setShareError(null);
    if (editing) {
      setName(editing.name);
      setType(editing.type);
      setWalletCurrency(editing.currency);
      setBalanceStr(String(editing.balance));
      setIncludeInTotal(editing.includeInTotal);
    } else {
      setName('');
      setType('bank');
      setWalletCurrency(currency);
      setBalanceStr('0');
      setIncludeInTotal(true);
    }
  }, [open, editing, currency]);

  if (!open) return null;

  const selectedMeta = WALLET_TYPES.find((t) => t.type === type) ?? WALLET_TYPES[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim() || saving) return;
    setShareError(null);

    const normalizedShareEmail = shareEmail.trim().toLowerCase();
    const ownerEmail = (profile?.email || user.email || '').trim().toLowerCase();

    if (canOfferShareOnCreate && shareOnCreate && normalizedShareEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedShareEmail)) {
        setShareError('Veuillez saisir une adresse e-mail valide.');
        return;
      }
      if (normalizedShareEmail === ownerEmail) {
        setShareError('Vous êtes déjà propriétaire de ce portefeuille.');
        return;
      }
    }

    setSaving(true);
    const val = parseFloat(balanceStr.replace(',', '.')) || 0;
    try {
      const payload = {
        name: name.trim(),
        type,
        currency: walletCurrency,
        initialBalance: editing ? editing.initialBalance : val,
        balance: val,
        color: editing ? editing.color : selectedMeta.defaultColor,
        icon: selectedMeta.defaultIcon,
        includeInTotal,
      };
      if (editing) {
        await updateWallet(user.uid, editing.id, payload);
        showToast('Portefeuille mis à jour');
        closeWalletModal();
      } else {
        const newWalletId = await createWallet(user.uid, payload);
        const createdWallet: Wallet = {
          id: newWalletId,
          userId: user.uid,
          ...payload,
          accessRole: 'owner',
        };

        if (canOfferShareOnCreate && shareOnCreate) {
          if (normalizedShareEmail) {
            try {
              await sendWalletInvitation({
                ownerUid: user.uid,
                ownerName: profile?.displayName || user.displayName || 'Propriétaire',
                ownerEmail,
                wallet: createdWallet,
                inviteeEmail: normalizedShareEmail,
                role: shareRole,
                legacyTransactions: [],
              });
              showToast(`Portefeuille créé et invitation envoyée à ${normalizedShareEmail}`);
            } catch {
              showToast('Portefeuille créé, mais l’invitation n’a pas pu être envoyée', 'error');
            }
            closeWalletModal();
          } else {
            showToast('Portefeuille créé');
            closeWalletModal();
            openShareWalletModal(createdWallet);
          }
        } else {
          showToast('Portefeuille créé');
          closeWalletModal();
        }
      }
    } catch {
      showToast('Erreur lors de l’enregistrement du portefeuille', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !editing) return;
    setSaving(true);
    try {
      await deleteWallet(user.uid, editing.id);
      showToast('Portefeuille supprimé');
      closeWalletModal();
    } catch {
      showToast('Impossible de supprimer ce portefeuille', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Modifier le portefeuille' : 'Nouveau portefeuille'}
    >
      <div className="w-full sm:max-w-md max-h-[90vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editing ? 'Modifier le portefeuille' : 'Nouveau portefeuille'}
          </h2>
          <button
            type="button"
            onClick={closeWalletModal}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Nom du portefeuille
            </label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.walletNameMaxLength}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Compte Courant, Espèces, Livret A"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as WalletType)}
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {WALLET_TYPES.map((t) => (
                  <option key={t.type} value={t.type}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Devise
              </label>
              <select
                value={walletCurrency}
                onChange={(e) => setWalletCurrency(e.target.value as CurrencyCode)}
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="wallet-balance-input"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {editing ? 'Solde actuel' : 'Solde initial'}
            </label>
            <CalculatorAmountInput
              id="wallet-balance-input"
              label={editing ? 'Solde actuel' : 'Solde initial'}
              value={balanceStr}
              onChange={setBalanceStr}
              placeholder="0,00"
              suffix={walletCurrency}
              allowNegative
              inputClassName="min-h-[44px] px-3.5 py-2 text-lg font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Inclure dans le solde total
            </span>
            <input
              type="checkbox"
              checked={includeInTotal}
              onChange={(e) => setIncludeInTotal(e.target.checked)}
              className="w-5 h-5 rounded accent-brand-600"
            />
          </label>

          {canOfferShareOnCreate && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#F4F6FA] dark:bg-[#091322] p-3.5 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Share2 size={15} className="text-brand-600 dark:text-gold-400" />
                  Partager le portefeuille
                </span>
                <input
                  type="checkbox"
                  checked={shareOnCreate}
                  onChange={(e) => {
                    setShareOnCreate(e.target.checked);
                    setShareError(null);
                  }}
                  className="w-5 h-5 rounded accent-brand-600"
                />
              </label>

              {shareOnCreate && (
                <div className="space-y-3 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                  <div>
                    <label
                      htmlFor="create-wallet-share-email"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      Adresse e-mail à inviter (optionnel)
                    </label>
                    <div className="relative">
                      <Mail
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        id="create-wallet-share-email"
                        type="email"
                        maxLength={SCHEMA_LIMITS.emailMaxLength}
                        value={shareEmail}
                        onChange={(e) => {
                          setShareEmail(e.target.value);
                          setShareError(null);
                        }}
                        placeholder="collaborateur@exemple.com"
                        className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShareRole('viewer')}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        shareRole === 'viewer'
                          ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-gold-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1A2D] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Eye size={13} />
                      Observateur
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareRole('editor')}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        shareRole === 'editor'
                          ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-gold-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1A2D] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Pencil size={13} />
                      Peut modifier
                    </button>
                  </div>

                  {shareError ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                      {shareError}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      Saisissez un e-mail pour inviter immédiatement, ou laissez vide pour ouvrir la
                      fenêtre de partage après création.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="pt-2 flex items-center gap-2.5">
            {editing && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Supprimer le portefeuille"
                className="min-h-[48px] min-w-[48px] rounded-2xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <Trash2 size={18} />
              </button>
            )}
            {editing && confirmDelete ? (
              <div className="flex-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="flex-1 min-h-[48px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="flex-1 min-h-[48px] rounded-2xl bg-rose-600 text-white text-sm font-semibold cursor-pointer"
                >
                  Supprimer
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[48px] rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {saving
                  ? 'Enregistrement...'
                  : editing
                    ? 'Mettre à jour'
                    : canOfferShareOnCreate && shareOnCreate
                      ? 'Créer et partager'
                      : 'Créer le portefeuille'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export function BudgetModal() {
  const {
    user,
    ownWallets: wallets,
    allCategories,
    selectedMonth,
    budgetModalState,
    closeBudgetModal,
    showToast,
  } = useFinance();
  const { open, editing } = budgetModalState;

  const expenseCategories = allCategories.filter((c) => c.type === 'expense');

  const [categoryId, setCategoryId] = useState('dep_restaurant');
  const [walletId, setWalletId] = useState('all');
  const [amountStr, setAmountStr] = useState('');
  const [month, setMonth] = useState(selectedMonth);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setCategoryId(editing.categoryId);
      setWalletId(editing.walletId);
      setAmountStr(String(editing.amount));
      setMonth(editing.month);
    } else {
      setCategoryId('dep_restaurant');
      setWalletId('all');
      setAmountStr('');
      setMonth(selectedMonth);
    }
  }, [open, editing, selectedMonth]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    const amount = parseFloat(amountStr.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Veuillez saisir un montant valide supérieur à 0', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = { categoryId, walletId, amount, month };
      if (editing) {
        await updateBudget(user.uid, editing.id, payload);
        showToast('Budget mis à jour');
      } else {
        await createBudget(user.uid, payload);
        showToast('Budget créé');
      }
      closeBudgetModal();
    } catch {
      showToast('Erreur lors de l’enregistrement du budget', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !editing) return;
    setSaving(true);
    try {
      await deleteBudget(user.uid, editing.id);
      showToast('Budget supprimé');
      closeBudgetModal();
    } catch {
      showToast('Impossible de supprimer ce budget', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Modifier le budget' : 'Nouveau budget'}
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editing ? 'Modifier le budget' : 'Nouveau budget'}
          </h2>
          <button
            type="button"
            onClick={closeBudgetModal}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Catégorie
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-medium leading-tight text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="all" className="text-xs">
                Toutes les catégories (Budget global)
              </option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id} className="text-xs">
                  {formatSubCategoryLabel(c)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="budget-amount-input"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Montant limite
            </label>
            <CalculatorAmountInput
              id="budget-amount-input"
              label="Montant limite du budget"
              value={amountStr}
              onChange={setAmountStr}
              placeholder="Ex: 350"
              inputClassName="min-h-[44px] px-3.5 py-2 text-lg font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Portefeuille
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="all">Tous</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Mois
              </label>
              <input
                type="month"
                required
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center gap-2.5">
            {editing && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                aria-label="Supprimer le budget"
                className="min-h-[48px] min-w-[48px] rounded-2xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <Trash2 size={18} />
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[48px] rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Enregistrement...' : editing ? 'Mettre à jour' : 'Créer le budget'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RecurringModal() {
  const {
    user,
    ownWallets: wallets,
    allCategories,
    recurringModalState,
    closeRecurringModal,
    showToast,
  } = useFinance();
  const { open, editing } = recurringModalState;

  const [title, setTitle] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [walletId, setWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('dep_facture_electricite');
  const [amountStr, setAmountStr] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(getTodayIso());
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const cats = allCategories.filter((c) => c.type === type);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setType(editing.type);
      setWalletId(editing.walletId);
      setCategoryId(editing.categoryId);
      setAmountStr(String(editing.amount));
      setFrequency(editing.frequency);
      setNextDueDate(editing.nextDueDate);
      setActive(editing.active);
    } else {
      setTitle('');
      setType('expense');
      setWalletId(wallets[0]?.id || '');
      setCategoryId('dep_facture_electricite');
      setAmountStr('');
      setFrequency('monthly');
      setNextDueDate(getTodayIso());
      setActive(true);
    }
  }, [open, editing, wallets]);

  useEffect(() => {
    if (!cats.some((c) => c.id === categoryId) && cats[0]) {
      setCategoryId(cats[0].id);
    }
  }, [type, cats, categoryId]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim() || !walletId || saving) return;
    const amount = parseFloat(amountStr.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Veuillez saisir un montant valide supérieur à 0', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        walletId,
        categoryId,
        type,
        amount,
        frequency,
        nextDueDate,
        active,
      };
      if (editing) {
        await updateRecurringBill(user.uid, editing.id, payload);
        showToast('Échéance mise à jour');
      } else {
        await createRecurringBill(user.uid, payload);
        showToast('Échéance récurrente créée');
      }
      closeRecurringModal();
    } catch {
      showToast('Erreur lors de l’enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !editing) return;
    setSaving(true);
    try {
      await deleteRecurringBill(user.uid, editing.id);
      showToast('Échéance supprimée');
      closeRecurringModal();
    } catch {
      showToast('Impossible de supprimer', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Modifier la facture' : 'Nouvelle facture récurrente'}
    >
      <div className="w-full sm:max-w-md max-h-[90vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editing ? 'Modifier l’échéance' : 'Nouvelle facture récurrente'}
          </h2>
          <button
            type="button"
            onClick={closeRecurringModal}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${
                type === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Dépense récurrente
            </button>
            <button
              type="button"
              onClick={() => setType('income')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${
                type === 'income' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Revenu récurrent
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Intitulé
            </label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.recurringTitleMaxLength}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Loyer, Abonnement fibre, Salaire"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="recurring-amount-input"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Montant
              </label>
              <CalculatorAmountInput
                id="recurring-amount-input"
                label="Montant de l’échéance"
                value={amountStr}
                onChange={setAmountStr}
                placeholder="0,00"
                inputClassName="min-h-[44px] px-3.5 py-2 text-base font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Fréquence
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="weekly">Hebdomadaire</option>
                <option value="monthly">Mensuelle</option>
                <option value="yearly">Annuelle</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Portefeuille
              </label>
              <select
                required
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Catégorie
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-medium leading-tight text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {cats.map((c) => (
                  <option key={c.id} value={c.id} className="text-xs">
                    {formatSubCategoryLabel(c)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Prochaine échéance
            </label>
            <input
              type="date"
              required
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Échéance active
            </span>
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-5 h-5 rounded accent-brand-600"
            />
          </label>

          <div className="pt-2 flex items-center gap-2.5">
            {editing && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                aria-label="Supprimer l'échéance"
                className="min-h-[48px] min-w-[48px] rounded-2xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <Trash2 size={18} />
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[48px] rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Enregistrement...' : editing ? 'Mettre à jour' : 'Planifier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
