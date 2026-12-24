/**
 * MoneyFlow Firestore Security Rules — Dirty Dozen Payload Specification Tests
 *
 * Documents the 12 adversarial payloads verified against firestore.rules.
 * Each scenario MUST evaluate to PERMISSION_DENIED under the hardened ruleset.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: { uid: string; email_verified: boolean } | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-user PII profile read',
    actor: { uid: 'userB', email_verified: true },
    operation: 'get',
    path: '/users/userA',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId)',
  },
  {
    id: 2,
    name: 'Identity spoofing on wallet create',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/wallets/w1',
    payload: {
      userId: 'userB',
      name: 'Spoofed',
      type: 'cash',
      currency: 'EUR',
      balance: 100,
      initialBalance: 100,
      color: '#16A34A',
      icon: 'wallet',
      includeInTotal: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidWallet -> data.userId == request.auth.uid',
  },
  {
    id: 3,
    name: 'Shadow field injection on profile create',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA',
    payload: {
      userId: 'userA',
      displayName: 'Alice',
      email: 'alice@example.com',
      defaultCurrency: 'EUR',
      theme: 'light',
      hideBalances: false,
      hasSeededDemo: false,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUserProfile -> keys().hasOnly(...)',
  },
  {
    id: 4,
    name: 'Unverified email write attempt',
    actor: { uid: 'userA', email_verified: false },
    operation: 'create',
    path: '/users/userA/wallets/w1',
    payload: { userId: 'userA', name: 'Cash' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerified() -> request.auth.token.email_verified == true',
  },
  {
    id: 5,
    name: 'Orphaned transaction referencing missing wallet',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/transactions/tx1',
    payload: {
      userId: 'userA',
      walletId: 'missing_wallet',
      type: 'expense',
      amount: 25,
      categoryId: 'food',
      note: 'Lunch',
      date: '2026-12-12',
      excludeFromReport: false,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'walletExistsAfter(userId, incoming().walletId)',
  },
  {
    id: 6,
    name: 'Negative transaction amount',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/transactions/tx2',
    payload: {
      userId: 'userA',
      walletId: 'w1',
      type: 'expense',
      amount: -500,
      categoryId: 'food',
      note: '',
      date: '2026-12-12',
      excludeFromReport: false,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidTransaction -> data.amount > 0',
  },
  {
    id: 7,
    name: 'Self-transfer attack (same source and destination wallet)',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/transactions/tx3',
    payload: {
      userId: 'userA',
      walletId: 'w1',
      toWalletId: 'w1',
      type: 'transfer',
      amount: 100,
      categoryId: 'transfer',
      note: '',
      date: '2026-12-12',
      excludeFromReport: false,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidTransaction -> data.toWalletId != data.walletId',
  },
  {
    id: 8,
    name: 'Client-forged createdAt timestamp',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/transactions/tx4',
    payload: {
      userId: 'userA',
      walletId: 'w1',
      type: 'expense',
      amount: 12,
      categoryId: 'food',
      note: 'Coffee',
      date: '2026-12-12',
      excludeFromReport: false,
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 9,
    name: 'Immutable createdAt tampering on wallet update',
    actor: { uid: 'userA', email_verified: true },
    operation: 'update',
    path: '/users/userA/wallets/w1',
    payload: {
      createdAt: '2025-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == existing().createdAt && affectedKeys().hasOnly(...)',
  },
  {
    id: 10,
    name: 'Document ID poisoning with invalid characters',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/wallets/bad$id..hack',
    payload: { userId: 'userA', name: 'Bad' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(walletId)',
  },
  {
    id: 11,
    name: 'Oversized note DoS payload (> 240 chars)',
    actor: { uid: 'userA', email_verified: true },
    operation: 'create',
    path: '/users/userA/transactions/tx5',
    payload: {
      userId: 'userA',
      walletId: 'w1',
      type: 'expense',
      amount: 10,
      categoryId: 'food',
      note: 'x'.repeat(5000),
      date: '2026-12-12',
      excludeFromReport: false,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidTransaction -> data.note.size() <= 240',
  },
  {
    id: 12,
    name: 'Value poisoning on budget amount update (string instead of number)',
    actor: { uid: 'userA', email_verified: true },
    operation: 'update',
    path: '/users/userA/budgets/b1',
    payload: {
      amount: 'unlimited',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidBudget -> data.amount is number && data.amount > 0',
  },
];
