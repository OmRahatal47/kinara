import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError } from 'firebase-functions/v2/https';

export const app = initializeApp();
export const db = getFirestore(app);
export const adminAuth = getAuth(app);

export const VALID_ROLES = ['customer', 'waiter', 'kitchen', 'cashier', 'manager', 'admin'];
export const STAFF_ROLES = ['waiter', 'kitchen', 'cashier', 'manager', 'admin'];

export const ORDER_STATUS_TRANSITIONS = {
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

export function requireAuth(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required for this operation.');
  }
  return request.auth;
}

export async function getCallerRole(request) {
  const auth = requireAuth(request);
  if (auth.token?.role && VALID_ROLES.includes(auth.token.role)) {
    return auth.token.role;
  }
  const userSnap = await db.collection('users').doc(auth.uid).get();
  const role = userSnap.exists ? userSnap.data()?.role : 'customer';
  return VALID_ROLES.includes(role) ? role : 'customer';
}

export async function requireRole(request, allowedRoles) {
  const auth = requireAuth(request);
  const role = await getCallerRole(request);
  if (!allowedRoles.includes(role)) {
    throw new HttpsError(
      'permission-denied',
      `Role "${role}" is not authorized to perform this operation.`
    );
  }
  return { uid: auth.uid, role, token: auth.token || {} };
}

export function normalizeDocTimestamps(data) {
  if (!data || typeof data !== 'object') return data;
  const out = {};
  for (const [key, val] of Object.entries(data)) {
    if (val && typeof val.toDate === 'function') {
      out[key] = val.toDate().toISOString();
    } else if (Array.isArray(val)) {
      out[key] = val.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? normalizeDocTimestamps(item)
          : item
      );
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function findTableDocFromSnapshot(tablesSnap, identifier) {
  if (!identifier) return null;
  const target = String(identifier).trim().toLowerCase();
  for (const docSnap of tablesSnap.docs) {
    const data = docSnap.data();
    if (
      docSnap.id.toLowerCase() === target ||
      String(data.number) === target ||
      `t${data.number}` === target
    ) {
      return { ref: docSnap.ref, id: docSnap.id, data };
    }
  }
  return null;
}

export function resolveTableDocId(identifier) {
  const str = String(identifier || '').trim();
  if (!str) return '';
  if (/^\d+$/.test(str)) return `T${str}`;
  if (/^t\d+$/i.test(str)) return `T${str.slice(1)}`;
  return str;
}

export function writeAuditLogTx(tx, { sender, message, type = 'info', actorUid = null }) {
  const logRef = db.collection('systemLogs').doc();
  const nowDate = new Date();
  tx.set(logRef, {
    id: logRef.id,
    sender,
    message,
    type,
    actorUid,
    time: nowDate.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    }),
    createdAtIso: nowDate.toISOString(),
    createdAt: FieldValue.serverTimestamp(),
    timestamp: FieldValue.serverTimestamp()
  });
}

export function writeNotificationTx(
  tx,
  { title, text, type = 'info', targetRoles = [], targetUid = null, meta = {} }
) {
  const notifRef = db.collection('notifications').doc();
  tx.set(notifRef, {
    id: notifRef.id,
    title,
    text,
    type,
    targetRoles,
    targetUid,
    meta,
    read: false,
    createdAt: FieldValue.serverTimestamp()
  });
}

export function buildShortId(prefix) {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ts}${rand}`;
}
