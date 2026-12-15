import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  setPersistence,
  inMemoryPersistence,
  connectAuthEmulator
} from 'firebase/auth';
import { db, auth, firebaseConfig, USE_FIREBASE_EMULATOR } from './config.js';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  runTransaction,
  writeBatch,
  arrayUnion,
  serverTimestamp
} from 'firebase/firestore';
import {
  INITIAL_MENU,
  INITIAL_TABLES,
  DEFAULT_SYSTEM_CONFIG,
  PROMO_CODES
} from '../data/initialData.js';
import { getDishPortions } from '../data/portionHelper.js';

// ==========================================
// COLLECTION NAMES
// ==========================================
const USERS_COL = 'users';
const ORDERS_COL = 'orders';
const TABLES_COL = 'tables';
const TABLE_TOKENS_COL = 'tableTokens';
const MENU_COL = 'menu';
const INVENTORY_COL = 'inventory';
const LOGS_COL = 'systemLogs';
const SESSIONS_COL = 'diningSessions';
const PAYMENTS_COL = 'payments';
const SERVICE_REQ_COL = 'serviceRequests';
const RESERVATIONS_COL = 'reservations';
const RESERVATION_LOCKS_COL = 'reservationLocks';
const STAFF_COL = 'staff';
const STAFF_INVITES_COL = 'staffInvites';
const NOTIFICATIONS_COL = 'notifications';
const CONFIG_COL = 'systemConfig';

const SEED_INGREDIENTS = [
  { id: 'ing-chicken', name: 'Chicken', unit: 'g', stockQuantity: 25000, minThreshold: 3000 },
  { id: 'ing-rice', name: 'Rice', unit: 'g', stockQuantity: 40000, minThreshold: 5000 },
  { id: 'ing-paneer', name: 'Paneer', unit: 'g', stockQuantity: 15000, minThreshold: 2000 },
  { id: 'ing-prawns', name: 'Prawns', unit: 'g', stockQuantity: 12000, minThreshold: 2000 },
  { id: 'ing-onion', name: 'Onion', unit: 'g', stockQuantity: 30000, minThreshold: 4000 },
  { id: 'ing-tomato', name: 'Tomato', unit: 'g', stockQuantity: 25000, minThreshold: 3000 },
  { id: 'ing-oil', name: 'Oil', unit: 'ml', stockQuantity: 20000, minThreshold: 2500 },
  { id: 'ing-spices', name: 'Spices', unit: 'g', stockQuantity: 10000, minThreshold: 1500 }
];

const STAFF_ROLES = ['waiter', 'kitchen', 'cashier', 'manager', 'admin'];
const ORDER_STATUS_TRANSITIONS = {
  kitchen: {
    PLACED: ['ACCEPTED'],
    NEW: ['ACCEPTED'],
    ACCEPTED: ['PREPARING'],
    PREPARING: ['READY'],
    KITCHEN_PREPARING: ['READY']
  },
  waiter: {
    READY: ['SERVED'],
    ORDER_READY: ['SERVED']
  },
  manager: {
    PLACED: ['ACCEPTED', 'PREPARING', 'CANCELLED'],
    NEW: ['ACCEPTED', 'PREPARING', 'CANCELLED'],
    ACCEPTED: ['PREPARING', 'READY', 'CANCELLED'],
    PREPARING: ['READY', 'CANCELLED'],
    KITCHEN_PREPARING: ['READY', 'CANCELLED'],
    READY: ['SERVED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'CANCELLED'],
    ORDER_READY: ['SERVED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'CANCELLED'],
    OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
    READY_FOR_PICKUP: ['PICKED_UP', 'CANCELLED'],
    SERVED: ['COMPLETED']
  }
};
ORDER_STATUS_TRANSITIONS.admin = ORDER_STATUS_TRANSITIONS.manager;

// ==========================================
// HELPERS & AUTHORITATIVE VALIDATORS
// ==========================================
export const normalizeTimestamps = (val) => {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(normalizeTimestamps);
  }
  if (typeof val === 'object' && !(val instanceof Date)) {
    const out = {};
    Object.entries(val).forEach(([k, v]) => {
      out[k] = normalizeTimestamps(v);
    });
    return out;
  }
  return val;
};

const snapshotToList = (snapshot) => {
  const list = [];
  snapshot.forEach((docSnap) => {
    list.push({ id: docSnap.id, ...normalizeTimestamps(docSnap.data()) });
  });
  return list;
};

const safeSubscribe = (q, onUpdate, onError, label) => {
  try {
    return onSnapshot(
      q,
      (snapshot) => {
        onUpdate(snapshotToList(snapshot));
      },
      (err) => {
        console.warn(`${label} subscription error:`, err);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn(`${label} subscription unavailable:`, err);
    if (onError) onError(err);
    return () => {};
  }
};

const buildShortId = (prefix) => {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ts}${rand}`;
};

const resolveTableDocId = (identifier) => {
  const str = String(identifier || '').trim();
  if (!str) return '';
  if (/^\d+$/.test(str)) return `T${str}`;
  if (/^t\d+$/i.test(str)) return `T${str.slice(1)}`;
  return str;
};

const buildPublicTableDirectory = (tables) =>
  tables
    .filter((t) => !t.isDeleted)
    .map((t) => ({
      id: t.id,
      number: Number(t.number),
      capacity: Number(t.capacity) || 4,
      section: t.section || 'Dining Hall'
    }))
    .sort((a, b) => a.number - b.number);

const makeServiceError = (message, code = 'failed-precondition') => {
  const err = new Error(message);
  err.code = code;
  return err;
};

const requireCurrentAuthUser = () => {
  if (!auth.currentUser || !auth.currentUser.uid) {
    throw makeServiceError('Authentication is required for this operation.', 'unauthenticated');
  }
  return auth.currentUser;
};

const getCallerActorContext = async (allowedRoles = null) => {
  const user = requireCurrentAuthUser();
  const userSnap = await getDoc(doc(db, USERS_COL, user.uid));
  const data = userSnap.exists() ? userSnap.data() : {};
  const role = data.role || 'customer';
  if (data.isActive === false) {
    throw makeServiceError('Your account has been deactivated.', 'permission-denied');
  }
  if (allowedRoles && !allowedRoles.includes(role)) {
    throw makeServiceError(`Role "${role}" is not authorized to perform this operation.`, 'permission-denied');
  }
  return {
    uid: user.uid,
    role,
    displayName: data.displayName || user.displayName || user.email || 'User',
    email: user.email || data.email || ''
  };
};

const resolveAuthoritativeItemPrice = (dish, requestedPortion) => {
  const basePrice = Number(dish.price);
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    throw makeServiceError(`Invalid menu price configured for "${dish.name}".`, 'failed-precondition');
  }

  if (!requestedPortion || requestedPortion === 'Standard') {
    return { portionName: 'Standard', unitPrice: basePrice };
  }

  const portions = getDishPortions(dish);
  const normalized = String(requestedPortion).trim().toLowerCase();
  const match = portions.find(
    (p) => p.name.toLowerCase() === normalized || p.id.toLowerCase() === normalized
  );
  if (!match) {
    throw makeServiceError(`Invalid portion "${requestedPortion}" for "${dish.name}".`, 'invalid-argument');
  }
  return { portionName: match.name, unitPrice: Number(match.price) };
};

const inferDishRecipe = (dish) => {
  if (Array.isArray(dish.recipe) && dish.recipe.length > 0) {
    return dish.recipe;
  }
  const name = (dish.name || '').toLowerCase();
  const cat = (dish.category || '').toLowerCase();

  if (name.includes('biryani')) {
    return [
      ...(name.includes('chicken') ? [{ ingredientId: 'ing-chicken', amount: 250 }] : []),
      ...(name.includes('prawns') || name.includes('kolambi')
        ? [{ ingredientId: 'ing-prawns', amount: 200 }]
        : []),
      ...(name.includes('paneer') || name.includes('veg') ? [{ ingredientId: 'ing-paneer', amount: 150 }] : []),
      { ingredientId: 'ing-rice', amount: 200 },
      { ingredientId: 'ing-onion', amount: 60 },
      { ingredientId: 'ing-oil', amount: 20 },
      { ingredientId: 'ing-spices', amount: 15 }
    ];
  }

  if (name.includes('paneer')) {
    return [
      { ingredientId: 'ing-paneer', amount: 180 },
      { ingredientId: 'ing-onion', amount: 60 },
      { ingredientId: 'ing-tomato', amount: 60 },
      { ingredientId: 'ing-oil', amount: 15 },
      { ingredientId: 'ing-spices', amount: 12 }
    ];
  }

  if (name.includes('prawn') || name.includes('kolambi')) {
    return [
      { ingredientId: 'ing-prawns', amount: 200 },
      { ingredientId: 'ing-onion', amount: 50 },
      { ingredientId: 'ing-oil', amount: 20 },
      { ingredientId: 'ing-spices', amount: 15 }
    ];
  }

  if (name.includes('chicken')) {
    return [
      { ingredientId: 'ing-chicken', amount: 220 },
      { ingredientId: 'ing-onion', amount: 60 },
      { ingredientId: 'ing-tomato', amount: 50 },
      { ingredientId: 'ing-oil', amount: 20 },
      { ingredientId: 'ing-spices', amount: 15 }
    ];
  }

  if (cat.includes('thali') || cat.includes('rice')) {
    return [
      { ingredientId: 'ing-rice', amount: 150 },
      { ingredientId: 'ing-onion', amount: 40 },
      { ingredientId: 'ing-oil', amount: 10 },
      { ingredientId: 'ing-spices', amount: 10 }
    ];
  }

  return [
    { ingredientId: 'ing-oil', amount: 10 },
    { ingredientId: 'ing-spices', amount: 5 }
  ];
};

const formatIstTime = () =>
  new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata'
  });

const writeAuditLogTx = (tx, { sender, message, type = 'info', actorUid }) => {
  const logRef = doc(collection(db, LOGS_COL));
  tx.set(logRef, {
    id: logRef.id,
    sender,
    message,
    type,
    actorUid,
    time: formatIstTime(),
    createdAtIso: new Date().toISOString(),
    createdAt: serverTimestamp(),
    timestamp: serverTimestamp()
  });
};

const writeNotificationTx = (
  tx,
  { title, text, type = 'info', targetRoles = [], targetUid = null, meta = {} }
) => {
  const notifRef = doc(collection(db, NOTIFICATIONS_COL));
  tx.set(notifRef, {
    id: notifRef.id,
    title,
    text,
    type,
    targetRoles,
    targetUid,
    meta,
    read: false,
    createdAt: serverTimestamp()
  });
};

const commitChunkedOperations = async (ops) => {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK).forEach((fn) => fn(batch));
    await batch.commit();
  }
};

// ==========================================
// ROLE-SCOPED FIRESTORE REAL-TIME LISTENERS
// ==========================================
export const subscribeMenu = (onUpdate, onError) => {
  return safeSubscribe(collection(db, MENU_COL), onUpdate, onError, 'Menu');
};

export const subscribeSystemConfig = (onUpdate, onError) => {
  try {
    const docRef = doc(db, CONFIG_COL, 'restaurant');
    return onSnapshot(
      docRef,
      (docSnap) => {
        onUpdate(docSnap.exists() ? normalizeTimestamps(docSnap.data()) : null);
      },
      (err) => {
        console.warn('Config subscription error:', err);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    if (onError) onError(err);
    return () => {};
  }
};

export const subscribeTables = (onUpdate, onError) => {
  return safeSubscribe(collection(db, TABLES_COL), onUpdate, onError, 'Tables');
};

export const subscribeDiningSessionDoc = (sessionId, onUpdate, onError) => {
  if (!sessionId) return () => {};
  try {
    return onSnapshot(
      doc(db, SESSIONS_COL, sessionId),
      (docSnap) => {
        if (docSnap.exists()) {
          onUpdate({ id: docSnap.id, ...normalizeTimestamps(docSnap.data()) });
        } else {
          onUpdate(null);
        }
      },
      (err) => {
        console.warn('Session doc subscription error:', err);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    if (onError) onError(err);
    return () => {};
  }
};

export const subscribeDiningSessionsByRole = (role, onUpdate, onError) => {
  let q;
  if (role === 'waiter') {
    q = query(collection(db, SESSIONS_COL), where('status', '!=', 'CLOSED'));
  } else if (role === 'cashier') {
    q = query(collection(db, SESSIONS_COL), orderBy('openedAt', 'desc'), limit(150));
  } else {
    const cap = role === 'admin' ? 250 : 150;
    q = query(collection(db, SESSIONS_COL), orderBy('openedAt', 'desc'), limit(cap));
  }
  return safeSubscribe(q, onUpdate, onError, 'DiningSessions');
};

export const subscribeOrdersByRole = ({ role, uid, isQrMode = false }, onUpdate, onError) => {
  let q;
  if (isQrMode && uid) {
    q = query(collection(db, ORDERS_COL), where('participantUids', 'array-contains', uid));
  } else if (role === 'customer' && uid) {
    q = query(collection(db, ORDERS_COL), where('customerUid', '==', uid));
  } else if (role === 'kitchen') {
    q = query(
      collection(db, ORDERS_COL),
      where('fulfillmentStatus', 'in', [
        'PLACED',
        'NEW',
        'ACCEPTED',
        'PREPARING',
        'KITCHEN_PREPARING',
        'READY',
        'ORDER_READY'
      ])
    );
  } else if (role === 'waiter') {
    q = query(
      collection(db, ORDERS_COL),
      where('fulfillmentStatus', 'in', ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'ORDER_READY'])
    );
  } else if (role === 'cashier') {
    q = query(collection(db, ORDERS_COL), orderBy('createdAt', 'desc'), limit(200));
  } else {
    const cap = role === 'admin' ? 300 : 200;
    q = query(collection(db, ORDERS_COL), orderBy('createdAt', 'desc'), limit(cap));
  }

  return safeSubscribe(
    q,
    (list) => {
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      onUpdate(list);
    },
    onError,
    'Orders'
  );
};

export const subscribePaymentsByRole = ({ role, uid }, onUpdate, onError) => {
  let q;
  if (role === 'customer' && uid) {
    q = query(collection(db, PAYMENTS_COL), where('customerUid', '==', uid));
  } else {
    const cap = role === 'admin' ? 250 : 150;
    q = query(collection(db, PAYMENTS_COL), orderBy('createdAt', 'desc'), limit(cap));
  }
  return safeSubscribe(q, onUpdate, onError, 'Payments');
};

export const subscribeServiceRequestsByRole = ({ role, uid, isQrMode = false }, onUpdate, onError) => {
  let q;
  if (isQrMode && uid) {
    q = query(collection(db, SERVICE_REQ_COL), where('participantUids', 'array-contains', uid));
  } else if (role === 'waiter' || role === 'cashier') {
    q = query(collection(db, SERVICE_REQ_COL), where('status', '==', 'PENDING'));
  } else {
    q = query(collection(db, SERVICE_REQ_COL), orderBy('createdAt', 'desc'), limit(120));
  }
  return safeSubscribe(q, onUpdate, onError, 'ServiceRequests');
};

export const subscribeReservationsByRole = ({ role, uid }, onUpdate, onError) => {
  let q;
  if (role === 'customer' && uid) {
    q = query(collection(db, RESERVATIONS_COL), where('customerUid', '==', uid));
  } else {
    q = query(collection(db, RESERVATIONS_COL), orderBy('createdAt', 'desc'), limit(150));
  }
  return safeSubscribe(q, onUpdate, onError, 'Reservations');
};

export const subscribeInventory = (onUpdate, onError) => {
  return safeSubscribe(collection(db, INVENTORY_COL), onUpdate, onError, 'Inventory');
};

export const subscribeStaff = (onUpdate, onError) => {
  return safeSubscribe(collection(db, STAFF_COL), onUpdate, onError, 'Staff');
};

export const subscribeSystemLogs = (onUpdate, onError) => {
  const q = query(collection(db, LOGS_COL), orderBy('createdAt', 'desc'), limit(150));
  return safeSubscribe(q, onUpdate, onError, 'SystemLogs');
};

export const subscribeNotificationsByRole = ({ role, uid }, onUpdate, onError) => {
  if (!role && !uid) return () => {};
  const q = role
    ? query(collection(db, NOTIFICATIONS_COL), where('targetRoles', 'array-contains', role))
    : query(collection(db, NOTIFICATIONS_COL), where('targetUid', '==', uid));

  return safeSubscribe(
    q,
    (list) => {
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      onUpdate(list.slice(0, 30));
    },
    onError,
    'Notifications'
  );
};

export const markNotificationReadInFirebase = async (notificationId) => {
  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, NOTIFICATIONS_COL, notificationId), {
        read: true,
        readAt: serverTimestamp()
      });
    });
    return true;
  } catch {
    return false;
  }
};

export const extractCallableError = (err, fallback = 'Unable to connect to restaurant data.') => {
  if (!err) return fallback;
  if (err.code === 'unavailable' || err.code === 'not-found') {
    return 'Unable to connect to restaurant data.';
  }
  if (err.code === 'permission-denied' && (!err.message || err.message.includes('Missing or insufficient permissions'))) {
    return 'Permission denied by Firestore rules.';
  }
  return err.message ? err.message.replace(/^Firebase:\s*/i, '') : fallback;
};

// ==========================================
// SPARK-COMPATIBLE FIRESTORE TRANSACTIONS
// ==========================================

export const callBootstrapRestaurantConfig = async () => {
  const actor = await getCallerActorContext(['manager', 'admin']);
  const ops = [];

  const configSnap = await getDoc(doc(db, CONFIG_COL, 'restaurant'));
  if (!configSnap.exists()) {
    ops.push((b) =>
      b.set(doc(db, CONFIG_COL, 'restaurant'), {
        ...DEFAULT_SYSTEM_CONFIG,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    );
  }

  const tablesSnap = await getDocs(collection(db, TABLES_COL));
  let seededTablesCount = 0;
  if (tablesSnap.empty) {
    INITIAL_TABLES.forEach((tbl) => {
      seededTablesCount += 1;
      ops.push((b) =>
        b.set(doc(db, TABLES_COL, tbl.id), {
          ...tbl,
          activeSessionId: null,
          isDeleted: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
      ops.push((b) =>
        b.set(doc(db, TABLE_TOKENS_COL, tbl.qrToken), {
          tableId: tbl.id,
          number: tbl.number,
          capacity: tbl.capacity,
          section: tbl.section || 'Dining Hall',
          status: 'available',
          activeSessionId: null,
          participantUids: [],
          sessionOrderIds: [],
          updatedAt: serverTimestamp()
        })
      );
    });
    ops.push((b) =>
      b.set(doc(db, CONFIG_COL, 'tableDirectory'), {
        tables: buildPublicTableDirectory(INITIAL_TABLES),
        updatedAt: serverTimestamp()
      })
    );
  } else {
    const existingTables = snapshotToList(tablesSnap);
    ops.push((b) =>
      b.set(doc(db, CONFIG_COL, 'tableDirectory'), {
        tables: buildPublicTableDirectory(existingTables),
        updatedAt: serverTimestamp()
      })
    );
    for (const tbl of existingTables.filter((t) => !t.isDeleted && t.qrToken)) {
      const tokSnap = await getDoc(doc(db, TABLE_TOKENS_COL, tbl.qrToken));
      if (!tokSnap.exists()) {
        ops.push((b) =>
          b.set(doc(db, TABLE_TOKENS_COL, tbl.qrToken), {
            tableId: tbl.id,
            number: Number(tbl.number),
            capacity: Number(tbl.capacity) || 4,
            section: tbl.section || 'Dining Hall',
            status: tbl.status || 'available',
            activeSessionId: tbl.activeSessionId || null,
            updatedAt: serverTimestamp()
          })
        );
      }
    }
  }

  const menuSnap = await getDocs(collection(db, MENU_COL));
  let seededMenuCount = 0;
  if (menuSnap.empty) {
    INITIAL_MENU.forEach((dish) => {
      seededMenuCount += 1;
      ops.push((b) =>
        b.set(doc(db, MENU_COL, dish.id), {
          ...dish,
          isDeleted: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
    });
  }

  const invSnap = await getDocs(collection(db, INVENTORY_COL));
  let seededIngredientsCount = 0;
  if (invSnap.empty) {
    SEED_INGREDIENTS.forEach((ing) => {
      seededIngredientsCount += 1;
      ops.push((b) =>
        b.set(doc(db, INVENTORY_COL, ing.id), {
          ...ing,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
    });
  }

  if (ops.length > 0) {
    const logRef = doc(collection(db, LOGS_COL));
    ops.push((b) =>
      b.set(logRef, {
        id: logRef.id,
        sender: 'System',
        message: `Initialized restaurant data (${seededTablesCount} tables, ${seededMenuCount} dishes, ${seededIngredientsCount} ingredients)`,
        type: 'success',
        actorUid: actor.uid,
        time: formatIstTime(),
        createdAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
        timestamp: serverTimestamp()
      })
    );
    await commitChunkedOperations(ops);
  }

  return {
    data: {
      success: true,
      seededTablesCount,
      seededMenuCount,
      seededIngredientsCount
    }
  };
};

// Shared QR & Waiter atomic single-session-per-table transaction (pure doc.get calls for Web SDK)
const openOrReuseTableSessionTx = async ({
  tableId,
  qrToken = null,
  validateQr = true,
  uid,
  guestCount = 2,
  customerName = '',
  openedBy = 'QR Scan'
}) => {
  const result = await runTransaction(db, async (tx) => {
    const configSnap = await tx.get(doc(db, CONFIG_COL, 'restaurant'));
    const taxRate = configSnap.exists() ? Number(configSnap.data().taxRate ?? 0.05) : 0.05;

    let tokenRef = null;
    let tokenSnap = null;
    let tableRef = null;
    let tableMeta = null;

    if (validateQr) {
      if (!tableId || !qrToken) {
        throw makeServiceError('Invalid table QR code.', 'permission-denied');
      }
      tokenRef = doc(db, TABLE_TOKENS_COL, String(qrToken).trim());
      tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists()) {
        throw makeServiceError('Invalid table QR code.', 'permission-denied');
      }
      const tokenData = tokenSnap.data();
      const expectedId = resolveTableDocId(tableId);
      if (
        tokenData.tableId !== expectedId &&
        String(tokenData.number) !== String(tableId).trim()
      ) {
        throw makeServiceError('Invalid table QR code.', 'permission-denied');
      }
      tableRef = doc(db, TABLES_COL, tokenData.tableId);
      tableMeta = {
        id: tokenData.tableId,
        number: Number(tokenData.number),
        section: tokenData.section || 'Dining Hall',
        capacity: Number(tokenData.capacity) || 4,
        status: tokenData.status || 'available',
        activeSessionId: tokenData.activeSessionId || null,
        qrToken: String(qrToken).trim()
      };
    } else {
      const resolvedId = resolveTableDocId(tableId);
      if (!resolvedId) {
        throw makeServiceError('Valid tableId is required.', 'invalid-argument');
      }
      tableRef = doc(db, TABLES_COL, resolvedId);
      const tblSnap = await tx.get(tableRef);
      if (!tblSnap.exists()) {
        throw makeServiceError('Table not found.', 'not-found');
      }
      const tblData = tblSnap.data();
      tokenRef = tblData.qrToken ? doc(db, TABLE_TOKENS_COL, tblData.qrToken) : null;
      tokenSnap = tokenRef ? await tx.get(tokenRef) : null;
      tableMeta = {
        id: tblSnap.id,
        number: Number(tblData.number),
        section: tblData.section || 'Dining Hall',
        capacity: Number(tblData.capacity) || 4,
        status: tblData.status || 'available',
        activeSessionId: tblData.activeSessionId || tokenSnap?.data()?.activeSessionId || null,
        qrToken: tblData.qrToken
      };
    }

    let joinExistingSessionId = null;
    let existingSessSnap = null;
    if (tableMeta.activeSessionId) {
      const tokenParticipants = tokenSnap?.exists() ? tokenSnap.data().participantUids || [] : [];
      if (validateQr && uid && !tokenParticipants.includes(uid)) {
        // Guest 2 has not joined participantUids yet: use blind arrayUnion join in Phase 2
        joinExistingSessionId = tableMeta.activeSessionId;
      } else {
        const cand = await tx.get(doc(db, SESSIONS_COL, tableMeta.activeSessionId));
        if (cand.exists() && cand.data()?.status !== 'CLOSED') {
          existingSessSnap = cand;
        }
      }
    }

    if (joinExistingSessionId) {
      const tokenData = tokenSnap.data();
      const targetStatus = tableMeta.status === 'billed' ? 'billed' : 'occupied';
      tx.update(doc(db, SESSIONS_COL, joinExistingSessionId), {
        participantUids: arrayUnion(uid),
        qrProof: tableMeta.qrToken,
        updatedAt: serverTimestamp()
      });
      (tokenData.sessionOrderIds || []).forEach((oid) => {
        tx.update(doc(db, ORDERS_COL, oid), {
          participantUids: arrayUnion(uid)
        });
      });
      tx.update(tokenRef, {
        status: targetStatus,
        activeSessionId: joinExistingSessionId,
        participantUids: arrayUnion(uid),
        updatedAt: serverTimestamp()
      });
      tx.update(tableRef, {
        status: targetStatus,
        activeSessionId: joinExistingSessionId,
        qrProof: tableMeta.qrToken,
        updatedAt: serverTimestamp()
      });
      return {
        success: true,
        reused: true,
        joinedLater: true,
        taxRate,
        table: { ...tableMeta, status: targetStatus, activeSessionId: joinExistingSessionId },
        sessionId: joinExistingSessionId
      };
    }

    if (existingSessSnap) {
      const sessData = existingSessSnap.data();
      const orderIds = Array.isArray(sessData.orderIds) ? sessData.orderIds : [];
      const orderSnaps =
        uid && orderIds.length > 0
          ? await Promise.all(orderIds.map((oid) => tx.get(doc(db, ORDERS_COL, oid))))
          : [];

      const participants = Array.from(
        new Set([...(sessData.participantUids || []), ...(uid ? [uid] : [])])
      );

      tx.update(existingSessSnap.ref, {
        participantUids: participants,
        ...(validateQr && tableMeta.qrToken ? { qrProof: tableMeta.qrToken } : {}),
        updatedAt: serverTimestamp()
      });

      const targetStatus = tableMeta.status === 'billed' ? 'billed' : 'occupied';
      if (tokenRef && tokenSnap?.exists()) {
        tx.update(tokenRef, {
          status: targetStatus,
          activeSessionId: existingSessSnap.id,
          participantUids: participants,
          sessionOrderIds: orderIds,
          updatedAt: serverTimestamp()
        });
      }

      const tableUpdate = {
        status: targetStatus,
        activeSessionId: existingSessSnap.id,
        updatedAt: serverTimestamp()
      };
      if (validateQr && tableMeta.qrToken) {
        tableUpdate.qrProof = tableMeta.qrToken;
      }
      tx.update(tableRef, tableUpdate);

      orderSnaps.forEach((oSnap) => {
        if (!oSnap.exists()) return;
        const prev = oSnap.data().participantUids || [];
        if (uid && !prev.includes(uid)) {
          tx.update(oSnap.ref, { participantUids: [...prev, uid] });
        }
      });

      return {
        success: true,
        reused: true,
        taxRate,
        table: { ...tableMeta, status: targetStatus, activeSessionId: existingSessSnap.id },
        session: {
          id: existingSessSnap.id,
          ...normalizeTimestamps(sessData),
          participantUids: participants
        }
      };
    }

    // Create fresh session atomically
    const sessionId = buildShortId(`DS-${tableMeta.id}`);
    const sessRef = doc(db, SESSIONS_COL, sessionId);
    const nowIso = new Date().toISOString();
    const participants = uid ? [uid] : [];

    const newSession = {
      id: sessionId,
      tableId: tableMeta.id,
      tableNumber: tableMeta.number,
      section: tableMeta.section,
      guestCount: Math.max(1, Math.min(20, Number(guestCount) || 2)),
      customerName: String(customerName || '').trim() || `Table ${tableMeta.number} Guest`,
      openedBy,
      openedByUid: uid || null,
      participantUids: participants,
      status: 'ACTIVE',
      paymentStatus: 'UNPAID',
      orderIds: [],
      items: [],
      subtotal: 0,
      taxRate,
      tax: 0,
      total: 0,
      openedAt: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    tx.set(sessRef, newSession);

    if (tokenRef && tokenSnap?.exists()) {
      tx.update(tokenRef, {
        status: 'occupied',
        activeSessionId: sessionId,
        participantUids: participants,
        sessionOrderIds: [],
        updatedAt: serverTimestamp()
      });
    }

    const tableUpdate = {
      status: 'occupied',
      activeSessionId: sessionId,
      updatedAt: serverTimestamp()
    };
    if (validateQr && tableMeta.qrToken) {
      tableUpdate.qrProof = tableMeta.qrToken;
    }
    tx.update(tableRef, tableUpdate);

    writeAuditLogTx(tx, {
      sender: openedBy,
      message: `Dining session #${sessionId} opened for Table ${tableMeta.number}`,
      type: 'info',
      actorUid: uid
    });

    return {
      success: true,
      reused: false,
      taxRate,
      table: { ...tableMeta, status: 'occupied', activeSessionId: sessionId },
      session: { ...newSession, createdAt: nowIso, updatedAt: nowIso }
    };
  });

  if (result.joinedLater && result.sessionId) {
    const joinedSnap = await getDoc(doc(db, SESSIONS_COL, result.sessionId));
    const joinedData = joinedSnap.exists() ? normalizeTimestamps(joinedSnap.data()) : { id: result.sessionId };
    return {
      success: true,
      reused: true,
      taxRate: result.taxRate,
      table: result.table,
      session: { id: result.sessionId, ...joinedData }
    };
  }

  return result;
};

export const callValidateAndOpenDiningSession = async ({ tableId, qrToken }) => {
  const user = requireCurrentAuthUser();
  const res = await openOrReuseTableSessionTx({
    tableId,
    qrToken,
    validateQr: true,
    uid: user.uid,
    openedBy: 'QR Scan'
  });
  return { data: res };
};

export const callStartWaiterDiningSession = async ({ tableId, guestCount = 2, customerName = '' }) => {
  const actor = await getCallerActorContext(['waiter', 'manager', 'admin']);
  const res = await openOrReuseTableSessionTx({
    tableId,
    validateQr: false,
    uid: actor.uid,
    guestCount,
    customerName,
    openedBy: actor.role === 'waiter' ? 'Waiter' : 'Manager'
  });
  return { data: res };
};

export const callPlaceValidatedOrder = async (payload = {}) => {
  const actor = await getCallerActorContext();
  const {
    mode = 'QR_DINE_IN',
    tableId = null,
    qrToken = null,
    items = [],
    specialInstructions = '',
    customerName = '',
    customerPhone = '',
    deliveryAddress = '',
    deliveryInstructions = '',
    paymentMethod = 'UPI',
    discountCode = null
  } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    throw makeServiceError('Your order cannot be empty.', 'invalid-argument');
  }
  if (mode === 'STAFF_DINE_IN' && !['waiter', 'manager', 'admin'].includes(actor.role)) {
    throw makeServiceError('Only floor staff can create staff dine-in orders.', 'permission-denied');
  }
  if (mode === 'ONLINE_DELIVERY' && !String(deliveryAddress || '').trim()) {
    throw makeServiceError('Delivery address is required.', 'invalid-argument');
  }

  const normalizedItems = items.map((entry) => {
    const itemId = entry.itemId || entry.id;
    const qty = Number(entry.quantity ?? 1);
    if (!itemId || !Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw makeServiceError('Invalid item quantity in order.', 'invalid-argument');
    }
    return {
      itemId: String(itemId),
      quantity: qty,
      selectedPortion: entry.selectedPortion || 'Standard',
      notes: String(entry.notes || '').slice(0, 200)
    };
  });

  const uniqueIds = [...new Set(normalizedItems.map((i) => i.itemId))];
  const isDineIn = mode === 'QR_DINE_IN' || mode === 'STAFF_DINE_IN';
  const validateQr = mode === 'QR_DINE_IN';

  // Ensure QR diner joined any pre-existing active session before reading session docs
  if (validateQr && tableId && qrToken) {
    const preTok = await getDoc(doc(db, TABLE_TOKENS_COL, String(qrToken).trim()));
    if (preTok.exists() && preTok.data().activeSessionId) {
      const preParts = preTok.data().participantUids || [];
      if (!preParts.includes(actor.uid)) {
        await openOrReuseTableSessionTx({
          tableId,
          qrToken,
          validateQr: true,
          uid: actor.uid,
          openedBy: 'QR Scan'
        });
      }
    }
  }

  const result = await runTransaction(db, async (tx) => {
    // PHASE 1: ALL READS
    const configSnap = await tx.get(doc(db, CONFIG_COL, 'restaurant'));
    const taxRate = configSnap.exists() ? Number(configSnap.data().taxRate ?? 0.05) : 0.05;

    const menuSnaps = await Promise.all(uniqueIds.map((id) => tx.get(doc(db, MENU_COL, id))));
    const menuMap = new Map();
    menuSnaps.forEach((snap) => {
      if (snap.exists() && !snap.data().isDeleted) {
        menuMap.set(snap.id, { ref: snap.ref, data: snap.data() });
      }
    });

    let tokenRef = null;
    let tokenSnap = null;
    let tableRef = null;
    let tableMeta = null;
    let existingSessSnap = null;
    let existingOrderSnaps = [];

    if (isDineIn) {
      if (validateQr) {
        if (!tableId || !qrToken) {
          throw makeServiceError('Invalid table QR code.', 'permission-denied');
        }
        tokenRef = doc(db, TABLE_TOKENS_COL, String(qrToken).trim());
        tokenSnap = await tx.get(tokenRef);
        if (!tokenSnap.exists()) {
          throw makeServiceError('Invalid table QR code.', 'permission-denied');
        }
        const td = tokenSnap.data();
        if (td.tableId !== resolveTableDocId(tableId) && String(td.number) !== String(tableId).trim()) {
          throw makeServiceError('Invalid table QR code.', 'permission-denied');
        }
        tableRef = doc(db, TABLES_COL, td.tableId);
        tableMeta = {
          id: td.tableId,
          number: Number(td.number),
          section: td.section || 'Dining Hall',
          capacity: Number(td.capacity) || 4,
          status: td.status || 'available',
          activeSessionId: td.activeSessionId || null,
          qrToken: String(qrToken).trim()
        };
      } else {
        const resolvedId = resolveTableDocId(tableId);
        tableRef = doc(db, TABLES_COL, resolvedId);
        const tSnap = await tx.get(tableRef);
        if (!tSnap.exists()) {
          throw makeServiceError('Valid tableId is required.', 'not-found');
        }
        const td = tSnap.data();
        tokenRef = td.qrToken ? doc(db, TABLE_TOKENS_COL, td.qrToken) : null;
        tokenSnap = tokenRef ? await tx.get(tokenRef) : null;
        tableMeta = {
          id: tSnap.id,
          number: Number(td.number),
          section: td.section || 'Dining Hall',
          capacity: Number(td.capacity) || 4,
          status: td.status || 'available',
          activeSessionId: td.activeSessionId || tokenSnap?.data()?.activeSessionId || null,
          qrToken: td.qrToken
        };
      }

      if (tableMeta.activeSessionId) {
        const cand = await tx.get(doc(db, SESSIONS_COL, tableMeta.activeSessionId));
        if (cand.exists() && cand.data()?.status !== 'CLOSED') {
          existingSessSnap = cand;
          const oids = Array.isArray(cand.data().orderIds) ? cand.data().orderIds : [];
          if (oids.length > 0) {
            existingOrderSnaps = await Promise.all(oids.map((oid) => tx.get(doc(db, ORDERS_COL, oid))));
          }
        }
      }
    }

    // Recompute prices & validate menu stock atomically
    const dishDemand = new Map();
    const orderItems = normalizedItems.map((reqItem) => {
      const entry = menuMap.get(reqItem.itemId);
      if (!entry) {
        throw makeServiceError(`Menu item "${reqItem.itemId}" is not available.`, 'not-found');
      }
      const dish = entry.data;
      if (dish.inStock === false) {
        throw makeServiceError(`"${dish.name}" is currently out of stock.`, 'failed-precondition');
      }

      const prevDemand = dishDemand.get(reqItem.itemId) || 0;
      const newDemand = prevDemand + reqItem.quantity;
      if (typeof dish.stockCount === 'number' && dish.stockCount < newDemand) {
        throw makeServiceError(
          `Only ${dish.stockCount} servings of "${dish.name}" remaining.`,
          'failed-precondition'
        );
      }
      dishDemand.set(reqItem.itemId, newDemand);

      const { portionName, unitPrice } = resolveAuthoritativeItemPrice(dish, reqItem.selectedPortion);
      return {
        id: reqItem.itemId,
        name: dish.name,
        category: dish.category || '',
        selectedPortion: portionName,
        price: unitPrice,
        quantity: reqItem.quantity,
        notes: reqItem.notes,
        isVeg: dish.dietary === 'Veg' || Boolean(dish.isVeg)
      };
    });

    const subtotal = Number(
      orderItems.reduce((sum, it) => sum + Number(it.price) * Number(it.quantity), 0).toFixed(2)
    );

    let discountAmount = 0;
    let appliedPromo = null;
    if (discountCode && !isDineIn) {
      const promo = PROMO_CODES[String(discountCode).trim().toUpperCase()];
      if (promo) {
        appliedPromo = promo.code;
        discountAmount =
          promo.discountType === 'percentage'
            ? Number(((subtotal * promo.value) / 100).toFixed(2))
            : Number(Math.min(subtotal, promo.value).toFixed(2));
      }
    }

    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const tax = Number((discountedSubtotal * taxRate).toFixed(2));
    const total = Number((discountedSubtotal + tax).toFixed(2));

    // PHASE 2: ALL WRITES
    dishDemand.forEach((qtyUsed, dishId) => {
      const entry = menuMap.get(dishId);
      if (typeof entry.data.stockCount === 'number') {
        const nextStock = Math.max(0, entry.data.stockCount - qtyUsed);
        tx.update(entry.ref, {
          stockCount: nextStock,
          inStock: nextStock > 0,
          updatedAt: serverTimestamp()
        });
      }
    });

    const nowIso = new Date().toISOString();
    const nowTime = formatIstTime();
    let diningSessionId = null;
    let sessionParticipants = [actor.uid];

    if (isDineIn && tableMeta) {
      if (existingSessSnap) {
        diningSessionId = existingSessSnap.id;
        const sData = existingSessSnap.data();
        sessionParticipants = Array.from(new Set([...(sData.participantUids || []), actor.uid]));
      } else {
        diningSessionId = buildShortId(`DS-${tableMeta.id}`);
      }
    }

    const orderPrefix =
      mode === 'QR_DINE_IN' ? 'ORD-QR' : mode === 'STAFF_DINE_IN' ? 'ORD-TBL' : 'ORD-ONL';
    const orderId = buildShortId(orderPrefix);
    const orderRef = doc(db, ORDERS_COL, orderId);

    const newOrder = {
      id: orderId,
      orderId,
      orderSource:
        mode === 'QR_DINE_IN'
          ? 'OFFLINE_DINE_IN_QR'
          : mode === 'STAFF_DINE_IN'
            ? 'STAFF_DINE_IN'
            : mode === 'ONLINE_TAKEAWAY'
              ? 'ONLINE_TAKEAWAY'
              : 'ONLINE_DELIVERY',
      orderType:
        mode === 'ONLINE_DELIVERY'
          ? 'DELIVERY'
          : mode === 'ONLINE_TAKEAWAY'
            ? 'TAKEAWAY'
            : 'DINE_IN',
      diningSessionId,
      tableId: tableMeta ? tableMeta.id : null,
      tableNumber: tableMeta ? tableMeta.number : null,
      tableSection: tableMeta ? tableMeta.section : null,
      customerUid: actor.uid,
      customerName:
        String(customerName || '').trim() ||
        (tableMeta ? `Table ${tableMeta.number} Guest` : actor.displayName || 'Guest'),
      customerPhone: String(customerPhone || '').trim(),
      deliveryAddress: mode === 'ONLINE_DELIVERY' ? String(deliveryAddress || '').trim() : '',
      deliveryInstructions: String(deliveryInstructions || specialInstructions || '').trim(),
      items: orderItems,
      subtotal,
      taxRate,
      tax,
      discountAmount,
      promoCode: appliedPromo,
      total,
      paymentMethod: isDineIn ? 'PENDING' : paymentMethod,
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'PLACED',
      status: 'PLACED',
      participantUids: isDineIn ? sessionParticipants : [actor.uid],
      ingredientsDeducted: false,
      time: nowTime,
      logs: [{ time: nowTime, action: 'Order verified & placed in Firestore' }],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    tx.set(orderRef, newOrder);

    if (isDineIn && tableMeta && diningSessionId) {
      let tokenOrderIds = [orderId];
      if (existingSessSnap) {
        const sData = existingSessSnap.data();
        const nextOrderIds = [...(sData.orderIds || []), orderId];
        tokenOrderIds = nextOrderIds;
        const nextItems = [...(sData.items || []), ...orderItems];
        const nextSub = Number((Number(sData.subtotal || 0) + subtotal).toFixed(2));
        const nextTax = Number((nextSub * taxRate).toFixed(2));
        const nextTotal = Number((nextSub + nextTax).toFixed(2));

        tx.update(existingSessSnap.ref, {
          participantUids: sessionParticipants,
          orderIds: nextOrderIds,
          items: nextItems,
          subtotal: nextSub,
          tax: nextTax,
          total: nextTotal,
          status: sData.status === 'CLOSED' ? 'ACTIVE' : sData.status,
          updatedAt: serverTimestamp()
        });

        existingOrderSnaps.forEach((oSnap) => {
          if (!oSnap.exists()) return;
          const prev = oSnap.data().participantUids || [];
          if (!prev.includes(actor.uid)) {
            tx.update(oSnap.ref, { participantUids: [...prev, actor.uid] });
          }
        });
      } else {
        tx.set(doc(db, SESSIONS_COL, diningSessionId), {
          id: diningSessionId,
          tableId: tableMeta.id,
          tableNumber: tableMeta.number,
          section: tableMeta.section,
          guestCount: 2,
          customerName: newOrder.customerName,
          openedBy: validateQr ? 'QR Order' : actor.role,
          openedByUid: actor.uid,
          participantUids: sessionParticipants,
          status: 'ACTIVE',
          paymentStatus: 'UNPAID',
          orderIds: [orderId],
          items: orderItems,
          subtotal,
          taxRate,
          tax,
          total,
          openedAt: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      if (tokenRef && tokenSnap?.exists()) {
        tx.update(tokenRef, {
          status: tableMeta.status === 'billed' ? 'billed' : 'occupied',
          activeSessionId: diningSessionId,
          participantUids: sessionParticipants,
          sessionOrderIds: tokenOrderIds,
          updatedAt: serverTimestamp()
        });
      }

      const tableUpdate = {
        status: tableMeta.status === 'billed' ? 'billed' : 'occupied',
        activeSessionId: diningSessionId,
        updatedAt: serverTimestamp()
      };
      if (validateQr && tableMeta.qrToken) {
        tableUpdate.qrProof = tableMeta.qrToken;
      }
      tx.update(tableRef, tableUpdate);
    }

    writeAuditLogTx(tx, {
      sender: tableMeta ? `Table ${tableMeta.number}` : 'Online Orders',
      message: `Order #${orderId} placed (${orderItems.length} item types, ₹${total.toFixed(2)})`,
      type: 'info',
      actorUid: actor.uid
    });

    writeNotificationTx(tx, {
      title: tableMeta ? `New Order — Table ${tableMeta.number}` : 'New Online Order',
      text: `Ticket #${orderId} (${orderItems.length} dishes) sent to Kitchen`,
      type: 'info',
      targetRoles: ['kitchen', 'waiter', 'manager', 'admin'],
      meta: { orderId, tableNumber: tableMeta?.number || null }
    });

    return {
      success: true,
      order: { ...newOrder, createdAt: nowIso, updatedAt: nowIso },
      diningSessionId
    };
  });

  return { data: result };
};

export const callUpdateOrderStatus = async ({
  orderId,
  nextStatus,
  driverName = '',
  cancelReason = ''
}) => {
  const actor = await getCallerActorContext(STAFF_ROLES);
  if (!orderId || !nextStatus) {
    throw makeServiceError('orderId and nextStatus are required.', 'invalid-argument');
  }

  const orderRef = doc(db, ORDERS_COL, String(orderId));
  const result = await runTransaction(db, async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) {
      throw makeServiceError('Order not found.', 'not-found');
    }
    const ord = orderSnap.data();
    const currentStatus = ord.fulfillmentStatus || ord.status || 'PLACED';
    const roleAllowed = ORDER_STATUS_TRANSITIONS[actor.role] || {};
    const validTargets = roleAllowed[currentStatus] || [];

    if (!validTargets.includes(nextStatus)) {
      throw makeServiceError(
        `Role "${actor.role}" cannot transition order from "${currentStatus}" to "${nextStatus}".`,
        'permission-denied'
      );
    }

    const shouldDeductIngredients =
      ['ACCEPTED', 'PREPARING'].includes(nextStatus) && !ord.ingredientsDeducted;
    const ingNeeded = new Map();
    if (shouldDeductIngredients) {
      (ord.items || []).forEach((it) => {
        const qty = Number(it.quantity) || 1;
        inferDishRecipe(it).forEach((part) => {
          ingNeeded.set(part.ingredientId, (ingNeeded.get(part.ingredientId) || 0) + part.amount * qty);
        });
      });
    }

    const ingIds = [...ingNeeded.keys()];
    const ingSnaps =
      ingIds.length > 0
        ? await Promise.all(ingIds.map((id) => tx.get(doc(db, INVENTORY_COL, id))))
        : [];

    let menuRestoreSnaps = [];
    if (nextStatus === 'CANCELLED' && ['manager', 'admin'].includes(actor.role)) {
      const mIds = [...new Set((ord.items || []).map((i) => i.id).filter(Boolean))];
      if (mIds.length > 0) {
        menuRestoreSnaps = await Promise.all(mIds.map((id) => tx.get(doc(db, MENU_COL, id))));
      }
    }

    // PHASE 2 WRITES
    ingSnaps.forEach((snap) => {
      if (!snap.exists()) return;
      const used = ingNeeded.get(snap.id) || 0;
      const remaining = Math.max(0, Number(snap.data().stockQuantity || 0) - used);
      tx.update(snap.ref, {
        stockQuantity: remaining,
        updatedAt: serverTimestamp()
      });
    });

    if (nextStatus === 'CANCELLED' && menuRestoreSnaps.length > 0) {
      const restoreMap = new Map();
      (ord.items || []).forEach((i) => {
        if (i.id) restoreMap.set(i.id, (restoreMap.get(i.id) || 0) + (Number(i.quantity) || 1));
      });
      menuRestoreSnaps.forEach((snap) => {
        if (!snap.exists()) return;
        const addBack = restoreMap.get(snap.id) || 0;
        if (typeof snap.data().stockCount === 'number') {
          const nextStock = Number(snap.data().stockCount) + addBack;
          tx.update(snap.ref, {
            stockCount: nextStock,
            inStock: true,
            updatedAt: serverTimestamp()
          });
        }
      });
    }

    const timeStr = formatIstTime();
    const logs = [...(ord.logs || []), { time: timeStr, action: `Status updated to ${nextStatus} by ${actor.role}` }];

    const updatePayload = {
      status: nextStatus,
      fulfillmentStatus: nextStatus,
      updatedAt: serverTimestamp(),
      logs
    };
    if (shouldDeductIngredients) updatePayload.ingredientsDeducted = true;
    if (driverName && nextStatus === 'OUT_FOR_DELIVERY') updatePayload.assignedDriver = driverName;
    if (cancelReason && nextStatus === 'CANCELLED') updatePayload.cancelReason = cancelReason;

    tx.update(orderRef, updatePayload);

    writeAuditLogTx(tx, {
      sender: actor.role.toUpperCase(),
      message: `Order #${orderSnap.id} -> ${nextStatus}`,
      type: nextStatus === 'CANCELLED' ? 'warning' : 'success',
      actorUid: actor.uid
    });

    if (nextStatus === 'READY') {
      writeNotificationTx(tx, {
        title: ord.tableNumber ? `Order Ready — Table ${ord.tableNumber}` : 'Order Ready',
        text: `#${orderSnap.id} is ready to serve.`,
        type: 'success',
        targetRoles: ['waiter', 'manager', 'admin'],
        targetUid: ord.customerUid || null,
        meta: { orderId: orderSnap.id, tableNumber: ord.tableNumber || null }
      });
    } else if (nextStatus === 'SERVED') {
      writeNotificationTx(tx, {
        title: ord.tableNumber ? `Table ${ord.tableNumber} Served` : 'Order Served',
        text: `Waiter delivered #${orderSnap.id}.`,
        type: 'info',
        targetRoles: ['cashier', 'manager', 'admin'],
        targetUid: ord.customerUid || null,
        meta: { orderId: orderSnap.id, tableNumber: ord.tableNumber || null }
      });
    }

    return { success: true, orderId: orderSnap.id, nextStatus };
  });

  return { data: result };
};

export const callRequestTableService = async ({
  tableId = null,
  tableNumber = null,
  qrToken = null,
  type = 'Waiter',
  details = ''
}) => {
  const actor = await getCallerActorContext();
  const isStaff = ['waiter', 'manager', 'admin'].includes(actor.role);

  if (!isStaff && qrToken) {
    const preTok = await getDoc(doc(db, TABLE_TOKENS_COL, String(qrToken).trim()));
    if (preTok.exists() && preTok.data().activeSessionId) {
      const preParts = preTok.data().participantUids || [];
      if (!preParts.includes(actor.uid)) {
        await openOrReuseTableSessionTx({
          tableId: tableId || preTok.data().tableId,
          qrToken,
          validateQr: true,
          uid: actor.uid,
          openedBy: 'QR Scan'
        });
      }
    }
  }

  const result = await runTransaction(db, async (tx) => {
    let resolvedTableNumber = Number(tableNumber);
    let sessionRef = null;
    let sessionSnap = null;
    let participants = [actor.uid];

    if (!isStaff) {
      if (!qrToken) {
        throw makeServiceError('Valid table QR code required.', 'permission-denied');
      }
      const tokenSnap = await tx.get(doc(db, TABLE_TOKENS_COL, String(qrToken).trim()));
      if (!tokenSnap.exists()) {
        throw makeServiceError('Invalid table QR code.', 'permission-denied');
      }
      const td = tokenSnap.data();
      resolvedTableNumber = Number(td.number);
      if (td.activeSessionId) {
        sessionRef = doc(db, SESSIONS_COL, td.activeSessionId);
        sessionSnap = await tx.get(sessionRef);
        if (sessionSnap.exists()) {
          participants = Array.from(new Set([...(sessionSnap.data().participantUids || []), actor.uid]));
        }
      }
    } else {
      const tid = resolveTableDocId(tableId || tableNumber);
      const tblSnap = await tx.get(doc(db, TABLES_COL, tid));
      if (!tblSnap.exists()) {
        throw makeServiceError('Table not found.', 'not-found');
      }
      resolvedTableNumber = Number(tblSnap.data().number);
      if (tblSnap.data().activeSessionId) {
        sessionRef = doc(db, SESSIONS_COL, tblSnap.data().activeSessionId);
        sessionSnap = await tx.get(sessionRef);
      }
    }

    if (sessionSnap?.exists() && participants.length > 0 && !isStaff) {
      const prev = sessionSnap.data().participantUids || [];
      if (!prev.includes(actor.uid)) {
        tx.update(sessionRef, { participantUids: participants, updatedAt: serverTimestamp() });
      }
    }

    const reqId = buildShortId('REQ');
    const reqDoc = {
      id: reqId,
      tableNumber: resolvedTableNumber,
      sessionId: sessionSnap?.id || null,
      type: String(type || 'Waiter'),
      details: String(details || '').trim(),
      status: 'PENDING',
      participantUids: participants,
      requestedByUid: actor.uid,
      time: formatIstTime(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    tx.set(doc(db, SERVICE_REQ_COL, reqId), reqDoc);

    writeAuditLogTx(tx, {
      sender: `Table ${resolvedTableNumber}`,
      message: `Service request: ${reqDoc.type}${reqDoc.details ? ` (${reqDoc.details})` : ''}`,
      type: 'info',
      actorUid: actor.uid
    });

    writeNotificationTx(tx, {
      title: `Table ${resolvedTableNumber} Call`,
      text: `${reqDoc.type}${reqDoc.details ? `: ${reqDoc.details}` : ''}`,
      type: 'warning',
      targetRoles: ['waiter', 'manager', 'admin'],
      meta: { requestId: reqId, tableNumber: resolvedTableNumber }
    });

    return { success: true, request: reqDoc };
  });

  return { data: result };
};

export const callRequestTableBill = async ({ sessionId = null, tableId = null, qrToken = null }) => {
  const actor = await getCallerActorContext();
  const isStaff = ['waiter', 'cashier', 'manager', 'admin'].includes(actor.role);

  if (!isStaff && qrToken) {
    const preTok = await getDoc(doc(db, TABLE_TOKENS_COL, String(qrToken).trim()));
    if (preTok.exists() && preTok.data().activeSessionId) {
      const preParts = preTok.data().participantUids || [];
      if (!preParts.includes(actor.uid)) {
        await openOrReuseTableSessionTx({
          tableId: tableId || preTok.data().tableId,
          qrToken,
          validateQr: true,
          uid: actor.uid,
          openedBy: 'QR Scan'
        });
      }
    }
  }

  const result = await runTransaction(db, async (tx) => {
    let tokenRef = null;
    let tokenSnap = null;
    let tableRef = null;
    let targetSessionId = sessionId;
    let tblMeta = null;

    if (!isStaff) {
      if (!qrToken) {
        throw makeServiceError('Invalid table QR code.', 'permission-denied');
      }
      tokenRef = doc(db, TABLE_TOKENS_COL, String(qrToken).trim());
      tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists()) {
        throw makeServiceError('Invalid table QR code.', 'permission-denied');
      }
      const td = tokenSnap.data();
      tableRef = doc(db, TABLES_COL, td.tableId);
      targetSessionId = targetSessionId || td.activeSessionId;
      tblMeta = { id: td.tableId, number: Number(td.number), qrToken: String(qrToken).trim() };
    } else {
      const tid = resolveTableDocId(tableId || '');
      if (tid) {
        tableRef = doc(db, TABLES_COL, tid);
        const tblSnap = await tx.get(tableRef);
        if (tblSnap.exists()) {
          const td = tblSnap.data();
          tokenRef = td.qrToken ? doc(db, TABLE_TOKENS_COL, td.qrToken) : null;
          tokenSnap = tokenRef ? await tx.get(tokenRef) : null;
          targetSessionId = targetSessionId || td.activeSessionId;
          tblMeta = { id: tblSnap.id, number: Number(td.number), qrToken: td.qrToken };
        }
      }
    }

    if (!targetSessionId) {
      throw makeServiceError('No active dining session found.', 'not-found');
    }

    const sessRef = doc(db, SESSIONS_COL, String(targetSessionId));
    const sessSnap = await tx.get(sessRef);
    if (!sessSnap.exists()) {
      throw makeServiceError('Dining session not found.', 'not-found');
    }
    const sessData = sessSnap.data();
    const participants = Array.from(new Set([...(sessData.participantUids || []), actor.uid]));

    if (!tableRef && isStaff && sessData.tableId) {
      tableRef = doc(db, TABLES_COL, sessData.tableId);
      const tSnap = await tx.get(tableRef);
      if (tSnap.exists()) {
        const td = tSnap.data();
        tokenRef = td.qrToken ? doc(db, TABLE_TOKENS_COL, td.qrToken) : null;
        tokenSnap = tokenRef ? await tx.get(tokenRef) : null;
        tblMeta = { id: tSnap.id, number: Number(td.number), qrToken: td.qrToken };
      }
    }

    const tableNum = tblMeta?.number || sessData.tableNumber;

    tx.update(sessRef, {
      status: 'BILL_REQUESTED',
      participantUids: participants,
      billRequestedAt: serverTimestamp(),
      billedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    if (tokenRef && tokenSnap?.exists()) {
      tx.update(tokenRef, {
        status: 'billed',
        activeSessionId: sessRef.id,
        updatedAt: serverTimestamp()
      });
    }

    if (tableRef) {
      const tblUpd = {
        status: 'billed',
        activeSessionId: sessRef.id,
        updatedAt: serverTimestamp()
      };
      if (!isStaff && tblMeta?.qrToken) {
        tblUpd.qrProof = tblMeta.qrToken;
      }
      tx.update(tableRef, tblUpd);
    }

    const reqId = buildShortId('BILL');
    tx.set(doc(db, SERVICE_REQ_COL, reqId), {
      id: reqId,
      tableNumber: tableNum,
      sessionId: sessRef.id,
      type: 'BILL',
      details: 'Customer requested final table bill',
      status: 'PENDING',
      participantUids: participants,
      requestedByUid: actor.uid,
      time: formatIstTime(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    writeAuditLogTx(tx, {
      sender: `Table ${tableNum}`,
      message: `Bill requested for Dining Session #${sessRef.id}`,
      type: 'info',
      actorUid: actor.uid
    });

    writeNotificationTx(tx, {
      title: `Bill Requested — Table ${tableNum}`,
      text: `Session #${sessRef.id} is ready for Cashier billing`,
      type: 'warning',
      targetRoles: ['cashier', 'waiter', 'manager', 'admin'],
      meta: { sessionId: sessRef.id, tableNumber: tableNum }
    });

    return { success: true, sessionId: sessRef.id };
  });

  return { data: result };
};

export const callResolveTableServiceRequest = async (requestId) => {
  const actor = await getCallerActorContext(['waiter', 'cashier', 'manager', 'admin']);
  if (!requestId) {
    throw makeServiceError('requestId is required.', 'invalid-argument');
  }

  const reqRef = doc(db, SERVICE_REQ_COL, String(requestId));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists()) {
      throw makeServiceError('Service request not found.', 'not-found');
    }
    tx.update(reqRef, {
      status: 'RESOLVED',
      resolvedByUid: actor.uid,
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    writeAuditLogTx(tx, {
      sender: actor.role.toUpperCase(),
      message: `Resolved ${snap.data().type} request for Table ${snap.data().tableNumber}`,
      type: 'success',
      actorUid: actor.uid
    });
  });

  return { data: { success: true, requestId } };
};

export const callSettleSessionBillPayment = async ({
  sessionId,
  paymentMethod = 'UPI',
  cashTendered = null,
  discountAmount = 0
}) => {
  const actor = await getCallerActorContext(['cashier', 'manager', 'admin']);
  if (!sessionId) {
    throw makeServiceError('sessionId is required.', 'invalid-argument');
  }
  const allowedMethods = ['Cash', 'UPI', 'Card', 'CASH', 'CARD'];
  if (!allowedMethods.includes(paymentMethod)) {
    throw makeServiceError('Invalid payment method.', 'invalid-argument');
  }

  // Pre-fetch candidate docs before transaction (Web SDK tx.get supports DocumentReference only)
  const sessPreSnap = await getDoc(doc(db, SESSIONS_COL, String(sessionId)));
  if (!sessPreSnap.exists()) {
    throw makeServiceError('Dining session not found.', 'not-found');
  }
  const sessPre = sessPreSnap.data();

  const ordersQuerySnap = await getDocs(
    query(collection(db, ORDERS_COL), where('diningSessionId', '==', sessPreSnap.id))
  );
  const candidateOrderIds = Array.from(
    new Set([...(sessPre.orderIds || []), ...ordersQuerySnap.docs.map((d) => d.id)])
  );

  const pendingReqsSnap = await getDocs(
    query(
      collection(db, SERVICE_REQ_COL),
      where('tableNumber', '==', sessPre.tableNumber),
      where('status', '==', 'PENDING')
    )
  );
  const billReqRefs = pendingReqsSnap.docs
    .filter((d) => d.data().type === 'BILL')
    .map((d) => d.ref);

  const result = await runTransaction(db, async (tx) => {
    const sessRef = doc(db, SESSIONS_COL, String(sessionId));
    const sessSnap = await tx.get(sessRef);
    if (!sessSnap.exists()) {
      throw makeServiceError('Dining session not found.', 'not-found');
    }
    const sess = sessSnap.data();
    if (sess.status === 'CLOSED') {
      throw makeServiceError('This dining session has already been settled.', 'failed-precondition');
    }

    const tableRef = doc(db, TABLES_COL, sess.tableId);
    const tableSnap = await tx.get(tableRef);
    const qrTok = tableSnap.exists() ? tableSnap.data().qrToken : null;
    const tokenRef = qrTok ? doc(db, TABLE_TOKENS_COL, qrTok) : null;
    const tokenSnap = tokenRef ? await tx.get(tokenRef) : null;
    const configSnap = await tx.get(doc(db, CONFIG_COL, 'restaurant'));

    const orderSnaps = await Promise.all(
      candidateOrderIds.map((oid) => tx.get(doc(db, ORDERS_COL, oid)))
    );
    const reqSnaps = await Promise.all(billReqRefs.map((ref) => tx.get(ref)));

    const unpaidOrders = orderSnaps.filter((d) => {
      if (!d.exists()) return false;
      const o = d.data();
      return (
        o.diningSessionId === sessRef.id &&
        o.status !== 'CANCELLED' &&
        o.fulfillmentStatus !== 'CANCELLED' &&
        o.paymentStatus !== 'PAID'
      );
    });

    if (unpaidOrders.length === 0) {
      throw makeServiceError('No unpaid orders found in this session.', 'failed-precondition');
    }

    const consolidatedMap = new Map();
    const ingNeeded = new Map();

    unpaidOrders.forEach((docSnap) => {
      const ord = docSnap.data();
      (ord.items || []).forEach((it) => {
        const key = `${it.id}-${it.selectedPortion || 'Standard'}`;
        const qty = Number(it.quantity) || 1;
        const unitPrice = Number(it.price) || 0;
        const lineAmt = Number((unitPrice * qty).toFixed(2));

        if (consolidatedMap.has(key)) {
          const prev = consolidatedMap.get(key);
          prev.quantity += qty;
          prev.totalAmount = Number((prev.totalAmount + lineAmt).toFixed(2));
        } else {
          consolidatedMap.set(key, {
            key,
            id: it.id,
            name: it.name,
            selectedPortion: it.selectedPortion || 'Standard',
            price: unitPrice,
            quantity: qty,
            totalAmount: lineAmt,
            isVeg: Boolean(it.isVeg)
          });
        }

        if (!ord.ingredientsDeducted) {
          inferDishRecipe(it).forEach((part) => {
            ingNeeded.set(
              part.ingredientId,
              (ingNeeded.get(part.ingredientId) || 0) + Number(part.amount || 0) * qty
            );
          });
        }
      });
    });

    const ingIds = [...ingNeeded.keys()];
    const ingSnaps =
      ingIds.length > 0
        ? await Promise.all(ingIds.map((id) => tx.get(doc(db, INVENTORY_COL, id))))
        : [];

    const consolidatedItems = [...consolidatedMap.values()];
    const taxRate = configSnap.exists()
      ? Number(configSnap.data().taxRate ?? sess.taxRate ?? 0.05)
      : Number(sess.taxRate ?? 0.05);

    const subtotal = Number(consolidatedItems.reduce((sum, it) => sum + it.totalAmount, 0).toFixed(2));
    const tax = Number((subtotal * taxRate).toFixed(2));
    const safeDiscount = Math.max(0, Math.min(subtotal + tax, Number(discountAmount) || 0));
    const finalTotal = Number(Math.max(0, subtotal + tax - safeDiscount).toFixed(2));

    if (
      String(paymentMethod).toLowerCase() === 'cash' &&
      cashTendered !== null &&
      cashTendered !== '' &&
      Number(cashTendered) + 0.01 < finalTotal
    ) {
      throw makeServiceError(
        `Cash received (₹${Number(cashTendered).toFixed(2)}) is less than bill total (₹${finalTotal.toFixed(2)}).`,
        'invalid-argument'
      );
    }

    // PHASE 2 WRITES
    const paymentId = buildShortId('PAY');
    const receiptNumber = buildShortId('RCP');
    const timeStr = formatIstTime();

    ingSnaps.forEach((snap) => {
      if (!snap.exists()) return;
      const used = ingNeeded.get(snap.id) || 0;
      const remaining = Math.max(0, Number(snap.data().stockQuantity || 0) - used);
      tx.update(snap.ref, {
        stockQuantity: remaining,
        updatedAt: serverTimestamp()
      });
    });

    tx.set(doc(db, PAYMENTS_COL, paymentId), {
      id: paymentId,
      paymentId,
      sessionId: sessRef.id,
      tableId: sess.tableId,
      tableNumber: sess.tableNumber,
      orderIds: unpaidOrders.map((d) => d.id),
      customerUid: (sess.participantUids && sess.participantUids[0]) || null,
      customerName: sess.customerName || `Table ${sess.tableNumber} Guest`,
      subtotal,
      taxAmount: tax,
      discountAmount: safeDiscount,
      amount: finalTotal,
      paymentMethod,
      paymentStatus: 'SUCCESS',
      receiptNumber,
      transactionReference: `TXN-${paymentId}`,
      processedByUid: actor.uid,
      processedByName: actor.displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    unpaidOrders.forEach((ordSnap) => {
      const ord = ordSnap.data();
      tx.update(ordSnap.ref, {
        status: 'COMPLETED',
        fulfillmentStatus: 'COMPLETED',
        paymentStatus: 'PAID',
        paymentId,
        paymentMethod,
        receiptNumber,
        ingredientsDeducted: true,
        paidAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        logs: [...(ord.logs || []), { time: timeStr, action: `Payment completed via ${paymentMethod} (${receiptNumber})` }]
      });
    });

    tx.update(sessRef, {
      status: 'CLOSED',
      paymentStatus: 'PAID',
      paymentId,
      paymentMethod,
      receiptNumber,
      subtotal,
      taxRate,
      tax,
      discountAmount: safeDiscount,
      total: finalTotal,
      closedByUid: actor.uid,
      closedBy: actor.displayName,
      closedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    if (tableSnap.exists()) {
      tx.update(tableRef, {
        status: 'available',
        activeSessionId: null,
        updatedAt: serverTimestamp()
      });
    }
    if (tokenRef && tokenSnap?.exists()) {
      tx.update(tokenRef, {
        status: 'available',
        activeSessionId: null,
        participantUids: [],
        sessionOrderIds: [],
        updatedAt: serverTimestamp()
      });
    }

    reqSnaps.forEach((rSnap) => {
      if (rSnap.exists() && rSnap.data().status === 'PENDING') {
        tx.update(rSnap.ref, {
          status: 'RESOLVED',
          resolvedByUid: actor.uid,
          resolvedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
    });

    writeAuditLogTx(tx, {
      sender: 'Cashier POS',
      message: `Settled Table ${sess.tableNumber} session #${sessRef.id} — ₹${finalTotal.toFixed(2)} via ${paymentMethod} (${receiptNumber})`,
      type: 'success',
      actorUid: actor.uid
    });

    writeNotificationTx(tx, {
      title: `Payment Completed — Table ${sess.tableNumber}`,
      text: `₹${finalTotal.toFixed(2)} settled via ${paymentMethod}. Table ${sess.tableNumber} is now Available.`,
      type: 'success',
      targetRoles: ['waiter', 'manager', 'admin'],
      meta: { sessionId: sessRef.id, paymentId, receiptNumber, tableNumber: sess.tableNumber }
    });

    return {
      success: true,
      paymentId,
      receiptNumber,
      sessionId: sessRef.id,
      amount: finalTotal
    };
  });

  return { data: result };
};

export const callUpdatePaymentRecordStatus = async ({ paymentId, nextStatus, reason = '' }) => {
  const actor = await getCallerActorContext(['cashier', 'manager', 'admin']);
  if (!paymentId || !['FAILED', 'REFUNDED'].includes(nextStatus)) {
    throw makeServiceError('Valid paymentId and FAILED/REFUNDED status required.', 'invalid-argument');
  }

  const payRef = doc(db, PAYMENTS_COL, String(paymentId));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(payRef);
    if (!snap.exists()) {
      throw makeServiceError('Payment record not found.', 'not-found');
    }
    tx.update(payRef, {
      paymentStatus: nextStatus,
      statusReason: String(reason || '').trim(),
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp()
    });
    writeAuditLogTx(tx, {
      sender: 'Cashier POS',
      message: `Payment #${paymentId} marked ${nextStatus}`,
      type: 'warning',
      actorUid: actor.uid
    });
  });

  return { data: { success: true } };
};

export const callCreateValidatedReservation = async (payload = {}) => {
  const actor = await getCallerActorContext();
  const {
    customerName,
    customerPhone,
    customerEmail = '',
    reservationDate,
    timeSlot,
    guestCount,
    seatingPreference = 'Any Available',
    specialRequests = ''
  } = payload;

  if (!customerName || !customerPhone || !reservationDate || !timeSlot || !guestCount) {
    throw makeServiceError('Please provide all required reservation fields.', 'invalid-argument');
  }
  const guests = Number(guestCount);
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
    throw makeServiceError('Guest count must be between 1 and 20.', 'invalid-argument');
  }

  const dateParts = String(reservationDate || '').split('-').map(Number);
  const slotMatch = String(timeSlot || '').trim().match(/^(\d{1,2}):(\d{2})/);
  const reqSlotDate =
    dateParts.length === 3 && dateParts.every(Number.isFinite)
      ? new Date(
          dateParts[0],
          dateParts[1] - 1,
          dateParts[2],
          slotMatch ? Number(slotMatch[1]) : 23,
          slotMatch ? Number(slotMatch[2]) : 59,
          0
        )
      : new Date(`${reservationDate}T23:59:59`);
  if (Number.isNaN(reqSlotDate.getTime()) || reqSlotDate < new Date()) {
    throw makeServiceError('Cannot book reservations in the past.', 'invalid-argument');
  }

  // Ensure tableDirectory exists (publicly readable without leaking qrTokens)
  let dirSnap = await getDoc(doc(db, CONFIG_COL, 'tableDirectory'));
  let allTables = dirSnap.exists() ? dirSnap.data().tables || [] : [];
  if (allTables.length === 0) {
    allTables = buildPublicTableDirectory(INITIAL_TABLES);
  }

  const sortedTables = [...allTables].sort((a, b) => Number(a.capacity) - Number(b.capacity));
  const capableTables = sortedTables.filter((t) => Number(t.capacity) >= guests);

  if (capableTables.length === 0) {
    throw makeServiceError(`No table available with capacity for ${guests} guests.`, 'failed-precondition');
  }

  const pref = String(seatingPreference || '').toLowerCase();
  const matching =
    !pref || pref === 'any available'
      ? capableTables
      : capableTables.filter((t) => String(t.section || '').toLowerCase().includes(pref));
  const matchingIds = new Set(matching.map((t) => t.id));
  const pool = [...matching, ...capableTables.filter((t) => !matchingIds.has(t.id))];

  const reservation = await runTransaction(db, async (tx) => {
    const slotKey = String(timeSlot).replace(/[:\s]/g, '-');
    const lockSnaps = await Promise.all(
      pool.map((t) => tx.get(doc(db, RESERVATION_LOCKS_COL, `${t.id}__${reservationDate}__${slotKey}`)))
    );

    const freeIdx = lockSnaps.findIndex((snap) => !snap.exists());
    if (freeIdx === -1) {
      throw makeServiceError(
        `All matching tables are already reserved on ${reservationDate} at ${timeSlot}.`,
        'failed-precondition'
      );
    }

    const chosen = pool[freeIdx];
    const lockRef = lockSnaps[freeIdx].ref;
    const resId = buildShortId('RES');
    const nowIso = new Date().toISOString();

    const newRes = {
      id: resId,
      customerUid: actor.uid,
      customerName: String(customerName).trim(),
      customerPhone: String(customerPhone).trim(),
      customerEmail: String(customerEmail || '').trim(),
      reservationDate,
      timeSlot,
      guestCount: guests,
      seatingPreference,
      specialRequests: String(specialRequests || '').trim(),
      assignedTableId: chosen.id,
      tableNumber: chosen.number,
      lockDocId: lockRef.id,
      status: 'PENDING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    tx.set(lockRef, {
      reservationId: resId,
      tableId: chosen.id,
      tableNumber: chosen.number,
      reservationDate,
      timeSlot,
      createdAt: serverTimestamp()
    });
    tx.set(doc(db, RESERVATIONS_COL, resId), newRes);

    writeAuditLogTx(tx, {
      sender: 'Reservations',
      message: `Reservation #${resId} created for ${newRes.customerName} (${guests} guests, Table ${chosen.number})`,
      type: 'info',
      actorUid: actor.uid
    });

    writeNotificationTx(tx, {
      title: `New Reservation — Table ${chosen.number}`,
      text: `${newRes.customerName} (${guests} guests) at ${timeSlot} on ${reservationDate}`,
      type: 'info',
      targetRoles: ['waiter', 'manager', 'admin'],
      meta: { reservationId: resId, tableNumber: chosen.number }
    });

    return { ...newRes, createdAt: nowIso, updatedAt: nowIso };
  });

  return { data: { success: true, reservation } };
};

export const callUpdateValidatedReservationStatus = async ({
  reservationId,
  nextStatus,
  assignedTableId = null,
  rejectionReason = '',
  cancelReason = ''
}) => {
  const actor = await getCallerActorContext();
  if (!reservationId || !nextStatus) {
    throw makeServiceError('reservationId and nextStatus are required.', 'invalid-argument');
  }

  const resRef = doc(db, RESERVATIONS_COL, String(reservationId));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(resRef);
    if (!snap.exists()) {
      throw makeServiceError('Reservation not found.', 'not-found');
    }
    const rData = snap.data();
    const isStaff = ['waiter', 'manager', 'admin'].includes(actor.role);
    if (!isStaff && !(rData.customerUid === actor.uid && nextStatus === 'CANCELLED')) {
      throw makeServiceError('Only floor staff can update this reservation status.', 'permission-denied');
    }

    const oldTableId = rData.assignedTableId ? resolveTableDocId(rData.assignedTableId) : null;
    const effectiveTableId = resolveTableDocId(assignedTableId || rData.assignedTableId || '');
    const slotKey = String(rData.timeSlot || '').replace(/[:\s]/g, '-');
    const newLockId =
      effectiveTableId && rData.reservationDate && slotKey
        ? `${effectiveTableId}__${rData.reservationDate}__${slotKey}`
        : null;

    const releaseLock = ['CANCELLED', 'REJECTED', 'NO_SHOW', 'COMPLETED'].includes(nextStatus);
    const migrateLock = isStaff && nextStatus === 'CONFIRMED' && newLockId && newLockId !== rData.lockDocId;

    const lockRef = rData.lockDocId ? doc(db, RESERVATION_LOCKS_COL, rData.lockDocId) : null;
    const lockSnap = (releaseLock || migrateLock) && lockRef ? await tx.get(lockRef) : null;

    const newLockRef = migrateLock ? doc(db, RESERVATION_LOCKS_COL, newLockId) : null;
    const newLockSnap = newLockRef ? await tx.get(newLockRef) : null;

    let tblSnap = null;
    let tokSnap = null;
    let tokRef = null;
    if (isStaff && effectiveTableId) {
      tblSnap = await tx.get(doc(db, TABLES_COL, effectiveTableId));
      if (tblSnap.exists() && tblSnap.data().qrToken) {
        tokRef = doc(db, TABLE_TOKENS_COL, tblSnap.data().qrToken);
        tokSnap = await tx.get(tokRef);
      }
    }

    let oldTblSnap = null;
    let oldTokSnap = null;
    let oldTokRef = null;
    if (isStaff && oldTableId && effectiveTableId && oldTableId !== effectiveTableId) {
      oldTblSnap = await tx.get(doc(db, TABLES_COL, oldTableId));
      if (oldTblSnap.exists() && oldTblSnap.data().qrToken) {
        oldTokRef = doc(db, TABLE_TOKENS_COL, oldTblSnap.data().qrToken);
        oldTokSnap = await tx.get(oldTokRef);
      }
    }

    if (nextStatus === 'CHECKED_IN' && isStaff) {
      if (!tblSnap?.exists()) {
        throw makeServiceError('Assigned table not found for check-in.', 'not-found');
      }
      const tblCheck = tblSnap.data();
      if (tblCheck.activeSessionId || tblCheck.status === 'occupied' || tblCheck.status === 'billed') {
        throw makeServiceError(
          `Table ${tblCheck.number} is currently ${tblCheck.status}. Please assign an available table.`,
          'failed-precondition'
        );
      }
    }

    if (migrateLock && newLockSnap?.exists() && newLockSnap.data().reservationId !== reservationId) {
      throw makeServiceError(
        `Table ${tblSnap?.data()?.number || effectiveTableId} is already reserved on ${rData.reservationDate} at ${rData.timeSlot}.`,
        'failed-precondition'
      );
    }

    // PHASE 2
    const updateData = {
      status: nextStatus,
      updatedAt: serverTimestamp()
    };
    if (effectiveTableId && (assignedTableId || tblSnap?.exists())) {
      updateData.assignedTableId = effectiveTableId;
      if (tblSnap?.exists()) {
        updateData.tableNumber = Number(tblSnap.data().number);
      }
    }
    if (migrateLock && newLockId) {
      updateData.lockDocId = newLockId;
    }
    if (rejectionReason) updateData.rejectionReason = rejectionReason;
    if (cancelReason) updateData.cancelReason = cancelReason;
    tx.update(resRef, updateData);

    if (releaseLock && lockSnap?.exists()) {
      tx.delete(lockRef);
    } else if (migrateLock) {
      if (lockSnap?.exists()) {
        tx.delete(lockRef);
      }
      tx.set(newLockRef, {
        reservationId: String(reservationId),
        tableId: effectiveTableId,
        tableNumber: tblSnap?.exists() ? Number(tblSnap.data().number) : rData.tableNumber || null,
        reservationDate: rData.reservationDate,
        timeSlot: rData.timeSlot,
        createdAt: serverTimestamp()
      });
    }

    if (isStaff && nextStatus === 'CONFIRMED') {
      if (oldTblSnap?.exists() && oldTblSnap.data().status === 'reserved' && !oldTblSnap.data().activeSessionId) {
        tx.update(oldTblSnap.ref, { status: 'available', updatedAt: serverTimestamp() });
        if (oldTokRef && oldTokSnap?.exists()) {
          tx.update(oldTokRef, { status: 'available', updatedAt: serverTimestamp() });
        }
      }
      if (tblSnap?.exists() && tblSnap.data().status === 'available' && !tblSnap.data().activeSessionId) {
        tx.update(tblSnap.ref, { status: 'reserved', updatedAt: serverTimestamp() });
        if (tokRef && tokSnap?.exists()) {
          tx.update(tokRef, { status: 'reserved', updatedAt: serverTimestamp() });
        }
      }
    } else if (isStaff && ['CANCELLED', 'REJECTED', 'NO_SHOW'].includes(nextStatus)) {
      if (tblSnap?.exists() && tblSnap.data().status === 'reserved' && !tblSnap.data().activeSessionId) {
        tx.update(tblSnap.ref, { status: 'available', updatedAt: serverTimestamp() });
        if (tokRef && tokSnap?.exists()) {
          tx.update(tokRef, { status: 'available', updatedAt: serverTimestamp() });
        }
      }
    }

    if (nextStatus === 'CHECKED_IN' && tblSnap?.exists() && !tblSnap.data().activeSessionId) {
      const tData = tblSnap.data();
      const sessionId = buildShortId(`DS-${tblSnap.id}`);
      const nowIso = new Date().toISOString();
      tx.set(doc(db, SESSIONS_COL, sessionId), {
        id: sessionId,
        tableId: tblSnap.id,
        tableNumber: tData.number,
        section: tData.section || 'Dining Hall',
        guestCount: Number(rData.guestCount) || 2,
        customerName: rData.customerName,
        openedBy: 'Reservation Check-In',
        openedByUid: actor.uid,
        participantUids: [actor.uid, ...(rData.customerUid ? [rData.customerUid] : [])],
        status: 'ACTIVE',
        paymentStatus: 'UNPAID',
        orderIds: [],
        items: [],
        subtotal: 0,
        taxRate: 0.05,
        tax: 0,
        total: 0,
        openedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      tx.update(tblSnap.ref, {
        status: 'occupied',
        activeSessionId: sessionId,
        updatedAt: serverTimestamp()
      });
      if (tokRef && tokSnap?.exists()) {
        tx.update(tokRef, {
          status: 'occupied',
          activeSessionId: sessionId,
          updatedAt: serverTimestamp()
        });
      }
    }

    writeAuditLogTx(tx, {
      sender: 'Reservations',
      message: `Reservation #${reservationId} marked ${nextStatus}${tblSnap?.exists() ? ` (Table ${tblSnap.data().number})` : ''}`,
      type: nextStatus === 'CANCELLED' || nextStatus === 'REJECTED' ? 'warning' : 'success',
      actorUid: actor.uid
    });
  });

  return { data: { success: true } };
};

export const callUpdateTableOperationalStatus = async ({ tableId, status }) => {
  const actor = await getCallerActorContext(['waiter', 'cashier', 'manager', 'admin']);
  const validStatuses = ['available', 'occupied', 'reserved', 'billed', 'cleaning'];
  if (!tableId || !validStatuses.includes(status)) {
    throw makeServiceError('Valid tableId and status required.', 'invalid-argument');
  }

  const tblRef = doc(db, TABLES_COL, resolveTableDocId(tableId));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tblRef);
    if (!snap.exists()) {
      throw makeServiceError('Table not found.', 'not-found');
    }
    const tData = snap.data();
    const tokRef = tData.qrToken ? doc(db, TABLE_TOKENS_COL, tData.qrToken) : null;
    const tokSnap = tokRef ? await tx.get(tokRef) : null;

    if (status === 'available' && tData.activeSessionId) {
      const sessRef = doc(db, SESSIONS_COL, tData.activeSessionId);
      const sessSnap = await tx.get(sessRef);
      if (sessSnap.exists() && sessSnap.data().status !== 'CLOSED' && sessSnap.data().paymentStatus === 'UNPAID') {
        const orderIds = Array.isArray(sessSnap.data().orderIds) ? sessSnap.data().orderIds : [];
        const orderSnaps =
          orderIds.length > 0
            ? await Promise.all(orderIds.map((oid) => tx.get(doc(db, ORDERS_COL, oid))))
            : [];
        const activeUnpaid = orderSnaps.filter((oSnap) => {
          if (!oSnap.exists()) return false;
          const o = oSnap.data();
          return o.status !== 'CANCELLED' && o.fulfillmentStatus !== 'CANCELLED' && o.paymentStatus !== 'PAID';
        });
        if (activeUnpaid.length > 0) {
          throw makeServiceError(
            `Table ${tData.number} has ${activeUnpaid.length} unpaid order(s) (₹${Number(sessSnap.data().total || 0).toFixed(2)}). Complete payment in Cashier POS to free this table.`,
            'failed-precondition'
          );
        }
        tx.update(sessRef, { status: 'CLOSED', updatedAt: serverTimestamp() });
      }
    }

    tx.update(tblRef, {
      status,
      ...(status === 'available' ? { activeSessionId: null } : {}),
      updatedAt: serverTimestamp()
    });
    if (tokRef && tokSnap?.exists()) {
      tx.update(tokRef, {
        status,
        ...(status === 'available'
          ? { activeSessionId: null, participantUids: [], sessionOrderIds: [] }
          : {}),
        updatedAt: serverTimestamp()
      });
    }

    writeAuditLogTx(tx, {
      sender: `Table ${tData.number}`,
      message: `Table ${tData.number} status set to "${status}" by ${actor.role}`,
      type: 'info',
      actorUid: actor.uid
    });
  });

  return { data: { success: true } };
};

export const callManageMenuItem = async ({ action, dishId = null, data = {} }) => {
  const actor = await getCallerActorContext(['manager', 'admin']);

  await runTransaction(db, async (tx) => {
    if (action === 'CREATE') {
      const id = dishId || `kk-${Date.now()}`;
      const price = Number(data.price);
      if (!data.name || !Number.isFinite(price) || price <= 0) {
        throw makeServiceError('Valid dish name and positive price are required.', 'invalid-argument');
      }
      const stockCount = data.stockCount !== undefined ? Math.max(0, Number(data.stockCount)) : 25;
      tx.set(doc(db, MENU_COL, id), {
        ...data,
        id,
        price,
        stockCount,
        inStock: stockCount > 0 && data.inStock !== false,
        isVeg: data.dietary === 'Veg' || Boolean(data.isVeg),
        isDeleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Menu',
        message: `Added menu dish "${data.name}" (₹${price})`,
        type: 'success',
        actorUid: actor.uid
      });
      return;
    }

    const ref = doc(db, MENU_COL, String(dishId));
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw makeServiceError('Menu item not found.', 'not-found');
    }
    const cur = snap.data();

    if (action === 'UPDATE') {
      const nextStock = data.stockCount !== undefined ? Math.max(0, Number(data.stockCount)) : cur.stockCount;
      tx.update(ref, {
        ...data,
        ...(data.price !== undefined ? { price: Number(data.price) } : {}),
        ...(data.dietary !== undefined ? { isVeg: data.dietary === 'Veg' } : {}),
        ...(nextStock !== undefined ? { stockCount: nextStock, inStock: nextStock > 0 } : {}),
        updatedAt: serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Menu',
        message: `Updated dish "${data.name || cur.name}"`,
        type: 'info',
        actorUid: actor.uid
      });
    } else if (action === 'TOGGLE_STOCK') {
      const nextInStock = !cur.inStock;
      tx.update(ref, {
        inStock: nextInStock,
        stockCount: nextInStock ? Math.max(10, Number(cur.stockCount) || 10) : 0,
        updatedAt: serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Inventory',
        message: `Marked "${cur.name}" as ${nextInStock ? 'In Stock' : 'Sold Out'}`,
        type: nextInStock ? 'success' : 'warning',
        actorUid: actor.uid
      });
    } else if (action === 'TOGGLE_SPECIAL') {
      tx.update(ref, { isTodaysSpecial: !cur.isTodaysSpecial, updatedAt: serverTimestamp() });
    } else if (action === 'DELETE') {
      tx.delete(ref);
      writeAuditLogTx(tx, {
        sender: 'Menu',
        message: `Deleted menu item "${cur.name}"`,
        type: 'warning',
        actorUid: actor.uid
      });
    }
  });

  return { data: { success: true } };
};

export const callManageInventoryItem = async ({
  ingredientId,
  delta = null,
  stockQuantity = null,
  minThreshold = null,
  name = null,
  unit = 'g',
  action = 'UPSERT'
}) => {
  const actor = await getCallerActorContext(['manager', 'admin']);
  if (!ingredientId && action !== 'CREATE') {
    throw makeServiceError('ingredientId is required.', 'invalid-argument');
  }

  const id = ingredientId || `ing-${Date.now()}`;
  const ref = doc(db, INVENTORY_COL, id);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      const cur = snap.data();
      let nextQty = Number(cur.stockQuantity || 0);
      if (delta !== null && delta !== undefined) {
        nextQty = Math.max(0, nextQty + Number(delta));
      } else if (stockQuantity !== null && stockQuantity !== undefined) {
        nextQty = Math.max(0, Number(stockQuantity));
      }
      tx.update(ref, {
        stockQuantity: nextQty,
        ...(minThreshold !== null ? { minThreshold: Number(minThreshold) } : {}),
        updatedAt: serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Inventory',
        message: `Updated ingredient "${cur.name}" stock to ${nextQty}${cur.unit}`,
        type: 'info',
        actorUid: actor.uid
      });
    } else {
      const qty = Math.max(0, Number(stockQuantity ?? delta ?? 0));
      tx.set(ref, {
        id,
        name: name || id,
        unit,
        stockQuantity: qty,
        minThreshold: Number(minThreshold ?? 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Inventory',
        message: `Added ingredient "${name || id}" (${qty}${unit})`,
        type: 'success',
        actorUid: actor.uid
      });
    }
  });

  return { data: { success: true } };
};

export const callManageTableConfig = async ({ action, tableId = null, number, capacity, section }) => {
  const actor = await getCallerActorContext(['manager', 'admin']);
  const tablesPreSnap = await getDocs(collection(db, TABLES_COL));
  const currentTables = snapshotToList(tablesPreSnap);

  await runTransaction(db, async (tx) => {
    if (action === 'CREATE') {
      const tblNum = Number(number);
      const id = `T${tblNum}`;
      const tblRef = doc(db, TABLES_COL, id);
      const existing = await tx.get(tblRef);
      if (existing.exists()) {
        throw makeServiceError(`Table ${tblNum} already exists.`, 'already-exists');
      }
      const qrToken = `kk-qr-t${tblNum}-${Math.random().toString(36).slice(2, 6)}`;
      const newTbl = {
        id,
        number: tblNum,
        capacity: Number(capacity) || 4,
        section: section || 'Main Dining',
        status: 'available',
        activeSessionId: null,
        qrToken,
        isDeleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      tx.set(tblRef, newTbl);
      tx.set(doc(db, TABLE_TOKENS_COL, qrToken), {
        tableId: id,
        number: tblNum,
        capacity: newTbl.capacity,
        section: newTbl.section,
        status: 'available',
        activeSessionId: null,
        participantUids: [],
        sessionOrderIds: [],
        updatedAt: serverTimestamp()
      });
      const updatedDirectory = buildPublicTableDirectory([...currentTables, newTbl]);
      tx.set(
        doc(db, CONFIG_COL, 'tableDirectory'),
        { tables: updatedDirectory, updatedAt: serverTimestamp() },
        { merge: true }
      );
      writeAuditLogTx(tx, {
        sender: 'Tables',
        message: `Added Table ${tblNum} (${capacity || 4} seats, ${section || 'Main Dining'})`,
        type: 'success',
        actorUid: actor.uid
      });
    } else if (action === 'DELETE') {
      const ref = doc(db, TABLES_COL, resolveTableDocId(tableId));
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw makeServiceError('Table not found.', 'not-found');
      }
      if (snap.data().activeSessionId) {
        throw makeServiceError('Cannot delete a table with an active dining session.', 'failed-precondition');
      }
      if (snap.data().qrToken) {
        tx.delete(doc(db, TABLE_TOKENS_COL, snap.data().qrToken));
      }
      tx.delete(ref);
      const updatedDirectory = buildPublicTableDirectory(
        currentTables.filter((t) => t.id !== snap.id)
      );
      tx.set(
        doc(db, CONFIG_COL, 'tableDirectory'),
        { tables: updatedDirectory, updatedAt: serverTimestamp() },
        { merge: true }
      );
      writeAuditLogTx(tx, {
        sender: 'Tables',
        message: `Deleted Table ${snap.data().number}`,
        type: 'warning',
        actorUid: actor.uid
      });
    }
  });

  return { data: { success: true } };
};

export const callRegenerateTableQRToken = async (tableId) => {
  const actor = await getCallerActorContext(['manager', 'admin']);
  if (!tableId) {
    throw makeServiceError('tableId is required.', 'invalid-argument');
  }

  const tblRef = doc(db, TABLES_COL, resolveTableDocId(tableId));
  let newToken = '';

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tblRef);
    if (!snap.exists()) {
      throw makeServiceError('Table not found.', 'not-found');
    }
    const td = snap.data();
    const oldTokSnap = td.qrToken ? await tx.get(doc(db, TABLE_TOKENS_COL, td.qrToken)) : null;
    newToken = `kk-qr-t${td.number}-${Math.random().toString(36).slice(2, 8)}`;

    if (td.qrToken) {
      tx.delete(doc(db, TABLE_TOKENS_COL, td.qrToken));
    }
    tx.set(doc(db, TABLE_TOKENS_COL, newToken), {
      tableId: snap.id,
      number: Number(td.number),
      capacity: Number(td.capacity) || 4,
      section: td.section || 'Dining Hall',
      status: td.status || 'available',
      activeSessionId: td.activeSessionId || null,
      participantUids: oldTokSnap?.exists() ? oldTokSnap.data().participantUids || [] : [],
      sessionOrderIds: oldTokSnap?.exists() ? oldTokSnap.data().sessionOrderIds || [] : [],
      updatedAt: serverTimestamp()
    });
    tx.update(tblRef, {
      qrToken: newToken,
      updatedAt: serverTimestamp()
    });
    writeAuditLogTx(tx, {
      sender: 'Admin',
      message: `Regenerated QR security token for Table ${td.number} (previous token invalidated)`,
      type: 'warning',
      actorUid: actor.uid
    });
  });

  return { data: { success: true, newToken } };
};

export const callUpdateRestaurantConfig = async ({ restaurantName, taxRate }) => {
  const actor = await getCallerActorContext(['admin']);
  const updates = { updatedAt: serverTimestamp() };
  if (restaurantName) updates.restaurantName = String(restaurantName).trim();
  if (taxRate !== undefined && Number(taxRate) >= 0 && Number(taxRate) <= 0.3) {
    updates.taxRate = Number(taxRate);
  }

  await runTransaction(db, async (tx) => {
    tx.set(doc(db, CONFIG_COL, 'restaurant'), updates, { merge: true });
    writeAuditLogTx(tx, {
      sender: 'Admin',
      message: 'Updated system configuration',
      type: 'info',
      actorUid: actor.uid
    });
  });

  return { data: { success: true } };
};

// Creates Firebase Auth account for staff using an isolated secondary app instance (preserves Admin login!)
const createIsolatedStaffAuthAccount = async ({ email, password, displayName }) => {
  const tempApp = initializeApp(firebaseConfig, `staffProvisioner-${Date.now()}`);
  const tempAuth = getAuth(tempApp);
  if (USE_FIREBASE_EMULATOR) {
    connectAuthEmulator(tempAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  try {
    await setPersistence(tempAuth, inMemoryPersistence).catch(() => {});
    const cred = await createUserWithEmailAndPassword(tempAuth, email, password);
    if (displayName) {
      await updateProfile(cred.user, { displayName }).catch(() => {});
    }
    const newUid = cred.user.uid;
    await signOut(tempAuth).catch(() => {});
    return { uid: newUid };
  } finally {
    await deleteApp(tempApp).catch(() => {});
  }
};

export const callManageStaff = async ({
  action,
  name = '',
  email = '',
  role = 'waiter',
  phone = '',
  password = '',
  staffId = null
}) => {
  const actor = await getCallerActorContext(['manager', 'admin']);
  const normalizedRole = String(role || 'waiter').toLowerCase();
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (action === 'CREATE') {
    if (!name || !normalizedEmail || !STAFF_ROLES.includes(normalizedRole)) {
      throw makeServiceError('Valid name, email, and staff role are required.', 'invalid-argument');
    }
    if (actor.role === 'manager' && ['admin', 'manager'].includes(normalizedRole)) {
      throw makeServiceError('Managers cannot create Admin or Manager accounts.', 'permission-denied');
    }

    let linkedUid = null;
    if (password && String(password).length >= 6) {
      try {
        const created = await createIsolatedStaffAuthAccount({
          email: normalizedEmail,
          password: String(password),
          displayName: String(name).trim()
        });
        linkedUid = created.uid;
      } catch (err) {
        if (err.code !== 'auth/email-already-in-use') {
          throw makeServiceError(err.message || 'Could not create staff login account.', 'invalid-argument');
        }
      }
    }

    // Check if user doc already exists for this email
    let existingUserDocId = linkedUid;
    if (!existingUserDocId) {
      const existingUsers = await getDocs(
        query(collection(db, USERS_COL), where('email', '==', normalizedEmail), limit(1))
      );
      if (!existingUsers.empty) {
        existingUserDocId = existingUsers.docs[0].id;
      }
    }

    const newStaffId = buildShortId('STF');
    await runTransaction(db, async (tx) => {
      if (existingUserDocId) {
        tx.set(
          doc(db, USERS_COL, existingUserDocId),
          {
            uid: existingUserDocId,
            email: normalizedEmail,
            displayName: String(name).trim(),
            role: normalizedRole,
            phone: String(phone || '').trim(),
            isActive: true,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      } else {
        // Issue invite so when this user signs up/signs in, Firestore Rules verify & grant the assigned role
        tx.set(doc(db, STAFF_INVITES_COL, normalizedEmail), {
          email: normalizedEmail,
          name: String(name).trim(),
          role: normalizedRole,
          phone: String(phone || '').trim(),
          staffId: newStaffId,
          createdByUid: actor.uid,
          createdAt: serverTimestamp()
        });
      }

      tx.set(doc(db, STAFF_COL, newStaffId), {
        id: newStaffId,
        uid: existingUserDocId || null,
        name: String(name).trim(),
        email: normalizedEmail,
        role: normalizedRole,
        phone: String(phone || '').trim(),
        active: true,
        pendingInvite: !existingUserDocId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      writeAuditLogTx(tx, {
        sender: actor.role === 'admin' ? 'Admin' : 'Manager',
        message: `Added staff "${name}" (${normalizedRole}) — ${normalizedEmail}`,
        type: 'success',
        actorUid: actor.uid
      });
    });

    return { data: { success: true, staffId: newStaffId } };
  }

  if (!staffId) {
    throw makeServiceError('staffId is required.', 'invalid-argument');
  }

  const staffRef = doc(db, STAFF_COL, String(staffId));
  const staffPreSnap = await getDoc(staffRef);
  if (!staffPreSnap.exists()) {
    throw makeServiceError('Staff member not found.', 'not-found');
  }
  const sData = staffPreSnap.data();

  if (actor.role === 'manager' && sData.role === 'admin') {
    throw makeServiceError('Managers cannot modify System Admin accounts.', 'permission-denied');
  }

  if (action === 'UPDATE_ROLE') {
    if (!STAFF_ROLES.includes(normalizedRole)) {
      throw makeServiceError('Invalid target role.', 'invalid-argument');
    }
    if (actor.role === 'manager' && ['admin', 'manager'].includes(normalizedRole)) {
      throw makeServiceError('Only System Admin can promote to Manager or Admin.', 'permission-denied');
    }

    await runTransaction(db, async (tx) => {
      tx.update(staffRef, { role: normalizedRole, updatedAt: serverTimestamp() });
      if (sData.uid) {
        tx.update(doc(db, USERS_COL, sData.uid), { role: normalizedRole, updatedAt: serverTimestamp() });
      } else if (sData.email) {
        tx.set(
          doc(db, STAFF_INVITES_COL, String(sData.email).toLowerCase()),
          { email: String(sData.email).toLowerCase(), role: normalizedRole, updatedAt: serverTimestamp() },
          { merge: true }
        );
      }
      writeAuditLogTx(tx, {
        sender: 'Admin',
        message: `Updated ${sData.name} role to ${normalizedRole}`,
        type: 'info',
        actorUid: actor.uid
      });
    });
  } else if (action === 'TOGGLE_STATUS') {
    const nextActive = !sData.active;
    await runTransaction(db, async (tx) => {
      tx.update(staffRef, { active: nextActive, updatedAt: serverTimestamp() });
      if (sData.uid) {
        tx.update(doc(db, USERS_COL, sData.uid), { isActive: nextActive, updatedAt: serverTimestamp() });
      }
      writeAuditLogTx(tx, {
        sender: 'Admin',
        message: `${nextActive ? 'Activated' : 'Suspended'} staff account "${sData.name}"`,
        type: 'warning',
        actorUid: actor.uid
      });
    });
  } else if (action === 'DELETE') {
    await runTransaction(db, async (tx) => {
      tx.delete(staffRef);
      if (sData.email) {
        tx.delete(doc(db, STAFF_INVITES_COL, String(sData.email).toLowerCase()));
      }
      if (sData.uid && sData.uid !== actor.uid) {
        tx.update(doc(db, USERS_COL, sData.uid), {
          role: 'customer',
          isActive: false,
          updatedAt: serverTimestamp()
        });
      }
      writeAuditLogTx(tx, {
        sender: 'Admin',
        message: `Removed staff "${sData.name}" (${sData.email})`,
        type: 'warning',
        actorUid: actor.uid
      });
    });
  }

  return { data: { success: true } };
};

export const callClearTransactionalRecords = async () => {
  const actor = await getCallerActorContext(['admin']);
  const cols = [
    ORDERS_COL,
    SESSIONS_COL,
    PAYMENTS_COL,
    SERVICE_REQ_COL,
    RESERVATIONS_COL,
    RESERVATION_LOCKS_COL,
    NOTIFICATIONS_COL
  ];

  const ops = [];
  for (const colName of cols) {
    const snap = await getDocs(collection(db, colName));
    snap.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
  }

  const tablesSnap = await getDocs(collection(db, TABLES_COL));
  tablesSnap.docs.forEach((tDoc) => {
    const tData = tDoc.data();
    ops.push((b) =>
      b.update(tDoc.ref, {
        status: 'available',
        activeSessionId: null,
        updatedAt: serverTimestamp()
      })
    );
    if (tData.qrToken) {
      ops.push((b) =>
        b.set(
          doc(db, TABLE_TOKENS_COL, tData.qrToken),
          {
            tableId: tDoc.id,
            number: Number(tData.number),
            capacity: Number(tData.capacity) || 4,
            section: tData.section || 'Dining Hall',
            status: 'available',
            activeSessionId: null,
            participantUids: [],
            sessionOrderIds: [],
            updatedAt: serverTimestamp()
          },
          { merge: true }
        )
      );
    }
  });

  const logRef = doc(collection(db, LOGS_COL));
  ops.push((b) =>
    b.set(logRef, {
      id: logRef.id,
      sender: 'Admin',
      message: 'Cleared all transactional orders, payments, sessions, and reservations',
      type: 'warning',
      actorUid: actor.uid,
      time: formatIstTime(),
      createdAtIso: new Date().toISOString(),
      createdAt: serverTimestamp(),
      timestamp: serverTimestamp()
    })
  );

  await commitChunkedOperations(ops);
  return { data: { success: true } };
};
