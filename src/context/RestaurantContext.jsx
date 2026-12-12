import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DEFAULT_SYSTEM_CONFIG } from '../data/initialData';
import { useAuth } from './AuthContext';
import {
  subscribeMenu,
  subscribeSystemConfig,
  subscribeTables,
  subscribeDiningSessionDoc,
  subscribeDiningSessionsByRole,
  subscribeOrdersByRole,
  subscribePaymentsByRole,
  subscribeServiceRequestsByRole,
  subscribeReservationsByRole,
  subscribeInventory,
  subscribeStaff,
  subscribeSystemLogs,
  subscribeNotificationsByRole,
  markNotificationReadInFirebase,
  extractCallableError,
  callBootstrapRestaurantConfig,
  callValidateAndOpenDiningSession,
  callStartWaiterDiningSession,
  callPlaceValidatedOrder,
  callUpdateOrderStatus,
  callRequestTableService,
  callRequestTableBill,
  callResolveTableServiceRequest,
  callSettleSessionBillPayment,
  callUpdatePaymentRecordStatus,
  callCreateValidatedReservation,
  callUpdateValidatedReservationStatus,
  callUpdateTableOperationalStatus,
  callManageMenuItem,
  callManageInventoryItem,
  callManageTableConfig,
  callRegenerateTableQRToken,
  callUpdateRestaurantConfig,
  callManageStaff,
  callClearTransactionalRecords
} from '../firebase/restaurantService';
import confetti from 'canvas-confetti';

const RestaurantContext = createContext();

export function RestaurantProvider({ children }) {
  const { currentUser, ensureAnonymousSession } = useAuth();

  // Authoritative operational state populated strictly from Firestore (no fake/localStorage operational state)
  const [menu, setMenu] = useState([]);
  const [tables, setTables] = useState([]);
  const [systemConfig, setSystemConfig] = useState(DEFAULT_SYSTEM_CONFIG);
  const [diningSessions, setDiningSessions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [staff, setStaff] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [serviceRequests, setServiceRequests] = useState([]);
  const [systemLogs, setSystemLogs] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const [firebaseError, setFirebaseError] = useState(null);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState(true);
  const [menuLoaded, setMenuLoaded] = useState(false);
  const [tablesLoaded, setTablesLoaded] = useState(false);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);

  // Active QR context returned by server-side QR validation (never exposes all tables' tokens)
  const [qrSessionContext, setQrSessionContext] = useState({
    tableId: null,
    qrToken: null,
    sessionId: null,
    table: null,
    validated: false,
    error: null
  });
  const qrLockRef = useRef({});
  const bootstrapAttemptedRef = useRef(false);

  // Harmless UI-only state (local cart, UI search/view preferences)
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('rm_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activeOrderId, setActiveOrderId] = useState(null);
  const [currentView, setCurrentView] = useState('customer');
  const [customerSection, setCustomerSection] = useState('home');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('rm_cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  // Clean up any legacy operational localStorage keys so Firestore remains sole source of truth
  useEffect(() => {
    try {
      [
        'rm_orders',
        'rm_reservations',
        'rm_staff',
        'rm_service_requests',
        'rm_dining_sessions',
        'rm_system_logs',
        'rm_menu',
        'rm_tables',
        'rm_system_config',
        'rm_menu_version'
      ].forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }, []);

  const handleFirestoreError = useCallback((err) => {
    setIsFirebaseConnected(false);
    setFirebaseError('Unable to connect to restaurant data.');
    if (err?.code) {
      console.warn('Firestore error:', err.code, err.message);
    }
  }, []);

  const markConnected = useCallback(() => {
    setIsFirebaseConnected(true);
    setFirebaseError(null);
  }, []);

  // 1. Public Catalog & System Config Subscriptions
  useEffect(() => {
    const unsubMenu = subscribeMenu(
      (items) => {
        markConnected();
        setMenu(items.filter((i) => !i.isDeleted));
        setMenuLoaded(true);
      },
      (err) => {
        setMenuLoaded(true);
        handleFirestoreError(err);
      }
    );

    const unsubConfig = subscribeSystemConfig(
      (cfg) => {
        markConnected();
        if (cfg) {
          setSystemConfig((prev) => ({ ...prev, ...cfg }));
        }
      },
      handleFirestoreError
    );

    return () => {
      unsubMenu();
      unsubConfig();
    };
  }, [handleFirestoreError, markConnected]);

  // Auto-bootstrap empty menu/tables configuration ONCE when Manager or Admin connects to a fresh Firestore DB
  useEffect(() => {
    if (
      menuLoaded &&
      menu.length === 0 &&
      isFirebaseConnected &&
      currentUser &&
      ['admin', 'manager'].includes(currentUser.role) &&
      !bootstrapAttemptedRef.current
    ) {
      bootstrapAttemptedRef.current = true;
      callBootstrapRestaurantConfig().catch((err) => {
        console.warn('Config bootstrap skipped/failed:', err.message);
      });
    }
  }, [menuLoaded, menu.length, isFirebaseConnected, currentUser]);

  // 2. Role-Scoped Real-Time Subscriptions
  const userRole = currentUser?.role || null;
  const userUid = currentUser?.uid || null;
  const activeQrSessionId = qrSessionContext.sessionId;
  const isQrCustomerMode = Boolean(activeQrSessionId && (!userRole || userRole === 'customer'));

  useEffect(() => {
    if (!userUid || !userRole) {
      setTables([]);
      setOrders([]);
      setDiningSessions([]);
      setPayments([]);
      setReservations([]);
      setServiceRequests([]);
      setStaff([]);
      setInventory([]);
      setSystemLogs([]);
      setNotifications([]);
      setTablesLoaded(true);
      setSessionsLoaded(true);
      return;
    }

    const unsubs = [];

    // Operational Staff Tables (never downloaded by QR/online customers to protect qrToken)
    if (['waiter', 'kitchen', 'cashier', 'manager', 'admin'].includes(userRole)) {
      unsubs.push(
        subscribeTables(
          (tblList) => {
            markConnected();
            setTables(
              tblList
                .filter((t) => !t.isDeleted)
                .sort((a, b) => Number(a.number) - Number(b.number))
            );
            setTablesLoaded(true);
          },
          (err) => {
            setTablesLoaded(true);
            handleFirestoreError(err);
          }
        )
      );
    } else {
      setTablesLoaded(true);
    }

    // Dining Sessions: Staff get scoped collection; QR Customer gets only active table session doc
    if (isQrCustomerMode && activeQrSessionId) {
      unsubs.push(
        subscribeDiningSessionDoc(
          activeQrSessionId,
          (sessDoc) => {
            markConnected();
            setDiningSessions(sessDoc ? [sessDoc] : []);
            setSessionsLoaded(true);
          },
          (err) => {
            setSessionsLoaded(true);
            handleFirestoreError(err);
          }
        )
      );
    } else if (['waiter', 'cashier', 'manager', 'admin'].includes(userRole)) {
      unsubs.push(
        subscribeDiningSessionsByRole(
          userRole,
          (list) => {
            markConnected();
            setDiningSessions(list);
            setSessionsLoaded(true);
          },
          (err) => {
            setSessionsLoaded(true);
            handleFirestoreError(err);
          }
        )
      );
    } else {
      setSessionsLoaded(true);
    }

    // Orders (strictly scoped by role / customer UID / QR session participation)
    unsubs.push(
      subscribeOrdersByRole(
        { role: userRole, uid: userUid, isQrMode: isQrCustomerMode },
        (list) => {
          markConnected();
          setOrders(list);
        },
        handleFirestoreError
      )
    );

    // Payments (Cashier, Manager, Admin, or Online Customer own payments)
    if (['cashier', 'manager', 'admin', 'customer'].includes(userRole) && !isQrCustomerMode) {
      unsubs.push(
        subscribePaymentsByRole(
          { role: userRole, uid: userUid },
          (list) => {
            markConnected();
            setPayments(list);
          },
          handleFirestoreError
        )
      );
    }

    // Service Requests
    if (['waiter', 'cashier', 'manager', 'admin'].includes(userRole) || isQrCustomerMode) {
      unsubs.push(
        subscribeServiceRequestsByRole(
          { role: userRole, uid: userUid, isQrMode: isQrCustomerMode },
          (list) => {
            markConnected();
            setServiceRequests(list);
          },
          handleFirestoreError
        )
      );
    }

    // Reservations (Waiter, Manager, Admin, or non-QR Customer)
    if (['waiter', 'manager', 'admin'].includes(userRole) || (userRole === 'customer' && !isQrCustomerMode)) {
      unsubs.push(
        subscribeReservationsByRole(
          { role: userRole, uid: userUid },
          (list) => {
            markConnected();
            setReservations(list);
          },
          handleFirestoreError
        )
      );
    }

    // Inventory (Kitchen, Manager, Admin)
    if (['kitchen', 'manager', 'admin'].includes(userRole)) {
      unsubs.push(
        subscribeInventory(
          (list) => {
            markConnected();
            setInventory(list);
          },
          handleFirestoreError
        )
      );
    }

    // Staff & Audit Logs (Manager, Admin)
    if (['manager', 'admin'].includes(userRole)) {
      unsubs.push(
        subscribeStaff(
          (list) => {
            markConnected();
            setStaff(list);
          },
          handleFirestoreError
        )
      );
      unsubs.push(
        subscribeSystemLogs(
          (list) => {
            markConnected();
            setSystemLogs(list);
          },
          handleFirestoreError
        )
      );
    }

    // Notifications
    unsubs.push(
      subscribeNotificationsByRole(
        { role: userRole, uid: userUid },
        (list) => setNotifications(list),
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => {
        if (typeof u === 'function') u();
      });
    };
  }, [userUid, userRole, isQrCustomerMode, activeQrSessionId, handleFirestoreError, markConnected]);

  // ==========================================
  // HARMLESS UI CART OPERATIONS (PRICES RE-VALIDATED SERVER-SIDE ON ORDER)
  // ==========================================
  const addToCart = (item, quantity = 1, notes = '', selectedPortion = null, customPrice = null) => {
    const itemPrice = customPrice !== null ? customPrice : item.price || 0;
    const cartItemId = selectedPortion ? `${item.id}-${selectedPortion}` : item.cartItemId || item.id;
    setCart((prev) => {
      const existingIndex = prev.findIndex((ci) =>
        ci.cartItemId ? ci.cartItemId === cartItemId : ci.id === cartItemId
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
          notes: notes || updated[existingIndex].notes
        };
        return updated;
      }
      return [
        ...prev,
        {
          ...item,
          cartItemId,
          price: itemPrice,
          selectedPortion: selectedPortion || item.selectedPortion || 'Standard',
          quantity,
          notes
        }
      ];
    });
  };

  const updateCartQuantity = (cartItemId, quantity) => {
    if (quantity <= 0) {
      removeEntireCartItem(cartItemId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => ((item.cartItemId || item.id) === cartItemId ? { ...item, quantity } : item))
    );
  };

  const removeFromCart = (cartItemId) => {
    setCart((prev) => {
      const existing = prev.find((item) => (item.cartItemId || item.id) === cartItemId);
      if (existing && existing.quantity > 1) {
        return prev.map((item) =>
          (item.cartItemId || item.id) === cartItemId ? { ...item, quantity: item.quantity - 1 } : item
        );
      }
      return prev.filter((item) => (item.cartItemId || item.id) !== cartItemId);
    });
  };

  const removeEntireCartItem = (cartItemId) => {
    setCart((prev) => prev.filter((item) => (item.cartItemId || item.id) !== cartItemId));
  };

  const clearCart = () => setCart([]);

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0),
    [cart]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0),
    [cart]
  );

  // ==========================================
  // TABLE QR VALIDATION & ATOMIC SERVER SESSION
  // ==========================================
  const ensureDiningSessionForTable = useCallback(
    async (tableIdentifier, token) => {
      if (!tableIdentifier || !token) {
        const invalidState = {
          tableId: tableIdentifier || null,
          qrToken: token || null,
          sessionId: null,
          table: null,
          validated: false,
          error: 'Invalid table QR code.'
        };
        setQrSessionContext(invalidState);
        return { success: false, error: 'Invalid table QR code.' };
      }

      const lockKey = `${tableIdentifier}::${token}`;
      if (qrLockRef.current[lockKey]) {
        return { success: true, pending: true };
      }

      qrLockRef.current[lockKey] = true;
      try {
        const anonRes = await ensureAnonymousSession();
        if (!anonRes.success) {
          setFirebaseError(anonRes.error || 'Unable to connect to restaurant data.');
          setQrSessionContext({
            tableId: tableIdentifier,
            qrToken: token,
            sessionId: null,
            table: null,
            validated: false,
            error: anonRes.error || 'Unable to connect to restaurant data.'
          });
          return { success: false, error: anonRes.error };
        }

        const res = await callValidateAndOpenDiningSession({
          tableId: tableIdentifier,
          qrToken: token
        });

        const payload = res?.data;
        if (payload?.success && payload.table && payload.session) {
          markConnected();
          setQrSessionContext({
            tableId: payload.table.id,
            qrToken: token,
            sessionId: payload.session.id,
            table: payload.table,
            validated: true,
            error: null
          });
          setDiningSessions((prev) => {
            if (prev.some((s) => s.id === payload.session.id)) return prev;
            return [payload.session, ...prev];
          });
          return { success: true, table: payload.table, session: payload.session };
        }

        return { success: false, error: 'Invalid table QR code.' };
      } catch (err) {
        const msg = extractCallableError(err, 'Unable to connect to restaurant data.');
        const isInvalidQr = err?.code === 'permission-denied' || msg.includes('Invalid table QR code');
        if (!isInvalidQr) {
          setIsFirebaseConnected(false);
          setFirebaseError(msg);
        }
        setQrSessionContext({
          tableId: tableIdentifier,
          qrToken: token,
          sessionId: null,
          table: null,
          validated: false,
          error: isInvalidQr ? 'Invalid table QR code.' : msg
        });
        return { success: false, error: isInvalidQr ? 'Invalid table QR code.' : msg };
      } finally {
        qrLockRef.current[lockKey] = false;
      }
    },
    [ensureAnonymousSession, markConnected]
  );

  const startDiningSession = async ({ tableId, guestCount = 2, customerName = '' }) => {
    try {
      const res = await callStartWaiterDiningSession({ tableId, guestCount, customerName });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  // ==========================================
  // SERVER-VALIDATED ORDER PLACEMENT
  // ==========================================
  const createDineInQROrder = async ({
    tableId,
    qrToken,
    items,
    specialInstructions = '',
    customerName = ''
  }) => {
    if (!items || items.length === 0) {
      return { success: false, error: 'Your cart is empty. Please add items to place an order.' };
    }

    try {
      const anonRes = await ensureAnonymousSession();
      if (!anonRes.success) return anonRes;

      const sanitizedItems = items.map((it) => ({
        itemId: it.id,
        quantity: Number(it.quantity) || 1,
        selectedPortion: it.selectedPortion || 'Standard',
        notes: it.notes || ''
      }));

      const res = await callPlaceValidatedOrder({
        mode: 'QR_DINE_IN',
        tableId: tableId || qrSessionContext.tableId,
        qrToken: qrToken || qrSessionContext.qrToken,
        items: sanitizedItems,
        specialInstructions,
        customerName
      });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err, 'Failed to place order.') };
    }
  };

  const createStaffDineInOrder = async ({
    tableId,
    tableNumber = null,
    items = [],
    customerName = '',
    specialInstructions = ''
  }) => {
    if (!items || items.length === 0) {
      return { success: false, error: 'Please select at least one item.' };
    }

    try {
      const sanitizedItems = items.map((it) => ({
        itemId: it.id,
        quantity: Number(it.quantity) || 1,
        selectedPortion: it.selectedPortion || 'Standard',
        notes: it.notes || ''
      }));

      const res = await callPlaceValidatedOrder({
        mode: 'STAFF_DINE_IN',
        tableId: tableId || tableNumber,
        items: sanitizedItems,
        specialInstructions,
        customerName
      });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err, 'Could not place order.') };
    }
  };

  const createManagerOrder = (params) => createStaffDineInOrder(params);

  const createOnlineOrder = async ({
    orderSource,
    orderType,
    customer,
    customerName,
    customerPhone,
    deliveryAddress = '',
    paymentMethod = 'UPI',
    items = null,
    discountCode = null,
    deliveryInstructions = '',
    specialNotes = ''
  }) => {
    const itemsToOrder = items || cart;
    if (!itemsToOrder || itemsToOrder.length === 0) {
      return { success: false, error: 'Your cart is empty.' };
    }

    const isDelivery = orderType
      ? String(orderType).toUpperCase() === 'DELIVERY'
      : orderSource === 'ONLINE_DELIVERY' || !orderSource;

    try {
      const sanitizedItems = itemsToOrder.map((it) => ({
        itemId: it.id,
        quantity: Number(it.quantity) || 1,
        selectedPortion: it.selectedPortion || 'Standard',
        notes: it.notes || ''
      }));

      const res = await callPlaceValidatedOrder({
        mode: isDelivery ? 'ONLINE_DELIVERY' : 'ONLINE_TAKEAWAY',
        items: sanitizedItems,
        customerName: (customer && customer.name) || customerName || '',
        customerPhone: (customer && customer.phone) || customerPhone || '',
        deliveryAddress: isDelivery ? deliveryAddress : '',
        deliveryInstructions: deliveryInstructions || specialNotes || '',
        paymentMethod,
        discountCode
      });

      if (res?.data?.success && !items) {
        clearCart();
      }
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err, 'Failed to place online order.') };
    }
  };

  // ==========================================
  // CONTROLLED ORDER STATUS TRANSITIONS
  // ==========================================
  const advanceFulfillmentStatus = async (orderId, nextStatus, metadata = {}) => {
    try {
      const res = await callUpdateOrderStatus({
        orderId,
        nextStatus,
        driverName: metadata.driverName || '',
        cancelReason: metadata.cancelReason || metadata.reason || ''
      });
      return res?.data || { success: true };
    } catch (err) {
      const msg = extractCallableError(err);
      setFirebaseError(msg);
      return { success: false, error: msg };
    }
  };

  const markFoodServed = (orderId) => advanceFulfillmentStatus(orderId, 'SERVED');
  const dispatchDeliveryOrder = (orderId, driverName = 'Delivery Partner') =>
    advanceFulfillmentStatus(orderId, 'OUT_FOR_DELIVERY', { driverName });
  const markOrderDelivered = (orderId) => advanceFulfillmentStatus(orderId, 'DELIVERED');
  const markTakeawayPickedUp = (orderId) => advanceFulfillmentStatus(orderId, 'PICKED_UP');
  const cancelOrder = (orderId, reason = 'Cancelled by staff') =>
    advanceFulfillmentStatus(orderId, 'CANCELLED', { cancelReason: reason });

  // ==========================================
  // SERVICE REQUESTS & BILLING
  // ==========================================
  const createServiceRequest = async ({ tableNumber, tableId, type, details = '', description = '' }) => {
    try {
      if (!currentUser) {
        await ensureAnonymousSession();
      }
      const res = await callRequestTableService({
        tableId: tableId || qrSessionContext.tableId,
        tableNumber,
        qrToken: qrSessionContext.qrToken,
        type,
        details: details || description
      });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const resolveServiceRequest = async (requestId) => {
    try {
      const res = await callResolveTableServiceRequest(requestId);
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const requestBillForSession = async (sessionId) => {
    try {
      const res = await callRequestTableBill({
        sessionId,
        tableId: qrSessionContext.tableId,
        qrToken: qrSessionContext.qrToken
      });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const generateSessionBill = (sessionId) => {
    const session = diningSessions.find((s) => s.id === sessionId);
    if (!session) return null;

    const sessionOrders = orders.filter(
      (o) =>
        o.diningSessionId === sessionId &&
        o.status !== 'CANCELLED' &&
        o.fulfillmentStatus !== 'CANCELLED'
    );

    const consolidatedItems = [];
    sessionOrders.forEach((ord) => {
      ord.items?.forEach((it) => {
        const key = `${it.id}-${it.selectedPortion || 'Standard'}`;
        const existing = consolidatedItems.find((ci) => ci.key === key);
        const lineTotal = Number(it.price || 0) * Number(it.quantity || 1);
        if (existing) {
          existing.quantity += Number(it.quantity) || 1;
          existing.totalAmount += lineTotal;
        } else {
          consolidatedItems.push({
            key,
            id: it.id,
            name: it.name,
            selectedPortion: it.selectedPortion || 'Standard',
            price: Number(it.price) || 0,
            quantity: Number(it.quantity) || 1,
            totalAmount: lineTotal,
            isVeg: Boolean(it.isVeg)
          });
        }
      });
    });

    const taxRate = Number(session.taxRate ?? systemConfig.taxRate ?? 0.05);
    const subtotal = Number(consolidatedItems.reduce((sum, it) => sum + it.totalAmount, 0).toFixed(2));
    const tax = Number((subtotal * taxRate).toFixed(2));
    const grandTotal = Number((subtotal + tax).toFixed(2));

    return {
      sessionId,
      tableId: session.tableId,
      tableNumber: session.tableNumber,
      section: session.section,
      customerName: session.customerName || `Table ${session.tableNumber} Guest`,
      guestCount: session.guestCount,
      openedAt: session.openedAt,
      billedAt: session.billedAt || new Date().toISOString(),
      ordersCount: sessionOrders.length,
      orders: sessionOrders,
      items: consolidatedItems,
      subtotal,
      taxRate,
      tax,
      total: grandTotal,
      paymentStatus: session.paymentStatus || 'UNPAID'
    };
  };

  const settleSessionPayment = async (
    sessionId,
    paymentMethod = 'UPI',
    cashTendered = null,
    discountAmount = 0
  ) => {
    try {
      const res = await callSettleSessionBillPayment({
        sessionId,
        paymentMethod,
        cashTendered,
        discountAmount
      });

      if (res?.data?.success) {
        try {
          confetti({ particleCount: 60, spread: 55, origin: { y: 0.6 } });
        } catch {
          // ignore
        }
      }
      return res?.data || { success: false, error: 'Payment failed.' };
    } catch (err) {
      return { success: false, error: extractCallableError(err, 'Payment processing failed.') };
    }
  };

  const updatePaymentStatus = async (paymentId, nextStatus, reason = '') => {
    try {
      const res = await callUpdatePaymentRecordStatus({ paymentId, nextStatus, reason });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  // ==========================================
  // TABLES & CLEANING
  // ==========================================
  const updateTableStatus = async (tableId, newStatus) => {
    try {
      const res = await callUpdateTableOperationalStatus({ tableId, status: newStatus });
      return res?.data || { success: true };
    } catch (err) {
      const msg = extractCallableError(err);
      if (err?.code === 'unavailable' || err?.code === 'not-found') {
        setFirebaseError(msg);
      }
      return { success: false, error: msg };
    }
  };

  const completeTableCleaning = (tableId) => updateTableStatus(tableId, 'available');

  // ==========================================
  // RESERVATIONS
  // ==========================================
  const createReservation = async (payload) => {
    try {
      if (!currentUser) {
        const anonRes = await ensureAnonymousSession();
        if (!anonRes.success) return anonRes;
      }
      const res = await callCreateValidatedReservation(payload);
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err, 'Could not complete reservation.') };
    }
  };

  const updateReservationStatus = async (reservationId, nextStatus, extra = {}) => {
    const opts = typeof extra === 'object' && extra !== null ? extra : { assignedTableId: extra };
    try {
      const res = await callUpdateValidatedReservationStatus({
        reservationId,
        nextStatus,
        assignedTableId: opts.assignedTableId || null,
        rejectionReason: opts.rejectionReason || '',
        cancelReason: opts.cancelReason || ''
      });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  // ==========================================
  // MENU, INVENTORY, STAFF, TABLE CONFIG & ADMIN
  // ==========================================
  const addMenuItem = async (data) => {
    try {
      const res = await callManageMenuItem({ action: 'CREATE', data });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const updateMenuItem = async (dishId, data) => {
    try {
      const res = await callManageMenuItem({ action: 'UPDATE', dishId, data });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const deleteMenuItem = async (dishId) => {
    try {
      const res = await callManageMenuItem({ action: 'DELETE', dishId });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const toggleItemStock = async (dishId) => {
    try {
      const res = await callManageMenuItem({ action: 'TOGGLE_STOCK', dishId });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const toggleTopDish = async (dishId) => {
    try {
      const res = await callManageMenuItem({ action: 'TOGGLE_SPECIAL', dishId });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const updateInventoryStock = async (payload) => {
    try {
      const res = await callManageInventoryItem(payload);
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const addStaffMember = async (staffData) => {
    try {
      const res = await callManageStaff({ action: 'CREATE', ...staffData });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const updateStaffMember = async (staffId, updates) => {
    try {
      const res = await callManageStaff({ action: 'UPDATE_ROLE', staffId, role: updates.role });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const toggleStaffStatus = async (staffId) => {
    try {
      const res = await callManageStaff({ action: 'TOGGLE_STATUS', staffId });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const deleteStaffMember = async (staffId) => {
    try {
      const res = await callManageStaff({ action: 'DELETE', staffId });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const addTable = async ({ number, capacity = 4, section = 'Indoor AC' }) => {
    try {
      const res = await callManageTableConfig({ action: 'CREATE', number, capacity, section });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const deleteTable = async (tableId) => {
    try {
      const res = await callManageTableConfig({ action: 'DELETE', tableId });
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const regenerateTableQRToken = async (tableId) => {
    try {
      const res = await callRegenerateTableQRToken(tableId);
      return res?.data?.newToken || null;
    } catch (err) {
      setFirebaseError(extractCallableError(err));
      return null;
    }
  };

  const updateSystemConfig = async (updates) => {
    try {
      const res = await callUpdateRestaurantConfig(updates);
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const clearAllOrders = async () => {
    try {
      const res = await callClearTransactionalRecords();
      return res?.data || { success: true };
    } catch (err) {
      return { success: false, error: extractCallableError(err) };
    }
  };

  const markNotificationRead = (id) => markNotificationReadInFirebase(id);

  const activeOrder = orders.find((o) => o.id === activeOrderId) || orders[0] || null;

  return (
    <RestaurantContext.Provider
      value={{
        menu,
        tables,
        systemConfig,
        diningSessions,
        orders,
        payments,
        reservations,
        staff,
        inventory,
        serviceRequests,
        cart,
        cartSubtotal,
        cartTotal: cartSubtotal,
        cartCount,
        activeOrderId,
        activeOrder,
        currentView,
        customerSection,
        systemLogs,
        notifications,
        firebaseError,
        isFirebaseConnected,
        menuLoaded,
        sessionsLoaded,
        tablesLoaded,
        qrSessionContext,
        setCurrentView,
        setCustomerSection,
        setActiveOrderId,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        removeEntireCartItem,
        clearCart,
        createOnlineOrder,
        createStaffDineInOrder,
        createManagerOrder,
        createReservation,
        updateReservationStatus,
        advanceFulfillmentStatus,
        markFoodServed,
        dispatchDeliveryOrder,
        markOrderDelivered,
        markTakeawayPickedUp,
        createServiceRequest,
        resolveServiceRequest,
        updateTableStatus,
        startDiningSession,
        ensureDiningSessionForTable,
        createDineInQROrder,
        requestBillForSession,
        generateSessionBill,
        settleSessionPayment,
        updatePaymentStatus,
        completeTableCleaning,
        addMenuItem,
        updateMenuItem,
        deleteMenuItem,
        updateInventoryStock,
        addStaffMember,
        updateStaffMember,
        toggleStaffStatus,
        deleteStaffMember,
        addTable,
        deleteTable,
        regenerateTableQRToken,
        updateSystemConfig,
        cancelOrder,
        clearAllOrders,
        toggleItemStock,
        toggleTopDish,
        markNotificationRead,
        searchQuery,
        setSearchQuery
      }}
    >
      {children}
    </RestaurantContext.Provider>
  );
}

export const useRestaurant = () => {
  const context = useContext(RestaurantContext);
  if (!context) {
    throw new Error('useRestaurant must be used within a RestaurantProvider');
  }
  return context;
};
