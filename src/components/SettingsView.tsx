import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderArchive,
  Loader2,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Save,
  Sun,
  Trash2,
  Upload,
  UserMinus,
  X,
} from 'lucide-react';
import {
  buildSubCategoryNameWithAbbr,
  CURRENCIES,
  CUSTOM_CATEGORY_ICONS,
  formatMoney,
  formatSubCategoryLabel,
  getAmountColorClass,
  getCategoryAbbreviation,
  WALLET_TYPES,
} from '../constants/categories';
import { useFinance } from '../context/FinanceContext';
import { signOutUser } from '../firebase';
import {
  createCustomCategory,
  deleteCustomCategory,
  exportCategoriesExcel,
  exportFullBackupJson,
  exportSelectedWalletsExcel,
  exportWalletImportTemplateExcel,
  importCustomCategoriesBatch,
  importWalletFromExcel,
  leaveSharedWallet,
  parseCategoriesExcelFile,
  parseWalletExcelFile,
  updateUserPreferences,
  type ParsedCategoriesImport,
  type ParsedWalletImport,
} from '../services/financeService';
import {
  getTransactionPhotoIds,
  SCHEMA_LIMITS,
  type CurrencyCode,
  type Wallet,
  type WalletType,
} from '../types/finance';
import { IconBadge, RenderIcon } from './IconBadge';
import { PendingInvitationsCard } from './PendingInvitationsCard';

const CATEGORY_SVG_ICONS = [
  'alimentation.svg',
  'assurances.svg',
  'ba13.svg',
  'beton-arme.svg',
  'bureau-paperasse.svg',
  'cadeaux-dons.svg',
  'electricite.svg',
  'enduit-platre.svg',
  'etancheite.svg',
  'facade.svg',
  'factures.svg',
  'impots.svg',
  'location-citernes.svg',
  'maconnerie-ciment.svg',
  'menuiserie-bois.svg',
  'menuiserie-metallique.svg',
  'menuiserie-pvc.svg',
  'peinture.svg',
  'plomberie.svg',
  'quincaillerie-divers.svg',
  'revetements-sol-mur.svg',
  'salaire.svg',
  'sante-forme.svg',
  'terrassement.svg',
  'transfert-sortant.svg',
  'transports.svg',
  'travaux-divers.svg',
  'voitures.svg',
] as const;

type ExportScope = 'all' | 'custom';

export function SettingsView() {
  const {
    user,
    profile,
    wallets,
    ownWallets,
    transactions,
    budgets,
    recurringBills,
    customCategories,
    allCategories,
    currency,
    hideBalances,
    toggleHideBalances,
    toggleTheme,
    getCategoryById,
    isWalletOwner,
    openWalletModal,
    showToast,
  } = useFinance();

  const [catCreateMode, setCatCreateMode] = useState<'new_category' | 'existing_parent'>(
    'new_category'
  );
  const [catParentName, setCatParentName] = useState('');
  const [selectedExistingParent, setSelectedExistingParent] = useState('');
  const [catSubName, setCatSubName] = useState('');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [catIcon, setCatIcon] = useState('tag');
  const [addingCat, setAddingCat] = useState(false);
  const [showCatForm, setShowCatForm] = useState(false);
  const [selectedManageParent, setSelectedManageParent] = useState<string>('');
  const [manageCatType, setManageCatType] = useState<'expense' | 'income'>('expense');
const [selectedManageSubId, setSelectedManageSubId] = useState<string>('');
const [deleteTarget, setDeleteTarget] = useState<{
  mode: 'parent' | 'sub';
  label: string;
  id?: string;
} | null>(null);
const [deletingCat, setDeletingCat] = useState(false);

  // Categories Excel import state
  const manageParentCategories = useMemo(
  () =>
    Array.from(
      new Set(
        allCategories
          .filter((c) => c.type === manageCatType)
          .map((c) => (manageCatType === 'income' ? c.name : c.parentCategory || 'AUTRES'))
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'fr')),
  [allCategories, manageCatType]
);

const manageSubcategories = useMemo(
  () =>
    manageCatType === 'income'
      ? []
      : allCategories.filter(
          (c) =>
            c.type === 'expense' &&
            (c.parentCategory || 'AUTRES') === selectedManageParent
        ),
  [allCategories, manageCatType, selectedManageParent]
);

const manageSubcategories = useMemo(
  () =>
    allCategories.filter(
      (c) => (c.parentCategory || 'AUTRES') === selectedManageParent
    ),
  [allCategories, selectedManageParent]
);

const handleConfirmDelete = async () => {
  if (!deleteTarget || !user) return;
  setDeletingCat(true);
  try {
    if (deleteTarget.mode === 'sub' && deleteTarget.id) {
      await deleteCustomCategory(user.uid, deleteTarget.id);
      setSelectedManageSubId('');
      showToast(`Sous-catégorie « ${deleteTarget.label} » supprimée`);
    } else if (deleteTarget.mode === 'parent') {
      const toDelete =
        manageCatType === 'income'
          ? customCategories.filter(
              (c) => c.type === 'income' && c.name === deleteTarget.label
            )
          : customCategories.filter(
              (c) =>
                c.type === 'expense' &&
                (c.parentCategory || 'AUTRES') === deleteTarget.label
            );

      if (toDelete.length === 0) {
        showToast('Aucune catégorie personnalisée à supprimer dans ce groupe');
        setDeleteTarget(null);
        return;
      }
      for (const cat of toDelete) {
        await deleteCustomCategory(user.uid, cat.id);
      }
      setSelectedManageParent('');
      setSelectedManageSubId('');
      showToast(`Catégorie « ${deleteTarget.label} » supprimée`);
    }
    setDeleteTarget(null);
  } catch (err) {
    console.error(err);
    showToast('Erreur lors de la suppression');
  } finally {
    setDeletingCat(false);
  }
};
  const catFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingCatImport, setPendingCatImport] = useState<{
    fileName: string;
    parsed: ParsedCategoriesImport;
  } | null>(null);
  const [importingCats, setImportingCats] = useState(false);

  // Wallet Excel import state
  const walletFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingWalletImport, setPendingWalletImport] = useState<{
    fileName: string;
    parsed: ParsedWalletImport;
  } | null>(null);
  const [importWalletTargetMode, setImportWalletTargetMode] = useState<'new' | 'existing'>('new');
  const [importExistingWalletId, setImportExistingWalletId] = useState('');
  const [importWalletName, setImportWalletName] = useState('');
  const [importWalletType, setImportWalletType] = useState<WalletType>('bank');
  const [importWalletCurrency, setImportWalletCurrency] = useState<CurrencyCode>(currency);
  const [importWalletInitialBalance, setImportWalletInitialBalance] = useState('0');
  const [importWalletIncludeInTotal, setImportWalletIncludeInTotal] = useState(true);
  const [importingWallet, setImportingWallet] = useState(false);

  // Unified Export Modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportScope, setExportScope] = useState<ExportScope>('all');
  const [selectedExportIds, setSelectedExportIds] = useState<string[]>([]);
  const [includeExportPhotos, setIncludeExportPhotos] = useState(true);
  const [exporting, setExporting] = useState(false);

  const defaultAccountName =
    profile?.displayName && profile.displayName !== 'Utilisateur'
      ? profile.displayName
      : user?.displayName && user.displayName !== 'Utilisateur'
        ? user.displayName
        : (profile?.email || user?.email || 'Mon compte').split('@')[0];

  const accountInitials =
    defaultAccountName
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'C';

  const handleCurrencyChange = async (next: CurrencyCode) => {
    if (!user) return;
    try {
      await updateUserPreferences(user.uid, { defaultCurrency: next });
      showToast(`Devise par défaut mise à jour (${next})`);
    } catch {
      showToast('Erreur lors du changement de devise', 'error');
    }
  };

  const handleFullBackupJson = () => {
    try {
      exportFullBackupJson({
        wallets,
        transactions,
        budgets,
        categories: allCategories,
        recurringBills,
      });
      showToast('Sauvegarde JSON complète générée');
    } catch {
      showToast('Impossible de générer la sauvegarde JSON', 'error');
    }
  };

  // Existing parent categories available for the selected type (for creating a sub-category)
  const existingParentCategories = useMemo(() => {
    const map = new Map<string, { label: string; color: string; icon: string }>();
    for (const cat of allCategories) {
      if (cat.type !== catType) continue;
      const parentLabel = (cat.parentCategory && cat.parentCategory.trim()) || cat.name.trim();
      const key = parentLabel.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { label: parentLabel, color: cat.color, icon: cat.icon });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [allCategories, catType]);

  const effectiveExistingParent =
    existingParentCategories.some((p) => p.label === selectedExistingParent)
      ? selectedExistingParent
      : existingParentCategories[0]?.label ?? '';

  const isIncomeCat = catType === 'income';
  const activeParentForPreview = isIncomeCat
    ? ''
    : catCreateMode === 'existing_parent'
      ? effectiveExistingParent
      : catParentName.trim();
  const activeParentAbbr = isIncomeCat ? '' : getCategoryAbbreviation(activeParentForPreview);
  const previewSubCategoryName =
    !isIncomeCat && catSubName.trim()
      ? buildSubCategoryNameWithAbbr(
          catSubName,
          activeParentForPreview,
          SCHEMA_LIMITS.categoryNameMaxLength
        )
      : '';

  const canSubmitCategory = isIncomeCat
    ? Boolean(catParentName.trim())
    : catCreateMode === 'new_category'
      ? Boolean(catParentName.trim())
      : Boolean(effectiveExistingParent && catSubName.trim());

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !canSubmitCategory || addingCat) return;

    if (isIncomeCat) {
      const incomeName = catParentName.trim().slice(0, SCHEMA_LIMITS.categoryNameMaxLength);
      setAddingCat(true);
      try {
        await createCustomCategory(user.uid, {
          name: incomeName,
          type: 'income',
          color: '#16A34A',
          icon: catIcon,
        });
        setCatParentName('');
        setCatSubName('');
        setShowCatForm(false);
        showToast(`Catégorie de revenu "${incomeName}" créée`);
      } catch (err) {
     console.error('Erreur création catégorie dépense:', err);
     const msg = err instanceof Error ? err.message : 'Erreur inconnue';
     showToast(`Erreur: ${msg}`, 'error');
   } finally {
        setAddingCat(false);
      }
      return;
    }

    const isSubMode = catCreateMode === 'existing_parent';
    const resolvedParent = isSubMode ? effectiveExistingParent : catParentName.trim();
    const rawSubName = catSubName.trim();
    const resolvedName =
      isSubMode || rawSubName
        ? buildSubCategoryNameWithAbbr(
            rawSubName,
            resolvedParent,
            SCHEMA_LIMITS.categoryNameMaxLength
          )
        : resolvedParent;

    const matchedParent = existingParentCategories.find(
      (p) => p.label.toLowerCase() === resolvedParent.toLowerCase()
    );
    const defaultColor = matchedParent?.color ?? '#496779';

    setAddingCat(true);
    try {
      await createCustomCategory(user.uid, {
        name: resolvedName,
        parentCategory: resolvedParent,
        type: 'expense',
        color: defaultColor,
        icon: catIcon,
      });
      setCatParentName('');
      setCatSubName('');
      setShowCatForm(false);
      showToast(
        isSubMode || rawSubName
          ? `Sous-catégorie "${resolvedName}" ajoutée dans ${resolvedParent}`
          : `Catégorie "${resolvedParent}" créée`
      );
    } catch {
      showToast('Impossible de créer la catégorie', 'error');
    } finally {
      setAddingCat(false);
    }
  };

  const handleDeleteCategory = async (id: string, name: string) => {
    if (!user) return;
    try {
      await deleteCustomCategory(user.uid, id);
      showToast(`Catégorie "${name}" supprimée`);
    } catch {
      showToast('Impossible de supprimer la catégorie', 'error');
    }
  };

  const handleExportCategoriesExcel = () => {
    const result = exportCategoriesExcel(allCategories, transactions, wallets, getCategoryById);
    showToast(
      result.mode === 'exported'
        ? `${result.count} catégorie${result.count > 1 ? 's' : ''} et sous-catégorie${result.count > 1 ? 's' : ''} exportée${result.count > 1 ? 's' : ''} en Excel`
        : 'Modèle Excel de catégories téléchargé'
    );
  };

  const handleCategoryFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseCategoriesExcelFile(file, allCategories);
      if (parsed.valid.length === 0) {
        if (parsed.skippedDuplicates > 0) {
          showToast('Toutes les catégories du fichier existent déjà', 'error');
        } else {
          showToast('Aucune catégorie valide trouvée dans ce fichier Excel', 'error');
        }
        return;
      }
      setPendingCatImport({ fileName: file.name, parsed });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de lire le fichier Excel',
        'error'
      );
    }
  };

  const handleConfirmCategoryImport = async () => {
    if (!user || !pendingCatImport || importingCats) return;
    setImportingCats(true);
    try {
      const count = await importCustomCategoriesBatch(user.uid, pendingCatImport.parsed.valid);
      setPendingCatImport(null);
      showToast(`${count} catégorie${count > 1 ? 's' : ''} importée${count > 1 ? 's' : ''} avec succès`);
    } catch {
      showToast('Erreur lors de l’importation des catégories', 'error');
    } finally {
      setImportingCats(false);
    }
  };

  const exportTargetWallets = useMemo(
    () =>
      exportScope === 'all'
        ? wallets
        : wallets.filter((w) => selectedExportIds.includes(w.id)),
    [exportScope, wallets, selectedExportIds]
  );

  const exportPhotoCount = useMemo(() => {
    const ids = new Set(exportTargetWallets.map((w) => w.id));
    return transactions.reduce((sum, tx) => {
      if (!ids.has(tx.walletId) && !(tx.toWalletId && ids.has(tx.toWalletId))) {
        return sum;
      }
      return sum + getTransactionPhotoIds(tx).length;
    }, 0);
  }, [exportTargetWallets, transactions]);

  const openExportModal = () => {
    if (wallets.length === 0) {
      showToast('Créez au moins un portefeuille avant d’exporter', 'error');
      return;
    }
    setExportScope('all');
    setSelectedExportIds(wallets.map((w) => w.id));
    setIncludeExportPhotos(true);
    setExportModalOpen(true);
  };

  const closeExportModal = () => {
    if (exporting) return;
    setExportModalOpen(false);
  };

  const toggleWalletSelection = (walletId: string) => {
    setSelectedExportIds((prev) =>
      prev.includes(walletId) ? prev.filter((id) => id !== walletId) : [...prev, walletId]
    );
  };

  const handleConfirmExport = async () => {
    if (exporting) return;
    if (exportTargetWallets.length === 0) {
      showToast('Sélectionnez au moins un portefeuille à exporter', 'error');
      return;
    }

    setExporting(true);
    try {
      const result = await exportSelectedWalletsExcel(
        exportTargetWallets,
        wallets,
        transactions,
        budgets,
        recurringBills,
        getCategoryById,
        defaultAccountName,
        {
          includePhotos: includeExportPhotos,
          autoDownload: true,
        }
      );

      setExportModalOpen(false);
      if (result.mode === 'zip') {
        showToast(
          `Archive (.zip) téléchargée : Excel (Transactions, Comptabilité, TVA) + photos (${result.photoCount})`
        );
      } else {
        showToast(
          exportScope === 'all'
            ? 'Export Excel complet (Transactions, Comptabilité, TVA) téléchargé'
            : exportTargetWallets.length === 1
              ? `Export Excel complet de "${exportTargetWallets[0].name}" téléchargé`
              : `Export Excel complet de ${exportTargetWallets.length} portefeuilles téléchargé`
        );
      }
    } catch {
      showToast('Erreur lors de la préparation de l’export Excel', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleWalletFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseWalletExcelFile(
        file,
        allCategories,
        currency,
        defaultAccountName
      );
      if (parsed.transactions.length === 0) {
        showToast('Aucune transaction valide trouvée dans ce fichier Excel', 'error');
        return;
      }
      setImportWalletTargetMode('new');
      setImportExistingWalletId(ownWallets[0]?.id ?? '');
      setImportWalletName(parsed.suggestedWalletName);
      setImportWalletType(parsed.suggestedWalletType);
      setImportWalletCurrency(parsed.suggestedCurrency);
      setImportWalletInitialBalance(String(parsed.suggestedInitialBalance));
      setImportWalletIncludeInTotal(true);
      setPendingWalletImport({ fileName: file.name, parsed });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de lire le fichier Excel du portefeuille',
        'error'
      );
    }
  };

  const handleDownloadWalletTemplate = () => {
    exportWalletImportTemplateExcel(currency, defaultAccountName);
    showToast('Modèle Excel de portefeuille téléchargé');
  };

  const handleConfirmWalletImport = async () => {
    if (!user || !pendingWalletImport || importingWallet) return;
    if (importWalletTargetMode === 'new' && !importWalletName.trim()) {
      showToast('Veuillez saisir un nom pour le portefeuille', 'error');
      return;
    }
    if (importWalletTargetMode === 'existing' && !importExistingWalletId) {
      showToast('Veuillez sélectionner un portefeuille existant', 'error');
      return;
    }

    setImportingWallet(true);
    try {
      const initBal = parseFloat(importWalletInitialBalance.replace(',', '.')) || 0;
      const res = await importWalletFromExcel(user.uid, pendingWalletImport.parsed, {
        targetMode: importWalletTargetMode,
        existingWalletId:
          importWalletTargetMode === 'existing' ? importExistingWalletId : undefined,
        walletName: importWalletName.trim() || 'Portefeuille importé',
        walletType: importWalletType,
        walletCurrency: importWalletCurrency,
        initialBalance: initBal,
        includeInTotal: importWalletIncludeInTotal,
      });
      setPendingWalletImport(null);
      const catSuffix =
        res.createdCategoriesCount > 0
          ? ` et ${res.createdCategoriesCount} catégorie${res.createdCategoriesCount > 1 ? 's' : ''}`
          : '';
      showToast(
        `Portefeuille importé : ${res.importedCount} opération${res.importedCount > 1 ? 's' : ''}${catSuffix}`
      );
    } catch {
      showToast('Erreur lors de l’importation du portefeuille', 'error');
    } finally {
      setImportingWallet(false);
    }
  };

  const [selectedSettingsWalletId, setSelectedSettingsWalletId] = useState<string>('');
const [walletActionConfirm, setWalletActionConfirm] = useState<Wallet | null>(null);
  const [leavingWalletId, setLeavingWalletId] = useState<string | null>(null);

  const handleLeaveSharedWallet = async (w: Wallet) => {
    if (!user || leavingWalletId) return;
    setLeavingWalletId(w.id);
    try {
      await leaveSharedWallet(user.uid, w);
      showToast(`Vous avez quitté le portefeuille « ${w.name} »`);
    } catch {
      showToast('Impossible de quitter ce portefeuille', 'error');
    } finally {
      setLeavingWalletId(null);
    }
  };

  const isDark = profile?.theme === 'dark';

  return (
    <div className="space-y-6">
      <PendingInvitationsCard />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Wallets & Custom Categories */}
        <div className="lg:col-span-7 space-y-5">
          {/* Wallets Management */}
          <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Portefeuilles
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Gérez ou importez vos portefeuilles depuis un fichier Excel (.xlsx)
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  ref={walletFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleWalletFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => walletFileInputRef.current?.click()}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/50 dark:hover:bg-brand-800/60 text-brand-700 dark:text-gold-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload size={14} />
                  Importer Excel
                </button>
                <button
                  type="button"
                  onClick={() => openWalletModal(null)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={15} />
                  Ajouter
                </button>
              </div>
            </div>

              {wallets.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
                Aucun portefeuille créé.
              </p>
            ) : (
              (() => {
                const effectiveWalletId =
                  selectedSettingsWalletId &&
                  wallets.some((w) => w.id === selectedSettingsWalletId)
                    ? selectedSettingsWalletId
                    : wallets[0]?.id || '';
                const selectedWallet =
                  wallets.find((w) => w.id === effectiveWalletId) || null;
                const owned = selectedWallet ? isWalletOwner(selectedWallet.id) : false;

                return (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <select
                        value={effectiveWalletId}
                        onChange={(e) => setSelectedSettingsWalletId(e.target.value)}
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                            {!isWalletOwner(w.id) ? ' (Partagé)' : ''}
                          </option>
                        ))}
                      </select>

                      {owned ? (
                        <button
                          type="button"
                          onClick={() => selectedWallet && openWalletModal(selectedWallet)}
                          aria-label={`Modifier ${selectedWallet?.name}`}
                          className="min-h-[44px] min-w-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1A2D] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        >
                          <Pencil size={16} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!selectedWallet || leavingWalletId === selectedWallet.id}
                          onClick={() =>
                            selectedWallet && setWalletActionConfirm(selectedWallet)
                          }
                          aria-label={`Quitter ${selectedWallet?.name}`}
                          title="Quitter le portefeuille partagé"
                          className="min-h-[44px] px-3.5 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                        >
                          <UserMinus size={15} />
                          <span>Quitter</span>
                        </button>
                      )}
                    </div>

                    {selectedWallet && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 px-1 truncate">
                        {owned
                          ? `${selectedWallet.currency} · ${
                              selectedWallet.includeInTotal
                                ? 'Inclus dans le total'
                                : 'Exclu du total'
                            }`
                          : `Partagé par ${selectedWallet.ownerName || 'Propriétaire'} · ${
                              selectedWallet.accessRole === 'editor'
                                ? 'Peut modifier'
                                : 'Observateur'
                            }`}
                      </p>
                    )}
                  </div>
                );
              })()
            )}
          </section>

          {/* Custom Categories */}
          <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Catégories personnalisées
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Créez, importez ou exportez vos catégories via Excel (.xlsx)
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  ref={catFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleCategoryFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => catFileInputRef.current?.click()}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/50 dark:hover:bg-brand-800/60 text-brand-700 dark:text-gold-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload size={14} />
                  Importer Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportCategoriesExcel}
                  title="Exporter toutes les catégories et sous-catégories de tous les portefeuilles en Excel"
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={14} />
                  Exporter Excel
                </button>
                <button
                  type="button"
                  onClick={() => setShowCatForm((v) => !v)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={15} />
                  {showCatForm ? 'Fermer' : 'Créer'}
                </button>
              </div>
            </div>

            {showCatForm && (
              <form
                onSubmit={handleAddCategory}
                className="p-4 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] space-y-4"
              >
                {/* Type selector first: Dépense (with optional sub-category) vs Revenu (no sub-category) */}
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Type
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setCatType('expense');
                        setSelectedExistingParent('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        catType === 'expense'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Dépense
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCatType('income');
                        setCatCreateMode('new_category');
                        setSelectedExistingParent('');
                        setCatSubName('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        catType === 'income'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Revenu
                    </button>
                  </div>
                </div>

                {isIncomeCat ? (
                  /* Income category: flat category only, no sub-category */
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Nom de la catégorie de revenu
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={SCHEMA_LIMITS.categoryNameMaxLength}
                      value={catParentName}
                      onChange={(e) => setCatParentName(e.target.value)}
                      placeholder="Ex: Acompte, Avance client, Caution..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>
                ) : (
                  <>
                    {/* Mode switcher for Expenses: Nouvelle catégorie vs Sous-catégorie d'une catégorie existante */}
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                        Mode de création
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setCatCreateMode('new_category')}
                          className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            catCreateMode === 'new_category'
                              ? 'bg-brand-600 text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Nouvelle catégorie
                        </button>
                        <button
                          type="button"
                          onClick={() => setCatCreateMode('existing_parent')}
                          className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            catCreateMode === 'existing_parent'
                              ? 'bg-brand-600 text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Sous-catégorie
                        </button>
                      </div>
                    </div>

                    {/* Step 1: Catégorie (new OR pick existing) -> Step 2: Sous-catégorie */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {catCreateMode === 'new_category' ? (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Catégorie
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={SCHEMA_LIMITS.categoryParentMaxLength}
                            value={catParentName}
                            onChange={(e) => setCatParentName(e.target.value)}
                            placeholder="Ex: GROS ŒUVRE, MATÉRIAUX..."
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Catégorie existante
                          </label>
                          <select
                            required
                            value={effectiveExistingParent}
                            onChange={(e) => setSelectedExistingParent(e.target.value)}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                          >
                            {existingParentCategories.map((p) => (
                              <option key={p.label} value={p.label} className="text-xs">
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {catCreateMode === 'existing_parent'
                            ? 'Sous-catégorie'
                            : 'Sous-catégorie (optionnel)'}
                        </label>
                        <div className="flex items-center rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-brand-500 overflow-hidden">
                          <input
                            type="text"
                            required={catCreateMode === 'existing_parent'}
                            maxLength={SCHEMA_LIMITS.categoryNameMaxLength}
                            value={catSubName}
                            onChange={(e) => setCatSubName(e.target.value)}
                            placeholder={
                              catCreateMode === 'existing_parent'
                                ? 'Ex: ACHAT SABLE, LOCATION...'
                                : 'Laisser vide si identique'
                            }
                            className="w-full min-h-[42px] px-3 py-2 bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                          {activeParentAbbr && (
                            <span className="pr-3 text-[11px] font-bold text-brand-700 dark:text-gold-400 whitespace-nowrap select-none">
                              ({activeParentAbbr})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {previewSubCategoryName && (
                      <div className="rounded-xl bg-white dark:bg-[#0E1A2D] border border-brand-200/80 dark:border-brand-800/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">
                          Nom enregistré :
                        </span>
                        <span className="font-semibold text-brand-800 dark:text-gold-300 truncate">
                          {previewSubCategoryName}
                        </span>
                      </div>
                    )}
                  </>
                )}

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Icône
                  </span>
                  <div className="grid grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1">
                    {CATEGORY_SVG_ICONS.map((filename) => {
                     const iconValue = `./category-icons/${encodeURIComponent(filename)}`;
                      const isSelected = catIcon === iconValue;
                      return (
                        <button
                          key={filename}
                          type="button"
                          onClick={() => setCatIcon(iconValue)}
                          title={filename.replace('.svg', '')}
                          className={`w-10 h-10 rounded-xl flex items-center justify-center p-1.5 border transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/50 ring-2 ring-brand-500/40'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1A2D] hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <img
                            src={iconValue}
                            alt={filename.replace('.svg', '')}
                            className="w-7 h-7 object-contain"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={addingCat || !canSubmitCategory}
                  className="w-full min-h-[44px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {addingCat
                    ? 'Enregistrement...'
                    : !isIncomeCat && catCreateMode === 'existing_parent'
                      ? 'Enregistrer la sous-catégorie'
                      : 'Enregistrer la catégorie'}
                </button>
              </form>
            )}
{/* Gestion & suppression des catégories / sous-catégories */}
<div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-700 space-y-3">
  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
    Gérer / Supprimer une catégorie
  </h4>

  {/* Sélecteur Dépenses / Revenus */}
  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 rounded-xl">
    <button
      type="button"
      onClick={() => {
        setManageCatType('expense');
        setSelectedManageParent('');
        setSelectedManageSubId('');
      }}
      className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
        manageCatType === 'expense'
          ? 'bg-rose-600 text-white'
          : 'text-slate-600 dark:text-slate-400'
      }`}
    >
      Dépenses
    </button>
    <button
      type="button"
      onClick={() => {
        setManageCatType('income');
        setSelectedManageParent('');
        setSelectedManageSubId('');
      }}
      className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
        manageCatType === 'income'
          ? 'bg-emerald-600 text-white'
          : 'text-slate-600 dark:text-slate-400'
      }`}
    >
      Revenus
    </button>
  </div>

  {/* Liste déroulante 1 : Catégorie (dépense ou revenu) */}
  <div className="flex items-center gap-2">
    <select
      value={selectedManageParent}
      onChange={(e) => {
        setSelectedManageParent(e.target.value);
        setSelectedManageSubId('');
      }}
      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
    >
      <option value="">
        {manageCatType === 'income'
          ? '— Choisir une catégorie de revenu —'
          : '— Choisir une catégorie de dépense —'}
      </option>
      {manageParentCategories.map((parentName) => (
        <option key={parentName} value={parentName}>
          {parentName}
        </option>
      ))}
    </select>

    <button
      type="button"
      disabled={!selectedManageParent}
      onClick={() =>
        setDeleteTarget({
          mode: 'parent',
          label: selectedManageParent,
        })
      }
      className="min-h-[42px] px-3.5 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer"
    >
      <Trash2 className="w-3.5 h-3.5" />
      <span>Supprimer</span>
    </button>
  </div>

  {/* Liste déroulante 2 : Sous-catégorie (uniquement pour les dépenses) */}
  {manageCatType === 'expense' && (
    <div className="flex items-center gap-2">
      <select
        value={selectedManageSubId}
        disabled={!selectedManageParent || manageSubcategories.length === 0}
        onChange={(e) => setSelectedManageSubId(e.target.value)}
        className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <option value="">
          {selectedManageParent
            ? '— Choisir une sous-catégorie —'
            : '— Sélectionner d’abord une catégorie —'}
        </option>
        {manageSubcategories.map((sub) => (
          <option key={sub.id} value={sub.id}>
            {sub.name}
          </option>
        ))}
      </select>

      <button
        type="button"
        disabled={!selectedManageSubId}
        onClick={() => {
          const sub = manageSubcategories.find((c) => c.id === selectedManageSubId);
          if (!sub) return;
          setDeleteTarget({
            mode: 'sub',
            label: sub.name,
            id: sub.id,
          });
        }}
        className="min-h-[42px] px-3.5 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Supprimer</span>
      </button>
    </div>
  )}
</div>
            
{/* Fenêtre de confirmation */}
{deleteTarget && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
        Confirmer la suppression
      </h3>
      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        {deleteTarget.mode === 'parent' ? (
          <>
            Voulez-vous vraiment supprimer la catégorie{' '}
            <strong className="text-red-600">{deleteTarget.label}</strong> ainsi que
            toutes ses sous-catégories personnalisées ?
          </>
        ) : (
          <>
            Voulez-vous vraiment supprimer la sous-catégorie{' '}
            <strong className="text-red-600">{deleteTarget.label}</strong> ?
          </>
        )}
      </p>
      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          disabled={deletingCat}
          onClick={() => setDeleteTarget(null)}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          Annuler
        </button>
        <button
          type="button"
          disabled={deletingCat}
          onClick={handleConfirmDelete}
          className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
        >
          {deletingCat ? 'Suppression...' : 'Supprimer'}
        </button>
      </div>
    </div>
  </div>
)}
            {walletActionConfirm && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
        Quitter le portefeuille
      </h3>
      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        Voulez-vous vraiment quitter le portefeuille partagé{' '}
        <strong className="text-amber-600">{walletActionConfirm.name}</strong> ?
      </p>
      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          disabled={leavingWalletId === walletActionConfirm.id}
          onClick={() => setWalletActionConfirm(null)}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          Annuler
        </button>
        <button
          type="button"
          disabled={leavingWalletId === walletActionConfirm.id}
          onClick={async () => {
            await handleLeaveSharedWallet(walletActionConfirm);
            setWalletActionConfirm(null);
            setSelectedSettingsWalletId('');
          }}
          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
        >
          {leavingWalletId === walletActionConfirm.id ? 'Traitement...' : 'Quitter'}
        </button>
      </div>
    </div>
  </div>
)}
       </section>
        </div>

        {/* Right Column: Account, Preferences & Export */}
        <div className="lg:col-span-5 space-y-5">
          {/* Profile Card */}
          <section className="bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-brand-600 text-white font-bold text-lg flex items-center justify-center shrink-0 ring-2 ring-gold-500/40">
                {accountInitials}
              </div>
              <div className="min-w-0">
                <p className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {defaultAccountName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {profile?.email || user?.email}
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {/* Default Currency */}
              <div className="py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Devise par défaut
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Affichage des totaux et nouveaux portefeuilles
                  </p>
                </div>
                <select
                  aria-label="Devise par défaut"
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>

              {/* Theme Toggle */}
              <div className="py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Apparence
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isDark ? 'Thème sombre activé' : 'Thème clair activé'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isDark ? <Sun size={15} /> : <Moon size={15} />}
                  {isDark ? 'Clair' : 'Sombre'}
                </button>
              </div>

              {/* Privacy Hide Balances */}
              <div className="py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Mode discret
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Masquer les montants à l’écran
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleHideBalances}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {hideBalances ? <Eye size={15} /> : <EyeOff size={15} />}
                  {hideBalances ? 'Afficher' : 'Masquer'}
                </button>
              </div>

              {/* Sauvegarde complète (JSON) */}
              <div className="py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Sauvegarder mes données
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Exporter une copie de secours complète (.json) vers Drive, WhatsApp ou e-mail
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleFullBackupJson}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                >
                  <Save size={15} />
                  JSON
                </button>
              </div>

              {/* Importer un portefeuille (Excel) */}
              <div className="py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Importer un portefeuille
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Importer dépenses, revenus, catégories, TVA et statut comptable depuis Excel
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadWalletTemplate}
                    title="Télécharger un modèle Excel prêt à remplir"
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Download size={14} />
                    <span className="hidden sm:inline">Modèle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => walletFileInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/50 dark:hover:bg-brand-800/60 text-brand-700 dark:text-gold-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload size={15} />
                    Importer
                  </button>
                </div>
              </div>

              {/* Exporter mes données — Un seul bouton "Exporter" */}
              <div className="py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Exporter mes données
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Excel complet (Transactions, Comptabilité, TVA) et dossier des photos jointes
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openExportModal}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet size={15} />
                  Exporter
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => signOutUser()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut size={16} />
              Se déconnecter
            </button>
          </section>
        </div>
      </div>

      {/* Export Selection Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Exporter mes données en Excel"
          onClick={(e) => {
            if (e.target === e.currentTarget && !exporting) closeExportModal();
          }}
        >
          <div className="w-full sm:max-w-md max-h-[90vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={18} className="text-brand-600 dark:text-gold-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Exporter en Excel (.xlsx)
                </h2>
              </div>
              <button
                type="button"
                disabled={exporting}
                onClick={closeExportModal}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choisissez d’exporter tous vos portefeuilles ou uniquement ceux que vous souhaitez
                inclure.
              </p>

              {/* Choice Cards: All Wallets vs Custom Selection */}
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => setExportScope('all')}
                  className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    exportScope === 'all'
                      ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-950/50'
                      : 'border-slate-200 dark:border-slate-700 bg-[#F4F6FA] dark:bg-[#091322]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Tous les portefeuilles ({wallets.length})
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      3 feuilles Excel : Transactions (détails complets), Comptabilité et TVA
                    </p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      exportScope === 'all'
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {exportScope === 'all' && <Check size={12} />}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportScope('custom')}
                  className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    exportScope === 'custom'
                      ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-950/50'
                      : 'border-slate-200 dark:border-slate-700 bg-[#F4F6FA] dark:bg-[#091322]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Sélectionner des portefeuilles
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Choisissez un ou plusieurs portefeuilles précis à extraire
                    </p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      exportScope === 'custom'
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {exportScope === 'custom' && <Check size={12} />}
                  </span>
                </button>
              </div>

              {/* Wallet Checkboxes when custom selection is active */}
              {exportScope === 'custom' && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Portefeuilles sélectionnés ({selectedExportIds.length}/{wallets.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedExportIds(
                          selectedExportIds.length === wallets.length
                            ? []
                            : wallets.map((w) => w.id)
                        )
                      }
                      className="text-xs font-semibold text-brand-700 dark:text-gold-400 hover:underline cursor-pointer"
                    >
                      {selectedExportIds.length === wallets.length
                        ? 'Tout désélectionner'
                        : 'Tout sélectionner'}
                    </button>
                  </div>

                  <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                    {wallets.map((w) => {
                      const checked = selectedExportIds.includes(w.id);
                      const txCount = transactions.filter(
                        (tx) => tx.walletId === w.id || tx.toWalletId === w.id
                      ).length;

                      return (
                        <label
                          key={w.id}
                          className={`p-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            checked
                              ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-[#F4F6FA] dark:bg-[#091322]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleWalletSelection(w.id)}
                              className="w-4 h-4 rounded accent-brand-600 shrink-0"
                            />
                            <IconBadge icon={w.icon} color={w.color} size="sm" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {w.name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {txCount} opération{txCount > 1 ? 's' : ''} · {w.currency}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold tabular-nums shrink-0 ${getAmountColorClass(
                              w.balance
                            )}`}
                          >
                            {formatMoney(w.balance, w.currency, { hidden: hideBalances })}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Attached Photos Folder Option */}
              <div className="pt-1">
                {exportPhotoCount > 0 ? (
                  <label className="p-3.5 rounded-2xl border border-brand-200 dark:border-brand-800/70 bg-brand-50/60 dark:bg-brand-950/40 flex items-start justify-between gap-3 cursor-pointer">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FolderArchive
                        size={17}
                        className="text-brand-600 dark:text-gold-400 shrink-0 mt-0.5"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Inclure le dossier des photos jointes ({exportPhotoCount} photo
                          {exportPhotoCount > 1 ? 's' : ''})
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          Génère une archive .zip contenant le fichier Excel (.xlsx) et le dossier «
                          photos/ » référencé dans chaque ligne.
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={exporting}
                      checked={includeExportPhotos}
                      onChange={(e) => setIncludeExportPhotos(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded accent-brand-600 shrink-0"
                    />
                  </label>
                ) : (
                  <div className="p-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Camera size={14} className="shrink-0 text-slate-400" />
                    <span>
                      Aucune photo jointe sur cette sélection (fichier Excel .xlsx direct).
                    </span>
                  </div>
                )}
              </div>

              {/* Delivery Mode: Download only */}
              <div className="space-y-2 pt-1">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Mode d’exportation et de partage
                </span>
                <div className="p-3.5 rounded-2xl border border-brand-600 bg-brand-50/80 dark:bg-brand-950/50 text-brand-700 dark:text-gold-300 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Download size={18} className="shrink-0" />
                    <div>
                      <p className="text-xs font-semibold">Télécharger</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                        Enregistrement direct sur votre appareil
                      </p>
                    </div>
                  </div>
                  <span className="w-5 h-5 rounded-full border-2 border-brand-600 bg-brand-600 text-white flex items-center justify-center shrink-0">
                    <Check size={12} />
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={exporting}
                onClick={closeExportModal}
                className="min-h-[46px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={exporting || (exportScope === 'custom' && selectedExportIds.length === 0)}
                onClick={handleConfirmExport}
                className="flex-1 min-h-[46px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {exporting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Téléchargement...
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    {exportScope === 'all'
                      ? exportPhotoCount > 0 && includeExportPhotos
                        ? 'Télécharger Excel + photos'
                        : 'Télécharger l’export'
                      : `Télécharger (${selectedExportIds.length})`}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Categories Excel Import Preview Modal */}
      {pendingCatImport && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Importer des catégories depuis Excel"
          onClick={(e) => {
            if (e.target === e.currentTarget && !importingCats) setPendingCatImport(null);
          }}
        >
          <div className="w-full sm:max-w-md max-h-[88vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet size={18} className="text-brand-600 dark:text-gold-400 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Importer des catégories
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {pendingCatImport.fileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={importingCats}
                onClick={() => setPendingCatImport(null)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                <strong className="font-semibold text-brand-700 dark:text-gold-400 tabular-nums">
                  {pendingCatImport.parsed.valid.length}
                </strong>{' '}
                catégorie{pendingCatImport.parsed.valid.length > 1 ? 's' : ''} prête
                {pendingCatImport.parsed.valid.length > 1 ? 's' : ''} à être importée
                {pendingCatImport.parsed.valid.length > 1 ? 's' : ''}
                {pendingCatImport.parsed.skippedDuplicates > 0
                  ? ` · ${pendingCatImport.parsed.skippedDuplicates} doublon${pendingCatImport.parsed.skippedDuplicates > 1 ? 's' : ''} ignoré${pendingCatImport.parsed.skippedDuplicates > 1 ? 's' : ''}`
                  : ''}
                {pendingCatImport.parsed.truncated ? ' (limité à 200 par import)' : ''}
              </p>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F4F6FA]/70 dark:bg-[#091322]/70 max-h-64 overflow-y-auto px-3">
                {pendingCatImport.parsed.valid.map((cat, idx) => (
                  <div
                    key={`${cat.type}-${cat.name}-${idx}`}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconBadge icon={cat.icon} color={cat.color} size="sm" />
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {cat.name}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        cat.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {cat.type === 'income' ? 'Revenu' : 'Dépense'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={importingCats}
                onClick={() => setPendingCatImport(null)}
                className="min-h-[46px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={importingCats}
                onClick={handleConfirmCategoryImport}
                className="flex-1 min-h-[46px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Upload size={16} />
                {importingCats
                  ? 'Importation...'
                  : `Importer (${pendingCatImport.parsed.valid.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wallet Excel Import Preview Modal */}
      {pendingWalletImport && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Importer un portefeuille depuis Excel"
          onClick={(e) => {
            if (e.target === e.currentTarget && !importingWallet) setPendingWalletImport(null);
          }}
        >
          <div className="w-full sm:max-w-lg max-h-[90vh] bg-white dark:bg-[#0E1A2D] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

            <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet size={18} className="text-brand-600 dark:text-gold-400 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Importer un portefeuille
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {pendingWalletImport.fileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={importingWallet}
                onClick={() => setPendingWalletImport(null)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Target Mode: Nouveau portefeuille vs Portefeuille existant */}
              {ownWallets.length > 0 && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setImportWalletTargetMode('new')}
                    className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      importWalletTargetMode === 'new'
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Nouveau portefeuille
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportWalletTargetMode('existing')}
                    className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      importWalletTargetMode === 'existing'
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Portefeuille existant
                  </button>
                </div>
              )}

              {importWalletTargetMode === 'new' ? (
                <div className="p-3.5 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Nom du portefeuille
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={SCHEMA_LIMITS.walletNameMaxLength}
                      value={importWalletName}
                      onChange={(e) => setImportWalletName(e.target.value)}
                      placeholder="Ex: Chantier Résidence A"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Type
                      </label>
                      <select
                        value={importWalletType}
                        onChange={(e) => setImportWalletType(e.target.value as WalletType)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        {WALLET_TYPES.map((t) => (
                          <option key={t.type} value={t.type}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Devise
                      </label>
                      <select
                        value={importWalletCurrency}
                        onChange={(e) => setImportWalletCurrency(e.target.value as CurrencyCode)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Solde initial
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={importWalletInitialBalance}
                        onChange={(e) => setImportWalletInitialBalance(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-0.5 cursor-pointer">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Inclure dans le solde total
                    </span>
                    <input
                      type="checkbox"
                      checked={importWalletIncludeInTotal}
                      onChange={(e) => setImportWalletIncludeInTotal(e.target.checked)}
                      className="w-4 h-4 rounded accent-brand-600"
                    />
                  </label>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Portefeuille de destination
                  </label>
                  <select
                    value={importExistingWalletId}
                    onChange={(e) => setImportExistingWalletId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#0E1A2D] border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {ownWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/70 dark:border-slate-800">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Opérations
                  </span>
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums mt-0.5 block">
                    {pendingWalletImport.parsed.transactions.length}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {pendingWalletImport.parsed.expenseCount} dép. ·{' '}
                    {pendingWalletImport.parsed.incomeCount} rev.
                    {pendingWalletImport.parsed.transferCount > 0
                      ? ` · ${pendingWalletImport.parsed.transferCount} dettes`
                      : ''}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/70 dark:border-slate-800">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Revenus / Dépenses
                  </span>
                  <span className="font-bold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 block truncate">
                    {formatMoney(pendingWalletImport.parsed.totalIncome, importWalletCurrency, {
                      showSign: true,
                    })}
                  </span>
                  <span className="font-bold text-xs text-rose-600 dark:text-rose-400 tabular-nums block truncate">
                    {pendingWalletImport.parsed.totalExpense > 0
                      ? formatMoney(-pendingWalletImport.parsed.totalExpense, importWalletCurrency)
                      : formatMoney(0, importWalletCurrency)}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-[#F4F6FA] dark:bg-[#091322] border border-slate-200/70 dark:border-slate-800 col-span-2 sm:col-span-1">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Comptabilité
                  </span>
                  <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 tabular-nums mt-0.5 block">
                    {pendingWalletImport.parsed.accountedCount} comptabilisée
                    {pendingWalletImport.parsed.accountedCount > 1 ? 's' : ''}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums block">
                    {pendingWalletImport.parsed.unaccountedCount} non comptabilisée
                    {pendingWalletImport.parsed.unaccountedCount > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              {pendingWalletImport.parsed.newCategories.length > 0 && (
                <p className="text-xs text-brand-700 dark:text-gold-300 bg-brand-50/70 dark:bg-brand-950/40 border border-brand-200/80 dark:border-brand-800/70 rounded-xl px-3 py-2">
                  <strong className="font-semibold">
                    {pendingWalletImport.parsed.newCategories.length}
                  </strong>{' '}
                  nouvelle{pendingWalletImport.parsed.newCategories.length > 1 ? 's' : ''}{' '}
                  catégorie / sous-catégorie
                  {pendingWalletImport.parsed.newCategories.length > 1 ? 's' : ''} sera
                  {pendingWalletImport.parsed.newCategories.length > 1 ? 'ont' : ''} créée
                  {pendingWalletImport.parsed.newCategories.length > 1 ? 's' : ''} automatiquement.
                </p>
              )}

              {pendingWalletImport.parsed.truncated && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Import limité aux 300 premières opérations du fichier.
                </p>
              )}

              {/* Preview List (first 25 transactions) */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Aperçu ({Math.min(25, pendingWalletImport.parsed.transactions.length)} sur{' '}
                  {pendingWalletImport.parsed.transactions.length})
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F4F6FA]/70 dark:bg-[#091322]/70 max-h-56 overflow-y-auto px-3">
                  {pendingWalletImport.parsed.transactions.slice(0, 25).map((tx, idx) => (
                    <div
                      key={`${tx.date}-${idx}`}
                      className="py-2 flex items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {tx.type === 'transfer'
                            ? 'Dettes'
                            : tx.subCategoryLabel || tx.categoryLabel}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {tx.date}
                          {tx.type !== 'transfer' ? ` · ${tx.categoryLabel}` : ''}
                          {tx.vatRate > 0 ? ` · TVA ${tx.vatRate}%` : ''}
                          {tx.type !== 'transfer'
                            ? tx.isAccounted
                              ? ' · Comptabilisé'
                              : ' · Non compt.'
                            : ''}
                        </p>
                      </div>
                      <span
                        className={`font-bold tabular-nums shrink-0 ${
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : tx.type === 'expense'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {tx.type === 'income'
                          ? formatMoney(tx.amount, importWalletCurrency, { showSign: true })
                          : tx.type === 'expense'
                            ? formatMoney(-tx.amount, importWalletCurrency)
                            : formatMoney(tx.amount, importWalletCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={importingWallet}
                onClick={() => setPendingWalletImport(null)}
                className="min-h-[46px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={
                  importingWallet ||
                  (importWalletTargetMode === 'new' && !importWalletName.trim())
                }
                onClick={handleConfirmWalletImport}
                className="flex-1 min-h-[46px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {importingWallet ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Importation...
                  </>
                ) : (
                  <>
                    <Upload size={16} />
                    Importer ({pendingWalletImport.parsed.transactions.length})
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
