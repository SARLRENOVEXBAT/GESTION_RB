export interface AppNotification {
  id: string;
  action: 'added' | 'updated';
  txId: string;
  walletId: string;
  txType: 'expense' | 'income';
  title: string;
  body: string;
  amount: number;
  currency: string;
  categoryName: string;
  walletName: string;
  authorName?: string;
  timestamp: number;
  read: boolean;
}

export type PhoneNotificationStatus = NotificationPermission | 'unsupported';

const MAX_STORED_NOTIFICATIONS = 50;

function storageKey(uid: string): string {
  return `gestion_rb_notifications_${uid}`;
}

export function loadStoredNotifications(uid: string): AppNotification[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_STORED_NOTIFICATIONS);
  } catch {
    return [];
  }
}

export function saveStoredNotifications(uid: string, items: AppNotification[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      storageKey(uid),
      JSON.stringify(items.slice(0, MAX_STORED_NOTIFICATIONS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function isPhoneNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getPhoneNotificationPermission(): PhoneNotificationStatus {
  if (!isPhoneNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestPhoneNotificationPermission(): Promise<PhoneNotificationStatus> {
  if (!isPhoneNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const registration = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
    ]);
    return registration;
  } catch {
    return null;
  }
}

export async function sendPhoneNotification(
  title: string,
  body: string,
  tag?: string
): Promise<boolean> {
  if (!isPhoneNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;

  const swOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: tag || `gestion-rb-${Date.now()}`,
    renotify: true,
    vibrate: [120, 60, 120],
  } as NotificationOptions;

  const registration = await getReadyServiceWorkerRegistration();
  if (registration && typeof registration.showNotification === 'function') {
    try {
      await registration.showNotification(title, swOptions);
      return true;
    } catch {
      // Fallback to Window Notification below
    }
  }

  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: tag || `gestion-rb-${Date.now()}`,
    });
    return true;
  } catch {
    return false;
  }
}
