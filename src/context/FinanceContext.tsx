import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import {
  collection,
  doc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  waitForPendingWrites,
  where,
  type DocumentData,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  formatMoney,
  getCurrentYearMonth,
  getTodayIso,
  LEGACY_CATEGORY_FALLBACK,
} from '../constants/categories';
import {
  auth,
  db,
  handleFirestoreError,
  isOfflineOrUnavailableError,
  isTransientTargetCollisionError,
  OperationType,
} from '../firebase';
import {
  ensureUserProfile,
  removeStaleSharedWalletRef,
  updateUserPreferences,
} from '../services/financeService';
import {
  loadStoredNotifications,
  saveStoredNotifications,
  sendPhoneNotification,
  type AppNotification,
} from '../utils/phoneNotifications';
import {
  getTransactionPhotoIds,
  type AppTab,
  type Budget,
  type Category,
  type CurrencyCode,
  type DatePeriodFilter,
  type RecurringBill,
  type SharedWalletRef,
  type Transaction,
  type TransactionType,
  type UserProfile,
  type Wallet,
  type WalletAccessRole,
  type WalletInvitation,
  type WalletMemberRole,
} from '../types/finance';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

interface FinanceContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  dataLoading: boolean;
  wallets: Wallet[];
  ownWallets: Wallet[];
  sharedWallets: Wallet[];
  transactions: Transaction[];
  legacyTransactions: Transaction[];
  budgets: Budget[];
  customCategories: Category[];
  allCategories: Category[];
  recurringBills: RecurringBill[];
  incomingInvitations: WalletInvitation[];
  sentInvitations: WalletInvitation[];
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  selectedWalletId: string; // 'all' or walletId
  setSelectedWalletId: (id: string) => void;
  accountingWalletId: string | null;
  setAccountingWalletId: (id: string | null) => void;
  selectedMonth: string; // YYYY-MM
  setSelectedMonth: (ym: string) => void;
  dateFilter: DatePeriodFilter;
  setDateFilter: (next: DatePeriodFilter) => void;
  currency: CurrencyCode;
  hideBalances: boolean;
  toggleHideBalances: () => Promise<void>;
  toggleTheme: () => Promise<void>;
  getCategoryById: (id: string) => Category;
  getWalletById: (id: string) => Wallet | undefined;
  getWalletRole: (walletId: string) => WalletAccessRole | null;
  canEditWallet: (walletId: string) => boolean;
  isWalletOwner: (walletId: string) => boolean;
  // Modal controls
  openAddTransaction: (presetType?: TransactionType, presetWalletId?: string) => void;
  openEditTransaction: (tx: Transaction) => void;
  txModalState: {
    open: boolean;
    editing: Transaction | null;
    presetType: TransactionType;
    presetWalletId?: string;
  };
  closeTxModal: () => void;
  openWalletModal: (editing?: Wallet | null) => void;
  walletModalState: { open: boolean; editing: Wallet | null };
  closeWalletModal: () => void;
  openBudgetModal: (editing?: Budget | null) => void;
  budgetModalState: { open: boolean; editing: Budget | null };
  closeBudgetModal: () => void;
  openRecurringModal: (editing?: RecurringBill | null) => void;
  recurringModalState: { open: boolean; editing: RecurringBill | null };
  closeRecurringModal: () => void;
  openShareWalletModal: (wallet: Wallet) => void;
  shareWalletModalState: { open: boolean; wallet: Wallet | null };
  closeShareWalletModal: () => void;
  showToast: (text: string, tone?: 'success' | 'error') => void;
  toast: ToastMessage | null;
  // Notifications & Sync
  notifications: AppNotification[];
  unreadNotificationCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  syncNow: (manual?: boolean) => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function getTxFingerprint(tx: Transaction): string {
  return JSON.stringify([
    tx.type,
    tx.amount,
    tx.categoryId,
    tx.walletId,
    tx.date,
    tx.note ?? '',
    tx.vatRate ?? null,
    Boolean(tx.isAccounted),
    tx.photoId ?? '',
    tx.photoName ?? '',
    getTransactionPhotoIds(tx).join(','),
  ]);
}

function makeInitialDateFilter(): DatePeriodFilter {
  const today = getTodayIso();
  const ym = getCurrentYearMonth();
  return {
    mode: 'all',
    day: today,
    month: ym,
    startDate: `${ym}-01`,
    endDate: today,
  };
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [ownWallets, setOwnWallets] = useState<Wallet[]>([]);
  const [legacyOwnTxs, setLegacyOwnTxs] = useState<Transaction[]>([]);
  const [ownWalletTxsByWallet, setOwnWalletTxsByWallet] = useState<Record<string, Transaction[]>>({});

  // Shared wallets state
  const [sharedRefs, setSharedRefs] = useState<SharedWalletRef[]>([]);
  const [sharedWalletsByKey, setSharedWalletsByKey] = useState<Record<string, Wallet>>({});
  const [sharedRolesByKey, setSharedRolesByKey] = useState<Record<string, WalletMemberRole>>({});
  const [sharedTxsByKey, setSharedTxsByKey] = useState<Record<string, Transaction[]>>({});

  // Invitations state
  const [incomingInvitations, setIncomingInvitations] = useState<WalletInvitation[]>([]);
  const [sentInvitations, setSentInvitations] = useState<WalletInvitation[]>([]);

  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [customCategories, setCustomCategories] = useState<Category[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('all');
  const [accountingWalletId, setAccountingWalletId] = useState<string | null>(null);
  const [dateFilter, setDateFilterState] = useState<DatePeriodFilter>(() => makeInitialDateFilter());

  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    editing: Transaction | null;
    presetType: TransactionType;
    presetWalletId?: string;
  }>({ open: false, editing: null, presetType: 'expense' });

  const [walletModalState, setWalletModalState] = useState<{
    open: boolean;
    editing: Wallet | null;
  }>({ open: false, editing: null });

  const [budgetModalState, setBudgetModalState] = useState<{
    open: boolean;
    editing: Budget | null;
  }>({ open: false, editing: null });

  const [recurringModalState, setRecurringModalState] = useState<{
    open: boolean;
    editing: RecurringBill | null;
  }>({ open: false, editing: null });

  const [shareWalletModalState, setShareWalletModalState] = useState<{
    open: boolean;
    wallet: Wallet | null;
  }>({ open: false, wallet: null });

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);
  const [listenerEpoch, setListenerEpoch] = useState(0);

  // Notifications & Sync state
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const txFingerprintsRef = useRef>(new Map());
  const syncInFlightRef = useRef(false);
  const lastSyncedAtRef = useRef<number | null>(null);
  const recoveryTimerRef = useRef<number | null>(null);
  const recoveryAttemptsRef = useRef(0);
  const sharedRefsRef = useRef<SharedWalletRef[]>([]);
  sharedRefsRef.current = sharedRefs;
  const walletsRef = useRef<Wallet[]>([]);
  const currencyRef = useRef<CurrencyCode>('DZD');
  const getCategoryByIdRef = useRef<(id: string) => Category>((id) => ({
    id,
    name: 'Autre',
    type: 'expense',
    icon: 'tag',
    color: '#64748B',
  }));

  useEffect(() => {
    return () => {
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, []);

  const scheduleListenerRecovery = useCallback((contextPath: string) => {
    if (recoveryTimerRef.current !== null) return;
    if (recoveryAttemptsRef.current >= 6) {
      console.warn(
        `Firestore watch stream recovery limit reached (${contextPath}); keeping existing cached state.`
      );
      return;
    }
    const attempt = recoveryAttemptsRef.current + 1;
    recoveryAttemptsRef.current = attempt;
    const delayMs = Math.min(5000, 600 * attempt);
    console.warn(
      `Transient Firestore Target ID collision on ${contextPath}; re-attaching listeners in ${delayMs}ms (attempt ${attempt}).`
    );
    recoveryTimerRef.current = window.setTimeout(() => {
      recoveryTimerRef.current = null;
      setListenerEpoch((prev) => prev + 1);
    }, delayMs);
  }, []);

  const handleSnapshotError = useCallback(
    (err: unknown, operationType: OperationType, path: string) => {
      if (isTransientTargetCollisionError(err)) {
        scheduleListenerRecovery(path);
        return;
      }
      if (isOfflineOrUnavailableError(err)) {
        console.warn(`Firestore temporarily offline on ${path}; waiting for automatic reconnect.`);
        setDataLoading(false);
        return;
      }
      try {
        handleFirestoreError(err, operationType, path);
      } catch (wrapped) {
        setAsyncError(wrapped as Error);
      }
    },
    [scheduleListenerRecovery]
  );

  if (asyncError) {
    throw asyncError;
  }

  const selectedMonth = dateFilter.month;
  const setSelectedMonth = useCallback((ym: string) => {
    setDateFilterState((prev) => ({ ...prev, month: ym }));
  }, []);

  const setDateFilter = useCallback((next: DatePeriodFilter) => {
    setDateFilterState(next);
  }, []);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setOwnWallets([]);
        setLegacyOwnTxs([]);
        setOwnWalletTxsByWallet({});
        setSharedRefs([]);
        setSharedWalletsByKey({});
        setSharedRolesByKey({});
        setSharedTxsByKey({});
        setIncomingInvitations([]);
        setSentInvitations([]);
        setBudgets([]);
        setCustomCategories([]);
        setRecurringBills([]);
        setDataLoading(false);
        return;
      }

      setDataLoading(true);
      try {
        const ensured = await ensureUserProfile(firebaseUser);
        setProfile((prev) => prev ?? ensured);
      } catch (err) {
        if (isOfflineOrUnavailableError(err)) {
          console.warn('Offline during initial profile sync; continuing with local state.');
          setDataLoading(false);
        } else {
          setAsyncError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });
    return unsubscribe;
  }, []);

  // Core Firestore real-time subscriptions gated strictly on authReady & user.uid
  const uid = user?.uid;
  const userEmailLower = user?.email?.trim().toLowerCase() || '';
  const emailVerified = Boolean(user?.emailVerified);

  // Register native FCM Push Token on Android/iOS and store it in Firestore under users/{uid}/fcmTokens/{token}
  useEffect(() => {
    if (!authReady || !uid || !Capacitor.isNativePlatform()) return;

    let cancelled = false;

    const initPushNotifications = async () => {
      try {
        const perm = await PushNotifications.checkPermissions();
        if (perm.receive !== 'granted') {
          const req = await PushNotifications.requestPermissions();
          if (req.receive !== 'granted') return;
        }

        await PushNotifications.removeAllListeners();

        await PushNotifications.addListener('registration', async (token) => {
          if (cancelled || !token?.value) return;
          try {
            await setDoc(
              doc(db, 'users', uid, 'fcmTokens', token.value),
              {
                token: token.value,
                platform: Capacitor.getPlatform(),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } catch (err) {
            console.warn('Failed to save FCM token to Firestore:', err);
          }
        });

        await PushNotifications.addListener('registrationError', (err) => {
          console.warn('FCM registration error:', err);
        });

        await PushNotifications.addListener('pushNotificationReceived', (notification) => {
          if (cancelled) return;
          const title = notification.title || 'RENOVEX BAT';
          const body = notification.body || 'Nouvelle activité sur un portefeuille';
          void sendPhoneNotification(title, body, notification.id || `push-${Date.now()}`);
        });

        await PushNotifications.register();
      } catch (err) {
        console.warn('PushNotifications initialization skipped:', err);
      }
    };

    void initPushNotifications();

    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  // Load persisted notifications when active user changes
  useEffect(() => {
    txFingerprintsRef.current.clear();
    if (!uid) {
      setNotifications([]);
      setLastSyncedAt(null);
      lastSyncedAtRef.current = null;
      return;
    }
    setNotifications(loadStoredNotifications(uid));
  }, [uid]);

  const appendNotifications = useCallback(
    (incoming: AppNotification[]) => {
      if (!uid || incoming.length === 0) return;
      setNotifications((prev) => {
        const next = [...incoming, ...prev].slice(0, 50);
        saveStoredNotifications(uid, next);
        return next;
      });
    },
    [uid]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      if (!uid) return;
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        saveStoredNotifications(uid, next);
        return next;
      });
    },
    [uid]
  );

  const markAllNotificationsRead = useCallback(() => {
    if (!uid) return;
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      saveStoredNotifications(uid, next);
      return next;
    });
  }, [uid]);

  const clearNotifications = useCallback(() => {
    if (!uid) return;
    setNotifications([]);
    saveStoredNotifications(uid, []);
  }, [uid]);

  const processTxSnapshotChanges = useCallback(
    (
      snap: QuerySnapshot<DocumentData>,
      isInitial: boolean,
      storageLocation: 'legacy' | 'wallet'
    ) => {
      if (isInitial) {
        for (const d of snap.docs) {
          const tx: Transaction = {
            id: d.id,
            ...(d.data() as Omit<Transaction, 'id'>),
            storageLocation,
          };
          txFingerprintsRef.current.set(`${tx.userId}:${tx.id}`, getTxFingerprint(tx));
        }
        return;
      }

      const createdNotifs: AppNotification[] = [];
      const currentUid = auth.currentUser?.uid;

      for (const change of snap.docChanges()) {
        const rawData = change.doc.data() as Omit<Transaction, 'id'> & { createdByUid?: string };
        const tx: Transaction = {
          id: change.doc.id,
          ...rawData,
          storageLocation,
        };
        const key = `${tx.userId}:${tx.id}`;

        if (change.type === 'removed') {
          txFingerprintsRef.current.delete(key);
          continue;
        }

        // Only notify on expenses and income (ignore internal transfers)
        if (tx.type !== 'expense' && tx.type !== 'income') continue;

        const nextFp = getTxFingerprint(tx);
        const prevFp = txFingerprintsRef.current.get(key);

        if (change.type === 'added') {
          if (prevFp === nextFp) continue;
          txFingerprintsRef.current.set(key, nextFp);
        } else if (change.type === 'modified') {
          // Skip serverTimestamp-only latency compensation echoes
          if (prevFp === nextFp) continue;
          txFingerprintsRef.current.set(key, nextFp);
        } else {
          continue;
        }

        // Ne pas envoyer de notification locale à l'utilisateur qui vient lui-même d'ajouter l'opération
        if (change.type === 'added' && currentUid && rawData.createdByUid === currentUid) {
          continue;
        }

        const action: 'added' | 'updated' = change.type === 'added' ? 'added' : 'updated';
        const isExpense = tx.type === 'expense';
        const title = isExpense
          ? action === 'added'
            ? 'Nouvelle dépense'
            : 'Dépense modifiée'
          : action === 'added'
            ? 'Nouveau revenu'
            : 'Revenu modifié';

        const categoryName = getCategoryByIdRef.current(tx.categoryId).name;
        const wallet = walletsRef.current.find((w) => w.id === tx.walletId);
        const walletName = wallet?.name || 'Portefeuille';
        const txCurrency = wallet?.currency || currencyRef.current;
        const signedAmt = `${isExpense ? '-' : '+'}${formatMoney(tx.amount, txCurrency)}`;
        const authorSuffix = tx.authorName ? ` · ${tx.authorName}` : '';
        const body = `${signedAmt} · ${categoryName} (${walletName})${authorSuffix}`;

        createdNotifs.push({
          id: `${key}-${action}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action,
          txId: tx.id,
          walletId: tx.walletId,
          txType: tx.type,
          title,
          body,
          amount: tx.amount,
          currency: txCurrency,
          categoryName,
          walletName,
          authorName: tx.authorName,
          timestamp: Date.now(),
          read: false,
        });
      }

      if (createdNotifs.length > 0) {
        appendNotifications(createdNotifs);

        if (createdNotifs.length <= 3) {
          for (const item of createdNotifs) {
            void sendPhoneNotification(
              `RENOVEX BAT · ${item.title}`,
              item.body,
              `tx-${item.txId}-${item.action}`
            );
          }
        } else {
          void sendPhoneNotification(
            'RENOVEX BAT · Nouvelles opérations',
            `${createdNotifs.length} dépenses ou revenus ajoutés / modifiés`,
            `tx-batch-${Date.now()}`
          );
        }
      }
    },
    [appendNotifications]
  );

  const processTxSnapshotChangesRef = useRef(processTxSnapshotChanges);
  processTxSnapshotChangesRef.current = processTxSnapshotChanges;

  useEffect(() => {
    if (!authReady || !uid) return;

    let walletsLoaded = false;
    let txsLoaded = false;
    const markReady = () => {
      if (walletsLoaded && txsLoaded) {
        recoveryAttemptsRef.current = 0;
        setDataLoading(false);
      }
    };

    const profilePath = `users/${uid}`;
    let profileCreationAttempted = false;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else if (!snap.metadata.fromCache && !profileCreationAttempted && auth.currentUser) {
          profileCreationAttempted = true;
          void ensureUserProfile(auth.currentUser).catch(() => {
            // Will retry on next reconnect
          });
        }
      },
      (err) => {
        handleSnapshotError(err, OperationType.GET, profilePath);
      }
    );

    const walletsPath = `users/${uid}/wallets`;
    const unsubWallets = onSnapshot(
      query(collection(db, walletsPath), where('userId', '==', uid), limit(30)),
      (snap) => {
        const list: Wallet[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Wallet, 'id'>),
          accessRole: 'owner',
        }));
        list.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
        setOwnWallets(list);
        walletsLoaded = true;
        markReady();
      },
      (err) => {
        handleSnapshotError(err, OperationType.LIST, walletsPath);
      }
    );

    const txPath = `users/${uid}/transactions`;
    let legacyInitial = true;
    const unsubTx = onSnapshot(
      query(collection(db, txPath), where('userId', '==', uid), limit(300)),
      (snap) => {
        processTxSnapshotChangesRef.current(snap, legacyInitial, 'legacy');
        legacyInitial = false;
        const list: Transaction[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Transaction, 'id'>),
          storageLocation: 'legacy',
        }));
        setLegacyOwnTxs(list);
        txsLoaded = true;
        markReady();
      },
      (err) => {
        handleSnapshotError(err, OperationType.LIST, txPath);
      }
    );

    const sharedRefsPath = `users/${uid}/sharedWallets`;
    const unsubSharedRefs = onSnapshot(
      query(collection(db, sharedRefsPath), where('userId', '==', uid), limit(25)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SharedWalletRef, 'id'>),
        }));
        setSharedRefs(list);
      },
      (err) => {
        handleSnapshotError(err, OperationType.LIST, sharedRefsPath);
      }
    );

    const budgetsPath = `users/${uid}/budgets`;
    const unsubBudgets = onSnapshot(
      query(collection(db, budgetsPath), where('userId', '==', uid), limit(100)),
      (snap) => {
        setBudgets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Budget, 'id'>) })));
      },
      (err) => {
        handleSnapshotError(err, OperationType.LIST, budgetsPath);
      }
    );

    const categoriesPath = `users/${uid}/categories`;
    const unsubCategories = onSnapshot(
      query(collection(db, categoriesPath), where('userId', '==', uid), limit(250)),
      (snap) => {
        setCustomCategories(
          snap.docs.map((d) => {
            const raw = d.data();
            const rawParent =
              typeof raw.parentCategory === 'string' ? raw.parentCategory.trim() : '';
            return {
              id: d.id,
              name: String(raw.name || 'Catégorie'),
              ...(rawParent ? { parentCategory: rawParent } : {}),
              type: raw.type === 'income' ? 'income' : 'expense',
              icon: String(raw.icon || 'tag'),
              color: String(raw.color || '#496779'),
              isCustom: true,
            };
          })
        );
      },
      (err) => {
        handleSnapshotError(err, OperationType.LIST, categoriesPath);
      }
    );

    const recurringPath = `users/${uid}/recurring`;
    const unsubRecurring = onSnapshot(
      query(collection(db, recurringPath), where('userId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RecurringBill, 'id'>) }));
        list.sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
        setRecurringBills(list);
      },
      (err) => {
        handleSnapshotError(err, OperationType.LIST, recurringPath);
      }
    );

    // Sent & incoming wallet invitations
    const unsubSentInv: Unsubscribe = onSnapshot(
      query(collection(db, 'walletInvitations'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WalletInvitation, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setSentInvitations(list);
      },
      () => {
        // Non-fatal if invitations temporarily unavailable
      }
    );

    let unsubIncomingInv: Unsubscribe = () => {};
    if (userEmailLower) {
      unsubIncomingInv = onSnapshot(
        query(
          collection(db, 'walletInvitations'),
          where('inviteeEmail', '==', userEmailLower),
          limit(50)
        ),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WalletInvitation, 'id'>),
          }));
          list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setIncomingInvitations(list);
        },
        () => {
          // Non-fatal
        }
      );
    }

    return () => {
      unsubProfile();
      unsubWallets();
      unsubTx();
      unsubSharedRefs();
      unsubBudgets();
      unsubCategories();
      unsubRecurring();
      unsubSentInv();
      unsubIncomingInv();
    };
  }, [authReady, uid, userEmailLower, emailVerified, listenerEpoch, handleSnapshotError]);

  // Subscribe to per-wallet subcollection transactions for each owned wallet
  const ownWalletIdsKey = useMemo(() => ownWallets.map((w) => w.id).join(','), [ownWallets]);
  useEffect(() => {
    if (!authReady || !uid || !ownWalletIdsKey) {
      setOwnWalletTxsByWallet({});
      return;
    }

    const ids = ownWalletIdsKey.split(',').filter(Boolean);
    const unsubs: Unsubscribe[] = [];

    for (const walletId of ids) {
      const txColPath = `users/${uid}/wallets/${walletId}/transactions`;
      let walletTxInitial = true;
      const unsub = onSnapshot(
        query(collection(db, txColPath), where('walletId', '==', walletId), limit(300)),
        (snap) => {
          processTxSnapshotChangesRef.current(snap, walletTxInitial, 'wallet');
          walletTxInitial = false;
          const list: Transaction[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Transaction, 'id'>),
            storageLocation: 'wallet',
          }));
          setOwnWalletTxsByWallet((prev) => ({ ...prev, [walletId]: list }));
        },
        (err) => {
          handleSnapshotError(err, OperationType.LIST, txColPath);
        }
      );
      unsubs.push(unsub);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, ownWalletIdsKey, listenerEpoch, handleSnapshotError]);

  // Subscribe to each accepted shared wallet (live wallet doc, live role doc, live transactions)
  const sharedRefsKey = useMemo(
    () => sharedRefs.map((r) => `${r.id}:${r.ownerId}:${r.walletId}:${r.ownerName}`).join('|'),
    [sharedRefs]
  );

  useEffect(() => {
    const currentSharedRefs = sharedRefsRef.current;
    if (!authReady || !uid || !sharedRefsKey || currentSharedRefs.length === 0) {
      setSharedWalletsByKey({});
      setSharedRolesByKey({});
      setSharedTxsByKey({});
      return;
    }

    const unsubs: Unsubscribe[] = [];
    const activeKeys = new Set<string>();

    for (const ref of currentSharedRefs) {
      const key = `${ref.ownerId}__${ref.walletId}`;
      activeKeys.add(key);

      const handleRevoked = () => {
        setSharedWalletsByKey((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setSharedRolesByKey((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setSharedTxsByKey((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      };

      // 1. Live member role doc
      const memberPath = `users/${ref.ownerId}/wallets/${ref.walletId}/members/${uid}`;
      const unsubMember = onSnapshot(
        doc(db, 'users', ref.ownerId, 'wallets', ref.walletId, 'members', uid),
        (snap) => {
          if (!snap.exists()) {
            handleRevoked();
            removeStaleSharedWalletRef(uid, ref.id);
            return;
          }
          const role = snap.data().role === 'editor' ? 'editor' : 'viewer';
          setSharedRolesByKey((prev) => ({ ...prev, [key]: role }));
        },
        (err) => {
          if (isTransientTargetCollisionError(err)) {
            scheduleListenerRecovery(memberPath);
            return;
          }
          handleRevoked();
        }
      );

      // 2. Live shared wallet doc
      const walletPath = `users/${ref.ownerId}/wallets/${ref.walletId}`;
      const unsubWallet = onSnapshot(
        doc(db, 'users', ref.ownerId, 'wallets', ref.walletId),
        (snap) => {
          if (!snap.exists()) {
            handleRevoked();
            return;
          }
          const w: Wallet = {
            id: snap.id,
            ...(snap.data() as Omit<Wallet, 'id'>),
            ownerName: ref.ownerName,
            sharedRefId: ref.id,
          };
          setSharedWalletsByKey((prev) => ({ ...prev, [key]: w }));
        },
        (err) => {
          if (isTransientTargetCollisionError(err)) {
            scheduleListenerRecovery(walletPath);
            return;
          }
          handleRevoked();
        }
      );

      // 3. Live shared wallet transactions
      const txColPath = `users/${ref.ownerId}/wallets/${ref.walletId}/transactions`;
      let sharedTxInitial = true;
      const unsubTxs = onSnapshot(
        query(collection(db, txColPath), where('walletId', '==', ref.walletId), limit(300)),
        (snap) => {
          processTxSnapshotChangesRef.current(snap, sharedTxInitial, 'wallet');
          sharedTxInitial = false;
          const list: Transaction[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Transaction, 'id'>),
            storageLocation: 'wallet',
          }));
          setSharedTxsByKey((prev) => ({ ...prev, [key]: list }));
        },
        (err) => {
          if (isTransientTargetCollisionError(err)) {
            scheduleListenerRecovery(txColPath);
            return;
          }
          handleRevoked();
        }
      );

      unsubs.push(unsubMember, unsubWallet, unsubTxs);
    }

    // Prune any removed keys
    setSharedWalletsByKey((prev) => {
      const next: Record<string, Wallet> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (activeKeys.has(k)) next[k] = v;
      }
      return next;
    });
    setSharedRolesByKey((prev) => {
      const next: Record<string, WalletMemberRole> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (activeKeys.has(k)) next[k] = v;
      }
      return next;
    });
    setSharedTxsByKey((prev) => {
      const next: Record<string, Transaction[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (activeKeys.has(k)) next[k] = v;
      }
      return next;
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, sharedRefsKey, listenerEpoch, scheduleListenerRecovery]);

  // Derived shared wallets with live accessRole
  const sharedWallets = useMemo<Wallet[]>(() => {
    return Object.entries(sharedWalletsByKey)
      .filter(([key]) => Boolean(sharedRolesByKey[key]))
      .map(([key, w]) => ({
        ...w,
        accessRole: sharedRolesByKey[key] ?? 'viewer',
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [sharedWalletsByKey, sharedRolesByKey]);

  // Unified wallets list (own first, then shared)
  const wallets = useMemo<Wallet[]>(
    () => [...ownWallets, ...sharedWallets],
    [ownWallets, sharedWallets]
  );

  // Unified deduplicated transactions list
  const transactions = useMemo<Transaction[]>(() => {
    const map = new Map<string, Transaction>();
    // Add legacy transactions first
    for (const tx of legacyOwnTxs) {
      map.set(`${tx.userId}:${tx.id}`, tx);
    }
    // Own wallet subcollection transactions override any legacy duplicate
    for (const list of Object.values(ownWalletTxsByWallet)) {
      for (const tx of list) {
        map.set(`${tx.userId}:${tx.id}`, tx);
      }
    }
    // Shared wallet transactions (only for currently active shared wallets)
    for (const [key, list] of Object.entries(sharedTxsByKey)) {
      if (!sharedRolesByKey[key]) continue;
      for (const tx of list) {
        map.set(`${tx.userId}:${tx.id}`, tx);
      }
    }

    const merged = Array.from(map.values());
    merged.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const aMs = a.createdAt?.toMillis?.() ?? 0;
      const bMs = b.createdAt?.toMillis?.() ?? 0;
      return bMs - aMs;
    });
    return merged;
  }, [legacyOwnTxs, ownWalletTxsByWallet, sharedTxsByKey, sharedRolesByKey]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const isDark = profile?.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [profile?.theme]);

  // Reset wallet filters if deleted/revoked
  useEffect(() => {
    if (
      selectedWalletId !== 'all' &&
      wallets.length > 0 &&
      !wallets.some((w) => w.id === selectedWalletId)
    ) {
      setSelectedWalletId('all');
    }
    if (
      accountingWalletId &&
      wallets.length > 0 &&
      !wallets.some((w) => w.id === accountingWalletId)
    ) {
      setAccountingWalletId(null);
    }
  }, [wallets, selectedWalletId, accountingWalletId]);

  const allCategories = useMemo(
    () => [...DEFAULT_CATEGORIES, ...customCategories],
    [customCategories]
  );

  const categoryMap = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c])),
    [allCategories]
  );

  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const getCategoryById = useCallback(
    (id: string): Category => {
      return (
        categoryMap.get(id) ??
        LEGACY_CATEGORY_FALLBACK[id] ?? {
          id,
          name: id === 'all' ? 'Toutes les catégories' : 'Autre',
          type: 'expense',
          icon: 'tag',
          color: '#64748B',
        }
      );
    },
    [categoryMap]
  );

  const getWalletById = useCallback((id: string) => walletMap.get(id), [walletMap]);

  const getWalletRole = useCallback(
    (walletId: string): WalletAccessRole | null => {
      const w = walletMap.get(walletId);
      if (!w) return null;
      return w.accessRole ?? (w.userId === uid ? 'owner' : 'viewer');
    },
    [walletMap, uid]
  );

  const canEditWallet = useCallback(
    (walletId: string): boolean => {
      const role = getWalletRole(walletId);
      return role === 'owner' || role === 'editor';
    },
    [getWalletRole]
  );

  const isWalletOwner = useCallback(
    (walletId: string): boolean => getWalletRole(walletId) === 'owner',
    [getWalletRole]
  );

  const currency: CurrencyCode = profile?.defaultCurrency ?? wallets[0]?.currency ?? 'EUR';
  const hideBalances = Boolean(profile?.hideBalances);

  // Keep latest lookup refs synchronized for live snapshot notifications
  walletsRef.current = wallets;
  currencyRef.current = currency;
  getCategoryByIdRef.current = getCategoryById;

  const unreadNotificationCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0),
    [notifications]
  );

  // Manual and 30-second automatic synchronization with Firestore
  const syncNow = useCallback(
    async (manual = false) => {
      if (!authReady || !uid) return;
      if (syncInFlightRef.current) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) {
          showToast('Hors ligne — synchronisation en attente de connexion', 'error');
        }
        return;
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);
      const startedAt = Date.now();

      try {
        await Promise.race([
          waitForPendingWrites(db),
          new Promise<void>((resolve) => setTimeout(resolve, 6000)),
        ]);

        if (manual) {
          const freshProfileSnap = await getDocFromServer(doc(db, 'users', uid));
          if (freshProfileSnap.exists()) {
            setProfile(freshProfileSnap.data() as UserProfile);
          }
        }

        const now = Date.now();
        lastSyncedAtRef.current = now;
        setLastSyncedAt(now);

        if (manual) {
          const elapsed = Date.now() - startedAt;
          if (elapsed < 450) {
            await new Promise((resolve) => setTimeout(resolve, 450 - elapsed));
          }
          showToast('Synchronisation terminée');
        }
      } catch {
        if (manual) {
          showToast('Échec de la synchronisation — vérifiez votre connexion', 'error');
        }
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [authReady, uid, showToast]
  );

  // Auto-sync every 30 seconds while signed in & active, plus on reconnect / tab foreground
  useEffect(() => {
    if (!authReady || !uid) return;

    if (!lastSyncedAtRef.current) {
      const now = Date.now();
      lastSyncedAtRef.current = now;
      setLastSyncedAt(now);
    }

    const intervalId = window.setInterval(() => {
      if (document.hidden) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void syncNow(false);
    }, 30_000);

    const handleOnline = () => {
      void syncNow(false);
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        const last = lastSyncedAtRef.current ?? 0;
        if (Date.now() - last >= 30_000) {
          void syncNow(false);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authReady, uid, syncNow]);

  const toggleHideBalances = useCallback(async () => {
    if (!uid) return;
    await updateUserPreferences(uid, { hideBalances: !hideBalances });
  }, [uid, hideBalances]);

  const toggleTheme = useCallback(async () => {
    if (!uid) return;
    const next = profile?.theme === 'dark' ? 'light' : 'dark';
    await updateUserPreferences(uid, { theme: next });
  }, [uid, profile?.theme]);

  const openAddTransaction = useCallback(
    (presetType: TransactionType = 'expense', presetWalletId?: string) => {
      setTxModalState({ open: true, editing: null, presetType, presetWalletId });
    },
    []
  );

  const openEditTransaction = useCallback((tx: Transaction) => {
    setTxModalState({ open: true, editing: tx, presetType: tx.type, presetWalletId: tx.walletId });
  }, []);

  const closeTxModal = useCallback(() => {
    setTxModalState((prev) => ({ ...prev, open: false, editing: null }));
  }, []);

  const openWalletModal = useCallback((editing: Wallet | null = null) => {
    setWalletModalState({ open: true, editing });
  }, []);

  const closeWalletModal = useCallback(() => {
    setWalletModalState({ open: false, editing: null });
  }, []);

  const openBudgetModal = useCallback((editing: Budget | null = null) => {
    setBudgetModalState({ open: true, editing });
  }, []);

  const closeBudgetModal = useCallback(() => {
    setBudgetModalState({ open: false, editing: null });
  }, []);

  const openRecurringModal = useCallback((editing: RecurringBill | null = null) => {
    setRecurringModalState({ open: true, editing });
  }, []);

  const closeRecurringModal = useCallback(() => {
    setRecurringModalState({ open: false, editing: null });
  }, []);

  const openShareWalletModal = useCallback((wallet: Wallet) => {
    setShareWalletModalState({ open: true, wallet });
  }, []);

  const closeShareWalletModal = useCallback(() => {
    setShareWalletModalState({ open: false, wallet: null });
  }, []);

  const value: FinanceContextValue = {
    authReady,
    user,
    profile,
    dataLoading,
    wallets,
    ownWallets,
    sharedWallets,
    transactions,
    legacyTransactions: legacyOwnTxs,
    budgets,
    customCategories,
    allCategories,
    recurringBills,
    incomingInvitations,
    sentInvitations,
    activeTab,
    setActiveTab,
    selectedWalletId,
    setSelectedWalletId,
    accountingWalletId,
    setAccountingWalletId,
    selectedMonth,
    setSelectedMonth,
    dateFilter,
    setDateFilter,
    currency,
    hideBalances,
    toggleHideBalances,
    toggleTheme,
    getCategoryById,
    getWalletById,
    getWalletRole,
    canEditWallet,
    isWalletOwner,
    openAddTransaction,
    openEditTransaction,
    txModalState,
    closeTxModal,
    openWalletModal,
    walletModalState,
    closeWalletModal,
    openBudgetModal,
    budgetModalState,
    closeBudgetModal,
    openRecurringModal,
    recurringModalState,
    closeRecurringModal,
    openShareWalletModal,
    shareWalletModalState,
    closeShareWalletModal,
    showToast,
    toast,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    isSyncing,
    lastSyncedAt,
    syncNow,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside FinanceProvider');
  }
  return ctx;
}
