import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { format, subDays } from 'date-fns';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Eye,
  ImagePlus,
  Loader2,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  buildSubCategoryNameWithAbbr,
  CUSTOM_EXPENSE_PARENT_GROUP,
  formatMoney,
  formatSubCategoryLabel,
  getTodayIso,
} from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import {
  computeVatAmount,
  createCustomCategory,
  createTransaction,
  deleteTransaction,
  getTransactionPhotos,
  sanitizeVatRate,
  updateTransaction,
} from '../services/financeService';
import {
  getTransactionPhotoIds,
  SCHEMA_LIMITS,
  type TransactionPhoto,
  type TransactionType,
} from '../types/finance';
import {
  compressImageToDataUrl,
  formatFileSize,
  type CompressedPhotoResult,
} from '../utils/imageUtils';
import { CalculatorAmountInput } from './CalculatorAmountInput';
import { IconBadge } from './IconBadge';

export function TransactionModal() {
  const {
    user,
    profile,
    wallets,
    currency,
    allCategories,
    getCategoryById,
    canEditWallet,
    txModalState,
    closeTxModal,
    showToast,
  } = useFinance();

  const { open, editing, presetType, presetWalletId } = txModalState;

  const defaultAuthor =
    profile?.displayName && profile.displayName !== 'Utilisateur'
      ? profile.displayName
      : user?.displayName && user.displayName !== 'Utilisateur'
        ? user.displayName
        : (profile?.email || user?.email || 'Mon compte').split('@')[0];

  const editableWallets = useMemo(
    () => wallets.filter((w) => canEditWallet(w.id)),
    [wallets, canEditWallet]
  );

  const isReadOnly = Boolean(editing && !canEditWallet(editing.walletId));
  const isEditingShared = Boolean(editing && user && editing.userId !== user.uid);

  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [parentCategory, setParentCategory] = useState('ALIMENTATION');
  const [categoryId, setCategoryId] = useState('dep_restaurant');
  const [walletId, setWalletId] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [authorName, setAuthorName] = useState(defaultAuthor);
  const [note, setNote] = useState('');
  const [isAccounted, setIsAccounted] = useState(false);
  const [vatRateStr, setVatRateStr] = useState('');
  const [excludeFromReport, setExcludeFromReport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Création rapide de catégorie / sous-catégorie inline
  const [quickCatMode, setQuickCatMode] = useState<'none' | 'parent' | 'sub' | 'income'>('none');
  const [quickCatName, setQuickCatName] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);
  const HIDDEN_PARENTS_STORAGE_KEY = 'gestion_rb_hidden_parent_categories';

function getParentCategoryIconSrc(name: string): string | null {
  const n = (name || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (n.includes('ALIMENTATION')) return '/category-icons/alimentation.png';
  if (n.includes('ASSURANCE')) return '/category-icons/assurances.png';
  if (n.includes('BA 13') || n.includes('BA13')) return '/category-icons/ba_13.png';
  if (n.includes('BETON')) return '/category-icons/beton_arme.png';
  if (n.includes('BUREAU') || n.includes('PAPERASSE')) return '/category-icons/bureau_et_paperasse.png';
  if (n.includes('CADEAU') || n.includes('DON')) return '/category-icons/cadeaux_dons.png';
  if (n.includes('ELECTRICITE')) return '/category-icons/electricite.png';
  if (n.includes('ENDUIT PLATRE') || n.includes('PLATRE')) return '/category-icons/enduit_platre.png';
  if (n.includes('ETANCHIETE') || n.includes('ETANCHEITE')) return '/category-icons/etanchiete.png';
  if (n.includes('FACADE')) return '/category-icons/facade.png';
  if (n.includes('FACTURE')) return '/category-icons/factures.png';
  if (n.includes('IMPOT')) return '/category-icons/impots.png';
  if (n.includes('ENGIN') || n.includes('CITERNE')) return '/category-icons/location_engins_et_citernes.png';
  if (n.includes('PEINTURE')) return '/category-icons/peinture.png';
  if (n.includes('MACONNERIE') || n.includes('CIMENT')) return '/category-icons/maconnerie_et_enduit_ciment.png';
  if (n.includes('MENUISERIE BOIS')) return '/category-icons/menuiserie_bois.png';
  if (n.includes('MENUISERIE METALLIQUE')) return '/category-icons/menuiserie_metallique.png';
  if (n.includes('MENUISERIE PVC') || n.includes('FENETRE')) return '/category-icons/menuiserie_pvc_fenetre_et_pf.png';
  if (n.includes('PLOMBERIE')) return '/category-icons/plomberie.png';
  if (n.includes('QUINCAILLERIE')) return '/category-icons/quincaillerie_et_divers.png';
  if (n.includes('REVETEMENT') || n.includes('SOL')) return '/category-icons/revetements_sol_et_mur.png';
  if (n.includes('SALAIRE')) return '/category-icons/salaire.png';
  if (n.includes('SANTE') || n.includes('FORME')) return '/category-icons/sante_et_forme.png';
  if (n.includes('TERRASSEMENT')) return '/category-icons/terrassement.png';
  if (n.includes('TRANSFERT')) return '/category-icons/transfert_sortant.png';
  if (n.includes('TRANSPORT')) return '/category-icons/transports.png';
  if (n.includes('TRAVAUX DIVERS')) return '/category-icons/travaux_divers.png';
  if (n.includes('VOITURE')) return '/category-icons/voitures.png';

  return null;
}

const [hiddenParents, setHiddenParents] = useState<string[]>(() => {
  try {
    const raw = localStorage.getItem(HIDDEN_PARENTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
});

const [parentDropdownOpen, setParentDropdownOpen] = useState(false);

const toggleParentVisibility = (parentName: string) => {
  if (!parentName) return;
  setHiddenParents((prev) => {
    const exists = prev.includes(parentName);
    const next = exists ? prev.filter((p) => p !== parentName) : [...prev, parentName];
    try {
      localStorage.setItem(HIDDEN_PARENTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    return next;
  });
};

const showAllParentCategories = () => {
  setHiddenParents([]);
  try {
    localStorage.removeItem(HIDDEN_PARENTS_STORAGE_KEY);
  } catch {
    // ignore
  }
};
  const [quickParentName, setQuickParentName] = useState('');

  const previewParentName =
    quickCatMode === 'parent' ? quickParentName.trim().toUpperCase() : parentCategory;

  const previewFormattedSubName = useMemo(() => {
    const cleanSub = quickCatName.trim();
    if (!cleanSub || !previewParentName) return '';
    return buildSubCategoryNameWithAbbr(
      cleanSub,
      previewParentName,
      SCHEMA_LIMITS.categoryNameMaxLength
    );
  }, [quickCatName, previewParentName]);

  const handleQuickCreateCategory = async () => {
    if (!user || creatingCat) return;
    setError(null);
    setCreatingCat(true);
    try {
      if (quickCatMode === 'income') {
        const cleanName = quickCatName.trim();
        if (!cleanName) return;
        const newId = await createCustomCategory(user.uid, {
          name: cleanName,
          type: 'income',
          icon: 'coins',
          color: '#16A34A',
        });
        setCategoryId(newId);
        showToast('Catégorie ajoutée');
      } else if (quickCatMode === 'parent') {
        const upperParent = quickParentName.trim().toUpperCase();
        const cleanSub = quickCatName.trim();
        if (!upperParent || !cleanSub) {
          setError('Veuillez saisir la catégorie ET la sous-catégorie.');
          return;
        }
        const finalSubName = buildSubCategoryNameWithAbbr(
          cleanSub,
          upperParent,
          SCHEMA_LIMITS.categoryNameMaxLength
        );
        const newId = await createCustomCategory(user.uid, {
          name: finalSubName,
          parentCategory: upperParent,
          type: 'expense',
          icon: 'tag',
          color: '#2563EB',
        });
        setParentCategory(upperParent);
        setCategoryId(newId);
        showToast(`Catégorie ${upperParent} ajoutée`);
      } else if (quickCatMode === 'sub') {
        const cleanSub = quickCatName.trim();
        if (!cleanSub) return;
        const finalSubName = buildSubCategoryNameWithAbbr(
          cleanSub,
          parentCategory,
          SCHEMA_LIMITS.categoryNameMaxLength
        );
        const newId = await createCustomCategory(user.uid, {
          name: finalSubName,
          parentCategory,
          type: 'expense',
          icon: selectedCategory?.icon || 'tag',
          color: selectedCategory?.color || '#496779',
        });
        setCategoryId(newId);
        showToast('Sous-catégorie ajoutée');
      }
      setQuickParentName('');
      setQuickCatName('');
      setQuickCatMode('none');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer la catégorie.');
    } finally {
      setCreatingCat(false);
    }
  };

  // Multi-photo attachment state
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [existingPhotos, setExistingPhotos] = useState<TransactionPhoto[]>([]);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<
    { localId: string; upload: CompressedPhotoResult }[]
  >([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const visibleCategories = useMemo(() => {
    const base = allCategories.filter((c) => c.type === type);
    if (
      type === 'income' &&
      editing &&
      editing.type === 'income' &&
      !base.some((c) => c.id === editing.categoryId)
    ) {
      return [getCategoryById(editing.categoryId), ...base];
    }
    return base;
  }, [allCategories, type, editing, getCategoryById]);

  // Ordered parent category groups for expense transactions (preserving CSV order)
  const expenseParentCategories = useMemo(() => {
    const groups: string[] = [];
    const seen = new Set<string>();
    for (const cat of allCategories) {
      if (cat.type !== 'expense') continue;
      const group = cat.parentCategory || CUSTOM_EXPENSE_PARENT_GROUP;
      if (!seen.has(group)) {
        seen.add(group);
        groups.push(group);
      }
    }
    return groups;
  }, [allCategories]);

  // Subcategories filtered strictly by the selected parent category
  const filteredExpenseSubcategories = useMemo(() => {
    if (type !== 'expense') return [];
    const matches = visibleCategories.filter(
      (c) => (c.parentCategory || CUSTOM_EXPENSE_PARENT_GROUP) === parentCategory
    );
    // If editing a legacy transaction whose old parent-only ID isn't in the active list, keep it selectable
    if (
      editing &&
      editing.type === 'expense' &&
      !matches.some((c) => c.id === editing.categoryId)
    ) {
      const legacyCat = getCategoryById(editing.categoryId);
      const legacyGroup = legacyCat.parentCategory || CUSTOM_EXPENSE_PARENT_GROUP;
      if (legacyGroup === parentCategory) {
        return [legacyCat, ...matches];
      }
    }
    return matches;
  }, [type, visibleCategories, parentCategory, editing, getCategoryById]);

  const selectedCategory = useMemo(() => {
    if (type === 'expense') {
      return (
        filteredExpenseSubcategories.find((c) => c.id === categoryId) ??
        visibleCategories.find((c) => c.id === categoryId) ??
        filteredExpenseSubcategories[0] ??
        visibleCategories[0]
      );
    }
    return visibleCategories.find((c) => c.id === categoryId) ?? visibleCategories[0];
  }, [type, filteredExpenseSubcategories, visibleCategories, categoryId]);

  const activeWallet = useMemo(
    () => wallets.find((w) => w.id === walletId),
    [wallets, walletId]
  );
  const activeCurrency = activeWallet?.currency ?? currency;

  // Selectable source wallets (when editing a shared wallet tx, lock to same owner's editable wallets)
  const sourceWallets = useMemo(() => {
    if (isReadOnly) return wallets;
    if (editing && activeWallet) {
      return editableWallets.filter((w) => w.userId === activeWallet.userId);
    }
    return editableWallets;
  }, [isReadOnly, wallets, editing, activeWallet, editableWallets]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setPendingPhotos([]);
    setRemovedPhotoIds([]);
    setLightboxIndex(null);
    setExistingPhotos([]);

    if (editing) {
      setType(editing.type);
      setAmountStr(String(editing.amount));
      if (editing.type === 'expense') {
        const resolved = getCategoryById(editing.categoryId);
        const resolvedParent =
          resolved.parentCategory ||
          (resolved.isCustom ? CUSTOM_EXPENSE_PARENT_GROUP : expenseParentCategories[0] || 'ALIMENTATION');
        setParentCategory(resolvedParent);
      }
      setCategoryId(editing.categoryId);
      setWalletId(editing.walletId);
      setDate(editing.date);
      setAuthorName(editing.authorName || defaultAuthor);
      setNote(editing.note);
      setIsAccounted(Boolean(editing.isAccounted));
      setVatRateStr(editing.vatRate && editing.vatRate > 0 ? String(editing.vatRate) : '');
      setExcludeFromReport(editing.excludeFromReport);
    } else {
      const nextType = presetType;
      setType(nextType);
      setAmountStr('');
      const firstParent = expenseParentCategories[0] || 'ALIMENTATION';
      setParentCategory(firstParent);
      const defaultExpenseCat =
        allCategories.find(
          (c) =>
            c.type === 'expense' &&
            (c.parentCategory || CUSTOM_EXPENSE_PARENT_GROUP) === firstParent
        )?.id || 'dep_restaurant';
      const defaultCat =
        nextType === 'income'
          ? 'inc_situation'
          : nextType === 'transfer'
            ? 'transfer'
            : defaultExpenseCat;
      setCategoryId(defaultCat);
      const preferredWallet =
        presetWalletId && editableWallets.some((w) => w.id === presetWalletId)
          ? presetWalletId
          : editableWallets[0]?.id || '';
      setWalletId(preferredWallet);
      setDate(getTodayIso());
      setAuthorName(defaultAuthor);
      setNote('');
      setIsAccounted(false);
      setVatRateStr('');
      setExcludeFromReport(false);
    }
  }, [
    open,
    editing,
    presetType,
    presetWalletId,
    editableWallets,
    defaultAuthor,
    allCategories,
    expenseParentCategories,
    getCategoryById,
  ]);

  // Load all existing attached photos on-demand when editing a transaction
  const editingPhotoKey = editing ? getTransactionPhotoIds(editing).join(',') : '';
  useEffect(() => {
    const pids = editing ? getTransactionPhotoIds(editing) : [];
    if (!open || !editing || pids.length === 0) {
      setLoadingPhoto(false);
      return;
    }
    let cancelled = false;
    const ownerId =
      wallets.find((w) => w.id === editing.walletId)?.userId || editing.userId;

    setLoadingPhoto(true);
    getTransactionPhotos(ownerId, editing.walletId, pids)
      .then((photos) => {
        if (!cancelled) {
          setExistingPhotos(photos);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExistingPhotos([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPhoto(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, editing?.id, editingPhotoKey, editing?.walletId, editing?.userId, wallets]);

  // Ensure selected category & parent category stay consistent
  useEffect(() => {
    if (type === 'transfer') {
      setCategoryId('transfer');
      return;
    }
    if (type === 'expense') {
      if (!expenseParentCategories.includes(parentCategory) && expenseParentCategories[0]) {
        setParentCategory(expenseParentCategories[0]);
        return;
      }
      if (
        !filteredExpenseSubcategories.some((c) => c.id === categoryId) &&
        filteredExpenseSubcategories[0]
      ) {
        setCategoryId(filteredExpenseSubcategories[0].id);
      }
      return;
    }
    if (!visibleCategories.some((c) => c.id === categoryId) && visibleCategories[0]) {
      setCategoryId(visibleCategories[0].id);
    }
  }, [
    type,
    visibleCategories,
    expenseParentCategories,
    parentCategory,
    filteredExpenseSubcategories,
    categoryId,
  ]);

  if (!open) return null;

  const parsedAmountPreview = parseFloat(amountStr.replace(',', '.')) || 0;
  const parsedVatRatePreview = vatRateStr.trim()
    ? sanitizeVatRate(parseFloat(vatRateStr.replace(',', '.')))
    : 0;
  const vatPreviewAmount =
    parsedAmountPreview > 0 && parsedVatRatePreview > 0
      ? computeVatAmount(parsedAmountPreview, parsedVatRatePreview, 'ttc')
      : 0;

  const removedSet = new Set(removedPhotoIds);
  const displayedPhotos = [
    ...existingPhotos
      .filter((p) => !removedSet.has(p.id))
      .map((p) => ({
        key: `existing:${p.id}`,
        kind: 'existing' as const,
        id: p.id,
        dataUrl: p.dataUrl,
        fileName: p.fileName,
        sizeBytes: p.sizeBytes,
      })),
    ...pendingPhotos.map((p) => ({
      key: `pending:${p.localId}`,
      kind: 'pending' as const,
      id: p.localId,
      dataUrl: p.upload.dataUrl,
      fileName: p.upload.fileName,
      sizeBytes: p.upload.sizeBytes,
    })),
  ];

  const totalPhotosSizeBytes = displayedPhotos.reduce((sum, p) => sum + p.sizeBytes, 0);
  const remainingPhotoSlots = Math.max(
    0,
    SCHEMA_LIMITS.maxPhotosPerTransaction - displayedPhotos.length
  );
  const activeLightboxPhoto =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < displayedPhotos.length
      ? displayedPhotos[lightboxIndex]
      : null;

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0 || isReadOnly) return;

    if (remainingPhotoSlots <= 0) {
      setError(`Maximum ${SCHEMA_LIMITS.maxPhotosPerTransaction} photos par transaction.`);
      return;
    }

    setError(null);
    setCompressingPhoto(true);
    try {
      const filesToProcess = fileList.slice(0, remainingPhotoSlots);
      const compressedItems: { localId: string; upload: CompressedPhotoResult }[] = [];
      for (const file of filesToProcess) {
        const compressed = await compressImageToDataUrl(file);
        compressedItems.push({
          localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          upload: compressed,
        });
      }
      if (compressedItems.length > 0) {
        setPendingPhotos((prev) => [...prev, ...compressedItems]);
      }
      if (fileList.length > remainingPhotoSlots) {
        setError(
          `Limite atteinte : ${SCHEMA_LIMITS.maxPhotosPerTransaction} photos maximum par transaction.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de traiter cette photo.');
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleRemovePhotoAt = (item: (typeof displayedPhotos)[number]) => {
    if (item.kind === 'pending') {
      setPendingPhotos((prev) => prev.filter((p) => p.localId !== item.id));
    } else {
      setRemovedPhotoIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    }
    setLightboxIndex(null);
  };

  const handleDownloadLightboxPhoto = () => {
    if (!activeLightboxPhoto) return;
    const link = document.createElement('a');
    link.href = activeLightboxPhoto.dataUrl;
    link.download = activeLightboxPhoto.fileName || 'justificatif.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || saving || compressingPhoto || isReadOnly) return;
    setError(null);

    const parsedAmount = parseFloat(amountStr.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Veuillez saisir un montant valide supérieur à 0.');
      return;
    }
    if (!walletId || !activeWallet) {
      setError('Veuillez sélectionner un portefeuille.');
      return;
    }
    if (!canEditWallet(walletId)) {
      setError('Vous avez uniquement un accès observateur sur ce portefeuille.');
      return;
    }

    const parsedVat = vatRateStr.trim() ? parseFloat(vatRateStr.replace(',', '.')) : 0;
    if (!Number.isFinite(parsedVat) || parsedVat < 0 || parsedVat > SCHEMA_LIMITS.maxVatRate) {
      setError('Le taux de TVA doit être compris entre 0 et 100 %.');
      return;
    }

    const walletOwnerId = activeWallet.userId;

    setSaving(true);
    try {
      const input = {
        walletId,
        toWalletId: undefined,
        type,
        amount: parsedAmount,
        categoryId: type === 'transfer' ? 'transfer' : categoryId,
        note: note.trim(),
        date,
        excludeFromReport,
        isAccounted: type === 'transfer' ? false : isAccounted,
        authorName: editing ? (editing.authorName || defaultAuthor) : defaultAuthor,
        vatRate: type === 'transfer' ? 0 : sanitizeVatRate(parsedVat),
        photoUploads: pendingPhotos.map((p) => p.upload),
        removedPhotoIds,
      };

      if (editing) {
        await updateTransaction(walletOwnerId, editing, input, user.uid);
        showToast('Transaction mise à jour');
      } else {
        await createTransaction(walletOwnerId, input, user.uid);
        showToast('Transaction enregistrée');
      }
      closeTxModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !editing || deleting || isReadOnly) return;
    const ownerId = activeWallet?.userId ?? editing.userId;
    const ownerWalletIds = new Set(wallets.filter((w) => w.userId === ownerId).map((w) => w.id));

    setDeleting(true);
    try {
      await deleteTransaction(ownerId, editing, ownerWalletIds);
      showToast('Transaction supprimée');
      closeTxModal();
    } catch {
      setError('Impossible de supprimer cette transaction.');
    } finally {
      setDeleting(false);
    }
  };

  const todayIso = getTodayIso();
  const yesterdayIso = format(subDays(new Date(), 1), 'yyyy-MM-dd');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        isReadOnly
          ? 'Détails de la transaction'
          : editing
            ? 'Modifier la transaction'
            : 'Nouvelle transaction'
      }
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Drag handle mobile */}
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isReadOnly
              ? 'Détails de la transaction'
              : editing
                ? 'Modifier la transaction'
                : 'Nouvelle transaction'}
          </h2>
          <button
            type="button"
            onClick={closeTxModal}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {isReadOnly && (
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
              <Eye size={16} className="text-slate-500 shrink-0" />
              <span>
                Mode observateur (lecture seule) : le propriétaire du portefeuille ne vous a pas
                accordé l’autorisation de modifier ces opérations.
              </span>
            </div>
          )}

          {/* Wallet Selection (displayed first) */}
          <div>
            <label
              htmlFor="tx-wallet-select"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Portefeuille
            </label>
            <div className="flex items-center gap-2">
              {activeWallet && (
                <IconBadge icon={activeWallet.icon} color={activeWallet.color} size="sm" />
              )}
              <select
                id="tx-wallet-select"
                required
                disabled={isReadOnly || isEditingShared}
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {sourceWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.currency})
                    {w.accessRole === 'editor' ? ' · Partagé' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Segmented Type Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
            {(
              [
                { id: 'expense', label: 'Dépense', activeClass: 'bg-rose-600 text-white' },
                { id: 'income', label: 'Revenu', activeClass: 'bg-emerald-600 text-white' },
                {
                  id: 'transfer',
                  label: 'Dettes',
                  activeClass: 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900',
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={isReadOnly}
                onClick={() => setType(t.id)}
                className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                  type === t.id
                    ? t.activeClass
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Large Calculator Amount Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="tx-amount-input"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Montant
            </label>
            <div className={isReadOnly ? 'pointer-events-none opacity-80' : ''}>
              <CalculatorAmountInput
                id="tx-amount-input"
                label="Montant de la transaction"
                value={amountStr}
                onChange={setAmountStr}
                placeholder="0,00"
                suffix={activeCurrency}
                inputClassName={`px-4 py-3.5 text-3xl font-bold ${
                  type === 'income'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : type === 'expense'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                }`}
              />
            </div>
          </div>

          {/* Category + Filtered Subcategory Dropdowns */}
          {type === 'expense' ? (
            <div className="space-y-3">
              {/* Parent Category */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="tx-parent-category-select"
                    className="block text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    Catégorie
                  </label>
                  {hiddenParents.length > 0 && (
                    <button
                      type="button"
                      onClick={showAllParentCategories}
                      className="text-[11px] font-semibold text-brand-600 dark:text-gold-400 hover:underline cursor-pointer"
                    >
                      Afficher tous ({hiddenParents.length})
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                 <div className="relative flex-1 min-w-0">
                    <button
                      type="button"
                      id="tx-parent-category-select"
                      disabled={isReadOnly}
                      onClick={() => setParentDropdownOpen((o) => !o)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-semibold leading-tight text-slate-900 dark:text-slate-100 flex items-center gap-2 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
                    >
                      {getParentCategoryIconSrc(parentCategory) && (
                        <img
                          src={getParentCategoryIconSrc(parentCategory)!}
                          alt=""
                          className="w-6 h-6 object-contain shrink-0"
                        />
                      )}
                      <span className="truncate flex-1 text-left">{parentCategory}</span>
                      <span className="text-slate-400 text-[10px] shrink-0">▼</span>
                    </button>

                    {parentDropdownOpen && (
                      <div className="absolute z-50 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-2xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 shadow-xl py-1">
                        {expenseParentCategories
                          .filter(
                            (groupName) =>
                              !hiddenParents.includes(groupName) || groupName === parentCategory
                          )
                          .map((groupName) => {
                            const iconSrc = getParentCategoryIconSrc(groupName);
                            const selected = groupName === parentCategory;
                            return (
                              <button
                                key={groupName}
                                type="button"
                                onClick={() => {
                                  setParentCategory(groupName);
                                  const firstMatch = visibleCategories.find(
                                    (c) =>
                                      (c.parentCategory || CUSTOM_EXPENSE_PARENT_GROUP) ===
                                      groupName
                                  );
                                  if (firstMatch) {
                                    setCategoryId(firstMatch.id);
                                  }
                                  setParentDropdownOpen(false);
                                }}
                                className={`w-full px-3 py-2.5 flex items-center gap-3 text-left text-xs font-semibold transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-gold-400'
                                    : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                {iconSrc ? (
                                  <img
                                    src={iconSrc}
                                    alt=""
                                    className="w-7 h-7 object-contain shrink-0"
                                  />
                                ) : (
                                  <span className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 shrink-0" />
                                )}
                                <span className="flex-1">{groupName}</span>
                                <span
                                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                    selected ? 'border-teal-600' : 'border-slate-400'
                                  }`}
                                >
                                  {selected && (
                                    <span className="w-2 h-2 rounded-full bg-teal-600" />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  {!isReadOnly && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!hiddenParents.includes(parentCategory)}
                      title={
                        hiddenParents.includes(parentCategory)
                          ? 'Catégorie éteinte (cliquer pour réafficher)'
                          : 'Éteindre cette catégorie (ne plus l’afficher la prochaine fois)'
                      }
                      disabled={!parentCategory}
                      onClick={() => toggleParentVisibility(parentCategory)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                        !hiddenParents.includes(parentCategory)
                          ? 'bg-emerald-500'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          !hiddenParents.includes(parentCategory)
                            ? 'translate-x-6'
                            : 'translate-x-1'
                        }`}
                      />
                    </button>
                  )}

                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCatName('');
                        setQuickCatMode(quickCatMode === 'parent' ? 'none' : 'parent');
                      }}
                      title="Nouvelle catégorie"
                      aria-label="Nouvelle catégorie"
                      className="min-h-[42px] min-w-[42px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <Plus size={18} />
                    </button>
                  )}
                </div>
                {quickCatMode === 'parent' && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#091322] border border-brand-500/60 space-y-2.5 mt-1">
                    <input
                      type="text"
                      autoFocus
                      maxLength={SCHEMA_LIMITS.categoryParentMaxLength}
                      value={quickParentName}
                      onChange={(e) => setQuickParentName(e.target.value)}
                      placeholder="1. Nom de la catégorie (ex: MENUISERIE)"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500"
                    />
                    {quickParentName.trim() && (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          maxLength={SCHEMA_LIMITS.categoryNameMaxLength}
                          value={quickCatName}
                          onChange={(e) => setQuickCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleQuickCreateCategory();
                            }
                          }}
                          placeholder="2. Nom de la sous-catégorie (ex: Achat bois)"
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500"
                        />
                        {previewFormattedSubName && (
                          <p className="text-[11px] text-brand-700 dark:text-gold-400 font-medium">
                            Sera enregistré comme : <span className="font-bold">{previewFormattedSubName}</span>
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickParentName('');
                          setQuickCatName('');
                          setQuickCatMode('none');
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        disabled={creatingCat || !quickParentName.trim() || !quickCatName.trim()}
                        onClick={() => void handleQuickCreateCategory()}
                        className="min-h-[34px] px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        {creatingCat ? 'Ajout...' : 'Ajouter'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Subcategory filtered by the selected parent category */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="tx-category-select"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate"
                  >
                    Sous-catégorie ({parentCategory})
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {filteredExpenseSubcategories.length} choix
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {selectedCategory && (
                    <IconBadge icon={selectedCategory.icon} color={selectedCategory.color} size="sm" />
                  )}
                  <select
                    id="tx-category-select"
                    required
                    disabled={isReadOnly}
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-medium leading-tight text-slate-900 dark:text-slate-100 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {filteredExpenseSubcategories.map((cat) => (
                      <option key={cat.id} value={cat.id} className="text-xs">
                        {formatSubCategoryLabel(cat)}
                      </option>
                    ))}
                  </select>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCatName('');
                        setQuickCatMode(quickCatMode === 'sub' ? 'none' : 'sub');
                      }}
                      title={`Nouvelle sous-catégorie dans ${parentCategory}`}
                      aria-label="Nouvelle sous-catégorie"
                      className="min-h-[42px] min-w-[42px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <Plus size={18} />
                    </button>
                  )}
                </div>
                {quickCatMode === 'sub' && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#091322] border border-brand-500/60 space-y-2 mt-1">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Catégorie sélectionnée : <span className="font-bold text-slate-900 dark:text-slate-100">{parentCategory}</span>
                    </p>
                    <input
                      type="text"
                      autoFocus
                      maxLength={SCHEMA_LIMITS.categoryNameMaxLength}
                      value={quickCatName}
                      onChange={(e) => setQuickCatName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleQuickCreateCategory();
                        }
                      }}
                      placeholder="Nom de la sous-catégorie..."
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500"
                    />
                    {previewFormattedSubName && (
                      <p className="text-[11px] text-brand-700 dark:text-gold-400 font-medium">
                        Sera enregistré comme : <span className="font-bold">{previewFormattedSubName}</span>
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickCatName('');
                          setQuickCatMode('none');
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        disabled={creatingCat || !quickCatName.trim()}
                        onClick={() => void handleQuickCreateCategory()}
                        className="min-h-[34px] px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        {creatingCat ? 'Ajout...' : 'Ajouter'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : type === 'income' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="tx-category-select"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Catégorie
              </label>
              <div className="flex items-center gap-2">
                {selectedCategory && (
                  <IconBadge icon={selectedCategory.icon} color={selectedCategory.color} size="sm" />
                )}
                <select
                  id="tx-category-select"
                  required
                  disabled={isReadOnly}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-medium leading-tight text-slate-900 dark:text-slate-100 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {visibleCategories.map((cat) => (
                    <option key={cat.id} value={cat.id} className="text-xs">
                      {formatSubCategoryLabel(cat)}
                    </option>
                  ))}
                </select>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickCatName('');
                      setQuickCatMode(quickCatMode === 'income' ? 'none' : 'income');
                    }}
                    title="Nouvelle catégorie de revenu"
                    aria-label="Nouvelle catégorie de revenu"
                    className="min-h-[42px] min-w-[42px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Plus size={18} />
                  </button>
                )}
              </div>
              {quickCatMode === 'income' && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    autoFocus
                    maxLength={SCHEMA_LIMITS.categoryNameMaxLength}
                    value={quickCatName}
                    onChange={(e) => setQuickCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleQuickCreateCategory();
                      }
                    }}
                    placeholder="Nom de la nouvelle catégorie..."
                    className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#091322] border border-brand-500 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={creatingCat || !quickCatName.trim()}
                    onClick={() => void handleQuickCreateCategory()}
                    className="min-h-[38px] px-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {creatingCat ? '...' : 'Ajouter'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickCatMode('none')}
                    className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {/* Account / Person who made the transaction (locked to connected account) */}
          <div>
            <label
              htmlFor="tx-author-input"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Compte (auteur de la transaction)
            </label>
            <input
              id="tx-author-input"
              type="text"
              readOnly
              disabled
              value={authorName}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-not-allowed opacity-90"
            />
          </div>

          {/* Date + Shortcuts */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Date</label>
              {!isReadOnly && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDate(todayIso)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      date === todayIso
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Aujourd’hui
                  </button>
                  <button
                    type="button"
                    onClick={() => setDate(yesterdayIso)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      date === yesterdayIso
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Hier
                  </button>
                </div>
              )}
            </div>
            <input
              type="date"
              required
              disabled={isReadOnly}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          {/* Note */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Note (optionnel)
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {note.length}/{SCHEMA_LIMITS.noteMaxLength}
              </span>
            </div>
            <input
              type="text"
              disabled={isReadOnly}
              maxLength={SCHEMA_LIMITS.noteMaxLength}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Supermarché, déjeuner, remboursement..."
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          {/* Photos / Justificatifs (Multi-photo Camera or Gallery) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Photos / Justificatifs (optionnel)
              </span>
              {displayedPhotos.length > 0 && (
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {displayedPhotos.length}/{SCHEMA_LIMITS.maxPhotosPerTransaction} ·{' '}
                  {formatFileSize(totalPhotosSizeBytes)}
                </span>
              )}
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoSelected}
              className="hidden"
            />

            {(loadingPhoto || compressingPhoto) && (
              <div className="p-3.5 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 size={15} className="animate-spin text-brand-600 dark:text-gold-400" />
                <span>
                  {compressingPhoto
                    ? 'Optimisation des photos...'
                    : 'Chargement des photos jointes...'}
                </span>
              </div>
            )}

            {displayedPhotos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {displayedPhotos.map((photo, idx) => (
                  <div
                    key={photo.key}
                    className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-[#F4F6FA] dark:bg-[#091322] group"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      aria-label={`Agrandir ${photo.fileName}`}
                      className="w-full h-full block cursor-pointer"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.fileName}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <ZoomIn size={16} />
                      </span>
                    </button>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemovePhotoAt(photo)}
                        aria-label={`Supprimer ${photo.fileName}`}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {isReadOnly ? (
              displayedPhotos.length === 0 && !loadingPhoto ? (
                <p className="text-xs text-slate-400 dark:text-slate-500 py-1">
                  Aucune photo jointe à cette opération.
                </p>
              ) : null
            ) : remainingPhotoSlots > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-500 hover:bg-brand-50/50 dark:hover:bg-brand-900/30 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Camera size={15} className="text-brand-600 dark:text-gold-400 shrink-0" />
                  <span>Prendre une photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-500 hover:bg-brand-50/50 dark:hover:bg-brand-900/30 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ImagePlus size={15} className="text-brand-600 dark:text-gold-400 shrink-0" />
                  <span>
                    {displayedPhotos.length > 0 ? 'Ajouter d’autres' : 'Ajouter des photos'}
                  </span>
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Limite de {SCHEMA_LIMITS.maxPhotosPerTransaction} photos atteinte.
              </p>
            )}
          </div>

          {/* Accounting Checkbox + Taux de TVA directly below (for Expense & Income) */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {type !== 'transfer' && (
              <>
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <div>
                    <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                      Transaction comptabilisée
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      Inclure dans le filtre et le calcul de comptabilité
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={isAccounted}
                    onChange={(e) => setIsAccounted(e.target.checked)}
                    className="w-5 h-5 rounded accent-brand-600 shrink-0"
                  />
                </label>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Taux de TVA (%)
                    </span>
                    {vatPreviewAmount > 0 && (
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          type === 'expense'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        TVA estimée :{' '}
                        {type === 'expense'
                          ? formatMoney(-vatPreviewAmount, activeCurrency)
                          : formatMoney(vatPreviewAmount, activeCurrency)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {([9, 19] as const).map((rateOption) => {
                      const isChecked = parsedVatRatePreview === rateOption;
                      return (
                        <label
                          key={rateOption}
                          className={`min-h-[44px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2.5 transition-colors ${
                            isReadOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            isChecked
                              ? 'border-brand-600 bg-brand-50/80 dark:bg-brand-950/50 text-brand-700 dark:text-gold-300'
                              : 'border-slate-200 dark:border-slate-700 bg-[#F4F6FA] dark:bg-[#091322] text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span className="text-sm font-semibold tabular-nums">
                            TVA {rateOption === 9 ? '09' : '19'} %
                          </span>
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={isChecked}
                            onChange={() =>
                              setVatRateStr(isChecked ? '' : String(rateOption))
                            }
                            className="w-5 h-5 rounded accent-brand-600 shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>
                  {parsedVatRatePreview > 0 &&
                    parsedVatRatePreview !== 9 &&
                    parsedVatRatePreview !== 19 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Taux actuel enregistré : {parsedVatRatePreview} % (cochez 09 % ou 19 % pour
                        modifier)
                      </p>
                    )}
                </div>
              </>
            )}

            <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Exclure des rapports et budgets
              </span>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={excludeFromReport}
                onChange={(e) => setExcludeFromReport(e.target.checked)}
                className="w-5 h-5 rounded accent-brand-600 shrink-0"
              />
            </label>
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
              {error}
            </p>
          )}

          {/* Actions */}
          <div className="pt-2 pb-2 flex items-center gap-2.5">
            {isReadOnly ? (
              <button
                type="button"
                onClick={closeTxModal}
                className="flex-1 min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer"
              >
                Fermer
              </button>
            ) : (
              <>
                {editing && !confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Supprimer la transaction"
                    className="min-h-[48px] min-w-[48px] rounded-2xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 size={18} />
                  </button>
                )}

                {editing && confirmDelete ? (
                  <div className="flex-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="flex-1 min-h-[48px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      className="flex-1 min-h-[48px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
                    >
                      {deleting ? 'Suppression...' : 'Confirmer'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={saving || compressingPhoto || editableWallets.length === 0}
                    className="flex-1 min-h-[48px] rounded-2xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all cursor-pointer"
                  >
                    {saving
                      ? 'Enregistrement...'
                      : editing
                        ? 'Mettre à jour'
                        : 'Enregistrer la transaction'}
                  </button>
                )}
              </>
            )}
          </div>
        </form>
      </div>

      {/* Fullscreen Lightbox Preview for Attached Photos */}
      {activeLightboxPhoto && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu des photos jointes"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxIndex(null);
          }}
        >
          <div className="w-full max-w-3xl flex items-center justify-between gap-3 mb-3 text-white">
            <span className="text-xs sm:text-sm font-medium truncate tabular-nums">
              {displayedPhotos.length > 1
                ? `${lightboxIndex + 1} / ${displayedPhotos.length} · `
                : ''}
              {activeLightboxPhoto.fileName} · {formatFileSize(activeLightboxPhoto.sizeBytes)}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadLightboxPhoto}
                className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download size={15} />
                Télécharger
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Fermer l’aperçu"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-3xl flex items-center justify-center">
            {displayedPhotos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null
                      ? 0
                      : (prev - 1 + displayedPhotos.length) % displayedPhotos.length
                  )
                }
                aria-label="Photo précédente"
                className="absolute left-1 sm:left-2 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft size={20} />
              </button>
            )}

            <img
              src={activeLightboxPhoto.dataUrl}
              alt={activeLightboxPhoto.fileName}
              className="max-h-[78vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />

            {displayedPhotos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev + 1) % displayedPhotos.length
                  )
                }
                aria-label="Photo suivante"
                className="absolute right-1 sm:right-2 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight size={20} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
