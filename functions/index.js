import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import {
  db,
  adminAuth,
  VALID_ROLES,
  STAFF_ROLES,
  ORDER_STATUS_TRANSITIONS,
  requireAuth,
  requireRole,
  getCallerRole,
  resolveTableDocId,
  writeAuditLogTx,
  writeNotificationTx,
  buildShortId
} from './helpers.js';
import {
  PROMO_CODES,
  resolveAuthoritativeItemPrice,
  inferDishRecipe
} from './pricing.js';
import { SEED_SYSTEM_CONFIG, SEED_TABLES, SEED_INGREDIENTS } from './seedData.js';
import { SEED_MENU } from './seedMenu.js';

// =========================================================================
// 1. AUTHENTICATION, CUSTOM CLAIMS & STAFF PROVISIONING
// =========================================================================

async function syncUserAccountRole(request) {
  const auth = requireAuth(request);
  const uid = auth.uid;
  const intendedRole = request.data?.intendedRole || null;
  const displayName = String(request.data?.displayName || '').trim();
  const authRecord = await adminAuth.getUser(uid);
  const email = (authRecord.email || '').trim().toLowerCase();
  const isAnonymous = authRecord.providerData.length === 0 && !email;

  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();

  let assignedRole = 'customer';

  if (userSnap.exists && VALID_ROLES.includes(userSnap.data()?.role)) {
    assignedRole = userSnap.data().role;
    if (intendedRole && assignedRole !== intendedRole) {
      throw new HttpsError(
        'permission-denied',
        `This account is registered as "${assignedRole}", not "${intendedRole}".`
      );
    }
  } else {
    // New account: QR/Customer is always customer; Admin bootstrap allowed ONLY if no admin exists yet.
    if (!isAnonymous && intendedRole === 'admin') {
      const existingAdmins = await db
        .collection('users')
        .where('role', '==', 'admin')
        .limit(1)
        .get();
      if (existingAdmins.empty) {
        assignedRole = 'admin';
      } else {
        throw new HttpsError(
          'permission-denied',
          'An Admin already exists. New staff or admin roles must be assigned by System Admin.'
        );
      }
    } else if (!isAnonymous && intendedRole && intendedRole !== 'customer') {
      throw new HttpsError(
        'permission-denied',
        'Staff accounts must be provisioned or assigned a role by a System Admin.'
      );
    }

    await userRef.set(
      {
        uid,
        email: email || '',
        displayName: displayName || authRecord.displayName || (email ? email.split('@')[0] : 'QR Guest'),
        role: assignedRole,
        isAnonymous,
        isActive: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
  }

  await adminAuth.setCustomUserClaims(uid, { role: assignedRole });

  return {
    success: true,
    uid,
    role: assignedRole,
    displayName:
      userSnap.exists && userSnap.data()?.displayName
        ? userSnap.data().displayName
        : displayName || authRecord.displayName || (email ? email.split('@')[0] : 'QR Guest')
  };
}

async function adminManageStaff(request) {
  const { uid: callerUid, role: callerRole } = await requireRole(request, ['manager', 'admin']);
  const { action, staffId, name, email, phone, shift, role, password } = request.data || {};

  if (!action) {
    throw new HttpsError('invalid-argument', 'Action is required.');
  }

  if (role && !STAFF_ROLES.includes(role)) {
    throw new HttpsError('invalid-argument', 'Invalid staff role specified.');
  }

  // Only Admin may assign or modify admin/manager roles or delete staff
  if (
    (role === 'admin' || role === 'manager' || action === 'DELETE' || action === 'ASSIGN_USER_ROLE') &&
    callerRole !== 'admin'
  ) {
    throw new HttpsError('permission-denied', 'Only System Admin can perform this staff role operation.');
  }

  if (action === 'CREATE') {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const targetRole = role || 'kitchen';
    if (!cleanName) {
      throw new HttpsError('invalid-argument', 'Staff name is required.');
    }

    let linkedUid = null;
    if (cleanEmail) {
      try {
        const existingUser = await adminAuth.getUserByEmail(cleanEmail);
        linkedUid = existingUser.uid;
      } catch {
        if (password && String(password).length >= 6) {
          const createdUser = await adminAuth.createUser({
            email: cleanEmail,
            password: String(password),
            displayName: cleanName
          });
          linkedUid = createdUser.uid;
        }
      }

      if (linkedUid) {
        await adminAuth.setCustomUserClaims(linkedUid, { role: targetRole });
        await db.collection('users').doc(linkedUid).set(
          {
            uid: linkedUid,
            email: cleanEmail,
            displayName: cleanName,
            role: targetRole,
            isActive: true,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
      }
    }

    const newStaffId = buildShortId('STF');
    const staffRecord = {
      id: newStaffId,
      uid: linkedUid,
      name: cleanName,
      email: cleanEmail,
      phone: String(phone || '').trim(),
      shift: String(shift || 'Full Day').trim(),
      role: targetRole,
      status: 'active',
      isActive: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('staff').doc(newStaffId), staffRecord);
      writeAuditLogTx(tx, {
        sender: callerRole === 'admin' ? 'Admin' : 'Manager',
        message: `Added staff member ${cleanName} (${targetRole})`,
        type: 'success',
        actorUid: callerUid
      });
    });

    return { success: true, staffId: newStaffId, linkedUid };
  }

  if (!staffId) {
    throw new HttpsError('invalid-argument', 'staffId is required.');
  }

  const staffRef = db.collection('staff').doc(String(staffId));
  const staffSnap = await staffRef.get();
  if (!staffSnap.exists) {
    throw new HttpsError('not-found', 'Staff member not found.');
  }
  const existingStaff = staffSnap.data();

  if (action === 'UPDATE_ROLE') {
    const newRole = role || existingStaff.role;
    if (existingStaff.role === 'admin' && callerRole !== 'admin') {
      throw new HttpsError('permission-denied', 'Only Admin can modify Admin accounts.');
    }

    let linkedUid = existingStaff.uid || null;
    if (!linkedUid && existingStaff.email) {
      try {
        const userRec = await adminAuth.getUserByEmail(existingStaff.email);
        linkedUid = userRec.uid;
      } catch {
        linkedUid = null;
      }
    }

    if (linkedUid) {
      await adminAuth.setCustomUserClaims(linkedUid, { role: newRole });
      await db.collection('users').doc(linkedUid).set(
        { role: newRole, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    await db.runTransaction(async (tx) => {
      tx.update(staffRef, {
        uid: linkedUid,
        role: newRole,
        updatedAt: FieldValue.serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: callerRole === 'admin' ? 'Admin' : 'Manager',
        message: `Updated role for ${existingStaff.name} to ${newRole}`,
        type: 'info',
        actorUid: callerUid
      });
    });

    return { success: true };
  }

  if (action === 'TOGGLE_STATUS') {
    const nextActive = !(existingStaff.status === 'active' || existingStaff.isActive);
    const nextStatus = nextActive ? 'active' : 'inactive';

    if (existingStaff.uid) {
      await db.collection('users').doc(existingStaff.uid).set(
        { isActive: nextActive, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    await db.runTransaction(async (tx) => {
      tx.update(staffRef, {
        isActive: nextActive,
        status: nextStatus,
        updatedAt: FieldValue.serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: callerRole === 'admin' ? 'Admin' : 'Manager',
        message: `Staff account ${existingStaff.name} marked ${nextStatus}`,
        type: 'warning',
        actorUid: callerUid
      });
    });

    return { success: true, status: nextStatus };
  }

  if (action === 'DELETE') {
    if (existingStaff.uid) {
      await adminAuth.setCustomUserClaims(existingStaff.uid, { role: 'customer' });
      await db.collection('users').doc(existingStaff.uid).set(
        { role: 'customer', isActive: false, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    await db.runTransaction(async (tx) => {
      tx.delete(staffRef);
      writeAuditLogTx(tx, {
        sender: 'Admin',
        message: `Removed staff member ${existingStaff.name}`,
        type: 'warning',
        actorUid: callerUid
      });
    });
    return { success: true };
  }

  throw new HttpsError('invalid-argument', `Unsupported staff action: ${action}`);
}

// =========================================================================
// 2. BOOTSTRAP RESTAURANT CONFIGURATION (NO FAKE TRANSACTIONS)
// =========================================================================

async function bootstrapRestaurantConfig(request) {
  const { uid, role } = await requireRole(request, ['manager', 'admin']);
  const batch = db.batch();
  let createdCount = 0;

  const configRef = db.collection('systemConfig').doc('restaurant');
  const configSnap = await configRef.get();
  if (!configSnap.exists) {
    batch.set(configRef, {
      ...SEED_SYSTEM_CONFIG,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    createdCount += 1;
  }

  const existingTables = await db.collection('tables').limit(1).get();
  if (existingTables.empty) {
    for (const tbl of SEED_TABLES) {
      batch.set(db.collection('tables').doc(tbl.id), {
        ...tbl,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      createdCount += 1;
    }
  }

  const existingMenu = await db.collection('menu').limit(1).get();
  if (existingMenu.empty) {
    for (const dish of SEED_MENU) {
      batch.set(db.collection('menu').doc(dish.id), {
        ...dish,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      createdCount += 1;
    }
  }

  const existingInventory = await db.collection('inventory').limit(1).get();
  if (existingInventory.empty) {
    for (const ing of SEED_INGREDIENTS) {
      batch.set(db.collection('inventory').doc(ing.id), {
        ...ing,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      createdCount += 1;
    }
  }

  if (createdCount > 0) {
    const logRef = db.collection('systemLogs').doc();
    batch.set(logRef, {
      id: logRef.id,
      sender: role === 'admin' ? 'Admin' : 'Manager',
      message: `Initialized restaurant configuration (${createdCount} records)`,
      type: 'info',
      actorUid: uid,
      time: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata'
      }),
      createdAtIso: new Date().toISOString(),
      createdAt: FieldValue.serverTimestamp(),
      timestamp: FieldValue.serverTimestamp()
    });
    await batch.commit();
  }

  return { success: true, seededRecords: createdCount };
}

// =========================================================================
// 3. TABLE QR VALIDATION & ATOMIC DINING SESSION (ONE ACTIVE SESSION/TABLE)
// =========================================================================

async function ensureActiveTableSessionTx(tx, tableRef, { uid, guestCount = 2, customerName = '', openedBy = 'QR Scan', qrToken = null, validateQr = false }) {
  const tableSnap = await tx.get(tableRef);
  if (!tableSnap.exists) {
    throw new HttpsError('permission-denied', 'Invalid table QR code.');
  }

  const table = { id: tableSnap.id, ...tableSnap.data() };
  if (validateQr && (!qrToken || table.qrToken !== qrToken)) {
    throw new HttpsError('permission-denied', 'Invalid table QR code.');
  }

  let existingSessSnap = null;
  if (table.activeSessionId) {
    const candidate = await tx.get(db.collection('diningSessions').doc(table.activeSessionId));
    if (candidate.exists && candidate.data()?.status !== 'CLOSED') {
      existingSessSnap = candidate;
    }
  }

  if (!existingSessSnap) {
    const openQuery = await tx.get(
      db
        .collection('diningSessions')
        .where('tableId', '==', table.id)
        .where('status', '!=', 'CLOSED')
        .limit(1)
    );
    if (!openQuery.empty) {
      existingSessSnap = openQuery.docs[0];
    }
  }

  const configSnap = await tx.get(db.collection('systemConfig').doc('restaurant'));
  const taxRate = configSnap.exists ? Number(configSnap.data().taxRate ?? 0.05) : 0.05;

  if (existingSessSnap) {
    const sessData = existingSessSnap.data();
    const existingOrdersSnap = uid
      ? await tx.get(db.collection('orders').where('diningSessionId', '==', existingSessSnap.id))
      : null;

    const participants = Array.from(
      new Set([...(sessData.participantUids || []), ...(uid ? [uid] : [])])
    );

    tx.update(existingSessSnap.ref, {
      participantUids: participants,
      updatedAt: FieldValue.serverTimestamp()
    });

    if (table.status !== 'occupied' && table.status !== 'billed') {
      tx.update(tableRef, {
        status: 'occupied',
        activeSessionId: existingSessSnap.id,
        updatedAt: FieldValue.serverTimestamp()
      });
    } else if (table.activeSessionId !== existingSessSnap.id) {
      tx.update(tableRef, {
        activeSessionId: existingSessSnap.id,
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    if (existingOrdersSnap && uid) {
      existingOrdersSnap.docs.forEach((ordDoc) => {
        const ordParticipants = Array.from(
          new Set([...(ordDoc.data().participantUids || []), uid])
        );
        tx.update(ordDoc.ref, { participantUids: ordParticipants });
      });
    }

    return {
      reused: true,
      taxRate,
      table: {
        id: table.id,
        number: table.number,
        section: table.section || 'Dining Hall',
        capacity: table.capacity,
        status: table.status === 'billed' ? 'billed' : 'occupied'
      },
      session: {
        id: existingSessSnap.id,
        ...sessData,
        participantUids: participants
      }
    };
  }

  const sessionId = buildShortId(`DS-${table.id}`);
  const sessionRef = db.collection('diningSessions').doc(sessionId);
  const nowIso = new Date().toISOString();
  const participants = uid ? [uid] : [];

  const newSession = {
    id: sessionId,
    tableId: table.id,
    tableNumber: table.number,
    section: table.section || 'Dining Hall',
    status: 'ACTIVE',
    customerName: String(customerName || '').trim() || `Table ${table.number} Guest`,
    guestCount: Math.max(1, Number(guestCount) || 2),
    participantUids: participants,
    openedBy,
    orderIds: [],
    subtotal: 0,
    taxRate,
    tax: 0,
    total: 0,
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    openedAt: nowIso,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };

  tx.set(sessionRef, newSession);
  tx.update(tableRef, {
    status: 'occupied',
    activeSessionId: sessionId,
    updatedAt: FieldValue.serverTimestamp()
  });

  writeAuditLogTx(tx, {
    sender: 'Dining Session',
    message: `Session ${sessionId} started for Table ${table.number} (${openedBy})`,
    type: 'success',
    actorUid: uid
  });

  return {
    reused: false,
    taxRate,
    table: {
      id: table.id,
      number: table.number,
      section: table.section || 'Dining Hall',
      capacity: table.capacity,
      status: 'occupied'
    },
    session: {
      ...newSession,
      createdAt: nowIso,
      updatedAt: nowIso
    }
  };
}

async function validateAndOpenDiningSession(request) {
  const auth = requireAuth(request);
  const { tableId, qrToken, guestCount = 2, customerName = '' } = request.data || {};
  const resolvedId = resolveTableDocId(tableId);
  if (!resolvedId || !qrToken) {
    throw new HttpsError('permission-denied', 'Invalid table QR code.');
  }

  const result = await db.runTransaction(async (tx) => {
    const tableRef = db.collection('tables').doc(resolvedId);
    return ensureActiveTableSessionTx(tx, tableRef, {
      uid: auth.uid,
      guestCount,
      customerName,
      openedBy: 'QR Scan',
      qrToken: String(qrToken),
      validateQr: true
    });
  });

  return {
    success: true,
    reused: result.reused,
    table: result.table,
    session: {
      ...result.session,
      openedAt:
        typeof result.session.openedAt?.toDate === 'function'
          ? result.session.openedAt.toDate().toISOString()
          : result.session.openedAt,
      createdAt:
        typeof result.session.createdAt?.toDate === 'function'
          ? result.session.createdAt.toDate().toISOString()
          : result.session.createdAt,
      updatedAt:
        typeof result.session.updatedAt?.toDate === 'function'
          ? result.session.updatedAt.toDate().toISOString()
          : result.session.updatedAt
    }
  };
}

async function startWaiterDiningSession(request) {
  const { uid, token } = await requireRole(request, ['waiter', 'manager', 'admin']);
  const { tableId, guestCount = 2, customerName = '' } = request.data || {};
  const resolvedId = resolveTableDocId(tableId);
  if (!resolvedId) {
    throw new HttpsError('invalid-argument', 'Valid tableId is required.');
  }

  const result = await db.runTransaction(async (tx) => {
    const tableRef = db.collection('tables').doc(resolvedId);
    return ensureActiveTableSessionTx(tx, tableRef, {
      uid,
      guestCount,
      customerName,
      openedBy: token.name || token.email || 'Waiter',
      validateQr: false
    });
  });

  return {
    success: true,
    reused: result.reused,
    table: result.table,
    sessionId: result.session.id
  };
}

// =========================================================================
// 4. SERVER-VALIDATED TRANSACTIONAL ORDER CREATION
// =========================================================================

async function placeValidatedOrder(request) {
  const auth = requireAuth(request);
  const callerRole = await getCallerRole(request);
  const {
    mode = 'QR_DINE_IN',
    tableId,
    qrToken,
    items = [],
    specialInstructions = '',
    customerName = '',
    customerPhone = '',
    deliveryAddress = '',
    deliveryInstructions = '',
    paymentMethod = 'UPI',
    discountCode = null
  } = request.data || {};

  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpsError('invalid-argument', 'Your order must include at least one item.');
  }

  if (mode === 'STAFF_DINE_IN' && !['waiter', 'manager', 'admin'].includes(callerRole)) {
    throw new HttpsError('permission-denied', 'Only Waiter, Manager, or Admin can create staff dine-in orders.');
  }

  if (mode === 'ONLINE_DELIVERY' && !String(deliveryAddress || '').trim()) {
    throw new HttpsError('invalid-argument', 'Delivery address is required for doorstep delivery.');
  }

  const isDineIn = mode === 'QR_DINE_IN' || mode === 'STAFF_DINE_IN';
  const resolvedTableId = isDineIn ? resolveTableDocId(tableId) : null;
  if (isDineIn && !resolvedTableId) {
    throw new HttpsError('invalid-argument', 'Valid table ID is required.');
  }

  const normalizedRequests = items.map((it) => {
    const itemId = String(it.itemId || it.id || '').trim();
    const quantity = Number(it.quantity);
    if (!itemId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw new HttpsError('invalid-argument', 'Each item must have a valid ID and quantity (1-50).');
    }
    return {
      itemId,
      quantity,
      selectedPortion: it.selectedPortion || 'Standard',
      notes: String(it.notes || '').trim()
    };
  });

  const uniqueItemIds = [...new Set(normalizedRequests.map((i) => i.itemId))];

  const orderResult = await db.runTransaction(async (tx) => {
    // --- PHASE 1: ALL TRANSACTION READS ---
    const configSnap = await tx.get(db.collection('systemConfig').doc('restaurant'));
    const taxRate = configSnap.exists ? Number(configSnap.data().taxRate ?? 0.05) : 0.05;

    let sessionContext = null;
    let tableRef = null;
    let existingSessSnap = null;
    let existingSessionOrdersCount = 0;

    if (isDineIn) {
      tableRef = db.collection('tables').doc(resolvedTableId);
      const tableSnap = await tx.get(tableRef);
      if (!tableSnap.exists) {
        throw new HttpsError(
          mode === 'QR_DINE_IN' ? 'permission-denied' : 'not-found',
          mode === 'QR_DINE_IN' ? 'Invalid table QR code.' : 'Table not found.'
        );
      }
      const tableData = { id: tableSnap.id, ...tableSnap.data() };
      if (mode === 'QR_DINE_IN' && (!qrToken || tableData.qrToken !== qrToken)) {
        throw new HttpsError('permission-denied', 'Invalid table QR code.');
      }

      if (tableData.activeSessionId) {
        const candidate = await tx.get(db.collection('diningSessions').doc(tableData.activeSessionId));
        if (candidate.exists && candidate.data()?.status !== 'CLOSED') {
          existingSessSnap = candidate;
        }
      }
      if (!existingSessSnap) {
        const openQuery = await tx.get(
          db
            .collection('diningSessions')
            .where('tableId', '==', tableData.id)
            .where('status', '!=', 'CLOSED')
            .limit(1)
        );
        if (!openQuery.empty) {
          existingSessSnap = openQuery.docs[0];
        }
      }

      if (existingSessSnap) {
        if (existingSessSnap.data()?.status === 'CLOSED') {
          throw new HttpsError('failed-precondition', 'This dining session is already closed.');
        }
        const sessOrdersSnap = await tx.get(
          db.collection('orders').where('diningSessionId', '==', existingSessSnap.id)
        );
        existingSessionOrdersCount = sessOrdersSnap.size;
      }

      sessionContext = { tableData, existingSessSnap };
    }

    const menuSnaps = await Promise.all(
      uniqueItemIds.map((id) => tx.get(db.collection('menu').doc(id)))
    );
    const menuMap = new Map();
    menuSnaps.forEach((snap) => {
      if (snap.exists) {
        menuMap.set(snap.id, { id: snap.id, ...snap.data() });
      }
    });

    // --- PHASE 2: VALIDATE ITEMS, STOCK & SERVER-SIDE PRICING ---
    const qtyByDish = new Map();
    const pricedItems = normalizedRequests.map((reqItem) => {
      const dish = menuMap.get(reqItem.itemId);
      if (!dish || dish.isDeleted) {
        throw new HttpsError('not-found', `Menu item "${reqItem.itemId}" does not exist.`);
      }
      if (!dish.inStock) {
        throw new HttpsError('failed-precondition', `Item "${dish.name}" is currently out of stock.`);
      }

      const prevAgg = qtyByDish.get(dish.id) || 0;
      const newAgg = prevAgg + reqItem.quantity;
      qtyByDish.set(dish.id, newAgg);

      const availableStock = Number(dish.stockCount ?? 0);
      if (availableStock < newAgg) {
        throw new HttpsError(
          'failed-precondition',
          `Only ${availableStock} portion(s) remaining for "${dish.name}".`
        );
      }

      const { portionName, unitPrice } = resolveAuthoritativeItemPrice(dish, reqItem.selectedPortion);
      return {
        id: dish.id,
        name: dish.name,
        category: dish.category || 'Menu',
        price: unitPrice,
        quantity: reqItem.quantity,
        selectedPortion: portionName,
        isVeg: dish.isVeg !== undefined ? Boolean(dish.isVeg) : dish.dietary === 'Veg',
        notes: reqItem.notes,
        recipe: inferDishRecipe(dish)
      };
    });

    const subtotal = Number(
      pricedItems.reduce((sum, it) => sum + it.price * it.quantity, 0).toFixed(2)
    );
    const taxAmount = Number((subtotal * taxRate).toFixed(2));

    let discountAmount = 0;
    const upperPromo = discountCode ? String(discountCode).trim().toUpperCase() : null;
    if (!isDineIn && upperPromo && PROMO_CODES[upperPromo]) {
      const promo = PROMO_CODES[upperPromo];
      discountAmount =
        promo.discountType === 'percentage'
          ? Number(((subtotal * promo.value) / 100).toFixed(2))
          : Number(promo.value);
    }

    const total = Number(Math.max(0, subtotal + taxAmount - discountAmount).toFixed(2));
    const nowIso = new Date().toISOString();
    const orderPrefix =
      mode === 'QR_DINE_IN' ? 'ORD-QR' : mode === 'STAFF_DINE_IN' ? 'ORD-STF' : 'ORD-ONL';
    const orderId = buildShortId(orderPrefix);

    // --- PHASE 3: ALL TRANSACTION WRITES ---
    for (const [dishId, orderedQty] of qtyByDish.entries()) {
      const dish = menuMap.get(dishId);
      const remaining = Math.max(0, Number(dish.stockCount ?? 0) - orderedQty);
      tx.update(db.collection('menu').doc(dishId), {
        stockCount: remaining,
        inStock: remaining > 0,
        updatedAt: FieldValue.serverTimestamp()
      });

      if (remaining <= 3) {
        writeNotificationTx(tx, {
          title: remaining === 0 ? 'Item Out of Stock' : 'Low Stock Alert',
          text: `"${dish.name}" has ${remaining} portion(s) remaining.`,
          type: remaining === 0 ? 'error' : 'warning',
          targetRoles: ['manager', 'admin'],
          meta: { menuItemId: dish.id, remaining }
        });
      }
    }

    let sessionId = null;
    let participantUids = [auth.uid];
    let tableIdOut = null;
    let tableNumberOut = null;
    let finalCustomerName = String(customerName || '').trim();

    if (isDineIn) {
      const { tableData } = sessionContext;
      tableIdOut = tableData.id;
      tableNumberOut = tableData.number;
      finalCustomerName = finalCustomerName || `Table ${tableData.number} Guest`;

      if (sessionContext.existingSessSnap) {
        const sData = sessionContext.existingSessSnap.data();
        sessionId = sessionContext.existingSessSnap.id;
        participantUids = Array.from(new Set([...(sData.participantUids || []), auth.uid]));
        const newSessSubtotal = Number(((sData.subtotal || 0) + subtotal).toFixed(2));
        const newSessTax = Number((newSessSubtotal * taxRate).toFixed(2));
        const newSessTotal = Number((newSessSubtotal + newSessTax).toFixed(2));
        finalCustomerName = String(customerName || '').trim() || sData.customerName || finalCustomerName;

        tx.update(sessionContext.existingSessSnap.ref, {
          orderIds: FieldValue.arrayUnion(orderId),
          subtotal: newSessSubtotal,
          taxRate,
          tax: newSessTax,
          total: newSessTotal,
          participantUids,
          updatedAt: FieldValue.serverTimestamp()
        });
      } else {
        sessionId = buildShortId(`DS-${tableData.id}`);
        const newSessionDoc = {
          id: sessionId,
          tableId: tableData.id,
          tableNumber: tableData.number,
          section: tableData.section || 'Dining Hall',
          status: 'ACTIVE',
          customerName: finalCustomerName,
          guestCount: 2,
          participantUids,
          openedBy: mode === 'STAFF_DINE_IN' ? 'Waiter' : 'QR Scan',
          orderIds: [orderId],
          subtotal,
          taxRate,
          tax: taxAmount,
          total,
          paymentStatus: 'UNPAID',
          paymentMethod: null,
          openedAt: nowIso,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        };
        tx.set(db.collection('diningSessions').doc(sessionId), newSessionDoc);
        writeAuditLogTx(tx, {
          sender: 'Dining Session',
          message: `Session ${sessionId} started for Table ${tableData.number}`,
          type: 'success',
          actorUid: auth.uid
        });
      }

      tx.update(tableRef, {
        status: 'occupied',
        activeSessionId: sessionId,
        updatedAt: FieldValue.serverTimestamp()
      });
    } else {
      finalCustomerName = finalCustomerName || auth.token?.name || 'Customer';
    }

    const orderRef = db.collection('orders').doc(orderId);

    let onlinePaymentId = null;
    let initialPaymentStatus = 'UNPAID';
    const normalizedMethod = String(paymentMethod || 'UPI').toUpperCase();

    if (!isDineIn && normalizedMethod !== 'COD') {
      onlinePaymentId = buildShortId('PAY');
      initialPaymentStatus = 'PAID';
      tx.set(db.collection('payments').doc(onlinePaymentId), {
        id: onlinePaymentId,
        paymentId: onlinePaymentId,
        orderId,
        sessionId: null,
        tableId: null,
        tableNumber: null,
        customerUid: auth.uid,
        customerName: finalCustomerName,
        amount: total,
        subtotal,
        taxAmount,
        discountAmount,
        paymentMethod: normalizedMethod,
        paymentStatus: 'SUCCESS',
        transactionReference: `TXN-${onlinePaymentId}`,
        processedByUid: auth.uid,
        processedByName: finalCustomerName,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    const orderSource =
      mode === 'QR_DINE_IN'
        ? 'OFFLINE_DINE_IN_QR'
        : mode === 'STAFF_DINE_IN'
        ? 'STAFF_DINE_IN'
        : mode === 'ONLINE_TAKEAWAY'
        ? 'ONLINE_TAKEAWAY'
        : 'ONLINE_DELIVERY';

    const orderType = isDineIn
      ? 'dine-in'
      : mode === 'ONLINE_TAKEAWAY'
      ? 'takeaway'
      : 'delivery';

    const orderDoc = {
      id: orderId,
      orderId,
      orderSource,
      orderType,
      sessionId,
      diningSessionId: sessionId,
      tableId: tableIdOut,
      tableNumber: tableNumberOut,
      round: isDineIn ? existingSessionOrdersCount + 1 : 1,
      customerUid: auth.uid,
      participantUids,
      customer: {
        name: finalCustomerName,
        phone: String(customerPhone || '').trim(),
        email: auth.token?.email || ''
      },
      customerName: finalCustomerName,
      customerPhone: String(customerPhone || '').trim(),
      deliveryAddress: mode === 'ONLINE_DELIVERY' ? String(deliveryAddress).trim() : null,
      specialInstructions: String(specialInstructions || deliveryInstructions || '').trim(),
      deliveryInstructions: String(deliveryInstructions || '').trim(),
      items: pricedItems,
      subtotal,
      taxRate,
      taxAmount,
      discountCode: upperPromo,
      discountAmount,
      total,
      totalAmount: total,
      status: 'PLACED',
      fulfillmentStatus: 'PLACED',
      paymentStatus: initialPaymentStatus,
      paymentId: onlinePaymentId,
      paymentMethod: isDineIn ? null : normalizedMethod,
      ingredientsDeducted: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      logs: [
        {
          time: new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata'
          }),
          action: isDineIn
            ? `Order #${orderId} placed for Table ${tableNumberOut}`
            : `Online order #${orderId} placed`
        }
      ]
    };

    tx.set(orderRef, orderDoc);

    const logText = isDineIn
      ? `${mode === 'STAFF_DINE_IN' ? 'Waiter' : 'Customer'} placed Order #${orderId} for Table ${tableNumberOut}`
      : `Online ${orderType} Order #${orderId} placed by ${finalCustomerName}`;

    writeAuditLogTx(tx, {
      sender: mode === 'STAFF_DINE_IN' ? 'Waiter' : 'Customer',
      message: logText,
      type: 'success',
      actorUid: auth.uid
    });

    writeNotificationTx(tx, {
      title: isDineIn ? `New Table ${tableNumberOut} Order` : `New Online ${orderType} Order`,
      text: `Order #${orderId} (${pricedItems.map((i) => `${i.name} × ${i.quantity}`).join(', ')})`,
      type: 'info',
      targetRoles: ['kitchen', 'manager'],
      meta: { orderId, tableId: tableIdOut, tableNumber: tableNumberOut, sessionId }
    });

    return {
      ...orderDoc,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  });

  return { success: true, order: orderResult };
}

// =========================================================================
// 5. CONTROLLED ORDER STATUS TRANSITIONS & INGREDIENT DEDUCTION
// =========================================================================

async function updateOrderStatus(request) {
  const { uid, role, token } = await requireRole(request, ['kitchen', 'waiter', 'manager', 'admin']);
  const { orderId, nextStatus, driverName = '', cancelReason = '' } = request.data || {};
  if (!orderId || !nextStatus) {
    throw new HttpsError('invalid-argument', 'orderId and nextStatus are required.');
  }

  const targetStatus = String(nextStatus).trim().toUpperCase();
  const allowedForRole = ORDER_STATUS_TRANSITIONS[role] || {};

  await db.runTransaction(async (tx) => {
    const orderRef = db.collection('orders').doc(String(orderId));
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }

    const order = orderSnap.data();
    const currentStatus = String(order.fulfillmentStatus || order.status || 'PLACED').toUpperCase();
    const validNext = allowedForRole[currentStatus] || [];

    if (!validNext.includes(targetStatus)) {
      throw new HttpsError(
        'permission-denied',
        `Role "${role}" cannot transition order from ${currentStatus} to ${targetStatus}.`
      );
    }

    if (role === 'waiter' && order.orderType !== 'dine-in' && !order.tableId) {
      throw new HttpsError('permission-denied', 'Waiter can only serve dine-in table orders.');
    }

    // Prepare reads for ingredient deduction or cancellation stock restoration BEFORE any writes
    const shouldDeductIngredients =
      ['READY', 'SERVED', 'COMPLETED', 'DELIVERED', 'PICKED_UP'].includes(targetStatus) &&
      !order.ingredientsDeducted;

    const ingredientNeededMap = new Map();
    let ingredientSnaps = [];
    if (shouldDeductIngredients) {
      (order.items || []).forEach((it) => {
        const qty = Number(it.quantity) || 1;
        const recipe = inferDishRecipe(it);
        recipe.forEach((part) => {
          const prevAmt = ingredientNeededMap.get(part.ingredientId) || 0;
          ingredientNeededMap.set(part.ingredientId, prevAmt + Number(part.amount || 0) * qty);
        });
      });

      const ingIds = [...ingredientNeededMap.keys()];
      if (ingIds.length > 0) {
        ingredientSnaps = await Promise.all(
          ingIds.map((id) => tx.get(db.collection('inventory').doc(id)))
        );
      }
    }

    let restoreMenuSnaps = [];
    if (targetStatus === 'CANCELLED' && currentStatus !== 'CANCELLED') {
      const uniqueIds = [...new Set((order.items || []).map((i) => i.id).filter(Boolean))];
      restoreMenuSnaps = await Promise.all(
        uniqueIds.map((id) => tx.get(db.collection('menu').doc(id)))
      );
    }

    // --- WRITES ---
    if (shouldDeductIngredients) {
      ingredientSnaps.forEach((snap) => {
        if (!snap.exists) return;
        const ing = snap.data();
        const used = ingredientNeededMap.get(snap.id) || 0;
        const remaining = Math.max(0, Number(ing.stockQuantity || 0) - used);
        tx.update(snap.ref, {
          stockQuantity: remaining,
          updatedAt: FieldValue.serverTimestamp()
        });
        if (ing.minThreshold && remaining <= Number(ing.minThreshold)) {
          writeNotificationTx(tx, {
            title: 'Low Ingredient Inventory',
            text: `${ing.name} stock is low (${remaining}${ing.unit || ''}).`,
            type: 'warning',
            targetRoles: ['manager', 'admin'],
            meta: { ingredientId: snap.id, remaining }
          });
        }
      });
    }

    if (targetStatus === 'CANCELLED' && restoreMenuSnaps.length > 0) {
      const restoreMap = new Map();
      (order.items || []).forEach((it) => {
        if (it.id) {
          restoreMap.set(it.id, (restoreMap.get(it.id) || 0) + (Number(it.quantity) || 1));
        }
      });
      restoreMenuSnaps.forEach((snap) => {
        if (!snap.exists) return;
        const addBack = restoreMap.get(snap.id) || 0;
        const nextCount = Number(snap.data().stockCount || 0) + addBack;
        tx.update(snap.ref, {
          stockCount: nextCount,
          inStock: nextCount > 0,
          updatedAt: FieldValue.serverTimestamp()
        });
      });
    }

    const timeNow = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata'
    });
    let logAction = `Order #${orderId} updated to ${targetStatus}`;
    if (targetStatus === 'ACCEPTED') logAction = `Chef accepted Order #${orderId}`;
    else if (targetStatus === 'PREPARING') logAction = `Chef started preparing Order #${orderId}`;
    else if (targetStatus === 'READY') logAction = `Order #${orderId} marked READY`;
    else if (targetStatus === 'SERVED') {
      logAction = `Order #${orderId} marked SERVED${order.tableNumber ? ` for Table ${order.tableNumber}` : ''}`;
    } else if (targetStatus === 'CANCELLED') {
      logAction = `Order #${orderId} cancelled${cancelReason ? ` (${cancelReason})` : ''}`;
    }

    const updates = {
      status: targetStatus,
      fulfillmentStatus: targetStatus,
      updatedAt: FieldValue.serverTimestamp(),
      logs: [...(order.logs || []), { time: timeNow, action: logAction }]
    };

    if (shouldDeductIngredients) updates.ingredientsDeducted = true;
    if (targetStatus === 'READY') updates.readyAt = FieldValue.serverTimestamp();
    if (targetStatus === 'SERVED') {
      updates.servedAt = FieldValue.serverTimestamp();
      updates.servedBy = token.name || token.email || 'Waiter';
    }
    if (targetStatus === 'OUT_FOR_DELIVERY') {
      updates.dispatchedAt = FieldValue.serverTimestamp();
      updates.driverName = driverName || 'Delivery Partner';
    }
    if (targetStatus === 'CANCELLED') {
      updates.paymentStatus = 'CANCELLED';
      updates.cancelReason = String(cancelReason || 'Cancelled by Manager');
    }

    if (targetStatus === 'DELIVERED' || targetStatus === 'PICKED_UP') {
      if (targetStatus === 'DELIVERED') updates.deliveredAt = FieldValue.serverTimestamp();
      if (targetStatus === 'PICKED_UP') updates.pickedUpAt = FieldValue.serverTimestamp();
      if (order.paymentStatus !== 'PAID') {
        const payId = buildShortId('PAY');
        tx.set(db.collection('payments').doc(payId), {
          id: payId,
          paymentId: payId,
          orderId,
          sessionId: order.diningSessionId || null,
          tableId: order.tableId || null,
          tableNumber: order.tableNumber || null,
          customerUid: order.customerUid || null,
          customerName: order.customerName || 'Guest',
          amount: Number(order.total || 0),
          subtotal: Number(order.subtotal || 0),
          taxAmount: Number(order.taxAmount || 0),
          discountAmount: Number(order.discountAmount || 0),
          paymentMethod: order.paymentMethod || 'COD',
          paymentStatus: 'SUCCESS',
          transactionReference: `TXN-${payId}`,
          processedByUid: uid,
          processedByName: token.name || role,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
        updates.paymentStatus = 'PAID';
        updates.paymentId = payId;
        updates.paidAt = FieldValue.serverTimestamp();
      }
    }

    tx.update(orderRef, updates);

    const logSender =
      role === 'kitchen' ? 'Chef' : role === 'waiter' ? 'Waiter' : 'Manager';
    writeAuditLogTx(tx, {
      sender: logSender,
      message: logAction,
      type: targetStatus === 'READY' || targetStatus === 'SERVED' ? 'success' : 'info',
      actorUid: uid
    });

    if (targetStatus === 'READY') {
      writeNotificationTx(tx, {
        title: order.tableNumber ? `Table ${order.tableNumber} Order Ready` : 'Online Order Ready',
        text: `Order #${orderId} is ready.`,
        type: 'success',
        targetRoles: order.tableNumber ? ['waiter', 'manager'] : ['manager'],
        targetUid: order.customerUid || null,
        meta: { orderId, tableNumber: order.tableNumber || null }
      });
    }
  });

  return { success: true, orderId, status: targetStatus };
}

// =========================================================================
// 6. SERVICE REQUESTS & BILL REQUESTS
// =========================================================================

async function requestTableService(request) {
  const auth = requireAuth(request);
  const callerRole = await getCallerRole(request);
  const { tableId, tableNumber, qrToken, type = 'WAITER', details = '' } = request.data || {};
  const resolvedTableId = resolveTableDocId(tableId || tableNumber);
  if (!resolvedTableId) {
    throw new HttpsError('invalid-argument', 'Valid table identifier is required.');
  }

  const reqId = buildShortId('SRQ');

  await db.runTransaction(async (tx) => {
    const tableRef = db.collection('tables').doc(resolvedTableId);
    const tableSnap = await tx.get(tableRef);
    if (!tableSnap.exists) {
      throw new HttpsError('not-found', 'Table not found.');
    }
    const table = tableSnap.data();

    const isStaff = ['waiter', 'cashier', 'manager', 'admin'].includes(callerRole);
    if (!isStaff && (!qrToken || table.qrToken !== qrToken)) {
      throw new HttpsError('permission-denied', 'Invalid table QR code.');
    }

    let participantUids = [auth.uid];
    if (table.activeSessionId) {
      const sessSnap = await tx.get(db.collection('diningSessions').doc(table.activeSessionId));
      if (sessSnap.exists) {
        participantUids = Array.from(
          new Set([...(sessSnap.data().participantUids || []), auth.uid])
        );
      }
    }

    const cleanType = String(type || 'WAITER').toUpperCase();
    const cleanDetails = String(details || '').trim() || `Table ${table.number} requested ${cleanType}`;

    tx.set(db.collection('serviceRequests').doc(reqId), {
      id: reqId,
      tableId: resolvedTableId,
      tableNumber: table.number,
      sessionId: table.activeSessionId || null,
      participantUids,
      requestedByUid: auth.uid,
      type: cleanType,
      details: cleanDetails,
      status: 'PENDING',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });

    writeAuditLogTx(tx, {
      sender: 'Service Request',
      message: `Table ${table.number} requested ${cleanType}`,
      type: 'warning',
      actorUid: auth.uid
    });

    writeNotificationTx(tx, {
      title: `Table ${table.number} Service Request`,
      text: cleanDetails,
      type: 'warning',
      targetRoles: cleanType === 'BILL' ? ['waiter', 'cashier', 'manager'] : ['waiter', 'manager'],
      meta: { requestId: reqId, tableId: resolvedTableId, tableNumber: table.number, type: cleanType }
    });
  });

  return { success: true, requestId: reqId };
}

async function requestTableBill(request) {
  const auth = requireAuth(request);
  const callerRole = await getCallerRole(request);
  const { sessionId, tableId, qrToken } = request.data || {};
  if (!sessionId) {
    throw new HttpsError('invalid-argument', 'sessionId is required.');
  }

  await db.runTransaction(async (tx) => {
    const sessRef = db.collection('diningSessions').doc(String(sessionId));
    const sessSnap = await tx.get(sessRef);
    if (!sessSnap.exists) {
      throw new HttpsError('not-found', 'Dining session not found.');
    }
    const sess = sessSnap.data();
    if (sess.status === 'CLOSED') {
      throw new HttpsError('failed-precondition', 'Session is already closed.');
    }

    const tableRef = db.collection('tables').doc(sess.tableId || resolveTableDocId(tableId));
    const tableSnap = await tx.get(tableRef);
    if (!tableSnap.exists) {
      throw new HttpsError('not-found', 'Table not found.');
    }

    const isStaff = ['waiter', 'cashier', 'manager', 'admin'].includes(callerRole);
    if (!isStaff && (!qrToken || tableSnap.data().qrToken !== qrToken)) {
      throw new HttpsError('permission-denied', 'Invalid table QR code.');
    }

    const participantUids = Array.from(new Set([...(sess.participantUids || []), auth.uid]));

    tx.update(sessRef, {
      status: 'BILL_REQUESTED',
      billRequestedAt: FieldValue.serverTimestamp(),
      participantUids,
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.update(tableRef, {
      status: 'billed',
      updatedAt: FieldValue.serverTimestamp()
    });

    const reqId = buildShortId('SRQ');
    tx.set(db.collection('serviceRequests').doc(reqId), {
      id: reqId,
      tableId: tableRef.id,
      tableNumber: sess.tableNumber,
      sessionId: sessRef.id,
      participantUids,
      requestedByUid: auth.uid,
      type: 'BILL',
      details: `Table ${sess.tableNumber} requested final bill`,
      status: 'PENDING',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });

    writeAuditLogTx(tx, {
      sender: 'Billing',
      message: `Bill requested for Table ${sess.tableNumber} (Session ${sessRef.id})`,
      type: 'warning',
      actorUid: auth.uid
    });

    writeNotificationTx(tx, {
      title: `Bill Requested — Table ${sess.tableNumber}`,
      text: `Session ${sessRef.id} requested final bill settlement.`,
      type: 'warning',
      targetRoles: ['cashier', 'waiter', 'manager'],
      meta: { sessionId: sessRef.id, tableNumber: sess.tableNumber }
    });
  });

  return { success: true };
}

async function resolveTableServiceRequest(request) {
  const { uid, role } = await requireRole(request, ['waiter', 'cashier', 'manager', 'admin']);
  const { requestId } = request.data || {};
  if (!requestId) {
    throw new HttpsError('invalid-argument', 'requestId is required.');
  }

  await db.runTransaction(async (tx) => {
    const reqRef = db.collection('serviceRequests').doc(String(requestId));
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Service request not found.');
    }
    tx.update(reqRef, {
      status: 'RESOLVED',
      resolvedByUid: uid,
      resolvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    writeAuditLogTx(tx, {
      sender: role === 'waiter' ? 'Waiter' : 'Staff',
      message: `Service request #${requestId} resolved`,
      type: 'info',
      actorUid: uid
    });
  });

  return { success: true };
}

// =========================================================================
// 7. SECURE BILL CALCULATION & ATOMIC PAYMENT SETTLEMENT
// =========================================================================

async function settleSessionBillPayment(request) {
  const { uid, role, token } = await requireRole(request, ['cashier', 'manager', 'admin']);
  const { sessionId, paymentMethod = 'UPI', cashTendered = null, discountAmount = 0 } = request.data || {};

  if (!sessionId) {
    throw new HttpsError('invalid-argument', 'sessionId is required.');
  }

  const allowedMethods = ['Cash', 'UPI', 'Card', 'CASH', 'CARD'];
  if (!allowedMethods.includes(paymentMethod)) {
    throw new HttpsError('invalid-argument', 'Invalid payment method.');
  }

  const result = await db.runTransaction(async (tx) => {
    // --- PHASE 1: ALL READS ---
    const sessRef = db.collection('diningSessions').doc(String(sessionId));
    const sessSnap = await tx.get(sessRef);
    if (!sessSnap.exists) {
      throw new HttpsError('not-found', 'Dining session not found.');
    }
    const sess = sessSnap.data();
    if (sess.status === 'CLOSED') {
      throw new HttpsError('failed-precondition', 'This dining session has already been settled.');
    }

    const tableRef = db.collection('tables').doc(sess.tableId);
    const tableSnap = await tx.get(tableRef);
    const configSnap = await tx.get(db.collection('systemConfig').doc('restaurant'));
    const ordersSnap = await tx.get(
      db.collection('orders').where('diningSessionId', '==', sessRef.id)
    );
    const billReqSnap = await tx.get(
      db
        .collection('serviceRequests')
        .where('tableNumber', '==', sess.tableNumber)
        .where('type', '==', 'BILL')
        .where('status', '==', 'PENDING')
    );

    const unpaidOrders = ordersSnap.docs.filter((d) => {
      const o = d.data();
      return o.status !== 'CANCELLED' && o.fulfillmentStatus !== 'CANCELLED' && o.paymentStatus !== 'PAID';
    });

    if (unpaidOrders.length === 0) {
      throw new HttpsError('failed-precondition', 'No unpaid orders found in this session.');
    }

    // Recompute consolidated bill exclusively from historical order item unit prices stored in Firestore
    const consolidatedMap = new Map();
    const ingredientNeededMap = new Map();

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
            ingredientNeededMap.set(
              part.ingredientId,
              (ingredientNeededMap.get(part.ingredientId) || 0) + Number(part.amount || 0) * qty
            );
          });
        }
      });
    });

    const ingIds = [...ingredientNeededMap.keys()];
    const ingredientSnaps =
      ingIds.length > 0
        ? await Promise.all(ingIds.map((id) => tx.get(db.collection('inventory').doc(id))))
        : [];

    const consolidatedItems = [...consolidatedMap.values()];
    const taxRate = configSnap.exists
      ? Number(configSnap.data().taxRate ?? sess.taxRate ?? 0.05)
      : Number(sess.taxRate ?? 0.05);

    const subtotal = Number(
      consolidatedItems.reduce((sum, item) => sum + item.totalAmount, 0).toFixed(2)
    );
    const tax = Number((subtotal * taxRate).toFixed(2));
    const safeDiscount = Math.max(0, Math.min(subtotal + tax, Number(discountAmount) || 0));
    const finalTotal = Number(Math.max(0, subtotal + tax - safeDiscount).toFixed(2));

    if (
      String(paymentMethod).toLowerCase() === 'cash' &&
      cashTendered !== null &&
      cashTendered !== '' &&
      Number(cashTendered) + 0.01 < finalTotal
    ) {
      throw new HttpsError(
        'invalid-argument',
        `Cash received (₹${Number(cashTendered).toFixed(2)}) is less than bill total (₹${finalTotal.toFixed(2)}).`
      );
    }

    // --- PHASE 2: ALL ATOMIC WRITES ---
    const paymentId = buildShortId('PAY');
    const receiptNumber = buildShortId('RCP');
    const nowTimeStr = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata'
    });

    ingredientSnaps.forEach((snap) => {
      if (!snap.exists) return;
      const ing = snap.data();
      const used = ingredientNeededMap.get(snap.id) || 0;
      const remaining = Math.max(0, Number(ing.stockQuantity || 0) - used);
      tx.update(snap.ref, {
        stockQuantity: remaining,
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    tx.set(db.collection('payments').doc(paymentId), {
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
      processedByUid: uid,
      processedByName: token.name || token.email || role,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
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
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        logs: [
          ...(ord.logs || []),
          { time: nowTimeStr, action: `Payment completed via ${paymentMethod} (${receiptNumber})` }
        ]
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
      closedByUid: uid,
      closedBy: token.name || token.email || role,
      closedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });

    if (tableSnap.exists) {
      tx.update(tableRef, {
        status: 'available',
        activeSessionId: null,
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    billReqSnap.docs.forEach((reqDoc) => {
      tx.update(reqDoc.ref, {
        status: 'RESOLVED',
        resolvedByUid: uid,
        resolvedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    writeAuditLogTx(tx, {
      sender: 'Cashier',
      message: `Payment completed for Session ${sessRef.id} (₹${finalTotal.toFixed(2)} via ${paymentMethod})`,
      type: 'success',
      actorUid: uid
    });
    writeAuditLogTx(tx, {
      sender: 'System',
      message: `Session ${sessRef.id} closed, Table ${sess.tableNumber} available`,
      type: 'success',
      actorUid: uid
    });

    writeNotificationTx(tx, {
      title: `Payment Completed — Table ${sess.tableNumber}`,
      text: `Session ${sessRef.id} closed (${receiptNumber}, ₹${finalTotal.toFixed(2)}). Table ${sess.tableNumber} is now available.`,
      type: 'success',
      targetRoles: ['waiter', 'manager', 'cashier'],
      meta: { sessionId: sessRef.id, paymentId, tableNumber: sess.tableNumber }
    });

    return {
      success: true,
      paymentId,
      receiptNumber,
      subtotal,
      tax,
      discountAmount: safeDiscount,
      total: finalTotal,
      paymentMethod,
      tableNumber: sess.tableNumber,
      items: consolidatedItems
    };
  });

  return result;
}

async function updatePaymentRecordStatus(request) {
  const { uid, role } = await requireRole(request, ['manager', 'admin']);
  const { paymentId, nextStatus, reason = '' } = request.data || {};
  const allowed = ['PENDING', 'PROCESSING', 'SUCCESS', 'FAILED', 'REFUNDED', 'CANCELLED'];
  if (!paymentId || !allowed.includes(nextStatus)) {
    throw new HttpsError('invalid-argument', 'Valid paymentId and paymentStatus are required.');
  }
  if (nextStatus === 'REFUNDED' && role !== 'admin') {
    throw new HttpsError('permission-denied', 'Only System Admin can issue payment refunds.');
  }

  await db.runTransaction(async (tx) => {
    const payRef = db.collection('payments').doc(String(paymentId));
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) {
      throw new HttpsError('not-found', 'Payment record not found.');
    }
    tx.update(payRef, {
      paymentStatus: nextStatus,
      statusReason: String(reason || ''),
      updatedAt: FieldValue.serverTimestamp()
    });
    writeAuditLogTx(tx, {
      sender: role === 'admin' ? 'Admin' : 'Manager',
      message: `Payment #${paymentId} updated to ${nextStatus}`,
      type: 'warning',
      actorUid: uid
    });
  });

  return { success: true };
}

// =========================================================================
// 8. RESERVATIONS WITH ATOMIC SLOT CONCURRENCY LOCKING
// =========================================================================

async function createValidatedReservation(request) {
  const auth = requireAuth(request);
  const {
    customerName,
    customerPhone,
    customerEmail = '',
    reservationDate,
    timeSlot,
    guestCount,
    seatingPreference = 'Any Available',
    specialRequests = ''
  } = request.data || {};

  if (!customerName || !customerPhone || !reservationDate || !timeSlot || !guestCount) {
    throw new HttpsError('invalid-argument', 'Please provide all required reservation fields.');
  }

  const guests = Number(guestCount);
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
    throw new HttpsError('invalid-argument', 'Guest count must be between 1 and 20.');
  }

  const reqDate = new Date(`${reservationDate}T23:59:59`);
  const now = new Date();
  if (Number.isNaN(reqDate.getTime()) || reqDate < new Date(now.toDateString())) {
    throw new HttpsError('invalid-argument', 'Cannot book reservations in the past.');
  }

  const reservation = await db.runTransaction(async (tx) => {
    const tablesSnap = await tx.get(db.collection('tables'));
    const allTables = tablesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Number(a.capacity) - Number(b.capacity));

    const pref = String(seatingPreference || '').toLowerCase();
    const matchingTables = allTables.filter(
      (t) =>
        Number(t.capacity) >= guests &&
        (!pref || pref === 'any available' || String(t.section || '').toLowerCase().includes(pref))
    );
    const pool = matchingTables.length > 0 ? matchingTables : allTables.filter((t) => Number(t.capacity) >= guests);

    if (pool.length === 0) {
      throw new HttpsError('failed-precondition', `No table available with capacity for ${guests} guests.`);
    }

    const lockSnaps = await Promise.all(
      pool.map((t) =>
        tx.get(
          db
            .collection('reservationLocks')
            .doc(`${t.id}__${reservationDate}__${String(timeSlot).replace(/[:\s]/g, '-')}`)
        )
      )
    );

    const freeIdx = lockSnaps.findIndex((snap) => !snap.exists);
    if (freeIdx === -1) {
      throw new HttpsError(
        'failed-precondition',
        `All matching tables are already reserved on ${reservationDate} at ${timeSlot}.`
      );
    }

    const chosenTable = pool[freeIdx];
    const lockRef = lockSnaps[freeIdx].ref;
    const resId = buildShortId('RES');
    const nowIso = new Date().toISOString();

    const newReservation = {
      id: resId,
      customerUid: auth.uid,
      customerName: String(customerName).trim(),
      customerPhone: String(customerPhone).trim(),
      customerEmail: String(customerEmail || '').trim(),
      reservationDate,
      timeSlot,
      guestCount: guests,
      seatingPreference,
      specialRequests: String(specialRequests || '').trim(),
      assignedTableId: chosenTable.id,
      tableNumber: chosenTable.number,
      lockDocId: lockRef.id,
      status: 'PENDING',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };

    tx.set(lockRef, {
      reservationId: resId,
      tableId: chosenTable.id,
      tableNumber: chosenTable.number,
      reservationDate,
      timeSlot,
      createdAt: FieldValue.serverTimestamp()
    });
    tx.set(db.collection('reservations').doc(resId), newReservation);

    writeAuditLogTx(tx, {
      sender: 'Reservations',
      message: `Reservation #${resId} created for ${newReservation.customerName} (${guests} guests, Table ${chosenTable.number})`,
      type: 'info',
      actorUid: auth.uid
    });

    writeNotificationTx(tx, {
      title: `New Table Reservation #${resId}`,
      text: `${newReservation.customerName} (${guests} guests) requested ${reservationDate} at ${timeSlot}.`,
      type: 'info',
      targetRoles: ['waiter', 'manager'],
      meta: { reservationId: resId, tableNumber: chosenTable.number }
    });

    return { ...newReservation, createdAt: nowIso, updatedAt: nowIso };
  });

  return { success: true, reservation };
}

async function updateValidatedReservationStatus(request) {
  const auth = requireAuth(request);
  const callerRole = await getCallerRole(request);
  const { reservationId, nextStatus, assignedTableId = null, rejectionReason = '', cancelReason = '' } =
    request.data || {};

  if (!reservationId || !nextStatus) {
    throw new HttpsError('invalid-argument', 'reservationId and nextStatus are required.');
  }

  const targetStatus = String(nextStatus).toUpperCase();

  await db.runTransaction(async (tx) => {
    const resRef = db.collection('reservations').doc(String(reservationId));
    const resSnap = await tx.get(resRef);
    if (!resSnap.exists) {
      throw new HttpsError('not-found', 'Reservation not found.');
    }
    const res = resSnap.data();

    const isStaff = ['waiter', 'manager', 'admin'].includes(callerRole);
    if (!isStaff) {
      if (res.customerUid !== auth.uid || targetStatus !== 'CANCELLED' || res.status !== 'PENDING') {
        throw new HttpsError('permission-denied', 'You can only cancel your own pending reservation.');
      }
    }

    const finalTableId = resolveTableDocId(assignedTableId || res.assignedTableId);
    const tableRef = finalTableId ? db.collection('tables').doc(finalTableId) : null;
    const tableSnap = tableRef ? await tx.get(tableRef) : null;

    const nextLockId = finalTableId
      ? `${finalTableId}__${res.reservationDate}__${String(res.timeSlot).replace(/[:\s]/g, '-')}`
      : null;

    let newLockSnap = null;
    if (
      targetStatus === 'CONFIRMED' &&
      nextLockId &&
      nextLockId !== res.lockDocId
    ) {
      newLockSnap = await tx.get(db.collection('reservationLocks').doc(nextLockId));
      if (newLockSnap.exists && newLockSnap.data()?.reservationId !== resRef.id) {
        throw new HttpsError(
          'failed-precondition',
          `Selected table is already reserved on ${res.reservationDate} at ${res.timeSlot}.`
        );
      }
    }

    // --- WRITES ---
    if (['COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW'].includes(targetStatus) && res.lockDocId) {
      tx.delete(db.collection('reservationLocks').doc(res.lockDocId));
    } else if (newLockSnap && tableSnap?.exists) {
      if (res.lockDocId) tx.delete(db.collection('reservationLocks').doc(res.lockDocId));
      tx.set(newLockSnap.ref, {
        reservationId: resRef.id,
        tableId: finalTableId,
        tableNumber: tableSnap.data().number,
        reservationDate: res.reservationDate,
        timeSlot: res.timeSlot,
        createdAt: FieldValue.serverTimestamp()
      });
    }

    if (tableSnap?.exists) {
      const tData = tableSnap.data();
      if (targetStatus === 'CONFIRMED' && tData.status === 'available') {
        tx.update(tableRef, { status: 'reserved', updatedAt: FieldValue.serverTimestamp() });
      } else if (targetStatus === 'CHECKED_IN') {
        tx.update(tableRef, { status: 'occupied', updatedAt: FieldValue.serverTimestamp() });
      } else if (
        ['COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW'].includes(targetStatus) &&
        tData.status === 'reserved' &&
        !tData.activeSessionId
      ) {
        tx.update(tableRef, { status: 'available', updatedAt: FieldValue.serverTimestamp() });
      }
    }

    tx.update(resRef, {
      status: targetStatus,
      assignedTableId: finalTableId || res.assignedTableId,
      tableNumber: tableSnap?.exists ? tableSnap.data().number : res.tableNumber,
      lockDocId: ['COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW'].includes(targetStatus)
        ? null
        : newLockSnap
        ? newLockSnap.ref.id
        : res.lockDocId || null,
      rejectionReason: String(rejectionReason || cancelReason || res.rejectionReason || ''),
      updatedAt: FieldValue.serverTimestamp()
    });

    writeAuditLogTx(tx, {
      sender: isStaff ? (callerRole === 'waiter' ? 'Waiter' : 'Manager') : 'Customer',
      message: `Reservation #${reservationId} updated to ${targetStatus}`,
      type: 'info',
      actorUid: auth.uid
    });
  });

  return { success: true };
}

// =========================================================================
// 9. PROTECTED TABLE, MENU, INVENTORY, QR & SYSTEM CONFIG CONTROLS
// =========================================================================

async function updateTableOperationalStatus(request) {
  const { uid, role } = await requireRole(request, ['waiter', 'manager', 'admin']);
  const { tableId, status } = request.data || {};
  const allowedStatuses = ['available', 'occupied', 'reserved', 'cleaning', 'billed'];
  if (!tableId || !allowedStatuses.includes(status)) {
    throw new HttpsError('invalid-argument', 'Valid tableId and status are required.');
  }

  const resolvedId = resolveTableDocId(tableId);
  await db.runTransaction(async (tx) => {
    const tableRef = db.collection('tables').doc(resolvedId);
    const tableSnap = await tx.get(tableRef);
    if (!tableSnap.exists) {
      throw new HttpsError('not-found', 'Table not found.');
    }
    const table = tableSnap.data();

    // Prevent releasing a table back to 'available' if an active unpaid session exists unless Manager/Admin closes it
    let sessSnap = null;
    if (status === 'available' && table.activeSessionId) {
      sessSnap = await tx.get(db.collection('diningSessions').doc(table.activeSessionId));
      if (sessSnap.exists && sessSnap.data().status !== 'CLOSED' && (sessSnap.data().orderIds || []).length > 0 && role === 'waiter') {
        throw new HttpsError(
          'failed-precondition',
          'Table has unpaid orders. Please have Cashier settle the bill first.'
        );
      }
    }

    if (sessSnap && sessSnap.exists && sessSnap.data().status !== 'CLOSED' && (sessSnap.data().orderIds || []).length === 0) {
      tx.update(sessSnap.ref, {
        status: 'CLOSED',
        closedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    tx.update(tableRef, {
      status,
      activeSessionId: status === 'available' ? null : table.activeSessionId || null,
      updatedAt: FieldValue.serverTimestamp()
    });

    writeAuditLogTx(tx, {
      sender: role === 'waiter' ? 'Waiter' : 'Manager',
      message: `Table ${table.number} status updated to ${status.toUpperCase()}`,
      type: 'info',
      actorUid: uid
    });
  });

  return { success: true };
}

async function manageMenuItem(request) {
  const { uid, role } = await requireRole(request, ['manager', 'admin']);
  const { action, dishId, data = {} } = request.data || {};

  if (action === 'CREATE') {
    const cleanName = String(data.name || '').trim();
    const price = Number(data.price);
    if (!cleanName || !Number.isFinite(price) || price <= 0) {
      throw new HttpsError('invalid-argument', 'Valid dish name and positive price are required.');
    }

    const newId = buildShortId('kk-item').toLowerCase();
    const isVeg = data.isVeg !== undefined ? Boolean(data.isVeg) : data.dietary === 'Veg';
    const stockCount = Math.max(0, Number(data.stockCount ?? 20));
    const newDish = {
      id: newId,
      name: cleanName,
      category: String(data.category || 'Starters').trim(),
      price,
      description: String(data.description || '').trim(),
      dietary: isVeg ? 'Veg' : 'Non-Veg',
      isVeg,
      image: data.image || '/foods/image.png',
      prepTime: data.prepTime || '15 mins',
      inStock: stockCount > 0,
      stockCount,
      isTodaysSpecial: Boolean(data.isTodaysSpecial),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('menu').doc(newId), newDish);
      writeAuditLogTx(tx, {
        sender: role === 'admin' ? 'Admin' : 'Manager',
        message: `Added menu item "${cleanName}" (₹${price})`,
        type: 'success',
        actorUid: uid
      });
    });
    return { success: true, dishId: newId };
  }

  if (!dishId) {
    throw new HttpsError('invalid-argument', 'dishId is required.');
  }

  const dishRef = db.collection('menu').doc(String(dishId));

  if (action === 'DELETE') {
    if (role !== 'admin' && role !== 'manager') {
      throw new HttpsError('permission-denied', 'Only Manager or Admin can delete menu items.');
    }
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(dishRef);
      if (!snap.exists) throw new HttpsError('not-found', 'Menu item not found.');
      tx.update(dishRef, { isDeleted: true, inStock: false, updatedAt: FieldValue.serverTimestamp() });
      writeAuditLogTx(tx, {
        sender: role === 'admin' ? 'Admin' : 'Manager',
        message: `Removed menu item "${snap.data().name}"`,
        type: 'warning',
        actorUid: uid
      });
    });
    return { success: true };
  }

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(dishRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Menu item not found.');
    const existing = snap.data();

    if (action === 'TOGGLE_STOCK') {
      const nextState = !existing.inStock;
      const nextCount = nextState ? Math.max(10, Number(existing.stockCount || 10)) : 0;
      tx.update(dishRef, {
        inStock: nextState,
        stockCount: nextCount,
        updatedAt: FieldValue.serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Manager',
        message: `"${existing.name}" marked ${nextState ? 'IN STOCK' : 'OUT OF STOCK'}`,
        type: 'info',
        actorUid: uid
      });
      return;
    }

    if (action === 'TOGGLE_SPECIAL') {
      const nextVal = !existing.isTodaysSpecial;
      tx.update(dishRef, { isTodaysSpecial: nextVal, updatedAt: FieldValue.serverTimestamp() });
      return;
    }

    if (action === 'UPDATE') {
      const updates = { updatedAt: FieldValue.serverTimestamp() };
      if (data.name !== undefined) updates.name = String(data.name).trim();
      if (data.category !== undefined) updates.category = String(data.category).trim();
      if (data.price !== undefined && Number(data.price) > 0) updates.price = Number(data.price);
      if (data.description !== undefined) updates.description = String(data.description).trim();
      if (data.isVeg !== undefined) {
        updates.isVeg = Boolean(data.isVeg);
        updates.dietary = updates.isVeg ? 'Veg' : 'Non-Veg';
      }
      if (data.stockCount !== undefined) {
        const sc = Math.max(0, Number(data.stockCount));
        updates.stockCount = sc;
        updates.inStock = sc > 0;
      }
      tx.update(dishRef, updates);
      writeAuditLogTx(tx, {
        sender: 'Manager',
        message: `Updated menu item "${updates.name || existing.name}"`,
        type: 'info',
        actorUid: uid
      });
    }
  });

  return { success: true };
}

async function manageInventoryItem(request) {
  const { uid } = await requireRole(request, ['manager', 'admin']);
  const { ingredientId, stockQuantity, name, unit, minThreshold } = request.data || {};
  if (!ingredientId || !Number.isFinite(Number(stockQuantity)) || Number(stockQuantity) < 0) {
    throw new HttpsError('invalid-argument', 'Valid ingredientId and non-negative stockQuantity required.');
  }

  await db.runTransaction(async (tx) => {
    const ingRef = db.collection('inventory').doc(String(ingredientId));
    const snap = await tx.get(ingRef);
    const payload = {
      id: String(ingredientId),
      stockQuantity: Number(stockQuantity),
      updatedAt: FieldValue.serverTimestamp()
    };
    if (name) payload.name = String(name).trim();
    if (unit) payload.unit = String(unit).trim();
    if (minThreshold !== undefined) payload.minThreshold = Math.max(0, Number(minThreshold));
    if (!snap.exists) {
      payload.createdAt = FieldValue.serverTimestamp();
      tx.set(ingRef, payload);
    } else {
      tx.update(ingRef, payload);
    }
    writeAuditLogTx(tx, {
      sender: 'Inventory',
      message: `Updated ingredient stock for ${name || snap.data()?.name || ingredientId}`,
      type: 'info',
      actorUid: uid
    });
  });

  return { success: true };
}

async function manageTableConfig(request) {
  const { uid } = await requireRole(request, ['admin']);
  const { action, tableId, number, capacity = 4, section = 'Indoor AC' } = request.data || {};

  if (action === 'CREATE') {
    const num = Number(number);
    if (!Number.isInteger(num) || num < 1) {
      throw new HttpsError('invalid-argument', 'Valid positive table number is required.');
    }
    const id = `T${num}`;
    const qrToken = `kk-qr-t${num}-${Math.random().toString(36).slice(2, 8)}`;

    await db.runTransaction(async (tx) => {
      const ref = db.collection('tables').doc(id);
      const snap = await tx.get(ref);
      if (snap.exists) {
        throw new HttpsError('already-exists', `Table ${num} already exists.`);
      }
      tx.set(ref, {
        id,
        number: num,
        capacity: Math.max(1, Number(capacity) || 4),
        section: String(section || 'Dining Hall').trim(),
        status: 'available',
        activeSessionId: null,
        qrToken,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      writeAuditLogTx(tx, {
        sender: 'Admin',
        message: `Added Table ${num} (${section}, ${capacity} seats)`,
        type: 'success',
        actorUid: uid
      });
    });

    return { success: true, table: { id, number: num, capacity, section, status: 'available', qrToken } };
  }

  if (action === 'DELETE' && tableId) {
    const resolvedId = resolveTableDocId(tableId);
    await db.runTransaction(async (tx) => {
      const ref = db.collection('tables').doc(resolvedId);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpsError('not-found', 'Table not found.');
      if (snap.data().activeSessionId) {
        throw new HttpsError('failed-precondition', 'Cannot remove a table with an active dining session.');
      }
      tx.delete(ref);
      writeAuditLogTx(tx, {
        sender: 'Admin',
        message: `Removed Table ${snap.data().number}`,
        type: 'warning',
        actorUid: uid
      });
    });
    return { success: true };
  }

  throw new HttpsError('invalid-argument', 'Invalid table config action.');
}

async function regenerateTableQRToken(request) {
  const { uid } = await requireRole(request, ['admin']);
  const { tableId } = request.data || {};
  const resolvedId = resolveTableDocId(tableId);
  if (!resolvedId) {
    throw new HttpsError('invalid-argument', 'Valid tableId is required.');
  }

  const newToken = `kk-qr-${resolvedId.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}`;

  await db.runTransaction(async (tx) => {
    const ref = db.collection('tables').doc(resolvedId);
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Table not found.');
    }
    tx.update(ref, {
      qrToken: newToken,
      updatedAt: FieldValue.serverTimestamp()
    });
    writeAuditLogTx(tx, {
      sender: 'Admin',
      message: `Regenerated QR security token for Table ${snap.data().number} (previous token invalidated)`,
      type: 'warning',
      actorUid: uid
    });
  });

  return { success: true, newToken };
}

async function updateRestaurantConfig(request) {
  const { uid } = await requireRole(request, ['admin']);
  const { restaurantName, taxRate } = request.data || {};
  const updates = { updatedAt: FieldValue.serverTimestamp() };
  if (restaurantName) updates.restaurantName = String(restaurantName).trim();
  if (taxRate !== undefined && Number(taxRate) >= 0 && Number(taxRate) <= 0.3) {
    updates.taxRate = Number(taxRate);
  }

  await db.runTransaction(async (tx) => {
    tx.set(db.collection('systemConfig').doc('restaurant'), updates, { merge: true });
    writeAuditLogTx(tx, {
      sender: 'Admin',
      message: `Updated system configuration`,
      type: 'info',
      actorUid: uid
    });
  });

  return { success: true };
}

async function clearTransactionalRecords(request) {
  const { uid } = await requireRole(request, ['admin']);
  const collectionsToClear = [
    'orders',
    'diningSessions',
    'payments',
    'serviceRequests',
    'reservations',
    'reservationLocks',
    'notifications'
  ];

  const batch = db.batch();
  for (const colName of collectionsToClear) {
    const snap = await db.collection(colName).get();
    snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
  }

  const tablesSnap = await db.collection('tables').get();
  tablesSnap.docs.forEach((tDoc) => {
    batch.update(tDoc.ref, {
      status: 'available',
      activeSessionId: null,
      updatedAt: FieldValue.serverTimestamp()
    });
  });

  const logRef = db.collection('systemLogs').doc();
  batch.set(logRef, {
    id: logRef.id,
    sender: 'Admin',
    message: 'Cleared all transactional orders, payments, sessions, and reservations',
    type: 'warning',
    actorUid: uid,
    time: new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    }),
    createdAtIso: new Date().toISOString(),
    createdAt: FieldValue.serverTimestamp(),
    timestamp: FieldValue.serverTimestamp()
  });

  await batch.commit();
  return { success: true };
}

// =========================================================================
// CONSOLIDATED DOMAIN ROUTERS (keeps emulator & Cloud Run worker count low)
// =========================================================================

function createRouter(handlers) {
  return onCall(async (request) => {
    const op = request.data?.op;
    const fn = op && Object.hasOwn(handlers, op) ? handlers[op] : null;
    if (!fn) {
      throw new HttpsError('invalid-argument', `Unknown operation: ${op || 'missing'}`);
    }
    return fn(request);
  });
}

export const authApi = createRouter({
  syncUserAccountRole,
  adminManageStaff
});

export const diningApi = createRouter({
  validateAndOpenDiningSession,
  startWaiterDiningSession,
  requestTableService,
  requestTableBill,
  resolveTableServiceRequest,
  updateTableOperationalStatus,
  createValidatedReservation,
  updateValidatedReservationStatus
});

export const orderApi = createRouter({
  placeValidatedOrder,
  updateOrderStatus
});

export const billingApi = createRouter({
  settleSessionBillPayment,
  updatePaymentRecordStatus
});

export const adminApi = createRouter({
  bootstrapRestaurantConfig,
  manageMenuItem,
  manageInventoryItem,
  manageTableConfig,
  regenerateTableQRToken,
  updateRestaurantConfig,
  clearTransactionalRecords
});
