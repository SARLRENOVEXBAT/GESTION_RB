import { addMonths, addWeeks, addYears, format, parseISO } from 'date-fns';
import type { User } from 'firebase/auth';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  buildSubCategoryNameWithAbbr,
  COLOR_PALETTE,
  CUSTOM_CATEGORY_ICONS,
  CUSTOM_EXPENSE_PARENT_GROUP,
  formatSubCategoryLabel,
  WALLET_TYPES,
} from '../constants/categories';
import {
  db,
  handleFirestoreError,
  isOfflineOrUnavailableError,
  OperationType,
} from '../firebase';
import {
  ALLOWED_CURRENCIES,
  getTransactionPhotoIds,
  SCHEMA_LIMITS,
  type Budget,
  type Category,
  type CurrencyCode,
  type RecurringBill,
  type RecurringFrequency,
  type Transaction,
  type TransactionPhoto,
  type TransactionType,
  type UserProfile,
  type Wallet,
  type WalletInvitation,
  type WalletMember,
  type WalletMemberRole,
  type WalletType,
} from '../types/finance';
import {
  buildExportPhotoFileName,
  dataUrlToBase64,
  type CompressedPhotoResult,
} from '../utils/imageUtils';
function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function sanitizeAmount(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num * 100) / 100;
  return Math.min(Math.max(rounded, -SCHEMA_LIMITS.maxAmount), SCHEMA_LIMITS.maxAmount);
}

function sanitizePositiveAmount(value: number): number {
  const num = sanitizeAmount(Math.abs(value));
  if (num <= 0) {
    throw new Error('Le montant doit être supérieur à zéro.');
  }
  return num;
}

export function sanitizeVatRate(value?: number): number {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return 0;
  const num = Math.round(Number(value) * 100) / 100;
  return Math.min(Math.max(num, 0), SCHEMA_LIMITS.maxVatRate);
}

/**
- Calcule le montant de TVA pour une transaction :
- - mode 'ttc' (défaut) : le montant saisi inclut la TVA -> TVA = Montant × Taux / (100 + Taux)
- - mode 'ht' : le montant saisi est hors taxe -> TVA = Montant × Taux / 100
 */
export function computeVatAmount(
  amount: number,
  vatRate?: number,
  mode: 'ttc' | 'ht' = 'ttc'
): number {
  const rate = sanitizeVatRate(vatRate);
  if (rate <= 0 || amount <= 0) return 0;
  const raw = mode === 'ht' ? (amount * rate) / 100 : (amount * rate) / (100 + rate);
  return Math.round(raw * 100) / 100;
}

/**
- Calcule le montant Hors Taxes (HT) pour une transaction :
- - mode 'ttc' (défaut) : le montant saisi inclut la TVA -> HT = Montant − TVA
- - mode 'ht' : le montant saisi est déjà hors taxe -> HT = Montant
 */
export function computeHtAmount(
  amount: number,
  vatRate?: number,
  mode: 'ttc' | 'ht' = 'ttc'
): number {
  if (amount <= 0) return 0;
  if (mode === 'ht') return Math.round(amount * 100) / 100;
  const vat = computeVatAmount(amount, vatRate, 'ttc');
  return Math.round((amount - vat) * 100) / 100;
}

function sanitizeCurrency(code: string): CurrencyCode {
  return (ALLOWED_CURRENCIES.includes(code as CurrencyCode) ? code : 'EUR') as CurrencyCode;
}

function sanitizeHexColor(color: string, fallback = '#16A34A'): string {
  return SCHEMA_LIMITS.hexColorPattern.test(color) ? color : fallback;
}

const DRIVE_UPLOAD_URL =
  'https://script.google.com/macros/s/AKfycbw3_Z7QGO9um8dp6HmeAzvkcwii7qWN9su70T-QW-_acLlBREPiP3J1RnmNZAXzOpQcdg/exec';

async function uploadPhotoToGoogleDrive(
  upload: CompressedPhotoResult
): Promise<string> {
  const response = await fetch(DRIVE_UPLOAD_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      base64: upload.dataUrl,
      mimeType: upload.mimeType || 'image/jpeg',
      fileName: upload.fileName || `facture_${Date.now()}.jpg`,
    }),
  });
  if (!response.ok) {
    throw new Error(`Erreur Google Drive (${response.status})`);
  }
  const result = (await response.json()) as {
    ok?: boolean;
    url?: string;
    error?: string;
  };
  if (!result.ok || !result.url) {
    throw new Error(
      result.error || "Impossible d'enregistrer la photo sur Google Drive."
    );
  }
  return result.url;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const fallbackProfile: UserProfile = {
    userId: user.uid,
    displayName:
      clampString(user.displayName || 'Utilisateur', SCHEMA_LIMITS.displayNameMaxLength) ||
      'Utilisateur',
    email: clampString(user.email || 'user@moneyflow.app', SCHEMA_LIMITS.emailMaxLength),
    defaultCurrency: 'EUR' as CurrencyCode,
    theme: 'light' as const,
    hideBalances: false,
    hasSeededDemo: false,
    createdAt: undefined,
    updatedAt: undefined,
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const profileData = {
      userId: fallbackProfile.userId,
      displayName: fallbackProfile.displayName,
      email: fallbackProfile.email,
      defaultCurrency: fallbackProfile.defaultCurrency,
      theme: fallbackProfile.theme,
      hideBalances: fallbackProfile.hideBalances,
      hasSeededDemo: fallbackProfile.hasSeededDemo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, profileData);
    return fallbackProfile;
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      console.warn(
        `Firestore temporarily offline while checking profile (${path}); using local fallback until reconnected.`
      );
      return fallbackProfile;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'defaultCurrency' | 'theme' | 'hideBalances'>>
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) {
    payload.displayName = clampString(updates.displayName, SCHEMA_LIMITS.displayNameMaxLength) || 'Utilisateur';
  }
  if (updates.defaultCurrency !== undefined) {
    payload.defaultCurrency = sanitizeCurrency(updates.defaultCurrency);
  }
  if (updates.theme !== undefined) {
    payload.theme = updates.theme === 'dark' ? 'dark' : 'light';
  }
  if (updates.hideBalances !== undefined) {
    payload.hideBalances = Boolean(updates.hideBalances);
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface WalletInput {
  name: string;
  type: WalletType;
  currency: CurrencyCode;
  initialBalance: number;
  balance?: number;
  color: string;
  icon: string;
  includeInTotal: boolean;
}

export async function createWallet(uid: string, input: WalletInput): Promise<string> {
  const id = generateId('w');
  const path = `users/${uid}/wallets/${id}`;
  const initial = sanitizeAmount(input.initialBalance);
  const data = {
    userId: uid,
    name: clampString(input.name, SCHEMA_LIMITS.walletNameMaxLength) || 'Portefeuille',
    type: input.type,
    currency: sanitizeCurrency(input.currency),
    balance: initial,
    initialBalance: initial,
    color: sanitizeHexColor(input.color, '#16A34A'),
    icon: clampString(input.icon || 'wallet', SCHEMA_LIMITS.iconMaxLength),
    includeInTotal: Boolean(input.includeInTotal),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'wallets', id), data);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWallet(uid: string, walletId: string, input: WalletInput): Promise<void> {
  const path = `users/${uid}/wallets/${walletId}`;
  const initial = sanitizeAmount(input.initialBalance);
  const balance = input.balance !== undefined ? sanitizeAmount(input.balance) : initial;
  try {
    await updateDoc(doc(db, 'users', uid, 'wallets', walletId), {
      name: clampString(input.name, SCHEMA_LIMITS.walletNameMaxLength) || 'Portefeuille',
      type: input.type,
      currency: sanitizeCurrency(input.currency),
      balance,
      initialBalance: initial,
      color: sanitizeHexColor(input.color, '#16A34A'),
      icon: clampString(input.icon || 'wallet', SCHEMA_LIMITS.iconMaxLength),
      includeInTotal: Boolean(input.includeInTotal),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWallet(uid: string, walletId: string): Promise<void> {
  const path = `users/${uid}/wallets/${walletId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wallets', walletId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface TransactionInput {
  walletId: string;
  toWalletId?: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  note: string;
  date: string;
  excludeFromReport: boolean;
  isAccounted?: boolean;
  authorName?: string;
  vatRate?: number;
  photoUpload?: CompressedPhotoResult | null;
  photoUploads?: CompressedPhotoResult[];
  removePhoto?: boolean;
  removedPhotoIds?: string[];
}

function getWalletDeltas(tx: Pick<TransactionInput, 'type' | 'walletId' | 'toWalletId' | 'amount'>): Record<string, number> {
  const deltas: Record<string, number> = {};
  if (tx.type === 'expense') {
    deltas[tx.walletId] = (deltas[tx.walletId] || 0) - tx.amount;
  } else if (tx.type === 'income') {
    deltas[tx.walletId] = (deltas[tx.walletId] || 0) + tx.amount;
  } else if (tx.type === 'transfer' && tx.toWalletId) {
    deltas[tx.walletId] = (deltas[tx.walletId] || 0) - tx.amount;
    deltas[tx.toWalletId] = (deltas[tx.toWalletId] || 0) + tx.amount;
  }
  return deltas;
}

export async function createTransaction(
  walletOwnerId: string,
  input: TransactionInput,
  actorUid?: string
): Promise<string> {
  const id = generateId('tx');
  const path = `users/${walletOwnerId}/wallets/${input.walletId}/transactions/${id}`;
  const amount = sanitizePositiveAmount(input.amount);

  if (input.type === 'transfer' && input.toWalletId && input.toWalletId === input.walletId) {
    throw new Error('Veuillez choisir un portefeuille de destination différent.');
  }

  const batch = writeBatch(db);
  const txRef = doc(db, 'users', walletOwnerId, 'wallets', input.walletId, 'transactions', id);

  const payload: Record<string, unknown> = {
    userId: walletOwnerId,
    walletId: input.walletId,
    type: input.type,
    amount,
    categoryId: input.type === 'transfer' ? 'transfer' : clampString(input.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
    note: clampString(input.note || '', SCHEMA_LIMITS.noteMaxLength),
    date: input.date,
    excludeFromReport: Boolean(input.excludeFromReport),
    isAccounted: input.type === 'transfer' ? false : Boolean(input.isAccounted),
    authorName: clampString(input.authorName || '', SCHEMA_LIMITS.authorNameMaxLength),
    vatRate: input.type === 'transfer' ? 0 : sanitizeVatRate(input.vatRate),
    createdByUid: actorUid || walletOwnerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.type === 'transfer' && input.toWalletId) {
    payload.toWalletId = input.toWalletId;
  }

  const uploadsToSave: CompressedPhotoResult[] = [];
  if (Array.isArray(input.photoUploads) && input.photoUploads.length > 0) {
    uploadsToSave.push(...input.photoUploads);
  } else if (input.photoUpload) {
    uploadsToSave.push(input.photoUpload);
  }

  const cappedUploads = uploadsToSave.slice(0, SCHEMA_LIMITS.maxPhotosPerTransaction);
  if (cappedUploads.length > 0) {
    const photoIds: string[] = [];
    const photoNames: string[] = [];
    for (const upload of cappedUploads) {
      const photoId = generateId('ph');
      const cleanPhotoName =
        clampString(upload.fileName, SCHEMA_LIMITS.photoNameMaxLength) || 'photo.jpg';
      photoIds.push(photoId);
      photoNames.push(cleanPhotoName);

      const photoRef = doc(
        db,
        'users',
        walletOwnerId,
        'wallets',
        input.walletId,
        'transactionPhotos',
        photoId
      );
      let storedDataUrl = upload.dataUrl;
      try {
        storedDataUrl = await uploadPhotoToGoogleDrive(upload);
      } catch (err) {
        console.warn('Upload Drive échoué, repli base64 Firestore :', err);
      }

      batch.set(photoRef, {
        ownerId: walletOwnerId,
        walletId: input.walletId,
        transactionId: id,
        fileName: cleanPhotoName,
        mimeType: upload.mimeType,
        dataUrl: storedDataUrl,
        sizeBytes: storedDataUrl.startsWith('http') ? 0 : upload.sizeBytes,
        createdByUid: actorUid || walletOwnerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    payload.photoId = photoIds[0];
    payload.photoName = photoNames[0];
    payload.photoIds = photoIds;
    payload.photoNames = photoNames;
  }

  batch.set(txRef, payload);

  const deltas = getWalletDeltas({ ...input, amount });
  for (const [walletId, delta] of Object.entries(deltas)) {
    if (delta !== 0) {
      batch.update(doc(db, 'users', walletOwnerId, 'wallets', walletId), {
        balance: increment(delta),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  walletOwnerId: string,
  oldTx: Transaction,
  newInput: TransactionInput,
  actorUid?: string
): Promise<void> {
  const isLegacy = oldTx.storageLocation === 'legacy';
  const path = isLegacy
    ? `users/${walletOwnerId}/transactions/${oldTx.id}`
    : `users/${walletOwnerId}/wallets/${oldTx.walletId}/transactions/${oldTx.id}`;
  const amount = sanitizePositiveAmount(newInput.amount);

  if (newInput.type === 'transfer' && newInput.toWalletId && newInput.toWalletId === newInput.walletId) {
    throw new Error('Veuillez choisir un portefeuille de destination différent.');
  }

  const oldPhotoIds = getTransactionPhotoIds(oldTx);
  const oldPhotoNameMap = new Map<string, string>();
  oldPhotoIds.forEach((pid, idx) => {
    const nameFromArray =
      Array.isArray(oldTx.photoNames) && typeof oldTx.photoNames[idx] === 'string'
        ? oldTx.photoNames[idx]
        : '';
    oldPhotoNameMap.set(pid, nameFromArray || (idx === 0 ? oldTx.photoName || '' : '') || 'photo.jpg');
  });

  const removedSet = new Set<string>(newInput.removedPhotoIds ?? []);
  if (newInput.removePhoto) {
    oldPhotoIds.forEach((pid) => removedSet.add(pid));
  }

  const survivingOldPhotoIds = oldPhotoIds.filter((pid) => !removedSet.has(pid));
  const walletChanged = newInput.walletId !== oldTx.walletId;

  let migratedPhotos: TransactionPhoto[] = [];
  if (walletChanged && survivingOldPhotoIds.length > 0) {
    migratedPhotos = await getTransactionPhotos(walletOwnerId, oldTx.walletId, survivingOldPhotoIds);
  }
  const migratedMap = new Map(migratedPhotos.map((p) => [p.id, p]));

  const batch = writeBatch(db);

  for (const pid of oldPhotoIds) {
    if (removedSet.has(pid)) {
      batch.delete(
        doc(db, 'users', walletOwnerId, 'wallets', oldTx.walletId, 'transactionPhotos', pid)
      );
    }
  }

  const nextPhotoIds: string[] = [];
  const nextPhotoNames: string[] = [];
  for (const pid of survivingOldPhotoIds) {
    if (walletChanged) {
      const migrated = migratedMap.get(pid);
      if (migrated) {
        const cleanName =
          clampString(migrated.fileName, SCHEMA_LIMITS.photoNameMaxLength) || 'photo.jpg';
        batch.set(
          doc(db, 'users', walletOwnerId, 'wallets', newInput.walletId, 'transactionPhotos', pid),
          {
            ownerId: walletOwnerId,
            walletId: newInput.walletId,
            transactionId: oldTx.id,
            fileName: cleanName,
            mimeType: migrated.mimeType,
            dataUrl: migrated.dataUrl,
            sizeBytes: migrated.sizeBytes,
            createdByUid: actorUid || walletOwnerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
        batch.delete(
          doc(db, 'users', walletOwnerId, 'wallets', oldTx.walletId, 'transactionPhotos', pid)
        );
        nextPhotoIds.push(pid);
        nextPhotoNames.push(cleanName);
      }
    } else {
      nextPhotoIds.push(pid);
      nextPhotoNames.push(
        clampString(oldPhotoNameMap.get(pid) || 'photo.jpg', SCHEMA_LIMITS.photoNameMaxLength) ||
          'photo.jpg'
      );
    }
  }

  const newUploads: CompressedPhotoResult[] = [];
  if (Array.isArray(newInput.photoUploads) && newInput.photoUploads.length > 0) {
    newUploads.push(...newInput.photoUploads);
  } else if (newInput.photoUpload) {
    newUploads.push(newInput.photoUpload);
  }

  const remainingSlots = Math.max(0, SCHEMA_LIMITS.maxPhotosPerTransaction - nextPhotoIds.length);
  for (const upload of newUploads.slice(0, remainingSlots)) {
    const newPhotoId = generateId('ph');
    const cleanPhotoName =
      clampString(upload.fileName, SCHEMA_LIMITS.photoNameMaxLength) || 'photo.jpg';
    nextPhotoIds.push(newPhotoId);
    nextPhotoNames.push(cleanPhotoName);

    let storedDataUrl = upload.dataUrl;
    try {
      storedDataUrl = await uploadPhotoToGoogleDrive(upload);
    } catch (err) {
      console.warn('Upload Drive échoué, repli base64 Firestore :', err);
    }

    batch.set(
      doc(db, 'users', walletOwnerId, 'wallets', newInput.walletId, 'transactionPhotos', newPhotoId),
      {
        ownerId: walletOwnerId,
        walletId: newInput.walletId,
        transactionId: oldTx.id,
        fileName: cleanPhotoName,
        mimeType: upload.mimeType,
        dataUrl: storedDataUrl,
        sizeBytes: storedDataUrl.startsWith('http') ? 0 : upload.sizeBytes,
        createdByUid: actorUid || walletOwnerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
    );
  }

  const nextPhotoId = nextPhotoIds[0] || '';
  const nextPhotoName = nextPhotoNames[0] || '';

  const commonFields: Record<string, unknown> = {
    toWalletId: newInput.type === 'transfer' ? newInput.toWalletId || '' : '',
    type: newInput.type,
    amount,
    categoryId: newInput.type === 'transfer' ? 'transfer' : clampString(newInput.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
    note: clampString(newInput.note || '', SCHEMA_LIMITS.noteMaxLength),
    date: newInput.date,
    excludeFromReport: Boolean(newInput.excludeFromReport),
    isAccounted: newInput.type === 'transfer' ? false : Boolean(newInput.isAccounted),
    authorName: clampString(newInput.authorName ?? oldTx.authorName ?? '', SCHEMA_LIMITS.authorNameMaxLength),
    vatRate: newInput.type === 'transfer' ? 0 : sanitizeVatRate(newInput.vatRate),
    photoId: nextPhotoId,
    photoName: nextPhotoName,
    photoIds: nextPhotoIds,
    photoNames: nextPhotoNames,
    updatedAt: serverTimestamp(),
  };

  if (isLegacy) {
    const txRef = doc(db, 'users', walletOwnerId, 'transactions', oldTx.id);
    batch.update(txRef, {
      walletId: newInput.walletId,
      ...commonFields,
    });
  } else if (!walletChanged) {
    const txRef = doc(db, 'users', walletOwnerId, 'wallets', oldTx.walletId, 'transactions', oldTx.id);
    batch.update(txRef, commonFields);
  } else {
    const oldRef = doc(db, 'users', walletOwnerId, 'wallets', oldTx.walletId, 'transactions', oldTx.id);
    const newRef = doc(db, 'users', walletOwnerId, 'wallets', newInput.walletId, 'transactions', oldTx.id);
    batch.delete(oldRef);
    const movedPayload: Record<string, unknown> = {
      userId: walletOwnerId,
      walletId: newInput.walletId,
      type: commonFields.type,
      amount: commonFields.amount,
      categoryId: commonFields.categoryId,
      note: commonFields.note,
      date: commonFields.date,
      excludeFromReport: commonFields.excludeFromReport,
      isAccounted: commonFields.isAccounted,
      authorName: commonFields.authorName,
      vatRate: commonFields.vatRate,
      createdByUid: actorUid || walletOwnerId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (nextPhotoIds.length > 0) {
      movedPayload.photoId = nextPhotoId;
      movedPayload.photoName = nextPhotoName;
      movedPayload.photoIds = nextPhotoIds;
      movedPayload.photoNames = nextPhotoNames;
    }
    if (newInput.type === 'transfer' && newInput.toWalletId) {
      movedPayload.toWalletId = newInput.toWalletId;
    }
    batch.set(newRef, movedPayload);
  }

  const oldDeltas = getWalletDeltas(oldTx);
  const newDeltas = getWalletDeltas({ ...newInput, amount });
  const combined: Record<string, number> = {};

  for (const [wId, d] of Object.entries(oldDeltas)) {
    combined[wId] = (combined[wId] || 0) - d;
  }
  for (const [wId, d] of Object.entries(newDeltas)) {
    combined[wId] = (combined[wId] || 0) + d;
  }

  for (const [wId, delta] of Object.entries(combined)) {
    const rounded = Math.round(delta * 100) / 100;
    if (rounded !== 0) {
      batch.update(doc(db, 'users', walletOwnerId, 'wallets', wId), {
        balance: increment(rounded),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTransactionAccounted(
  walletOwnerId: string,
  tx: Transaction,
  isAccounted: boolean
): Promise<void> {
  const isLegacy = tx.storageLocation === 'legacy';
  const path = isLegacy
    ? `users/${walletOwnerId}/transactions/${tx.id}`
    : `users/${walletOwnerId}/wallets/${tx.walletId}/transactions/${tx.id}`;
  const ref = isLegacy
    ? doc(db, 'users', walletOwnerId, 'transactions', tx.id)
    : doc(db, 'users', walletOwnerId, 'wallets', tx.walletId, 'transactions', tx.id);
  try {
    await updateDoc(ref, {
      isAccounted: Boolean(isAccounted),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(
  walletOwnerId: string,
  tx: Transaction,
  existingWalletIds: Set<string>
): Promise<void> {
  const isLegacy = tx.storageLocation === 'legacy';
  const path = isLegacy
    ? `users/${walletOwnerId}/transactions/${tx.id}`
    : `users/${walletOwnerId}/wallets/${tx.walletId}/transactions/${tx.id}`;
  const batch = writeBatch(db);
  const ref = isLegacy
    ? doc(db, 'users', walletOwnerId, 'transactions', tx.id)
    : doc(db, 'users', walletOwnerId, 'wallets', tx.walletId, 'transactions', tx.id);
  batch.delete(ref);

  const photoIdsToDelete = getTransactionPhotoIds(tx);
  if (photoIdsToDelete.length > 0 && existingWalletIds.has(tx.walletId)) {
    for (const pid of photoIdsToDelete) {
      batch.delete(
        doc(db, 'users', walletOwnerId, 'wallets', tx.walletId, 'transactionPhotos', pid)
      );
    }
  }

  const deltas = getWalletDeltas(tx);
  for (const [wId, delta] of Object.entries(deltas)) {
    if (delta !== 0 && existingWalletIds.has(wId)) {
      batch.update(doc(db, 'users', walletOwnerId, 'wallets', wId), {
        balance: increment(-delta),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getTransactionPhoto(
  walletOwnerId: string,
  walletId: string,
  photoId: string
): Promise<TransactionPhoto | null> {
  if (!photoId) return null;
  const path = `users/${walletOwnerId}/wallets/${walletId}/transactionPhotos/${photoId}`;
  try {
    const snap = await getDoc(
      doc(db, 'users', walletOwnerId, 'wallets', walletId, 'transactionPhotos', photoId)
    );
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<TransactionPhoto, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getTransactionPhotos(
  walletOwnerId: string,
  walletId: string,
  photoIds: string[]
): Promise<TransactionPhoto[]> {
  if (!photoIds || photoIds.length === 0) return [];
  const results = await Promise.all(
    photoIds.map((pid) =>
      getTransactionPhoto(walletOwnerId, walletId, pid).catch(() => null)
    )
  );
  return results.filter((p): p is TransactionPhoto => p !== null);
}

export async function fetchPhotosForTransactions(
  transactions: Transaction[],
  wallets: Wallet[]
): any {
  const result = new Map<string, TransactionPhoto>();
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const walletTargets = new Map<string, { ownerId: string; walletId: string; neededPhotoIds: Set<string> }>();
  for (const tx of transactions) {
    const pids = getTransactionPhotoIds(tx);
    if (pids.length === 0) continue;
    const ownerId = walletMap.get(tx.walletId)?.userId || tx.userId;
    const key = `${ownerId}__${tx.walletId}`;
    const existing = walletTargets.get(key);
    if (existing) {
      pids.forEach((pid) => existing.neededPhotoIds.add(pid));
    } else {
      walletTargets.set(key, {
        ownerId,
        walletId: tx.walletId,
        neededPhotoIds: new Set(pids),
      });
    }
  }

  for (const target of walletTargets.values()) {
    const colPath = `users/${target.ownerId}/wallets/${target.walletId}/transactionPhotos`;
    try {
      const snap = await getDocs(
        query(collection(db, colPath), where('walletId', '==', target.walletId), limit(300))
      );
      for (const d of snap.docs) {
        if (target.neededPhotoIds.has(d.id)) {
          result.set(d.id, {
            id: d.id,
            ...(d.data() as Omit<TransactionPhoto, 'id'>),
          });
        }
      }
      for (const neededId of target.neededPhotoIds) {
        if (!result.has(neededId)) {
          const photo = await getTransactionPhoto(target.ownerId, target.walletId, neededId);
          if (photo) result.set(photo.id, photo);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  }

  return result;
}

export async function migrateLegacyWalletTransactions(
  ownerUid: string,
  walletId: string,
  legacyTxs: Transaction[]
): Promise<void> {
  const targets = legacyTxs.filter(
    (tx) => tx.storageLocation === 'legacy' && tx.walletId === walletId
  );
  if (targets.length === 0) return;

  const path = `users/${ownerUid}/wallets/${walletId}/transactions`;
  const chunkSize = 150;
  try {
    for (let i = 0; i < targets.length; i += chunkSize) {
      const chunk = targets.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const tx of chunk) {
        const destRef = doc(db, 'users', ownerUid, 'wallets', walletId, 'transactions', tx.id);
        const payload: Record<string, unknown> = {
          userId: ownerUid,
          walletId: tx.walletId,
          type: tx.type,
          amount: sanitizePositiveAmount(tx.amount),
          categoryId: clampString(tx.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
          note: clampString(tx.note || '', SCHEMA_LIMITS.noteMaxLength),
          date: tx.date,
          excludeFromReport: Boolean(tx.excludeFromReport),
          isAccounted: tx.type === 'transfer' ? false : Boolean(tx.isAccounted),
          authorName: clampString(tx.authorName || '', SCHEMA_LIMITS.authorNameMaxLength),
          vatRate: tx.type === 'transfer' ? 0 : sanitizeVatRate(tx.vatRate),
          createdByUid: ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const legacyPhotoIds = getTransactionPhotoIds(tx);
        if (legacyPhotoIds.length > 0) {
          const legacyNames =
            Array.isArray(tx.photoNames) && tx.photoNames.length === legacyPhotoIds.length
              ? tx.photoNames.map((n) => clampString(n || 'photo.jpg', SCHEMA_LIMITS.photoNameMaxLength))
              : legacyPhotoIds.map((_, idx) =>
                  clampString(
                    idx === 0 ? tx.photoName || 'photo.jpg' : 'photo.jpg',
                    SCHEMA_LIMITS.photoNameMaxLength
                  )
                );
          payload.photoId = legacyPhotoIds[0];
          payload.photoName = legacyNames[0];
          payload.photoIds = legacyPhotoIds.slice(0, SCHEMA_LIMITS.maxPhotosPerTransaction);
          payload.photoNames = legacyNames.slice(0, SCHEMA_LIMITS.maxPhotosPerTransaction);
        }
        if (tx.type === 'transfer' && tx.toWalletId) {
          payload.toWalletId = tx.toWalletId;
        }
        batch.set(destRef, payload);
        batch.delete(doc(db, 'users', ownerUid, 'transactions', tx.id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendWalletInvitation(params: {
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  wallet: Wallet;
  inviteeEmail: string;
  role: WalletMemberRole;
  legacyTransactions: Transaction[];
}): Promise<string> {
  const cleanEmail = params.inviteeEmail.trim().toLowerCase();
  const cleanOwnerEmail = params.ownerEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > SCHEMA_LIMITS.emailMaxLength) {
    throw new Error('Veuillez saisir une adresse e-mail valide.');
  }
  if (cleanEmail === cleanOwnerEmail) {
    throw new Error('Vous ne pouvez pas vous inviter vous-même.');
  }

  await migrateLegacyWalletTransactions(params.ownerUid, params.wallet.id, params.legacyTransactions);

  const id = generateId('inv');
  const path = `walletInvitations/${id}`;

  try {
    await setDoc(doc(db, 'walletInvitations', id), {
      ownerId: params.ownerUid,
      ownerName: clampString(params.ownerName || 'Propriétaire', SCHEMA_LIMITS.displayNameMaxLength) || 'Propriétaire',
      ownerEmail: clampString(cleanOwnerEmail, SCHEMA_LIMITS.emailMaxLength),
      walletId: params.wallet.id,
      walletName: clampString(params.wallet.name, SCHEMA_LIMITS.walletNameMaxLength) || 'Portefeuille',
      walletCurrency: sanitizeCurrency(params.wallet.currency),
      walletColor: sanitizeHexColor(params.wallet.color, '#16A34A'),
      walletIcon: clampString(params.wallet.icon || 'wallet', SCHEMA_LIMITS.iconMaxLength) || 'wallet',
      inviteeEmail: cleanEmail,
      inviteeUid: '',
      inviteeName: '',
      role: params.role === 'editor' ? 'editor' : 'viewer',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptWalletInvitation(
  invitation: WalletInvitation,
  user: User,
  displayName: string
): Promise<void> {
  const cleanName = clampString(displayName || user.displayName || 'Collaborateur', SCHEMA_LIMITS.displayNameMaxLength) || 'Collaborateur';
  const cleanEmail = clampString((user.email || invitation.inviteeEmail).toLowerCase(), SCHEMA_LIMITS.emailMaxLength);
  const sharedRefId = `${invitation.ownerId}__${invitation.walletId}`.slice(0, SCHEMA_LIMITS.idMaxLength);

  const batch = writeBatch(db);
  batch.update(doc(db, 'walletInvitations', invitation.id), {
    status: 'accepted',
    inviteeUid: user.uid,
    inviteeName: cleanName,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', invitation.ownerId, 'wallets', invitation.walletId, 'members', user.uid), {
    ownerId: invitation.ownerId,
    walletId: invitation.walletId,
    memberUid: user.uid,
    memberEmail: cleanEmail,
    memberName: cleanName,
    role: invitation.role,
    invitationId: invitation.id,
    invitedBy: invitation.ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', user.uid, 'sharedWallets', sharedRefId), {
    userId: user.uid,
    ownerId: invitation.ownerId,
    ownerName: clampString(invitation.ownerName, SCHEMA_LIMITS.displayNameMaxLength) || 'Propriétaire',
    walletId: invitation.walletId,
    invitationId: invitation.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `walletInvitations/${invitation.id}`);
  }
}

export async function declineWalletInvitation(invitationId: string): Promise<void> {
  const path = `walletInvitations/${invitationId}`;
  try {
    await updateDoc(doc(db, 'walletInvitations', invitationId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateWalletMemberRole(
  ownerUid: string,
  walletId: string,
  member: WalletMember,
  nextRole: WalletMemberRole
): Promise<void> {
  const path = `users/${ownerUid}/wallets/${walletId}/members/${member.memberUid}`;
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', ownerUid, 'wallets', walletId, 'members', member.memberUid), {
    role: nextRole,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'walletInvitations', member.invitationId), {
    role: nextRole,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePendingInvitationRole(
  invitationId: string,
  nextRole: WalletMemberRole
): Promise<void> {
  const path = `walletInvitations/${invitationId}`;
  try {
    await updateDoc(doc(db, 'walletInvitations', invitationId), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeWalletMember(
  ownerUid: string,
  walletId: string,
  member: WalletMember
): Promise<void> {
  const path = `users/${ownerUid}/wallets/${walletId}/members/${member.memberUid}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', ownerUid, 'wallets', walletId, 'members', member.memberUid));
  batch.update(doc(db, 'walletInvitations', member.invitationId), {
    status: 'revoked',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cancelWalletInvitation(invitationId: string): Promise<void> {
  const path = `walletInvitations/${invitationId}`;
  try {
    await updateDoc(doc(db, 'walletInvitations', invitationId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveSharedWallet(uid: string, wallet: Wallet): Promise<void> {
  const sharedRefId = wallet.sharedRefId || `${wallet.userId}__${wallet.id}`.slice(0, SCHEMA_LIMITS.idMaxLength);
  const path = `users/${uid}/sharedWallets/${sharedRefId}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', wallet.userId, 'wallets', wallet.id, 'members', uid));
  batch.delete(doc(db, 'users', uid, 'sharedWallets', sharedRefId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeStaleSharedWalletRef(uid: string, refId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'sharedWallets', refId));
  } catch {
    // Non-fatal cleanup
  }
}

export interface BudgetInput {
  categoryId: string;
  walletId: string;
  amount: number;
  month: string; // YYYY-MM
}

export async function createBudget(uid: string, input: BudgetInput): Promise<string> {
  const id = generateId('b');
  const path = `users/${uid}/budgets/${id}`;
  const amount = sanitizePositiveAmount(input.amount);

  try {
    await setDoc(doc(db, 'users', uid, 'budgets', id), {
      userId: uid,
      categoryId: clampString(input.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
      walletId: input.walletId || 'all',
      amount,
      month: input.month,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBudget(uid: string, budgetId: string, input: BudgetInput): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  const amount = sanitizePositiveAmount(input.amount);

  try {
    await updateDoc(doc(db, 'users', uid, 'budgets', budgetId), {
      categoryId: clampString(input.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
      walletId: input.walletId || 'all',
      amount,
      month: input.month,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBudget(uid: string, budgetId: string): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CategoryInput {
  name: string;
  parentCategory?: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
}

export async function createCustomCategory(uid: string, input: CategoryInput): Promise<string> {
  const id = generateId('cat');
  const path = `users/${uid}/categories/${id}`;
  const cleanParent = input.parentCategory
    ? clampString(input.parentCategory, SCHEMA_LIMITS.categoryParentMaxLength)
    : '';
  try {
    await setDoc(doc(db, 'users', uid, 'categories', id), {
      userId: uid,
      name: clampString(input.name, SCHEMA_LIMITS.categoryNameMaxLength) || 'Catégorie',
      ...(cleanParent ? { parentCategory: cleanParent } : {}),
      type: input.type,
      icon: clampString(input.icon || 'tag', SCHEMA_LIMITS.iconMaxLength),
      color: sanitizeHexColor(input.color, '#496779'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomCategory(uid: string, categoryId: string): Promise<void> {
  const path = `users/${uid}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importCustomCategoriesBatch(
  uid: string,
  items: CategoryInput[]
): Promise<number> {
  if (items.length === 0) return 0;
  const path = `users/${uid}/categories`;
  const capped = items.slice(0, 200);
  const chunkSize = 100;

  try {
    for (let i = 0; i < capped.length; i += chunkSize) {
      const chunk = capped.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = generateId('cat');
        const cleanName = clampString(item.name, SCHEMA_LIMITS.categoryNameMaxLength);
        if (!cleanName) continue;
        const cleanParent = item.parentCategory
          ? clampString(item.parentCategory, SCHEMA_LIMITS.categoryParentMaxLength)
          : '';
        batch.set(doc(db, 'users', uid, 'categories', id), {
          userId: uid,
          name: cleanName,
          ...(cleanParent ? { parentCategory: cleanParent } : {}),
          type: item.type === 'income' ? 'income' : 'expense',
          icon: clampString(item.icon || 'tag', SCHEMA_LIMITS.iconMaxLength) || 'tag',
          color: sanitizeHexColor(item.color, '#496779'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return capped.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function exportCategoriesExcel(
  allCategories: Category[],
  transactions: Transaction[] = [],
  wallets: Wallet[] = [],
  getCategoryById?: (id: string) => Category
): { mode: 'exported' | 'template'; count: number } {
  const walletNameById = new Map(wallets.map((w) => [w.id, w.name]));

  const categoryById = new Map<string, Category>();
  for (const cat of allCategories) {
    categoryById.set(cat.id, cat);
  }

  const walletUsageByCatId = new Map<string, Set<string>>();
  const txCountByCatId = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.type === 'transfer' || !tx.categoryId || tx.categoryId === 'transfer') continue;
    if (!categoryById.has(tx.categoryId) && getCategoryById) {
      const resolved = getCategoryById(tx.categoryId);
      if (resolved) {
        categoryById.set(resolved.id, resolved);
      }
    }
    txCountByCatId.set(tx.categoryId, (txCountByCatId.get(tx.categoryId) ?? 0) + 1);
    const wName = walletNameById.get(tx.walletId);
    if (wName) {
      if (!walletUsageByCatId.has(tx.categoryId)) {
        walletUsageByCatId.set(tx.categoryId, new Set<string>());
      }
      walletUsageByCatId.get(tx.categoryId)!.add(wName);
    }
  }

  const combined = Array.from(categoryById.values()).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'expense' ? -1 : 1;
    const parentA =
      a.type === 'expense'
        ? (a.parentCategory && a.parentCategory.trim()) || CUSTOM_EXPENSE_PARENT_GROUP
        : a.name;
    const parentB =
      b.type === 'expense'
        ? (b.parentCategory && b.parentCategory.trim()) || CUSTOM_EXPENSE_PARENT_GROUP
        : b.name;
    const parentCmp = parentA.localeCompare(parentB, 'fr');
    if (parentCmp !== 0) return parentCmp;
    return formatSubCategoryLabel(a).localeCompare(formatSubCategoryLabel(b), 'fr');
  });

  const hasItems = combined.length > 0;
  const rows = hasItems
    ? combined.map((c) => {
        const isExpense = c.type === 'expense';
        const parentLabel = isExpense
          ? (c.parentCategory && c.parentCategory.trim()) || CUSTOM_EXPENSE_PARENT_GROUP
          : c.name;
        const subLabel = isExpense ? formatSubCategoryLabel(c) : '';
        const usedWallets = Array.from(walletUsageByCatId.get(c.id) ?? []).sort((a, b) =>
          a.localeCompare(b, 'fr')
        );
        const txCount = txCountByCatId.get(c.id) ?? 0;

        return {
          Type: isExpense ? 'Dépense' : 'Revenu',
          Catégorie: parentLabel,
          'Sous-catégorie': subLabel,
          Origine: c.isCustom ? 'Personnalisée' : 'Par défaut',
          'Portefeuilles utilisés': usedWallets.length > 0 ? usedWallets.join(', ') : 'Tous (disponible)',
          'Nb opérations': txCount,
          Couleur: c.color,
          Icône: c.icon,
        };
      })
    : [
        {
          Type: 'Dépense',
          Catégorie: 'FOURNITURES',
          'Sous-catégorie': 'Fournitures bureau (FOU)',
          Origine: 'Personnalisée',
          'Portefeuilles utilisés': 'Tous (disponible)',
          'Nb opérations': 0,
          Couleur: '#2563EB',
          Icône: 'briefcase',
        },
        {
          Type: 'Revenu',
          Catégorie: 'Prestation conseil',
          'Sous-catégorie': '',
          Origine: 'Personnalisée',
          'Portefeuilles utilisés': 'Tous (disponible)',
          'Nb opérations': 0,
          Couleur: '#16A34A',
          Icône: 'coins',
        },
      ];

  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet['!cols'] = [
    { wch: 12 },
    { wch: 28 },
    { wch: 36 },
    { wch: 16 },
    { wch: 32 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Catégories');
  const suffix = hasItems ? 'categories-completes' : 'modele-categories';
  triggerXlsxDownload(workbook, `gestion_rb-${suffix}-${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  return { mode: hasItems ? 'exported' : 'template', count: combined.length };
}

function normalizeHeaderKey(key: string): string {
  return key
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseCategoryTypeValue(raw: unknown): 'expense' | 'income' {
  const normalized = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    normalized === 'revenu' ||
    normalized === 'revenus' ||
    normalized === 'income' ||
    normalized === 'recette' ||
    normalized === 'recettes' ||
    normalized === 'entree' ||
    normalized === 'entrees' ||
    normalized === 'credit'
  ) {
    return 'income';
  }
  return 'expense';
}

function parseColorToHex(raw: unknown, fallback: string): string {
  const s = String(raw ?? '').trim();
  if (SCHEMA_LIMITS.hexColorPattern.test(s)) return s.toUpperCase();
  const rgbMatch = s.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgbMatch) {
    const toHex = (n: number) => Math.min(255, Math.max(0, n)).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(Number(rgbMatch[1]))}${toHex(Number(rgbMatch[2]))}${toHex(Number(rgbMatch[3]))}`;
  }
  return fallback;
}

function mapRawIcon(raw: unknown, type: 'expense' | 'income', allowedIcons: Set<string>): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (allowedIcons.has(s)) return s;
  if (s.includes('chariot') || s.includes('panier') || s.includes('🛒')) return 'shopping-cart';
  if (s.includes('personne') || s.includes('👥') || s.includes('🐵')) return 'users';
  if (s.includes('échafaudage') || s.includes('bâtiment') || s.includes('🏗️')) return 'hard-hat';
  if (s.includes('camion') || s.includes('engin') || s.includes('🚚') || s.includes('🚜')) return 'truck';
  if (s.includes('voiture') || s.includes('🚗') || s.includes('🚙')) return 'car';
  if (s.includes('outils') || s.includes('plomberie') || s.includes('🛠️') || s.includes('🧰')) return 'wrench';
  if (s.includes('maison') || s.includes('🏠')) return 'home';
  if (s.includes('porte') || s.includes('location') || s.includes('🏢')) return 'building';
  if (s.includes('arbre') || s.includes('🌲')) return 'trees';
  if (s.includes('facture') || s.includes('🧾')) return 'receipt';
  if (s.includes('calculatrice') || s.includes('🧮')) return 'calculator';
  if (s.includes('assurance') || s.includes('🛡️')) return 'shield';
  if (s.includes('argent') || s.includes('💰')) return 'coins';
  if (s.includes('billet') || s.includes('💸') || s.includes('💵')) return 'banknote';
  if (s.includes('cœur') || s.includes('❤️')) return 'heart';
  if (s.includes('cadeau') || s.includes('🎁')) return 'gift';
  if (s.includes('imprimante') || s.includes('🖨️')) return 'printer';
  if (s.includes('livre') || s.includes('📖')) return 'book-open';
  if (s.includes('métallique') || s.includes('🏭')) return 'factory';
  if (s.includes('costume') || s.includes('👔')) return 'briefcase';
  return type === 'income' ? 'coins' : 'tag';
}

export interface ParsedCategoriesImport {
  valid: CategoryInput[];
  skippedDuplicates: number;
  skippedInvalid: number;
  truncated: boolean;
}

export async function parseCategoriesExcelFile(
  file: File,
  existingCategories: Category[]
): Promise<ParsedCategoriesImport> {
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  let workbook: XLSX.WorkBook;
  if (isCsv) {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const fsDelim = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
    workbook = XLSX.read(text, { type: 'string', FS: fsDelim });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: 'array' });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Le fichier Excel ne contient aucune feuille.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const objectRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const existingKeys = new Set(
    existingCategories.map((c) => `${c.type}:${c.name.trim().toLowerCase()}`)
  );
  const seenKeys = new Set<string>();
  const valid: CategoryInput[] = [];
  let skippedDuplicates = 0;
  let skippedInvalid = 0;

  const allowedIcons = new Set(CUSTOM_CATEGORY_ICONS);

  const tryAddRow = (
    rawName: unknown,
    rawType: unknown,
    rawColor: unknown,
    rawIcon: unknown,
    index: number,
    rawParent?: unknown
  ) => {
    const type = parseCategoryTypeValue(rawType);
    const cleanParent = clampString(
      String(rawParent ?? ''),
      SCHEMA_LIMITS.categoryParentMaxLength
    );
    const rawNameStr = String(rawName ?? '').trim();
    const cleanName = clampString(
      rawNameStr || cleanParent,
      SCHEMA_LIMITS.categoryNameMaxLength
    );
    if (!cleanName) {
      skippedInvalid += 1;
      return;
    }

    const dedupeKey = `${type}:${cleanName.toLowerCase()}`;
    if (existingKeys.has(dedupeKey) || seenKeys.has(dedupeKey)) {
      skippedDuplicates += 1;
      return;
    }

    const color = parseColorToHex(rawColor, COLOR_PALETTE[index % COLOR_PALETTE.length]);
    const icon = mapRawIcon(rawIcon, type, allowedIcons);

    seenKeys.add(dedupeKey);
    valid.push({
      name: cleanName,
      ...(type === 'expense' && cleanParent ? { parentCategory: cleanParent } : {}),
      type,
      color,
      icon,
    });
  };

  const headerKeys = objectRows.length > 0 ? Object.keys(objectRows[0]) : [];
  const findCol = (candidates: string[]) =>
    headerKeys.find((k) => candidates.includes(normalizeHeaderKey(k)));

  const subNameCol = findCol(['souscategorie', 'souscategories', 'subcategory']);
  const nameCol = findCol(['nom', 'categorie', 'categories', 'name', 'libelle', 'intitule', 'label']);
  const typeCol = findCol(['type', 'nature', 'sens']);
  const colorCol = findCol(['couleur', 'color', 'hex']);
  const iconCol = findCol(['icone', 'icon']);

  if (subNameCol || nameCol) {
    objectRows.forEach((row, idx) => {
      const subVal = subNameCol ? String(row[subNameCol] ?? '').trim() : '';
      const catVal = nameCol ? String(row[nameCol] ?? '').trim() : '';
      const resolvedName = subVal || catVal;
      const resolvedParent = subNameCol && nameCol ? catVal : '';
      tryAddRow(
        resolvedName,
        typeCol ? row[typeCol] : 'expense',
        colorCol ? row[colorCol] : '',
        iconCol ? row[iconCol] : '',
        idx,
        resolvedParent
      );
    });
  } else {
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    matrix.forEach((row, idx) => {
      if (!Array.isArray(row) || row.every((cell) => String(cell ?? '').trim() === '')) return;
      tryAddRow(row[0], row[1] ?? 'expense', row[2] ?? '', row[3] ?? '', idx);
    });
  }

  const truncated = valid.length > 200;
  return {
    valid: truncated ? valid.slice(0, 200) : valid,
    skippedDuplicates,
    skippedInvalid,
    truncated,
  };
}

export interface RecurringInput {
  title: string;
  walletId: string;
  categoryId: string;
  type: 'expense' | 'income';
  amount: number;
  frequency: RecurringFrequency;
  nextDueDate: string;
  active: boolean;
}

export async function createRecurringBill(uid: string, input: RecurringInput): Promise<string> {
  const id = generateId('rec');
  const path = `users/${uid}/recurring/${id}`;
  const amount = sanitizePositiveAmount(input.amount);
  try {
    await setDoc(doc(db, 'users', uid, 'recurring', id), {
      userId: uid,
      title: clampString(input.title, SCHEMA_LIMITS.recurringTitleMaxLength) || 'Facture',
      walletId: input.walletId,
      categoryId: clampString(input.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
      type: input.type,
      amount,
      frequency: input.frequency,
      nextDueDate: input.nextDueDate,
      active: Boolean(input.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRecurringBill(uid: string, id: string, input: RecurringInput): Promise<void> {
  const path = `users/${uid}/recurring/${id}`;
  const amount = sanitizePositiveAmount(input.amount);
  try {
    await updateDoc(doc(db, 'users', uid, 'recurring', id), {
      title: clampString(input.title, SCHEMA_LIMITS.recurringTitleMaxLength) || 'Facture',
      walletId: input.walletId,
      categoryId: clampString(input.categoryId, SCHEMA_LIMITS.categoryIdMaxLength),
      type: input.type,
      amount,
      frequency: input.frequency,
      nextDueDate: input.nextDueDate,
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringBill(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/recurring/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'recurring', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function advanceDate(isoDate: string, frequency: RecurringFrequency): string {
  const parsed = parseISO(isoDate);
  const next =
    frequency === 'weekly'
      ? addWeeks(parsed, 1)
      : frequency === 'yearly'
        ? addYears(parsed, 1)
        : addMonths(parsed, 1);
  return format(next, 'yyyy-MM-dd');
}

export async function payRecurringBill(
  uid: string,
  bill: RecurringBill,
  authorName = ''
): Promise<void> {
  const txId = generateId('tx');
  const path = `users/${uid}/recurring/${bill.id}`;
  const batch = writeBatch(db);

  batch.set(doc(db, 'users', uid, 'transactions', txId), {
    userId: uid,
    walletId: bill.walletId,
    type: bill.type,
    amount: bill.amount,
    categoryId: bill.categoryId,
    note: clampString(`${bill.title} (récurrent)`, SCHEMA_LIMITS.noteMaxLength),
    date: bill.nextDueDate,
    excludeFromReport: false,
    isAccounted: true,
    authorName: clampString(authorName, SCHEMA_LIMITS.authorNameMaxLength),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const delta = bill.type === 'expense' ? -bill.amount : bill.amount;
  batch.update(doc(db, 'users', uid, 'wallets', bill.walletId), {
    balance: increment(delta),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', uid, 'recurring', bill.id), {
    nextDueDate: advanceDate(bill.nextDueDate, bill.frequency),
    active: bill.active,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedDemoData(
  uid: string,
  currency: CurrencyCode,
  authorName = 'Utilisateur'
): Promise<void> {
  const path = `users/${uid}`;
  const batch = writeBatch(db);
  const now = new Date();
  const ym = format(now, 'yyyy-MM');
  const dayStr = (daysAgo: number) => {
    const d = new Date(now);
    d.setDate(Math.max(1, now.getDate() - daysAgo));
    return format(d, 'yyyy-MM-dd');
  };

  const bankId = generateId('w_bank');
  const cashId = generateId('w_cash');

  batch.set(doc(db, 'users', uid, 'wallets', bankId), {
    userId: uid,
    name: 'Compte Courant',
    type: 'bank',
    currency,
    initialBalance: 1450,
    balance: 2798.5,
    color: '#2563EB',
    icon: 'landmark',
    includeInTotal: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'wallets', cashId), {
    userId: uid,
    name: 'Espèces',
    type: 'cash',
    currency,
    initialBalance: 220,
    balance: 184.5,
    color: '#16A34A',
    icon: 'banknote',
    includeInTotal: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const demoTxs = [
    {
      walletId: bankId,
      type: 'income' as const,
      amount: 2450,
      categoryId: 'inc_situation',
      note: 'Situation chantier',
      date: dayStr(8),
      isAccounted: true,
    },
    {
      walletId: bankId,
      type: 'expense' as const,
      amount: 850,
      categoryId: 'housing',
      note: 'Loyer appartement',
      date: dayStr(6),
      isAccounted: true,
    },
    {
      walletId: bankId,
      type: 'expense' as const,
      amount: 142.5,
      categoryId: 'groceries',
      note: 'Courses hebdomadaires',
      date: dayStr(3),
      isAccounted: true,
    },
    {
      walletId: bankId,
      type: 'expense' as const,
      amount: 109,
      categoryId: 'bills',
      note: 'Électricité & Fibre internet',
      date: dayStr(2),
      isAccounted: false,
    },
    {
      walletId: cashId,
      type: 'expense' as const,
      amount: 35.5,
      categoryId: 'food',
      note: 'Déjeuner avec collègues',
      date: dayStr(0),
      isAccounted: false,
    },
  ];

  const cleanAuthor = clampString(authorName, SCHEMA_LIMITS.authorNameMaxLength);

  for (const tx of demoTxs) {
    const txRef = doc(collection(db, 'users', uid, 'transactions'), generateId('tx'));
    batch.set(txRef, {
      userId: uid,
      walletId: tx.walletId,
      type: tx.type,
      amount: tx.amount,
      categoryId: tx.categoryId,
      note: tx.note,
      date: tx.date,
      excludeFromReport: false,
      isAccounted: tx.isAccounted,
      authorName: cleanAuthor,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'users', uid, 'budgets', generateId('b')), {
    userId: uid,
    categoryId: 'groceries',
    walletId: 'all',
    amount: 400,
    month: ym,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'budgets', generateId('b')), {
    userId: uid,
    categoryId: 'food',
    walletId: 'all',
    amount: 250,
    month: ym,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const nextMonthFirst = format(addMonths(new Date(now.getFullYear(), now.getMonth(), 5), 1), 'yyyy-MM-dd');
  batch.set(doc(db, 'users', uid, 'recurring', generateId('rec')), {
    userId: uid,
    title: 'Loyer mensuel',
    walletId: bankId,
    categoryId: 'housing',
    type: 'expense',
    amount: 850,
    frequency: 'monthly',
    nextDueDate: nextMonthFirst,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', uid), {
    hasSeededDemo: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const ACCOUNTING_TARGET_RATE_STORAGE_KEY = 'gestion_rb_accounting_target_rate';
const ACCOUNTING_IBS_RATE = 0.23;

function getSavedAccountingTargetRatePct(): number {
  if (typeof window === 'undefined') return 15;
  try {
    const saved = window.localStorage.getItem(ACCOUNTING_TARGET_RATE_STORAGE_KEY);
    if (saved !== null && saved.trim() !== '') {
      const parsed = parseFloat(saved.replace(',', '.'));
      if (Number.isFinite(parsed)) {
        return Math.min(100, Math.max(0, parsed));
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return 15;
}

interface ExportRow {
  Date: string;
  Type: string;
  Portefeuille: string;
  Catégorie: string;
  'Sous-catégorie': string;
  'Montant TTC': number;
  'Montant HT': number;
  'Taux TVA (%)': number;
  'Montant TVA': number;
  Devise: string;
  Comptabilisé: string;
  Compte: string;
  Note: string;
  'Exclu du rapport': string;
  'Nb photos': number;
  'Photos jointes': string;
}

export interface ExcelExportResult {
  mode: 'xlsx' | 'zip';
  photoCount: number;
  fileName: string;
  mimeType: string;
  blob: Blob;
  file: File;
  excelFile: File;
  photoFiles: File[];
  subject: string;
  summaryText: string;
}

interface PreparedExportPhotoEntry {
  fileName: string;
  relativePath: string;
  base64Data: string;
  mimeType: string;
}

type CategoryResolver = (id: string) => Category | string;

function resolveCategoryMeta(
  resolver: CategoryResolver,
  categoryId: string,
  txType: TransactionType
): { parentLabel: string; subLabel: string; displayLabel: string } {
  if (txType === 'transfer') {
    return { parentLabel: 'Dettes', subLabel: '—', displayLabel: 'Dettes' };
  }
  const resolved = resolver(categoryId);
  if (typeof resolved === 'string') {
    const clean = resolved.trim() || 'Autre';
    return { parentLabel: clean, subLabel: clean, displayLabel: clean };
  }
  const parentLabel = (resolved.parentCategory && resolved.parentCategory.trim()) || resolved.name.trim() || 'Autre';
  const subLabel = formatSubCategoryLabel(resolved);
  return {
    parentLabel,
    subLabel,
    displayLabel: subLabel,
  };
}

async function prepareExportPhotos(
  transactions: Transaction[],
  allWallets: Wallet[],
  resolveCategory: CategoryResolver,
  includePhotos: boolean
): Promise<{
  photoPathByTxId: Map<string, string>;
  entries: PreparedExportPhotoEntry[];
}> {
  const photoPathByTxId = new Map<string, string>();
  const entries: PreparedExportPhotoEntry[] = [];

  if (!includePhotos) {
    return { photoPathByTxId, entries };
  }

  const txsWithPhotos = transactions.filter((tx) => getTransactionPhotoIds(tx).length > 0);
  if (txsWithPhotos.length === 0) {
    return { photoPathByTxId, entries };
  }

  const photoMap = await fetchPhotosForTransactions(txsWithPhotos, allWallets);
  const usedNames = new Set<string>();

  for (const tx of txsWithPhotos) {
    const pids = getTransactionPhotoIds(tx);
    if (pids.length === 0) continue;
    const catMeta = resolveCategoryMeta(resolveCategory, tx.categoryId, tx.type);
    const txPaths: string[] = [];
    for (const pid of pids) {
      const photo = photoMap.get(pid);
      if (!photo || !photo.dataUrl) continue;
      const fileName = buildExportPhotoFileName(
        tx.date,
        catMeta.displayLabel,
        tx.id,
        usedNames,
        photo.mimeType
      );
      const relativePath = `photos/${fileName}`;
      txPaths.push(relativePath);
      entries.push({
        fileName,
        relativePath,
        base64Data: dataUrlToBase64(photo.dataUrl),
        mimeType: photo.mimeType || 'image/jpeg',
      });
    }
    if (txPaths.length > 0) {
      photoPathByTxId.set(tx.id, txPaths.join(' ; '));
    }
  }

  return { photoPathByTxId, entries };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (Capacitor.isNativePlatform()) {
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const result = reader.result as string;
        const base64Data = result.includes(',') ? result.split(',')[1] : result;

        const savedFile = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: Directory.Cache,
        });

        await Share.share({
          title: fileName,
          url: savedFile.uri,
          dialogTitle: 'Enregistrer ou partager le fichier',
        });
      } catch (err) {
        console.error('Erreur export fichier Android:', err);
      }
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function triggerXlsxDownload(workbook: XLSX.WorkBook, fileName: string): void {
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, fileName);
}

function formatShareAmount(amount: number, currencyLabel: string): string {
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return currencyLabel && currencyLabel !== 'MULTI' ? `${formatted} ${currencyLabel}` : formatted;
}

function base64ToBlob(base64Data: string, mimeType: string): Blob {
  const binary = atob(base64Data);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

async function finalizeWorkbookDownload(
  workbook: XLSX.WorkBook,
  baseFileName: string,
  photoEntries: PreparedExportPhotoEntry[],
  options?: {
    autoDownload?: boolean;
    subject?: string;
    summaryText?: string;
  }
): Promise<ExcelExportResult> {
  const autoDownload = options?.autoDownload !== false;
  const xlsxBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const xlsxMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const xlsxFileName = `${baseFileName}.xlsx`;
  const xlsxBlob = new Blob([xlsxBuffer], { type: xlsxMimeType });
  const excelFile = new File([xlsxBlob], xlsxFileName, { type: xlsxMimeType });

  if (photoEntries.length === 0) {
    if (autoDownload) {
      triggerBlobDownload(xlsxBlob, xlsxFileName);
    }
    return {
      mode: 'xlsx',
      photoCount: 0,
      fileName: xlsxFileName,
      mimeType: xlsxMimeType,
      blob: xlsxBlob,
      file: excelFile,
      excelFile,
      photoFiles: [],
      subject: options?.subject || `RENOVEX BAT · Export Excel (${xlsxFileName})`,
      summaryText:
        options?.summaryText ||
        `RENOVEX BAT · Gestion_RB\nVeuillez trouver ci-joint le fichier Excel : ${xlsxFileName}`,
    };
  }

  const photoFiles: File[] = [];
  const zip = new JSZip();
  zip.file(xlsxFileName, xlsxBuffer);
  const photosFolder = zip.folder('photos');
  for (const entry of photoEntries) {
    if (photosFolder) {
      photosFolder.file(entry.fileName, entry.base64Data, { base64: true });
    }
    try {
      const photoBlob = base64ToBlob(entry.base64Data, entry.mimeType);
      photoFiles.push(new File([photoBlob], entry.fileName, { type: entry.mimeType }));
    } catch {
      // Skip malformed base64 entry
    }
  }

  const mimeType = 'application/zip';
  const fileName = `${baseFileName}.zip`;
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const file = new File([zipBlob], fileName, { type: mimeType });
  if (autoDownload) {
    triggerBlobDownload(zipBlob, fileName);
  }
  return {
    mode: 'zip',
    photoCount: photoEntries.length,
    fileName,
    mimeType,
    blob: zipBlob,
    file,
    excelFile,
    photoFiles,
    subject: options?.subject || `RENOVEX BAT · Export Excel + photos (${fileName})`,
    summaryText:
      options?.summaryText ||
      `RENOVEX BAT · Gestion_RB\nVeuillez trouver ci-joint l’archive (${photoEntries.length} photo${photoEntries.length > 1 ? 's' : ''}) : ${fileName}`,
  };
}

function buildExportRows(
  transactions: Transaction[],
  wallets: Wallet[],
  resolveCategory: CategoryResolver,
  defaultAccountName: string,
  photoPathByTxId?: Map<string, string>
): ExportRow[] {
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  return transactions.map((tx) => {
    const w = walletMap.get(tx.walletId);
    const typeLabel =
      tx.type === 'expense' ? 'Dépense' : tx.type === 'income' ? 'Revenu' : 'Dettes';
    const catMeta = resolveCategoryMeta(resolveCategory, tx.categoryId, tx.type);
    const signedTtc = tx.type === 'expense' ? -tx.amount : tx.amount;
    const vatRate = tx.type === 'transfer' ? 0 : sanitizeVatRate(tx.vatRate);
    const vatAmount = tx.type === 'transfer' ? 0 : computeVatAmount(tx.amount, vatRate, 'ttc');
    const htAbs = tx.type === 'transfer' ? tx.amount : computeHtAmount(tx.amount, vatRate, 'ttc');
    const signedHt = tx.type === 'expense' ? -htAbs : htAbs;
    const compteName = (tx.authorName && tx.authorName.trim()) || defaultAccountName || 'Utilisateur';
    const txPhotoIds = getTransactionPhotoIds(tx);
    const fallbackNames =
      Array.isArray(tx.photoNames) && tx.photoNames.length > 0
        ? tx.photoNames.join(' ; ')
        : tx.photoName || (txPhotoIds.length > 1 ? `${txPhotoIds.length} photos` : 'Oui');
    const photoRef = photoPathByTxId?.get(tx.id) || (txPhotoIds.length > 0 ? fallbackNames : '');
    return {
      Date: tx.date,
      Type: typeLabel,
      Portefeuille: w?.name || 'Inconnu',
      Catégorie: catMeta.parentLabel,
      'Sous-catégorie': catMeta.subLabel,
      'Montant TTC': signedTtc,
      'Montant HT': signedHt,
      'Taux TVA (%)': vatRate,
      'Montant TVA': vatAmount,
      Devise: w?.currency || 'EUR',
      Comptabilisé: tx.type === 'transfer' ? '—' : tx.isAccounted ? 'Oui' : 'Non',
      Compte: compteName,
      Note: tx.note || '',
      'Exclu du rapport': tx.excludeFromReport ? 'Oui' : 'Non',
      'Nb photos': txPhotoIds.length,
      'Photos jointes': photoRef,
    };
  });
}

const TX_SHEET_COLS = [
  { wch: 12 },
  { wch: 11 },
  { wch: 20 },
  { wch: 26 },
  { wch: 28 },
  { wch: 15 },
  { wch: 15 },
  { wch: 13 },
  { wch: 14 },
  { wch: 8 },
  { wch: 13 },
  { wch: 22 },
  { wch: 30 },
  { wch: 16 },
  { wch: 10 },
  { wch: 38 },
];

const TX_AMOUNT_COL_INDICES = [5, 6, 8];

function applyExcelThousandsFormat(
  sheet: XLSX.WorkSheet,
  colIndices: number[],
  numFmt = '#,##0.00'
): void {
  const ref = sheet['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  for (let r = range.s.r + 1; r <= range.e.r; r += 1) {
    for (const c of colIndices) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (cell && cell.t === 'n') {
        cell.z = numFmt;
      }
    }
  }
}

export function exportTransactionsCsv(
  transactions: Transaction[],
  wallets: Wallet[],
  resolveCategory: CategoryResolver,
  defaultAccountName: string,
  filenamePrefix = 'gestion_rb-transactions'
): void {
  const dataRows = buildExportRows(transactions, wallets, resolveCategory, defaultAccountName);
  const headers = [
    'Date',
    'Type',
    'Portefeuille',
    'Catégorie',
    'Sous-catégorie',
    'Montant TTC',
    'Montant HT',
    'Taux TVA (%)',
    'Montant TVA',
    'Devise',
    'Comptabilisé',
    'Compte',
    'Note',
    'Exclu du rapport',
    'Nb photos',
    'Photos jointes',
  ];
  const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const lines = dataRows.map((row) =>
    [
      row.Date,
      row.Type,
      escapeCsv(row.Portefeuille),
      escapeCsv(row.Catégorie),
      escapeCsv(row['Sous-catégorie']),
      row['Montant TTC'].toString(),
      row['Montant HT'].toString(),
      row['Taux TVA (%)'].toString(),
      row['Montant TVA'].toString(),
      row.Devise,
      row.Comptabilisé,
      escapeCsv(row.Compte),
      escapeCsv(row.Note),
      row['Exclu du rapport'],
      row['Nb photos'].toString(),
      escapeCsv(row['Photos jointes']),
    ].join(',')
  );

  const csvContent = '\uFEFF' + [headers.join(','), ...lines].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${filenamePrefix}-${format(new Date(), 'yyyy-MM-dd')}.csv`);
}

export function exportTransactionsExcel(
  transactions: Transaction[],
  wallets: Wallet[],
  resolveCategory: CategoryResolver,
  defaultAccountName: string,
  filenamePrefix = 'gestion_rb-transactions'
): void {
  const dataRows = buildExportRows(transactions, wallets, resolveCategory, defaultAccountName);
  const worksheet = XLSX.utils.json_to_sheet(dataRows);
  worksheet['!cols'] = TX_SHEET_COLS;
  applyExcelThousandsFormat(worksheet, TX_AMOUNT_COL_INDICES);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');
  triggerXlsxDownload(workbook, `${filenamePrefix}-${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

interface WalletAccountingMetrics {
  totalIncome: number;
  totalExpense: number;
  accountedCount: number;
  pendingCount: number;
  accountedIncomeTtc: number;
  accountedExpenseTtc: number;
  profitTtc: number;
  profitMarginTtcPct: number;
  accountedIncomeHt: number;
  accountedExpenseHt: number;
  profitHt: number;
  profitMarginHtPct: number;
  targetRatePct: number;
  totalPurchasesTarget: number;
  remainingPurchaseInvoices: number;
  incomeVat: number;
  expenseVat: number;
  vatDifference: number;
  ibsAmount: number;
  netProfit: number;
}

function computeWalletMetrics(
  wallet: Wallet,
  walletTxs: Transaction[],
  targetRatePct = getSavedAccountingTargetRatePct()
): WalletAccountingMetrics {
  let totalIncome = 0;
  let totalExpense = 0;
  let accountedCount = 0;
  let pendingCount = 0;
  let accountedIncomeTtc = 0;
  let accountedExpenseTtc = 0;
  let accountedIncomeHt = 0;
  let accountedExpenseHt = 0;
  let incomeVat = 0;
  let expenseVat = 0;

  for (const tx of walletTxs) {
    if (tx.walletId !== wallet.id || tx.type === 'transfer') continue;
    const vat = computeVatAmount(tx.amount, tx.vatRate, 'ttc');
    const ht = computeHtAmount(tx.amount, tx.vatRate, 'ttc');
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      if (tx.isAccounted) {
        accountedCount += 1;
        accountedIncomeTtc += tx.amount;
        accountedIncomeHt += ht;
        incomeVat += vat;
      } else {
        pendingCount += 1;
      }
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      if (tx.isAccounted) {
        accountedCount += 1;
        accountedExpenseTtc += tx.amount;
        accountedExpenseHt += ht;
        expenseVat += vat;
      } else {
        pendingCount += 1;
      }
    }
  }

  totalIncome = Math.round(totalIncome * 100) / 100;
  totalExpense = Math.round(totalExpense * 100) / 100;
  accountedIncomeTtc = Math.round(accountedIncomeTtc * 100) / 100;
  accountedExpenseTtc = Math.round(accountedExpenseTtc * 100) / 100;
  const profitTtc = Math.round((accountedIncomeTtc - accountedExpenseTtc) * 100) / 100;
  const profitMarginTtcPct = accountedIncomeTtc > 0 ? (profitTtc / accountedIncomeTtc) * 100 : 0;

  accountedIncomeHt = Math.round(accountedIncomeHt * 100) / 100;
  accountedExpenseHt = Math.round(accountedExpenseHt * 100) / 100;
  const profitHt = Math.round((accountedIncomeHt - accountedExpenseHt) * 100) / 100;
  const profitMarginHtPct = accountedIncomeHt > 0 ? (profitHt / accountedIncomeHt) * 100 : 0;

  incomeVat = Math.round(incomeVat * 100) / 100;
  expenseVat = Math.round(expenseVat * 100) / 100;
  const vatDifference = Math.round((incomeVat - expenseVat) * 100) / 100;

  const totalPurchasesTarget =
    Math.round(accountedIncomeHt * ((100 - targetRatePct) / 100) * 100) / 100;
  const remainingPurchaseInvoices =
    Math.round((totalPurchasesTarget - accountedExpenseHt) * 100) / 100;
  const ibsAmount = profitHt > 0 ? Math.round(profitHt * ACCOUNTING_IBS_RATE * 100) / 100 : 0;
  const vatToDeduct = vatDifference > 0 ? vatDifference : 0;
  const netProfit = Math.round((profitHt - ibsAmount - vatToDeduct) * 100) / 100;

  return {
    totalIncome,
    totalExpense,
    accountedCount,
    pendingCount,
    accountedIncomeTtc,
    accountedExpenseTtc,
    profitTtc,
    profitMarginTtcPct,
    accountedIncomeHt,
    accountedExpenseHt,
    profitHt,
    profitMarginHtPct,
    targetRatePct,
    totalPurchasesTarget,
    remainingPurchaseInvoices,
    incomeVat,
    expenseVat,
    vatDifference,
    ibsAmount,
    netProfit,
  };
}

function buildVatWorksheet(
  selectedWallets: Wallet[],
  scopedTxs: Transaction[],
  displayCurrency: CurrencyCode
): XLSX.WorkSheet {
  const selectedIds = new Set(selectedWallets.map((w) => w.id));
  let totalIncomeVat = 0;
  let totalExpenseVat = 0;

  const byRate = new Map<
    number,
    { rate: number; count: number; incomeHt: number; incomeVat: number; expenseHt: number; expenseVat: number }
  >();

  for (const tx of scopedTxs) {
    if (tx.type === 'transfer' || !tx.isAccounted || !selectedIds.has(tx.walletId)) continue;
    const vat = computeVatAmount(tx.amount, tx.vatRate, 'ttc');
    const ht = computeHtAmount(tx.amount, tx.vatRate, 'ttc');
    if (tx.type === 'income') totalIncomeVat += vat;
    if (tx.type === 'expense') totalExpenseVat += vat;

    const rate = sanitizeVatRate(tx.vatRate);
    if (rate > 0) {
      const existing = byRate.get(rate) ?? {
        rate,
        count: 0,
        incomeHt: 0,
        incomeVat: 0,
        expenseHt: 0,
        expenseVat: 0,
      };
      existing.count += 1;
      if (tx.type === 'income') {
        existing.incomeHt += ht;
        existing.incomeVat += vat;
      } else if (tx.type === 'expense') {
        existing.expenseHt += ht;
        existing.expenseVat += vat;
      }
      byRate.set(rate, existing);
    }
  }

  totalIncomeVat = Math.round(totalIncomeVat * 100) / 100;
  totalExpenseVat = Math.round(totalExpenseVat * 100) / 100;
  const vatDiff = Math.round((totalIncomeVat - totalExpenseVat) * 100) / 100;
  const vatStatus =
    vatDiff > 0
      ? 'TVA nette à reverser'
      : vatDiff < 0
        ? 'Crédit de TVA récupérable'
        : 'Solde TVA nul';

  const aoa: (string | number)[][] = [
    ['CALCUL DE LA DIFFÉRENCE DE TVA', '', '', '', '', '', ''],
    ['Rubrique', 'Montant', 'Devise', 'Statut / Détail', '', '', ''],
    ['TVA sur revenus (collectée)', totalIncomeVat, displayCurrency, 'Opérations comptabilisées', '', '', ''],
    ['TVA sur dépenses (déductible)', totalExpenseVat, displayCurrency, 'Opérations comptabilisées', '', '', ''],
    ['Différence TVA (Revenus − Dépenses)', vatDiff, displayCurrency, vatStatus, '', '', ''],
    ['', '', '', '', '', '', ''],
    ['VENTILATION PAR TAUX DE TVA', '', '', '', '', '', ''],
    [
      'Taux TVA (%)',
      'Nb opérations',
      'Base HT Revenus',
      'TVA Collectée (Revenus)',
      'Base HT Dépenses',
      'TVA Déductible (Dépenses)',
      'Différence TVA',
    ],
  ];

  const sortedRates = Array.from(byRate.values()).sort((a, b) => b.rate - a.rate);
  if (sortedRates.length === 0) {
    aoa.push(['Aucune opération comptabilisée avec TVA', 0, 0, 0, 0, 0, 0]);
  } else {
    for (const r of sortedRates) {
      const incHt = Math.round(r.incomeHt * 100) / 100;
      const incVat = Math.round(r.incomeVat * 100) / 100;
      const expHt = Math.round(r.expenseHt * 100) / 100;
      const expVat = Math.round(r.expenseVat * 100) / 100;
      const diff = Math.round((incVat - expVat) * 100) / 100;
      aoa.push([r.rate, r.count, incHt, incVat, expHt, expVat, diff]);
    }
  }

  if (selectedWallets.length > 1) {
    aoa.push(['', '', '', '', '', '', '']);
    aoa.push(['DÉTAIL TVA PAR PORTEFEUILLE', '', '', '', '', '', '']);
    aoa.push([
      'Portefeuille',
      'Devise',
      'TVA Collectée',
      'TVA Déductible',
      'Différence TVA',
      'Statut',
      '',
    ]);
    for (const w of selectedWallets) {
      const wTxs = scopedTxs.filter((tx) => tx.walletId === w.id);
      const m = computeWalletMetrics(w, wTxs);
      const st =
        m.vatDifference > 0
          ? 'TVA à reverser'
          : m.vatDifference < 0
            ? 'Crédit de TVA'
            : 'Solde nul';
      aoa.push([w.name, w.currency, m.incomeVat, m.expenseVat, m.vatDifference, st, '']);
    }
  }

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!cols'] = [
    { wch: 36 },
    { wch: 16 },
    { wch: 18 },
    { wch: 24 },
    { wch: 18 },
    { wch: 24 },
    { wch: 18 },
  ];
  applyExcelThousandsFormat(sheet, [1, 2, 3, 4, 5, 6]);
  return sheet;
}

function buildTransactionsWorksheet(
  txRows: ExportRow[],
  fallbackWalletName: string,
  fallbackCurrency: CurrencyCode,
  defaultAccountName: string
): XLSX.WorkSheet {
  const sheet = XLSX.utils.json_to_sheet(
    txRows.length > 0
      ? txRows
      : [
          {
            Date: '',
            Type: '',
            Portefeuille: fallbackWalletName,
            Catégorie: '',
            'Sous-catégorie': '',
            'Montant TTC': 0,
            'Montant HT': 0,
            'Taux TVA (%)': 0,
            'Montant TVA': 0,
            Devise: fallbackCurrency,
            Comptabilisé: '',
            Compte: defaultAccountName,
            Note: 'Aucune transaction enregistrée',
            'Exclu du rapport': 'Non',
            'Nb photos': 0,
            'Photos jointes': '',
          },
        ]
  );
  sheet['!cols'] = TX_SHEET_COLS;
  applyExcelThousandsFormat(sheet, TX_AMOUNT_COL_INDICES);
  return sheet;
}

export async function exportWalletCompleteExcel(
  wallet: Wallet,
  allWallets: Wallet[],
  allTransactions: Transaction[],
  allBudgets: Budget[],
  allRecurring: RecurringBill[],
  resolveCategory: CategoryResolver,
  defaultAccountName: string,
  options?: { includePhotos?: boolean; autoDownload?: boolean }
): Promise<ExcelExportResult> {
  const walletTxs = allTransactions.filter(
    (tx) => tx.walletId === wallet.id || tx.toWalletId === wallet.id
  );
  const walletBudgets = allBudgets.filter(
    (b) => b.walletId === wallet.id || b.walletId === 'all'
  );
  const walletRecurring = allRecurring.filter((r) => r.walletId === wallet.id);

  const { photoPathByTxId, entries: photoEntries } = await prepareExportPhotos(
    walletTxs,
    allWallets,
    resolveCategory,
    options?.includePhotos !== false
  );

  const targetRatePct = getSavedAccountingTargetRatePct();
  const m = computeWalletMetrics(wallet, walletTxs, targetRatePct);

  const typeLabels: Record<WalletType, string> = {
    cash: 'Espèces',
    bank: 'Compte bancaire',
    savings: 'Épargne',
    credit: 'Carte de crédit',
  };

  const txRows = buildExportRows(
    walletTxs,
    allWallets,
    resolveCategory,
    defaultAccountName,
    photoPathByTxId
  );
  const txSheet = buildTransactionsWorksheet(txRows, wallet.name, wallet.currency, defaultAccountName);

  const accountingRows = [
    { Rubrique: 'Nom du portefeuille', Valeur: wallet.name, Unité: '' },
    { Rubrique: 'Type', Valeur: typeLabels[wallet.type] || wallet.type, Unité: '' },
    { Rubrique: 'Devise', Valeur: wallet.currency, Unité: '' },
    { Rubrique: 'Inclus dans le solde total', Valeur: wallet.includeInTotal ? 'Oui' : 'Non', Unité: '' },
    { Rubrique: 'Solde initial', Valeur: wallet.initialBalance, Unité: wallet.currency },
    { Rubrique: 'Solde actuel', Valeur: wallet.balance, Unité: wallet.currency },
    { Rubrique: 'Nombre de transactions', Valeur: walletTxs.length, Unité: '' },
    { Rubrique: 'Opérations comptabilisées', Valeur: m.accountedCount, Unité: '' },
    { Rubrique: 'Opérations non comptabilisées', Valeur: m.pendingCount, Unité: '' },
    { Rubrique: 'Photos jointes exportées', Valeur: photoEntries.length, Unité: '' },
    { Rubrique: 'Total revenus (tous TTC)', Valeur: m.totalIncome, Unité: wallet.currency },
    { Rubrique: 'Total dépenses (toutes TTC)', Valeur: m.totalExpense, Unité: wallet.currency },
    { Rubrique: '--- MONTANTS COMPTABILISÉS EN TTC ---', Valeur: '', Unité: '' },
    { Rubrique: 'Revenus comptabilisés (TTC)', Valeur: m.accountedIncomeTtc, Unité: wallet.currency },
    { Rubrique: 'Dépenses comptabilisées (TTC)', Valeur: m.accountedExpenseTtc, Unité: wallet.currency },
    { Rubrique: 'Solde comptabilisé (TTC)', Valeur: m.profitTtc, Unité: wallet.currency },
    { Rubrique: 'Marge TTC', Valeur: Number(m.profitMarginTtcPct.toFixed(2)), Unité: '%' },
    { Rubrique: '--- MONTANTS COMPTABILISÉS EN HT ---', Valeur: '', Unité: '' },
    { Rubrique: 'CA HT (Revenus comptabilisés HT)', Valeur: m.accountedIncomeHt, Unité: wallet.currency },
    { Rubrique: 'ACHATS HT (Dépenses comptabilisées HT)', Valeur: m.accountedExpenseHt, Unité: wallet.currency },
    { Rubrique: 'Bénéfice comptable (CA HT − ACHATS HT)', Valeur: m.profitHt, Unité: wallet.currency },
    { Rubrique: 'Taux bénéfice comptable / CA HT', Valeur: Number(m.profitMarginHtPct.toFixed(2)), Unité: '%' },
    { Rubrique: '--- RÉCAPITULATIF COMPTABLE ---', Valeur: '', Unité: '' },
    { Rubrique: 'Taux cible configuré', Valeur: m.targetRatePct, Unité: '%' },
    {
      Rubrique: `Montant total des achats (CA HT × ${100 - m.targetRatePct}%)`,
      Valeur: m.totalPurchasesTarget,
      Unité: wallet.currency,
    },
    { Rubrique: 'Factures d’achats restants', Valeur: m.remainingPurchaseInvoices, Unité: wallet.currency },
    { Rubrique: 'Calcul de l’IBS (23 % du bénéfice comptable)', Valeur: m.ibsAmount, Unité: wallet.currency },
    { Rubrique: 'TVA (Différence TVA Revenus − Dépenses)', Valeur: m.vatDifference, Unité: wallet.currency },
    {
      Rubrique:
        m.vatDifference > 0
          ? 'Bénéfice net (Bénéfice comptable − IBS − TVA)'
          : 'Bénéfice net (Bénéfice comptable − IBS)',
      Valeur: m.netProfit,
      Unité: wallet.currency,
    },
  ];
  const accountingSheet = XLSX.utils.json_to_sheet(accountingRows);
  accountingSheet['!cols'] = [{ wch: 48 }, { wch: 22 }, { wch: 10 }];
  applyExcelThousandsFormat(accountingSheet, [1]);

  const vatSheet = buildVatWorksheet([wallet], walletTxs, wallet.currency);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, txSheet, 'Transactions');
  XLSX.utils.book_append_sheet(workbook, accountingSheet, 'Comptabilité');
  XLSX.utils.book_append_sheet(workbook, vatSheet, 'TVA');

  if (walletRecurring.length > 0) {
    const freqLabels: Record<RecurringFrequency, string> = {
      weekly: 'Hebdomadaire',
      monthly: 'Mensuel',
      yearly: 'Annuel',
    };
    const recRows = walletRecurring.map((r) => ({
      Intitulé: r.title,
      Type: r.type === 'income' ? 'Revenu' : 'Dépense',
      Catégorie: resolveCategoryMeta(resolveCategory, r.categoryId, r.type).displayLabel,
      Montant: r.type === 'expense' ? -r.amount : r.amount,
      Devise: wallet.currency,
      Fréquence: freqLabels[r.frequency] || r.frequency,
      'Prochaine échéance': r.nextDueDate,
      Statut: r.active ? 'Actif' : 'En pause',
    }));
    const recSheet = XLSX.utils.json_to_sheet(recRows);
    recSheet['!cols'] = [
      { wch: 24 },
      { wch: 10 },
      { wch: 24 },
      { wch: 12 },
      { wch: 8 },
      { wch: 14 },
      { wch: 18 },
      { wch: 10 },
    ];
    applyExcelThousandsFormat(recSheet, [3]);
    XLSX.utils.book_append_sheet(workbook, recSheet, 'Factures récurrentes');
  }

  if (walletBudgets.length > 0) {
    const budgetRows = walletBudgets.map((b) => ({
      Mois: b.month,
      Catégorie:
        b.categoryId === 'all'
          ? 'Toutes les catégories'
          : resolveCategoryMeta(resolveCategory, b.categoryId, 'expense').displayLabel,
      Portée: b.walletId === 'all' ? 'Tous les portefeuilles' : wallet.name,
      Limite: b.amount,
      Devise: wallet.currency,
    }));
    const budgetSheet = XLSX.utils.json_to_sheet(budgetRows);
    budgetSheet['!cols'] = [{ wch: 10 }, { wch: 26 }, { wch: 22 }, { wch: 12 }, { wch: 8 }];
    applyExcelThousandsFormat(budgetSheet, [3]);
    XLSX.utils.book_append_sheet(workbook, budgetSheet, 'Budgets');
  }

  const slug = wallet.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'portefeuille';
  const todayIso = format(new Date(), 'yyyy-MM-dd');
  const todayFr = format(new Date(), 'dd/MM/yyyy');
  const baseFileName = `gestion_rb-${slug}-${todayIso}`;
  const finalFileName = photoEntries.length > 0 ? `${baseFileName}.zip` : `${baseFileName}.xlsx`;
  const subject = `RENOVEX BAT · Export ${wallet.name} (${todayFr})`;
  const summaryLines = [
    `RENOVEX BAT · Gestion_RB`,
    `Export du ${todayFr} — Portefeuille : ${wallet.name}`,
    `Fichier : ${finalFileName} (Transactions, Comptabilité, TVA${photoEntries.length > 0 ? `, ${photoEntries.length} photo${photoEntries.length > 1 ? 's' : ''}` : ''})`,
    ``,
    `• Opérations : ${walletTxs.length}`,
    `• CA HT : ${formatShareAmount(m.accountedIncomeHt, wallet.currency)}`,
    `• ACHATS HT : ${formatShareAmount(m.accountedExpenseHt, wallet.currency)}`,
    `• Bénéfice comptable : ${formatShareAmount(m.profitHt, wallet.currency)} (${m.profitMarginHtPct.toFixed(1)} %)`,
    `• IBS (23 %) : ${formatShareAmount(m.ibsAmount, wallet.currency)}`,
    `• TVA (Différence) : ${formatShareAmount(m.vatDifference, wallet.currency)}`,
    `• Bénéfice net : ${formatShareAmount(m.netProfit, wallet.currency)}`,
    ``,
    `Veuillez trouver ci-joint le fichier d’export complet.`,
  ];

  return finalizeWorkbookDownload(workbook, baseFileName, photoEntries, {
    autoDownload: options?.autoDownload,
    subject,
    summaryText: summaryLines.join('\n'),
  });
}

export async function exportSelectedWalletsExcel(
  selectedWallets: Wallet[],
  allWallets: Wallet[],
  allTransactions: Transaction[],
  allBudgets: Budget[],
  allRecurring: RecurringBill[],
  resolveCategory: CategoryResolver,
  defaultAccountName: string,
  options?: { includePhotos?: boolean; autoDownload?: boolean }
): Promise<ExcelExportResult> {
  if (selectedWallets.length === 0) {
    const emptyBlob = new Blob([], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const emptyName = 'gestion_rb-export.xlsx';
    const emptyFile = new File([emptyBlob], emptyName, { type: emptyBlob.type });
    return {
      mode: 'xlsx',
      photoCount: 0,
      fileName: emptyName,
      mimeType: emptyBlob.type,
      blob: emptyBlob,
      file: emptyFile,
      excelFile: emptyFile,
      photoFiles: [],
      subject: 'RENOVEX BAT · Export Excel',
      summaryText: '',
    };
  }

  if (selectedWallets.length === 1) {
    return exportWalletCompleteExcel(
      selectedWallets[0],
      allWallets,
      allTransactions,
      allBudgets,
      allRecurring,
      resolveCategory,
      defaultAccountName,
      options
    );
  }

  const selectedIds = new Set(selectedWallets.map((w) => w.id));
  const walletMap = new Map(allWallets.map((w) => [w.id, w]));
  const typeLabels: Record<WalletType, string> = {
    cash: 'Espèces',
    bank: 'Compte bancaire',
    savings: 'Épargne',
    credit: 'Carte de crédit',
  };

  const scopedTxs = allTransactions.filter(
    (tx) => selectedIds.has(tx.walletId) || (tx.toWalletId ? selectedIds.has(tx.toWalletId) : false)
  );

  const { photoPathByTxId, entries: photoEntries } = await prepareExportPhotos(
    scopedTxs,
    allWallets,
    resolveCategory,
    options?.includePhotos !== false
  );

  const targetRatePct = getSavedAccountingTargetRatePct();

  const txRows = buildExportRows(
    scopedTxs,
    allWallets,
    resolveCategory,
    defaultAccountName,
    photoPathByTxId
  );
  const txSheet = buildTransactionsWorksheet(
    txRows,
    '',
    selectedWallets[0].currency,
    defaultAccountName
  );

  let sumInitial = 0;
  let sumBalance = 0;
  let sumTxCount = 0;
  let sumIncomeTtc = 0;
  let sumExpenseTtc = 0;
  let sumIncomeHt = 0;
  let sumExpenseHt = 0;
  let sumIncomeVat = 0;
  let sumExpenseVat = 0;

  const accountingRows: Record<string, string | number>[] = selectedWallets.map((w) => {
    const wTxs = allTransactions.filter((tx) => tx.walletId === w.id || tx.toWalletId === w.id);
    const m = computeWalletMetrics(w, wTxs, targetRatePct);
    sumInitial += w.initialBalance;
    sumBalance += w.balance;
    sumTxCount += wTxs.length;
    sumIncomeTtc += m.accountedIncomeTtc;
    sumExpenseTtc += m.accountedExpenseTtc;
    sumIncomeHt += m.accountedIncomeHt;
    sumExpenseHt += m.accountedExpenseHt;
    sumIncomeVat += m.incomeVat;
    sumExpenseVat += m.expenseVat;

    return {
      Portefeuille: w.name,
      Type: typeLabels[w.type] || w.type,
      Devise: w.currency,
      'Solde initial': w.initialBalance,
      'Solde actuel': w.balance,
      'Nb transactions': wTxs.length,
      'Revenus compt. (TTC)': m.accountedIncomeTtc,
      'Dépenses compt. (TTC)': m.accountedExpenseTtc,
      'Solde compt. (TTC)': m.profitTtc,
      'CA HT': m.accountedIncomeHt,
      'ACHATS HT': m.accountedExpenseHt,
      'Bénéfice comptable': m.profitHt,
      'Taux bénéfice (%)': Number(m.profitMarginHtPct.toFixed(2)),
      [`Montant total achats (${100 - targetRatePct}%)`]: m.totalPurchasesTarget,
      'Factures d’achats restants': m.remainingPurchaseInvoices,
      'IBS (23%)': m.ibsAmount,
      'TVA (Différence)': m.vatDifference,
      'Bénéfice net': m.netProfit,
    };
  });

  sumInitial = Math.round(sumInitial * 100) / 100;
  sumBalance = Math.round(sumBalance * 100) / 100;
  sumIncomeTtc = Math.round(sumIncomeTtc * 100) / 100;
  sumExpenseTtc = Math.round(sumExpenseTtc * 100) / 100;
  const globalProfitTtc = Math.round((sumIncomeTtc - sumExpenseTtc) * 100) / 100;
  sumIncomeHt = Math.round(sumIncomeHt * 100) / 100;
  sumExpenseHt = Math.round(sumExpenseHt * 100) / 100;
  const globalProfitHt = Math.round((sumIncomeHt - sumExpenseHt) * 100) / 100;
  const globalMarginPct = sumIncomeHt > 0 ? (globalProfitHt / sumIncomeHt) * 100 : 0;
  const globalPurchasesTarget =
    Math.round(sumIncomeHt * ((100 - targetRatePct) / 100) * 100) / 100;
  const globalRemainingInvoices =
    Math.round((globalPurchasesTarget - sumExpenseHt) * 100) / 100;
  const globalIbs =
    globalProfitHt > 0 ? Math.round(globalProfitHt * ACCOUNTING_IBS_RATE * 100) / 100 : 0;
  const globalVatDiff = Math.round((sumIncomeVat - sumExpenseVat) * 100) / 100;
  const globalNetProfit =
    Math.round((globalProfitHt - globalIbs - (globalVatDiff > 0 ? globalVatDiff : 0)) * 100) / 100;

  accountingRows.push({
    Portefeuille: 'TOTAL GLOBAL',
    Type: `${selectedWallets.length} portefeuilles`,
    Devise: selectedWallets.every((w) => w.currency === selectedWallets[0].currency)
      ? selectedWallets[0].currency
      : 'MULTI',
    'Solde initial': sumInitial,
    'Solde actuel': sumBalance,
    'Nb transactions': sumTxCount,
    'Revenus compt. (TTC)': sumIncomeTtc,
    'Dépenses compt. (TTC)': sumExpenseTtc,
    'Solde compt. (TTC)': globalProfitTtc,
    'CA HT': sumIncomeHt,
    'ACHATS HT': sumExpenseHt,
    'Bénéfice comptable': globalProfitHt,
    'Taux bénéfice (%)': Number(globalMarginPct.toFixed(2)),
    [`Montant total achats (${100 - targetRatePct}%)`]: globalPurchasesTarget,
    'Factures d’achats restants': globalRemainingInvoices,
    'IBS (23%)': globalIbs,
    'TVA (Différence)': globalVatDiff,
    'Bénéfice net': globalNetProfit,
  });

  const accountingSheet = XLSX.utils.json_to_sheet(accountingRows);
  accountingSheet['!cols'] = [
    { wch: 24 },
    { wch: 16 },
    { wch: 8 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 18 },
    { wch: 18 },
    { wch: 17 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 24 },
    { wch: 24 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
  ];
  applyExcelThousandsFormat(accountingSheet, [3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17]);

  const vatSheet = buildVatWorksheet(selectedWallets, scopedTxs, selectedWallets[0].currency);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, txSheet, 'Transactions');
  XLSX.utils.book_append_sheet(workbook, accountingSheet, 'Comptabilité');
  XLSX.utils.book_append_sheet(workbook, vatSheet, 'TVA');

  const scopedRecurring = allRecurring.filter((r) => selectedIds.has(r.walletId));
  if (scopedRecurring.length > 0) {
    const freqLabels: Record<RecurringFrequency, string> = {
      weekly: 'Hebdomadaire',
      monthly: 'Mensuel',
      yearly: 'Annuel',
    };
    const recRows = scopedRecurring.map((r) => {
      const w = walletMap.get(r.walletId);
      return {
        Portefeuille: w?.name || 'Inconnu',
        Intitulé: r.title,
        Type: r.type === 'income' ? 'Revenu' : 'Dépense',
        Catégorie: resolveCategoryMeta(resolveCategory, r.categoryId, r.type).displayLabel,
        Montant: r.type === 'expense' ? -r.amount : r.amount,
        Devise: w?.currency || 'EUR',
        Fréquence: freqLabels[r.frequency] || r.frequency,
        'Prochaine échéance': r.nextDueDate,
        Statut: r.active ? 'Actif' : 'En pause',
      };
    });
    const recSheet = XLSX.utils.json_to_sheet(recRows);
    recSheet['!cols'] = [
      { wch: 20 },
      { wch: 24 },
      { wch: 10 },
      { wch: 24 },
      { wch: 12 },
      { wch: 8 },
      { wch: 14 },
      { wch: 18 },
      { wch: 10 },
    ];
    applyExcelThousandsFormat(recSheet, [4]);
    XLSX.utils.book_append_sheet(workbook, recSheet, 'Factures récurrentes');
  }

  const scopedBudgets = allBudgets.filter(
    (b) => b.walletId === 'all' || selectedIds.has(b.walletId)
  );
  if (scopedBudgets.length > 0) {
    const budgetRows = scopedBudgets.map((b) => {
      const w = b.walletId === 'all' ? undefined : walletMap.get(b.walletId);
      return {
        Mois: b.month,
        Catégorie:
          b.categoryId === 'all'
            ? 'Toutes les catégories'
            : resolveCategoryMeta(resolveCategory, b.categoryId, 'expense').displayLabel,
        Portée: b.walletId === 'all' ? 'Tous les portefeuilles' : w?.name || 'Portefeuille',
        Limite: b.amount,
        Devise: w?.currency || selectedWallets[0].currency,
      };
    });
    const budgetSheet = XLSX.utils.json_to_sheet(budgetRows);
    budgetSheet['!cols'] = [{ wch: 10 }, { wch: 26 }, { wch: 22 }, { wch: 12 }, { wch: 8 }];
    applyExcelThousandsFormat(budgetSheet, [3]);
    XLSX.utils.book_append_sheet(workbook, budgetSheet, 'Budgets');
  }

  const isAll = selectedWallets.length === allWallets.length;
  const nameTag = isAll ? 'tous_portefeuilles' : `selection_${selectedWallets.length}_portefeuilles`;
  const todayIso = format(new Date(), 'yyyy-MM-dd');
  const todayFr = format(new Date(), 'dd/MM/yyyy');
  const baseFileName = `gestion_rb-${nameTag}-${todayIso}`;
  const finalFileName = photoEntries.length > 0 ? `${baseFileName}.zip` : `${baseFileName}.xlsx`;
  const sharedCurrency = selectedWallets.every((w) => w.currency === selectedWallets[0].currency)
    ? selectedWallets[0].currency
    : 'MULTI';
  const scopeTitle = isAll
    ? `Tous les portefeuilles (${selectedWallets.length})`
    : `${selectedWallets.length} portefeuilles (${selectedWallets.map((w) => w.name).join(', ')})`;
  const subject = isAll
    ? `RENOVEX BAT · Export complet (${todayFr})`
    : `RENOVEX BAT · Export ${selectedWallets.length} portefeuilles (${todayFr})`;
  const summaryLines = [
    `RENOVEX BAT · Gestion_RB`,
    `Export du ${todayFr} — ${scopeTitle}`,
    `Fichier : ${finalFileName} (Transactions, Comptabilité, TVA${photoEntries.length > 0 ? `, ${photoEntries.length} photo${photoEntries.length > 1 ? 's' : ''}` : ''})`,
    ``,
    `• Opérations : ${scopedTxs.length}`,
    `• CA HT : ${formatShareAmount(sumIncomeHt, sharedCurrency)}`,
    `• ACHATS HT : ${formatShareAmount(sumExpenseHt, sharedCurrency)}`,
    `• Bénéfice comptable : ${formatShareAmount(globalProfitHt, sharedCurrency)} (${globalMarginPct.toFixed(1)} %)`,
    `• IBS (23 %) : ${formatShareAmount(globalIbs, sharedCurrency)}`,
    `• TVA (Différence) : ${formatShareAmount(globalVatDiff, sharedCurrency)}`,
    `• Bénéfice net : ${formatShareAmount(globalNetProfit, sharedCurrency)}`,
    ``,
    `Veuillez trouver ci-joint le fichier d’export complet.`,
  ];

  return finalizeWorkbookDownload(workbook, baseFileName, photoEntries, {
    autoDownload: options?.autoDownload,
    subject,
    summaryText: summaryLines.join('\n'),
  });
}

// =============================================================================
// EXCEL WALLET IMPORT (Identical format to exported Transactions Excel table)
// =============================================================================

export interface ParsedWalletTransactionRow {
  date: string;
  type: TransactionType;
  amount: number;
  categoryLabel: string;
  subCategoryLabel: string;
  matchedCategoryId: string | null;
  pendingCategoryKey: string | null;
  vatRate: number;
  isAccounted: boolean;
  authorName: string;
  note: string;
  excludeFromReport: boolean;
}

export interface PendingImportCategory {
  key: string;
  name: string;
  parentCategory?: string;
  type: 'expense' | 'income';
  color: string;
  icon: string;
}

export interface ParsedWalletImport {
  suggestedWalletName: string;
  suggestedWalletType: WalletType;
  suggestedCurrency: CurrencyCode;
  suggestedInitialBalance: number;
  transactions: ParsedWalletTransactionRow[];
  newCategories: PendingImportCategory[];
  expenseCount: number;
  incomeCount: number;
  transferCount: number;
  totalIncome: number;
  totalExpense: number;
  accountedCount: number;
  unaccountedCount: number;
  skippedRows: number;
  truncated: boolean;
}

function normalizeMatchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function stripTrailingParenSuffix(value: string): string {
  return value.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function parseExcelNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  let cleaned = str.replace(/[\u00A0\s%]/g, '').replace(/[a-zA-Z€$£]+/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseExcelIsoDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && raw > 20000 && raw < 90000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return format(raw, 'yyyy-MM-dd');
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const frMatch = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (frMatch) {
    const day = Number(frMatch[1]);
    const month = Number(frMatch[2]);
    let year = Number(frMatch[3]);
    if (year < 100) year += 2000;
    if (year >= 1990 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function parseExcelTxType(raw: unknown, rawAmount: number | null): TransactionType | null {
  const norm = normalizeMatchText(String(raw ?? ''));
  if (norm) {
    if (
      norm.includes('depense') ||
      norm.includes('expense') ||
      norm.includes('achat') ||
      norm.includes('sortie') ||
      norm === '-'
    ) {
      return 'expense';
    }
    if (
      norm.includes('revenu') ||
      norm.includes('income') ||
      norm.includes('recette') ||
      norm.includes('entree') ||
      norm.includes('vente') ||
      norm === '+'
    ) {
      return 'income';
    }
    if (norm.includes('dette') || norm.includes('transfer')) {
      return 'transfer';
    }
  }
  if (rawAmount !== null) {
    return rawAmount < 0 ? 'expense' : 'income';
  }
  return null;
}

function parseExcelBoolean(raw: unknown, defaultVal = false): boolean {
  if (typeof raw === 'boolean') return raw;
  const norm = normalizeMatchText(String(raw ?? ''));
  if (!norm || norm === '-' || norm === '—') return defaultVal;
  if (
    norm === 'oui' ||
    norm === 'yes' ||
    norm === 'true' ||
    norm === '1' ||
    norm === 'x' ||
    norm === 'vrai' ||
    norm === 'comptabilise' ||
    norm === 'comptabilisee' ||
    norm === 'comptabilises'
  ) {
    return true;
  }
  if (
    norm === 'non' ||
    norm === 'no' ||
    norm === 'false' ||
    norm === '0' ||
    norm === 'faux' ||
    norm.startsWith('non ')
  ) {
    return false;
  }
  return defaultVal;
}

function parseWalletTypeLabel(raw: string): WalletType {
  const norm = normalizeMatchText(raw);
  if (norm.includes('espece') || norm.includes('cash') || norm.includes('caisse')) return 'cash';
  if (norm.includes('epargne') || norm.includes('saving')) return 'savings';
  if (norm.includes('credit') || norm.includes('carte')) return 'credit';
  return 'bank';
}

export function exportWalletImportTemplateExcel(
  defaultCurrency: CurrencyCode,
  defaultAccountName: string
): void {
  const today = format(new Date(), 'yyyy-MM-dd');
  const sampleRows: ExportRow[] = [
    {
      Date: today,
      Type: 'Revenu',
      Portefeuille: 'Mon chantier',
      Catégorie: 'Situation',
      'Sous-catégorie': '—',
      'Montant TTC': 150000,
      'Montant HT': 126050.42,
      'Taux TVA (%)': 19,
      'Montant TVA': 23949.58,
      Devise: defaultCurrency,
      Comptabilisé: 'Oui',
      Compte: defaultAccountName || 'Utilisateur',
      Note: 'Exemple de revenu comptabilisé',
      'Exclu du rapport': 'Non',
      'Nb photos': 0,
      'Photos jointes': '',
    },
    {
      Date: today,
      Type: 'Dépense',
      Portefeuille: 'Mon chantier',
      Catégorie: 'MAÇONNERIE ET ENDUIT CIMENT',
      'Sous-catégorie': 'ACHAT CIMENT (MAÇON)',
      'Montant TTC': -45000,
      'Montant HT': -37815.13,
      'Taux TVA (%)': 19,
      'Montant TVA': 7184.87,
      Devise: defaultCurrency,
      Comptabilisé: 'Oui',
      Compte: defaultAccountName || 'Utilisateur',
      Note: 'Exemple de dépense avec TVA',
      'Exclu du rapport': 'Non',
      'Nb photos': 0,
      'Photos jointes': '',
    },
    {
      Date: today,
      Type: 'Dépense',
      Portefeuille: 'Mon chantier',
      Catégorie: 'VOITURES',
      'Sous-catégorie': 'CARBURANT (VOIT)',
      'Montant TTC': -5000,
      'Montant HT': -5000,
      'Taux TVA (%)': 0,
      'Montant TVA': 0,
      Devise: defaultCurrency,
      Comptabilisé: 'Non',
      Compte: defaultAccountName || 'Utilisateur',
      Note: 'Exemple non comptabilisé',
      'Exclu du rapport': 'Non',
      'Nb photos': 0,
      'Photos jointes': '',
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(sampleRows);
  sheet['!cols'] = TX_SHEET_COLS;
  applyExcelThousandsFormat(sheet, TX_AMOUNT_COL_INDICES);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Transactions');
  triggerXlsxDownload(workbook, `gestion_rb-modele-portefeuille.xlsx`);
}

export async function parseWalletExcelFile(
  file: File,
  existingCategories: Category[],
  defaultCurrency: CurrencyCode,
  defaultAccountName: string
): Promise<ParsedWalletImport> {
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  let workbook: XLSX.WorkBook;
  if (isCsv) {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const fsDelim = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
    workbook = XLSX.read(text, { type: 'string', FS: fsDelim });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: 'array' });
  }

  if (workbook.SheetNames.length === 0) {
    throw new Error('Le fichier Excel ne contient aucune feuille.');
  }

  let metaWalletName = '';
  let metaWalletType: WalletType = 'bank';
  let metaCurrency: CurrencyCode | null = null;
  let metaInitialBalance = 0;

  const metaSheetName = workbook.SheetNames.find((n) => {
    const norm = normalizeMatchText(n);
    return norm.includes('comptabilit') || norm.includes('portefeuille');
  });
  if (metaSheetName) {
    const metaRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[metaSheetName],
      { defval: '' }
    );
    for (const r of metaRows) {
      const rub = normalizeMatchText(String(r['Rubrique'] ?? r['rubrique'] ?? ''));
      const val = r['Valeur'] ?? r['valeur'];
      if (!rub) continue;
      if (rub === 'nom du portefeuille' && String(val ?? '').trim()) {
        metaWalletName = String(val).trim();
      } else if (rub === 'type' && String(val ?? '').trim()) {
        metaWalletType = parseWalletTypeLabel(String(val));
      } else if (rub === 'devise' && String(val ?? '').trim()) {
        const up = String(val).trim().toUpperCase();
        if (ALLOWED_CURRENCIES.includes(up as CurrencyCode)) {
          metaCurrency = up as CurrencyCode;
        }
      } else if (rub === 'solde initial') {
        const parsedInit = parseExcelNumber(val);
        if (parsedInit !== null) metaInitialBalance = sanitizeAmount(parsedInit);
      }
    }
  }

  const txSheetName =
    workbook.SheetNames.find((n) => normalizeMatchText(n).includes('transaction')) ??
    workbook.SheetNames[0];
  const txSheet = workbook.Sheets[txSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(txSheet, { defval: '' });

  if (rawRows.length === 0) {
    throw new Error('Aucune ligne trouvée dans la feuille Transactions du fichier Excel.');
  }

  const headerKeys = Object.keys(rawRows[0]);
  const findCol = (candidates: string[]) =>
    headerKeys.find((k) => {
      const norm = normalizeMatchText(k).replace(/[^a-z0-9]/g, '');
      return candidates.includes(norm);
    });

  const dateCol = findCol(['date', 'jour']);
  const typeCol = findCol(['type', 'nature', 'sens', 'operation']);
  const walletCol = findCol(['portefeuille', 'wallet']);
  const catCol = findCol(['categorie', 'categorieparente', 'groupe', 'category']);
  const subCatCol = findCol(['souscategorie', 'subcategory', 'souscategories']);
  const amountTtcCol = findCol([
    'montantttc',
    'montant',
    'amount',
    'somme',
    'total',
    'prix',
    'montantnet',
  ]);
  const amountHtCol = findCol(['montantht', 'ht']);
  const vatRateCol = findCol(['tauxtva', 'tva', 'vat', 'vatrate', 'tauxdetva']);
  const accountedCol = findCol([
    'comptabilise',
    'comptabilisee',
    'comptabilises',
    'compta',
    'pointe',
    'accounted',
  ]);
  const accountCol = findCol(['compte', 'auteur', 'utilisateur', 'saisipar', 'author', 'account']);
  const noteCol = findCol(['note', 'notes', 'description', 'libelle', 'commentaire', 'detail']);
  const currencyCol = findCol(['devise', 'currency', 'monnaie']);
  const excludeCol = findCol(['excludurapport', 'exclu', 'exclude', 'excludefromreport']);

  if (!amountTtcCol && !amountHtCol) {
    throw new Error(
      'Colonne « Montant » ou « Montant TTC » introuvable. Utilisez le format Excel exporté par Gestion_RB.'
    );
  }

  const newCategoryMap = new Map<string, PendingImportCategory>();

  const matchOrQueueCategory = (
    type: 'expense' | 'income',
    rawParent: string,
    rawSub: string
  ): {
    categoryLabel: string;
    subCategoryLabel: string;
    matchedCategoryId: string | null;
    pendingCategoryKey: string | null;
  } => {
    const cleanParent = rawParent.trim();
    const cleanSub = rawSub.trim() === '—' ? '' : rawSub.trim();

    if (!cleanParent && !cleanSub) {
      const fallbackId = type === 'income' ? 'other_income' : 'dep_travaux_divers';
      const fallbackCat = existingCategories.find((c) => c.id === fallbackId);
      return {
        categoryLabel: fallbackCat?.parentCategory || fallbackCat?.name || (type === 'income' ? 'Autre revenu' : 'TRAVAUX DIVERS'),
        subCategoryLabel: fallbackCat ? formatSubCategoryLabel(fallbackCat) : fallbackId,
        matchedCategoryId: fallbackId,
        pendingCategoryKey: null,
      };
    }

    const normParent = normalizeMatchText(cleanParent);
    const normSub = normalizeMatchText(cleanSub);
    const normSubStripped = normalizeMatchText(stripTrailingParenSuffix(cleanSub));

    const sameTypeCats = existingCategories.filter((c) => c.type === type);

    const exactMatch = sameTypeCats.find((c) => {
      const cNameNorm = normalizeMatchText(c.name);
      const cNameStripped = normalizeMatchText(stripTrailingParenSuffix(c.name));
      const cLabelNorm = normalizeMatchText(formatSubCategoryLabel(c));
      const cParentNorm = normalizeMatchText(c.parentCategory || c.name);

      if (normSub) {
        const subMatches =
          cLabelNorm === normSub ||
          cNameNorm === normSub ||
          cNameStripped === normSubStripped;
        if (!subMatches) return false;
        return !normParent || cParentNorm === normParent;
      }
      return (
        cLabelNorm === normParent ||
        cNameNorm === normParent ||
        cNameStripped === normalizeMatchText(stripTrailingParenSuffix(cleanParent)) ||
        (cParentNorm === normParent && cNameNorm === normParent)
      );
    });

    if (exactMatch) {
      return {
        categoryLabel: exactMatch.parentCategory || exactMatch.name,
        subCategoryLabel: formatSubCategoryLabel(exactMatch),
        matchedCategoryId: exactMatch.id,
        pendingCategoryKey: null,
      };
    }

    if (normSub) {
      const subOnlyMatch = sameTypeCats.find((c) => {
        const cLabelNorm = normalizeMatchText(formatSubCategoryLabel(c));
        const cNameNorm = normalizeMatchText(c.name);
        return cLabelNorm === normSub || cNameNorm === normSub;
      });
      if (subOnlyMatch) {
        return {
          categoryLabel: subOnlyMatch.parentCategory || subOnlyMatch.name,
          subCategoryLabel: formatSubCategoryLabel(subOnlyMatch),
          matchedCategoryId: subOnlyMatch.id,
          pendingCategoryKey: null,
        };
      }
    }

    if (type === 'income') {
      const flatName = clampString(
        cleanParent || cleanSub || 'Autre revenu',
        SCHEMA_LIMITS.categoryNameMaxLength
      );
      const key = `income::${normalizeMatchText(flatName)}`;
      if (!newCategoryMap.has(key)) {
        newCategoryMap.set(key, {
          key,
          name: flatName,
          type: 'income',
          color: '#16A34A',
          icon: 'coins',
        });
      }
      return {
        categoryLabel: flatName,
        subCategoryLabel: flatName,
        matchedCategoryId: null,
        pendingCategoryKey: key,
      };
    }

    const resolvedParent = clampString(
      cleanParent || stripTrailingParenSuffix(cleanSub) || 'PERSONNALISÉ',
      SCHEMA_LIMITS.categoryParentMaxLength
    );
    const resolvedName = cleanSub
      ? buildSubCategoryNameWithAbbr(
          cleanSub,
          resolvedParent,
          SCHEMA_LIMITS.categoryNameMaxLength
        )
      : clampString(resolvedParent, SCHEMA_LIMITS.categoryNameMaxLength);

    const key = `${type}:${normalizeMatchText(resolvedParent)}:${normalizeMatchText(resolvedName)}`;
    if (!newCategoryMap.has(key)) {
      const idx = newCategoryMap.size;
      newCategoryMap.set(key, {
        key,
        name: resolvedName,
        parentCategory: resolvedParent,
        type,
        color: COLOR_PALETTE[idx % COLOR_PALETTE.length],
        icon: 'tag',
      });
    }

    return {
      categoryLabel: resolvedParent,
      subCategoryLabel: resolvedName,
      matchedCategoryId: null,
      pendingCategoryKey: key,
    };
  };

  const parsedTxs: ParsedWalletTransactionRow[] = [];
  const detectedWalletNames = new Set<string>();
  let detectedCurrency: CurrencyCode | null = metaCurrency;
  let skippedRows = 0;

  for (const row of rawRows) {
    const rawTtc = amountTtcCol ? parseExcelNumber(row[amountTtcCol]) : null;
    const rawHt = amountHtCol ? parseExcelNumber(row[amountHtCol]) : null;
    const rawVatRate = vatRateCol ? parseExcelNumber(row[vatRateCol]) : null;
    const vatRate = sanitizeVatRate(rawVatRate ?? 0);

    let signedAmount = rawTtc;
    if ((signedAmount === null || signedAmount === 0) && rawHt !== null && rawHt !== 0) {
      signedAmount = Math.round(rawHt * (1 + vatRate / 100) * 100) / 100;
    }

    const absAmount = signedAmount !== null ? sanitizeAmount(Math.abs(signedAmount)) : 0;
    const parsedDate = dateCol ? parseExcelIsoDate(row[dateCol]) : null;
    const parsedType = parseExcelTxType(typeCol ? row[typeCol] : '', signedAmount);

    if (absAmount <= 0 || !parsedType) {
      skippedRows += 1;
      continue;
    }

    const finalDate = parsedDate || format(new Date(), 'yyyy-MM-dd');

    if (walletCol) {
      const wn = String(row[walletCol] ?? '').trim();
      if (wn && wn.toLowerCase() !== 'inconnu') detectedWalletNames.add(wn);
    }

    if (!detectedCurrency && currencyCol) {
      const cCode = String(row[currencyCol] ?? '').trim().toUpperCase();
      if (ALLOWED_CURRENCIES.includes(cCode as CurrencyCode)) {
        detectedCurrency = cCode as CurrencyCode;
      }
    }

    const rawParent = catCol ? String(row[catCol] ?? '') : '';
    const rawSub = subCatCol ? String(row[subCatCol] ?? '') : '';
    const isAccounted =
      parsedType === 'transfer'
        ? false
        : parseExcelBoolean(accountedCol ? row[accountedCol] : '', false);
    const authorName = clampString(
      (accountCol ? String(row[accountCol] ?? '').trim() : '') || defaultAccountName || 'Utilisateur',
      SCHEMA_LIMITS.authorNameMaxLength
    );
    const note = clampString(noteCol ? String(row[noteCol] ?? '') : '', SCHEMA_LIMITS.noteMaxLength);
    const excludeFromReport = excludeCol ? parseExcelBoolean(row[excludeCol], false) : false;

    if (parsedType === 'transfer') {
      parsedTxs.push({
        date: finalDate,
        type: 'transfer',
        amount: absAmount,
        categoryLabel: 'Dettes',
        subCategoryLabel: '—',
        matchedCategoryId: 'transfer',
        pendingCategoryKey: null,
        vatRate: 0,
        isAccounted: false,
        authorName,
        note,
        excludeFromReport,
      });
    } else {
      const catMatch = matchOrQueueCategory(parsedType, rawParent, rawSub);
      parsedTxs.push({
        date: finalDate,
        type: parsedType,
        amount: absAmount,
        categoryLabel: catMatch.categoryLabel,
        subCategoryLabel: catMatch.subCategoryLabel,
        matchedCategoryId: catMatch.matchedCategoryId,
        pendingCategoryKey: catMatch.pendingCategoryKey,
        vatRate,
        isAccounted,
        authorName,
        note,
        excludeFromReport,
      });
    }
  }

  const maxImportTxs = 300;
  const truncated = parsedTxs.length > maxImportTxs;
  const finalTxs = truncated ? parsedTxs.slice(0, maxImportTxs) : parsedTxs;

  const usedPendingKeys = new Set(
    finalTxs.map((t) => t.pendingCategoryKey).filter((k): k is string => Boolean(k))
  );
  const newCategories = Array.from(newCategoryMap.values()).filter((c) =>
    usedPendingKeys.has(c.key)
  );

  let expenseCount = 0;
  let incomeCount = 0;
  let transferCount = 0;
  let totalIncome = 0;
  let totalExpense = 0;
  let accountedCount = 0;
  let unaccountedCount = 0;

  for (const tx of finalTxs) {
    if (tx.type === 'expense') {
      expenseCount += 1;
      totalExpense += tx.amount;
      if (tx.isAccounted) accountedCount += 1;
      else unaccountedCount += 1;
    } else if (tx.type === 'income') {
      incomeCount += 1;
      totalIncome += tx.amount;
      if (tx.isAccounted) accountedCount += 1;
      else unaccountedCount += 1;
    } else {
      transferCount += 1;
    }
  }

  const baseFileName = file.name
    .replace(/\.(xlsx|xls|csv)$/i, '')
    .replace(/^gestion_rb[-_]?/i, '')
    .replace(/[-_]\d{4}-\d{2}-\d{2}$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const suggestedWalletName = clampString(
    metaWalletName ||
      (detectedWalletNames.size === 1 ? Array.from(detectedWalletNames)[0] : '') ||
      baseFileName ||
      'Portefeuille importé',
    SCHEMA_LIMITS.walletNameMaxLength
  );

  return {
    suggestedWalletName,
    suggestedWalletType: metaWalletType,
    suggestedCurrency: detectedCurrency ?? defaultCurrency,
    suggestedInitialBalance: metaInitialBalance,
    transactions: finalTxs,
    newCategories,
    expenseCount,
    incomeCount,
    transferCount,
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpense: Math.round(totalExpense * 100) / 100,
    accountedCount,
    unaccountedCount,
    skippedRows,
    truncated,
  };
}

export interface WalletImportOptions {
  targetMode: 'new' | 'existing';
  existingWalletId?: string;
  walletName: string;
  walletType: WalletType;
  walletCurrency: CurrencyCode;
  initialBalance: number;
  includeInTotal: boolean;
}

export async function importWalletFromExcel(
  uid: string,
  parsed: ParsedWalletImport,
  options: WalletImportOptions
): Promise<{ walletId: string; importedCount: number; createdCategoriesCount: number }> {
  const path = `users/${uid}/wallets`;

  const createdCategoryIdsByKey = new Map<string, string>();
  if (parsed.newCategories.length > 0) {
    const chunkSize = 150;
    for (let i = 0; i < parsed.newCategories.length; i += chunkSize) {
      const chunk = parsed.newCategories.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const cat of chunk) {
        const catId = generateId('cat');
        createdCategoryIdsByKey.set(cat.key, catId);
        const cleanParent =
          cat.type === 'expense' && cat.parentCategory
            ? clampString(cat.parentCategory, SCHEMA_LIMITS.categoryParentMaxLength)
            : '';
        batch.set(doc(db, 'users', uid, 'categories', catId), {
          userId: uid,
          name: clampString(cat.name, SCHEMA_LIMITS.categoryNameMaxLength) || 'Catégorie',
          ...(cleanParent ? { parentCategory: cleanParent } : {}),
          type: cat.type,
          icon: clampString(cat.icon || 'tag', SCHEMA_LIMITS.iconMaxLength),
          color: sanitizeHexColor(cat.color, '#496779'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/categories`);
      }
    }
  }

  const netDelta = sanitizeAmount(parsed.totalIncome - parsed.totalExpense);
  let targetWalletId = options.existingWalletId || '';

  if (options.targetMode === 'new' || !targetWalletId) {
    const typeMeta = WALLET_TYPES.find((t) => t.type === options.walletType) ?? WALLET_TYPES[1];
    const cleanInit = sanitizeAmount(options.initialBalance);
    const computedBalance = sanitizeAmount(cleanInit + netDelta);
    const newId = generateId('w');
    try {
      await setDoc(doc(db, 'users', uid, 'wallets', newId), {
        userId: uid,
        name:
          clampString(options.walletName, SCHEMA_LIMITS.walletNameMaxLength) ||
          'Portefeuille importé',
        type: options.walletType,
        currency: sanitizeCurrency(options.walletCurrency),
        initialBalance: cleanInit,
        balance: computedBalance,
        color: typeMeta.defaultColor,
        icon: typeMeta.defaultIcon,
        includeInTotal: Boolean(options.includeInTotal),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      targetWalletId = newId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${path}/${newId}`);
    }
  } else if (netDelta !== 0) {
    try {
      await updateDoc(doc(db, 'users', uid, 'wallets', targetWalletId), {
        balance: increment(netDelta),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${path}/${targetWalletId}`);
    }
  }

  const txBatchSize = 200;
  for (let i = 0; i < parsed.transactions.length; i += txBatchSize) {
    const chunk = parsed.transactions.slice(i, i + txBatchSize);
    const batch = writeBatch(db);
    for (const tx of chunk) {
      const txId = generateId('tx');
      const resolvedCategoryId =
        tx.type === 'transfer'
          ? 'transfer'
          : tx.matchedCategoryId ||
            (tx.pendingCategoryKey ? createdCategoryIdsByKey.get(tx.pendingCategoryKey) : null) ||
            (tx.type === 'income' ? 'other_income' : 'dep_travaux_divers');

      batch.set(doc(db, 'users', uid, 'wallets', targetWalletId, 'transactions', txId), {
        userId: uid,
        walletId: targetWalletId,
        type: tx.type,
        amount: sanitizePositiveAmount(tx.amount),
        categoryId: clampString(resolvedCategoryId, SCHEMA_LIMITS.categoryIdMaxLength),
        note: clampString(tx.note || '', SCHEMA_LIMITS.noteMaxLength),
        date: tx.date,
        excludeFromReport: Boolean(tx.excludeFromReport),
        isAccounted: tx.type === 'transfer' ? false : Boolean(tx.isAccounted),
        authorName: clampString(tx.authorName || '', SCHEMA_LIMITS.authorNameMaxLength),
        vatRate: tx.type === 'transfer' ? 0 : sanitizeVatRate(tx.vatRate),
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${uid}/wallets/${targetWalletId}/transactions`
      );
    }
  }

  return {
    walletId: targetWalletId,
    importedCount: parsed.transactions.length,
    createdCategoriesCount: createdCategoryIdsByKey.size,
  };
}

// =============================================================================
// SAUVEGARDE JSON COMPLÈTE & EXPORT PDF MENSUEL PAR CHANTIER
// =============================================================================

export function exportFullBackupJson(data: {
  wallets: Wallet[];
  transactions: Transaction[];
  budgets: Budget[];
  categories: Category[];
  recurringBills: RecurringBill[];
}): void {
  const backup = {
    app: 'GESTION_RB',
    exportedAt: new Date().toISOString(),
    version: 1,
    data,
  };
  const jsonString = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const fileName = `gestion_rb-sauvegarde-${format(new Date(), 'yyyy-MM-dd')}.json`;
  triggerBlobDownload(blob, fileName);
}

export function exportWalletMonthlyPdf(
  wallet: Wallet,
  allTransactions: Transaction[],
  resolveCategory: CategoryResolver,
  month?: string
): void {
  const targetMonth = month && /^\d{4}-\d{2}$/.test(month)
    ? month
    : format(new Date(), 'yyyy-MM');

  const monthTxs = allTransactions
    .filter(
      (tx) =>
        tx.walletId === wallet.id &&
        tx.type !== 'transfer' &&
        tx.date.startsWith(targetMonth)
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const m = computeWalletMetrics(wallet, monthTxs);
  const docPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const cur = wallet.currency || 'DZD';

  docPdf.setFontSize(16);
  docPdf.setTextColor(15, 23, 42);
  docPdf.text('RENOVEX BAT · Fiche Comptable Mensuelle', 14, 18);

  docPdf.setFontSize(10);
  docPdf.setTextColor(71, 85, 105);
  docPdf.text(`Portefeuille / Chantier : ${wallet.name}`, 14, 26);
  docPdf.text(`Période : ${targetMonth}   |   Devise : ${cur}`, 14, 32);
  docPdf.text(`Édité le : ${format(new Date(), 'dd/MM/yyyy')}`, 14, 38);

  autoTable(docPdf, {
    startY: 44,
    head: [['Indicateur comptable', 'Montant', 'Détail']],
    body: [
      ['CA HT (Revenus comptabilisés HT)', formatShareAmount(m.accountedIncomeHt, cur), `${m.accountedCount} op. comptabilisées`],
      ['ACHATS HT (Dépenses comptabilisées HT)', formatShareAmount(m.accountedExpenseHt, cur), `${m.pendingCount} op. en attente`],
      ['Bénéfice comptable (CA HT − ACHATS HT)', formatShareAmount(m.profitHt, cur), `Marge : ${m.profitMarginHtPct.toFixed(1)} %`],
      ['IBS (23 % du bénéfice comptable)', formatShareAmount(m.ibsAmount, cur), 'Taux 23 %'],
      ['TVA Collectée (Revenus)', formatShareAmount(m.incomeVat, cur), ''],
      ['TVA Déductible (Dépenses)', formatShareAmount(m.expenseVat, cur), ''],
      ['Différence TVA', formatShareAmount(m.vatDifference, cur), m.vatDifference > 0 ? 'TVA à reverser' : 'Crédit / solde nul'],
      ['Bénéfice net', formatShareAmount(m.netProfit, cur), 'Après IBS & TVA à reverser'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [22, 163, 74] },
    styles: { fontSize: 9, cellPadding: 2.5 },
  });

  const lastY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  docPdf.setFontSize(11);
  docPdf.setTextColor(15, 23, 42);
  docPdf.text(`Opérations du mois (${monthTxs.length})`, 14, lastY + 10);

  const txBody = monthTxs.length > 0
    ? monthTxs.map((tx) => {
        const catMeta = resolveCategoryMeta(resolveCategory, tx.categoryId, tx.type);
        const typeLabel = tx.type === 'income' ? 'Revenu' : 'Dépense';
        const ht = computeHtAmount(tx.amount, tx.vatRate, 'ttc');
        return [
          tx.date,
          typeLabel,
          catMeta.displayLabel,
          formatShareAmount(tx.type === 'expense' ? -tx.amount : tx.amount, ''),
          formatShareAmount(tx.type === 'expense' ? -ht : ht, ''),
          tx.isAccounted ? 'Oui' : 'Non',
          (tx.note || '').slice(0, 32),
        ];
      })
    : [['—', '—', 'Aucune opération pour ce mois', '0', '0', '—', '']];

  autoTable(docPdf, {
    startY: lastY + 14,
    head: [['Date', 'Type', 'Catégorie', 'TTC', 'HT', 'Compt.', 'Note']],
    body: txBody,
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] },
    styles: { fontSize: 8, cellPadding: 2 },
  });

  const slug = wallet.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'chantier';
  const fileName = `gestion_rb-${slug}-${targetMonth}.pdf`;
  const pdfBlob = docPdf.output('blob');
  triggerBlobDownload(pdfBlob, fileName);
}
