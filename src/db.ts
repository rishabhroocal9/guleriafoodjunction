import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
  type User,
} from './firebase';

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';
export type BulkStatus = 'new' | 'confirmed' | 'completed' | 'cancelled';
export type MenuCategory =
  | 'SIDDU & MOMOS'
  | 'PARANTHA & NAAN'
  | 'MAGGI & CHAI'
  | 'COMBO'
  | 'CHAI BAR';

export interface OrderItem {
  slug: string;
  name: string;
  qty: number;
  price: number;
}

export interface OrderRecord {
  id: string;
  orderRef: string;
  ownerId: string;
  customerName: string;
  customerPhone: string;
  note: string;
  items: OrderItem[];
  itemCount: number;
  totalAmount: number;
  status: OrderStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BulkRequestRecord {
  id: string;
  requestRef: string;
  ownerId: string;
  customerName: string;
  customerPhone: string;
  date: string;
  timeSlot: string;
  groupSize: string;
  notes: string;
  status: BulkStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MenuItemOverride {
  slug: string;
  name: string;
  category: MenuCategory;
  price: number;
  available: boolean;
  updatedAt?: Timestamp | null;
}

const PHONE_RE = /^[0-9+\-\s()]{8,20}$/;
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const SLUG_RE = /^[a-z0-9\-]+$/;

function genDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function genRef(): string {
  return `#GFJ-${Math.floor(1000 + Math.random() * 89999)}`;
}

function sortByCreatedDesc<T extends { createdAt?: Timestamp | null }>(rows: T[]): T[] {
  return rows.sort((a, b) => {
    const am = a.createdAt?.toMillis?.() ?? Date.now();
    const bm = b.createdAt?.toMillis?.() ?? Date.now();
    return bm - am;
  });
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const cleanName = (user.displayName || user.email?.split('@')[0] || 'Guleria Guest')
    .trim()
    .slice(0, 100) || 'Guleria Guest';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data().displayName !== cleanName) {
      await updateDoc(ref, {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === ADMIN_EMAIL) return true;
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function placeOrder(input: {
  customerName: string;
  customerPhone: string;
  note: string;
  items: OrderItem[];
}): Promise<{ id: string; orderRef: string; itemCount: number; totalAmount: number }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with Google first to place your live order.');
  }

  const customerName = input.customerName.trim().slice(0, 80);
  const customerPhone = input.customerPhone.trim().slice(0, 20);
  const note = input.note.trim().slice(0, 400);

  if (!customerName) throw new Error('Please enter your name.');
  if (!PHONE_RE.test(customerPhone)) {
    throw new Error('Please enter a valid phone number (8–20 digits).');
  }

  const items: OrderItem[] = input.items.slice(0, 25).map((item) => ({
    slug: String(item.slug || 'dish').toLowerCase().replace(/[^a-z0-9\-]/g, '-').slice(0, 80),
    name: String(item.name || 'Item').trim().slice(0, 100),
    qty: Math.max(1, Math.min(99, Math.round(Number(item.qty) || 1))),
    price: Math.max(0, Math.min(10000, Number(item.price) || 0)),
  }));

  if (items.length === 0) throw new Error('Your order bag is empty.');

  const itemCount = Math.min(
    200,
    items.reduce((sum, item) => sum + item.qty, 0)
  );
  const totalAmount = Math.min(
    100000,
    Math.max(
      1,
      items.reduce((sum, item) => sum + item.price * item.qty, 0)
    )
  );

  const id = genDocId('ord');
  const orderRef = genRef();
  const path = `orders/${id}`;

  try {
    await setDoc(doc(db, 'orders', id), {
      orderRef,
      ownerId: user.uid,
      customerName,
      customerPhone,
      note,
      items,
      itemCount,
      totalAmount,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, orderRef, itemCount, totalAmount };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitBulkRequest(input: {
  customerName: string;
  customerPhone: string;
  date: string;
  timeSlot: string;
  groupSize: string;
  notes: string;
}): Promise<{ id: string; requestRef: string }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with Google first to submit your request.');
  }

  const customerName = input.customerName.trim().slice(0, 80);
  const customerPhone = input.customerPhone.trim().slice(0, 20);
  const date = input.date.trim();
  const timeSlot = input.timeSlot.trim().slice(0, 20);
  const groupSize = input.groupSize.trim().slice(0, 40);
  const notes = input.notes.trim().slice(0, 600);

  if (!customerName) throw new Error('Please enter your name.');
  if (!PHONE_RE.test(customerPhone)) {
    throw new Error('Please enter a valid mobile number (8–20 digits).');
  }
  if (!DATE_RE.test(date)) throw new Error('Please choose a valid date.');

  const id = genDocId('blk');
  const requestRef = genRef();
  const path = `bulkRequests/${id}`;

  try {
    await setDoc(doc(db, 'bulkRequests', id), {
      requestRef,
      ownerId: user.uid,
      customerName,
      customerPhone,
      date,
      timeSlot,
      groupSize,
      notes,
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, requestRef };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeMyOrders(
  uid: string,
  onData: (orders: OrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderRecord, 'id'>),
      }));
      onData(sortByCreatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeMyBulkRequests(
  uid: string,
  onData: (rows: BulkRequestRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bulkRequests';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BulkRequestRecord, 'id'>),
      }));
      onData(sortByCreatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeAllOrdersForAdmin(
  onData: (orders: OrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderRecord, 'id'>),
      }));
      onData(sortByCreatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeAllBulkRequestsForAdmin(
  onData: (rows: BulkRequestRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bulkRequests';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BulkRequestRecord, 'id'>),
      }));
      onData(sortByCreatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBulkRequestStatus(requestId: string, status: BulkStatus): Promise<void> {
  const path = `bulkRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'bulkRequests', requestId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchMenuOverrides(): Promise<Record<string, MenuItemOverride>> {
  const path = 'menuItems';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    const map: Record<string, MenuItemOverride> = {};
    snap.forEach((d) => {
      const data = d.data() as MenuItemOverride;
      if (data && data.slug) map[data.slug] = data;
    });
    return map;
  } catch {
    return {};
  }
}

export async function saveMenuOverride(item: {
  slug: string;
  name: string;
  category: MenuCategory;
  price: number;
  available: boolean;
}): Promise<void> {
  const slug = item.slug.trim().toLowerCase();
  if (!SLUG_RE.test(slug) || slug.length > 80) {
    throw new Error('Invalid item slug.');
  }
  const path = `menuItems/${slug}`;
  const price = Math.max(1, Math.min(5000, Number(item.price) || 1));
  try {
    await setDoc(doc(db, 'menuItems', slug), {
      slug,
      name: item.name.trim().slice(0, 80),
      category: item.category,
      price,
      available: Boolean(item.available),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserCart(uid: string): Promise<OrderItem[]> {
  const path = `users/${uid}/cart/current`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'cart', 'current'));
    if (!snap.exists()) return [];
    const items = snap.data()?.items;
    return Array.isArray(items) ? (items as OrderItem[]).slice(0, 25) : [];
  } catch {
    return [];
  }
}

export async function saveUserCart(uid: string, rawItems: OrderItem[]): Promise<void> {
  const path = `users/${uid}/cart/current`;
  const items: OrderItem[] = rawItems.slice(0, 25).map((item) => ({
    slug: String(item.slug || 'dish').toLowerCase().replace(/[^a-z0-9\-]/g, '-').slice(0, 80),
    name: String(item.name || 'Item').trim().slice(0, 100),
    qty: Math.max(1, Math.min(99, Math.round(Number(item.qty) || 1))),
    price: Math.max(0, Math.min(10000, Number(item.price) || 0)),
  }));
  try {
    await setDoc(doc(db, 'users', uid, 'cart', 'current'), {
      ownerId: uid,
      items,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
