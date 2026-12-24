import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode =
  | 'EUR'
  | 'USD'
  | 'MAD'
  | 'DZD'
  | 'TND'
  | 'XOF'
  | 'CHF'
  | 'CAD'
  | 'GBP';

export type WalletType = 'cash' | 'bank' | 'savings' | 'credit';
export type TransactionType = 'expense' | 'income' | 'transfer';
export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';
export type AppTab = 'home' | 'transactions' | 'accounting' | 'budgets' | 'reports' | 'account';
export type WalletMemberRole = 'editor' | 'viewer';
export type WalletAccessRole = 'owner' | WalletMemberRole;
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

export type DatePeriodMode = 'day' | 'month' | 'all' | 'custom';

export interface DatePeriodFilter {
  mode: DatePeriodMode;
  day: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export const ALLOWED_CURRENCIES: readonly CurrencyCode[] = [
  'EUR',
  'USD',
  'MAD',
  'DZD',
  'TND',
  'XOF',
  'CHF',
  'CAD',
  'GBP',
] as const;

/** Synchronized verbatim with firebase-blueprint.json */
export const SCHEMA_LIMITS = {
  idMaxLength: 128,
  displayNameMaxLength: 100,
  authorNameMaxLength: 100,
  emailMaxLength: 200,
  walletNameMaxLength: 60,
  categoryIdMaxLength: 64,
  categoryNameMaxLength: 48,
  categoryParentMaxLength: 60,
  noteMaxLength: 240,
  photoNameMaxLength: 120,
  photoDataUrlMaxLength: 260_000,
  photoMaxBytes: 200_000,
  maxPhotosPerTransaction: 10,
  recurringTitleMaxLength: 80,
  iconMaxLength: 32,
  maxAmount: 1_000_000_000,
  maxVatRate: 100,
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  hexColorPattern: /^#[0-9a-fA-F]{6}$/,
  isoDatePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  yearMonthPattern: /^[0-9]{4}-[0-9]{2}$/,
} as const;

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  defaultCurrency: CurrencyCode;
  theme: 'light' | 'dark';
  hideBalances: boolean;
  hasSeededDemo: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Wallet {
  id: string;
  userId: string; // Always the wallet owner's UID
  name: string;
  type: WalletType;
  currency: CurrencyCode;
  balance: number;
  initialBalance: number;
  color: string;
  icon: string;
  includeInTotal: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  // Client-side runtime access metadata (not persisted on the Wallet doc)
  accessRole?: WalletAccessRole;
  ownerName?: string;
  sharedRefId?: string;
}

export interface Transaction {
  id: string;
  userId: string; // Wallet owner's UID
  walletId: string;
  toWalletId?: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  note: string;
  date: string; // YYYY-MM-DD
  excludeFromReport: boolean;
  isAccounted?: boolean;
  authorName?: string;
  vatRate?: number;
  createdByUid?: string;
  photoId?: string;
  photoName?: string;
  photoIds?: string[];
  photoNames?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  // Client-side runtime indicator for Firestore path routing (not persisted)
  storageLocation?: 'legacy' | 'wallet';
}

export function getTransactionPhotoIds(tx: Pick<Transaction, 'photoId' | 'photoIds'>): string[] {
  const ids: string[] = [];
  if (Array.isArray(tx.photoIds)) {
    for (const id of tx.photoIds) {
      if (typeof id === 'string' && id.trim() && !ids.includes(id)) {
        ids.push(id);
      }
    }
  }
  if (tx.photoId && !ids.includes(tx.photoId)) {
    ids.unshift(tx.photoId);
  }
  return ids;
}

export interface TransactionPhoto {
  id: string;
  ownerId: string;
  walletId: string;
  transactionId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  sizeBytes: number;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WalletMember {
  id: string; // memberUid
  ownerId: string;
  walletId: string;
  memberUid: string;
  memberEmail: string;
  memberName: string;
  role: WalletMemberRole;
  invitationId: string;
  invitedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SharedWalletRef {
  id: string;
  userId: string;
  ownerId: string;
  ownerName: string;
  walletId: string;
  invitationId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WalletInvitation {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  walletId: string;
  walletName: string;
  walletCurrency: CurrencyCode;
  walletColor: string;
  walletIcon: string;
  inviteeEmail: string;
  inviteeUid: string;
  inviteeName: string;
  role: WalletMemberRole;
  status: InvitationStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Budget {
  id: string;
  userId: string;
  categoryId: string; // specific category id or 'all'
  walletId: string; // specific wallet id or 'all'
  amount: number;
  month: string; // YYYY-MM
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  name: string;
  parentCategory?: string;
  type: 'expense' | 'income' | 'transfer';
  icon: string;
  color: string;
  isCustom?: boolean;
}

export interface RecurringBill {
  id: string;
  userId: string;
  title: string;
  walletId: string;
  categoryId: string;
  type: 'expense' | 'income';
  amount: number;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
