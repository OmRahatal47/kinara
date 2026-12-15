import React, { useState, useMemo } from 'react';
import { useRestaurant } from '../../context/RestaurantContext';
import { useAuth } from '../../context/AuthContext';
import { VegNonVegIcon } from '../Common/VegNonVegBadge';
import QRCodeModal from '../Common/QRCodeModal';
import {
  UtensilsCrossed,
  Users,
  CheckCircle2,
  Bell,
  Plus,
  X,
  Calendar,
  UserCheck,
  Search,
  Check,
  QrCode,
  Receipt
} from 'lucide-react';

export default function WaiterDashboard() {
  const {
    tables,
    orders,
    reservations,
    serviceRequests,
    menu,
    diningSessions,
    firebaseError,
    startDiningSession,
    completeTableCleaning,
    requestBillForSession,
    markFoodServed,
    resolveServiceRequest,
    createServiceRequest,
    updateTableStatus,
    updateReservationStatus,
    createStaffDineInOrder
  } = useRestaurant();

  const { currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState('FLOOR'); // 'FLOOR' | 'WALK_IN' | 'RESERVATIONS'
  const [qrModalTable, setQrModalTable] = useState(null);
  const [floorFeedback, setFloorFeedback] = useState(null);
  const [busyTableId, setBusyTableId] = useState(null);
  const [reservationFeedback, setReservationFeedback] = useState(null);
  const [busyResId, setBusyResId] = useState(null);
  const [resTableOverrides, setResTableOverrides] = useState({});

  // Staff Order Pad State
  const [walkInTableId, setWalkInTableId] = useState(tables[0]?.id || 'T1');
  const [walkInGuestCount, setWalkInGuestCount] = useState(2);
  const [walkInCart, setWalkInCart] = useState([]);
  const [walkInNotes, setWalkInNotes] = useState('');
  const [walkInSuccess, setWalkInSuccess] = useState('');
  const [walkInError, setWalkInError] = useState('');
  const [posSearch, setPosSearch] = useState('');

  // Service request modal
  const [newServiceModal, setNewServiceModal] = useState(false);
  const [serviceTableNumber, setServiceTableNumber] = useState(tables[0]?.number || 1);
  const [serviceType, setServiceType] = useState('WATER');
  const [serviceNote, setServiceNote] = useState('');

  // Ready to Serve Dine-In Orders
  const readyToServeOrders = useMemo(() => {
    if (!orders) return [];
    return orders
      .filter((o) => {
        const fStatus = o.fulfillmentStatus || o.status;
        const isDineIn =
          o.orderSource === 'OFFLINE_DINE_IN_QR' ||
          o.orderSource === 'STAFF_DINE_IN' ||
          o.orderType === 'dine-in' ||
          Boolean(o.tableId || o.tableNumber);
        return isDineIn && (fStatus === 'READY' || fStatus === 'ORDER_READY');
      })
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }, [orders]);

  // Pending Service Requests (including Bill Requests)
  const pendingServiceRequests = useMemo(() => {
    if (!serviceRequests) return [];
    return serviceRequests
      .filter((s) => s.status === 'PENDING')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [serviceRequests]);

  // Bill Requests from active sessions
  const billRequestedSessions = useMemo(() => {
    return (diningSessions || []).filter((s) => s.status === 'BILL_REQUESTED');
  }, [diningSessions]);

  const arrivingReservations = useMemo(() => {
    if (!reservations) return [];
    return reservations.filter((r) => r.status === 'CONFIRMED' || r.status === 'PENDING');
  }, [reservations]);

  const addWalkInItem = (dish) => {
    setWalkInCart((prev) => {
      const existing = prev.find((item) => item.id === dish.id);
      if (existing) {
        return prev.map((item) =>
          item.id === dish.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...dish, quantity: 1 }];
    });
  };

  const removeWalkInItem = (dishId) => {
    setWalkInCart((prev) => {
      const existing = prev.find((item) => item.id === dishId);
      if (existing && existing.quantity > 1) {
        return prev.map((item) =>
          item.id === dishId ? { ...item, quantity: item.quantity - 1 } : item
        );
      }
      return prev.filter((item) => item.id !== dishId);
    });
  };

  const submitWalkInOrder = async (e) => {
    e.preventDefault();
    setWalkInError('');
    if (walkInCart.length === 0) return;

    const res = await createStaffDineInOrder({
      tableId: walkInTableId,
      guestCount: Number(walkInGuestCount) || 2,
      items: walkInCart,
      specialInstructions: walkInNotes,
      staffName: currentUser?.displayName || 'Waiter'
    });

    if (res?.success) {
      setWalkInSuccess(`Order #${res.order.id} sent to kitchen for Table ${res.order.tableNumber}.`);
      setWalkInCart([]);
      setWalkInNotes('');
      setTimeout(() => setWalkInSuccess(''), 5000);
    } else {
      setWalkInError(res?.error || 'Could not place order.');
    }
  };

  const handleCreateServiceRequest = async (e) => {
    e.preventDefault();
    await createServiceRequest({
      tableNumber: Number(serviceTableNumber),
      type: serviceType,
      details: serviceNote || `Table ${serviceTableNumber} requested ${serviceType}`
    });
    setNewServiceModal(false);
    setServiceNote('');
  };

  const handleCheckInGuest = async (resId, assignedTableId) => {
    const tableToUse = resTableOverrides[resId] || assignedTableId || tables[0]?.id || 'T1';
    setReservationFeedback(null);
    setBusyResId(resId);
    const res = await updateReservationStatus(resId, 'CHECKED_IN', { assignedTableId: tableToUse });
    setBusyResId(null);
    if (res?.success) {
      const matchedTable = tables.find((t) => t.id === tableToUse);
      setReservationFeedback({
        type: 'success',
        text: `Checked in Reservation #${resId} to Table ${matchedTable?.number || tableToUse}.`
      });
    } else {
      setReservationFeedback({
        type: 'error',
        text: res?.error || 'Could not check in reservation.'
      });
    }
  };

  const handleMarkTableOccupied = async (table) => {
    setFloorFeedback(null);
    setBusyTableId(table.id);
    const res = await startDiningSession({
      tableId: table.id,
      guestCount: 2,
      customerName: `Table ${table.number} Guest`,
      openedBy: currentUser?.displayName || 'Waiter',
      occupyTable: true
    });
    setBusyTableId(null);
    if (!res?.success) {
      setFloorFeedback({ type: 'error', text: res?.error || `Could not occupy Table ${table.number}.` });
    }
  };

  const handleMarkTableAvailable = async (table, isCleaning = false) => {
    setFloorFeedback(null);
    setBusyTableId(table.id);
    const res = isCleaning
      ? await completeTableCleaning(table.id)
      : await updateTableStatus(table.id, 'available');
    setBusyTableId(null);
    if (res?.success) {
      setFloorFeedback({ type: 'success', text: `Table ${table.number} is now Available.` });
    } else {
      setFloorFeedback({
        type: 'error',
        text: res?.error || `Could not mark Table ${table.number} available.`
      });
    }
  };

  const handleSendBillRequest = async (table, sessionId) => {
    setFloorFeedback(null);
    setBusyTableId(table.id);
    const res = await requestBillForSession(sessionId);
    setBusyTableId(null);
    if (res?.success) {
      setFloorFeedback({
        type: 'success',
        text: `Bill request sent to Cashier POS for Table ${table.number}.`
      });
    } else {
      setFloorFeedback({
        type: 'error',
        text: res?.error || `Could not send bill request for Table ${table.number}.`
      });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 min-h-[calc(100vh-80px)] text-neutral-900 font-sans">
      {/* Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-800 flex items-center justify-center shrink-0">
            <UtensilsCrossed size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900">Waiter Station</h1>
            <p className="text-xs text-neutral-500">
              Kokan Kinara • Serve ready orders, monitor tables & handle service requests
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-neutral-100 p-1 rounded-lg border border-neutral-200 self-start md:self-center">
          <button
            type="button"
            onClick={() => setActiveTab('FLOOR')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'FLOOR'
                ? 'bg-white text-neutral-900 shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <span>Floor & Ready Orders</span>
            {readyToServeOrders.length > 0 && (
              <span className="bg-emerald-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                {readyToServeOrders.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('WALK_IN')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'WALK_IN'
                ? 'bg-white text-neutral-900 shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Take Order</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('RESERVATIONS')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'RESERVATIONS'
                ? 'bg-white text-neutral-900 shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Reservations ({arrivingReservations.length})</span>
          </button>
        </div>
      </div>

      {/* FLOOR & TABLES */}
      {activeTab === 'FLOOR' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* READY TO SERVE */}
            <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
                  <div>
                    <h2 className="font-bold text-sm text-neutral-900">READY TO SERVE</h2>
                    <p className="text-xs text-neutral-500">Orders marked READY by Chef</p>
                  </div>
                  <span className="text-xs font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded">
                    {readyToServeOrders.length} Ready
                  </span>
                </div>

                <div className="mt-3 space-y-3 max-h-80 overflow-y-auto">
                  {readyToServeOrders.length === 0 ? (
                    <div className="text-center py-8 text-neutral-400 text-xs">
                      <CheckCircle2 className="w-7 h-7 mx-auto mb-1 text-neutral-300" />
                      <span>No ready orders waiting to be served.</span>
                    </div>
                  ) : (
                    readyToServeOrders.map((order) => (
                      <div
                        key={order.id}
                        className="p-3.5 rounded-lg border border-emerald-300 bg-emerald-50/40 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-neutral-900">
                              Table {order.tableNumber || order.tableId}
                            </span>
                            <span className="font-mono text-xs text-neutral-500">
                              Order #{order.id}
                            </span>
                          </div>
                          <div className="text-xs text-neutral-800 space-y-0.5">
                            {order.items?.map((i, idx) => (
                              <div key={idx}>
                                {i.name} × {i.quantity}
                              </div>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => markFoodServed(order.id, currentUser?.displayName || 'Waiter')}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                        >
                          <Check className="w-4 h-4" />
                          <span>MARK SERVED</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* SERVICE & BILL REQUESTS */}
            <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
                  <div>
                    <h2 className="font-bold text-sm text-neutral-900">
                      Service & Bill Requests
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Customer calls for water, cutlery, assistance, or bill
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewServiceModal(true)}
                    className="text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 px-2.5 py-1.5 rounded-lg border border-neutral-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>

                {billRequestedSessions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {billRequestedSessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2 font-semibold text-amber-900">
                          <Receipt className="w-4 h-4 text-amber-700" />
                          <span>
                            Table {sess.tableNumber} requested Bill (₹{(sess.total || 0).toFixed(2)})
                          </span>
                        </div>
                        <span className="text-[11px] font-bold uppercase text-amber-800">
                          Bill Requested
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto">
                  {pendingServiceRequests.length === 0 ? (
                    <div className="text-center py-8 text-neutral-400 text-xs">
                      <Bell className="w-7 h-7 mx-auto mb-1 text-neutral-300" />
                      <span>No pending service requests.</span>
                    </div>
                  ) : (
                    pendingServiceRequests.map((req) => (
                      <div
                        key={req.id}
                        className="p-3 rounded-lg border border-neutral-200 bg-neutral-50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-neutral-900 bg-white px-2 py-0.5 rounded border border-neutral-200">
                              Table {req.tableNumber || req.tableId}
                            </span>
                            <span className="font-bold text-xs text-amber-700 uppercase">
                              {req.type}
                            </span>
                          </div>
                          <p className="text-xs text-neutral-600 mt-1 truncate">
                            {req.details || req.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => resolveServiceRequest(req.id)}
                          className="bg-neutral-900 hover:bg-neutral-800 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* TABLES GRID */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-200">
              <div>
                <h2 className="font-bold text-base text-neutral-900">Dining Tables</h2>
                <p className="text-xs text-neutral-500">
                  Customers scan table QR codes directly to start ordering.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-neutral-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Occupied
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Reserved / Billed
                </span>
              </div>
            </div>

            {(firebaseError || floorFeedback) && (
              <div
                className={`p-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                  floorFeedback?.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span>{floorFeedback?.text || firebaseError}</span>
                {floorFeedback && (
                  <button
                    type="button"
                    onClick={() => setFloorFeedback(null)}
                    className="p-0.5 hover:opacity-75 cursor-pointer"
                    aria-label="Dismiss"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {tables.map((table) => {
                const activeSession = diningSessions?.find(
                  (s) => s.tableId === table.id && s.status !== 'CLOSED'
                );

                return (
                  <div
                    key={table.id}
                    className="rounded-xl border border-neutral-200 bg-neutral-50/50 p-4 flex flex-col justify-between space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="font-bold text-base text-neutral-900">
                          Table {table.number}
                        </div>
                        <p className="text-xs text-neutral-500 flex items-center gap-1 mt-0.5">
                          <Users className="w-3 h-3" /> {table.capacity} seats • {table.section}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                          table.status === 'available'
                            ? 'bg-emerald-100 text-emerald-800'
                            : table.status === 'occupied'
                            ? 'bg-rose-100 text-rose-800'
                            : table.status === 'cleaning'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {table.status}
                      </span>
                    </div>

                    {activeSession && (
                      <div className="p-2.5 bg-white rounded-lg border border-neutral-200 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-neutral-900 truncate">
                            {activeSession.customerName}
                          </span>
                          <span className="text-neutral-500">
                            {activeSession.orderIds?.length || 0} orders
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-neutral-600">
                          <span>Running Total</span>
                          <span className="font-bold text-neutral-900">
                            ₹{Number(activeSession.total || 0).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5 pt-2 border-t border-neutral-200">
                      <button
                        type="button"
                        onClick={() => setQrModalTable(table)}
                        className="w-full bg-white hover:bg-neutral-100 text-neutral-800 border border-neutral-300 font-semibold py-1.5 px-2.5 rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Show Menu QR</span>
                      </button>

                      {table.status === 'available' && (
                        <button
                          type="button"
                          disabled={busyTableId === table.id}
                          onClick={() => handleMarkTableOccupied(table)}
                          className="w-full bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white font-semibold py-1.5 px-2.5 rounded-lg text-xs cursor-pointer"
                        >
                          {busyTableId === table.id ? 'Updating...' : 'Mark Occupied'}
                        </button>
                      )}

                      {table.status === 'occupied' && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setWalkInTableId(table.id);
                                setActiveTab('WALK_IN');
                              }}
                              className="bg-neutral-900 hover:bg-neutral-800 text-white font-semibold py-1.5 px-2 rounded-lg text-xs cursor-pointer"
                            >
                              Take Order
                            </button>
                            <button
                              type="button"
                              disabled={busyTableId === table.id}
                              onClick={() => handleMarkTableAvailable(table, false)}
                              className="bg-neutral-100 hover:bg-neutral-200 disabled:opacity-50 text-neutral-800 border border-neutral-300 font-semibold py-1.5 px-2 rounded-lg text-xs cursor-pointer"
                            >
                              {busyTableId === table.id ? 'Updating...' : 'Mark Available'}
                            </button>
                          </div>
                          {activeSession && (activeSession.orderIds?.length || 0) > 0 && activeSession.status === 'ACTIVE' && (
                            <button
                              type="button"
                              disabled={busyTableId === table.id}
                              onClick={() => handleSendBillRequest(table, activeSession.id)}
                              className="w-full bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 border border-amber-300 font-semibold py-1.5 px-2 rounded-lg text-xs cursor-pointer"
                            >
                              Send Bill to Cashier
                            </button>
                          )}
                        </div>
                      )}

                      {table.status === 'cleaning' && (
                        <button
                          type="button"
                          disabled={busyTableId === table.id}
                          onClick={() => handleMarkTableAvailable(table, true)}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold py-1.5 rounded-lg text-xs cursor-pointer"
                        >
                          {busyTableId === table.id ? 'Updating...' : 'Mark Available'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* STAFF ORDER ENTRY */}
      {activeTab === 'WALK_IN' && (
        <div className="space-y-4">
          {walkInSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg">
              {walkInSuccess}
            </div>
          )}
          {walkInError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold rounded-lg">
              {walkInError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search menu..."
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-lg border border-neutral-300 text-sm bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto">
                {menu
                  .filter(
                    (m) =>
                      m.inStock &&
                      (m.name.toLowerCase().includes(posSearch.toLowerCase()) ||
                        m.category.toLowerCase().includes(posSearch.toLowerCase()))
                  )
                  .map((dish) => (
                    <div
                      key={dish.id}
                      className="bg-white p-3 rounded-lg border border-neutral-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <VegNonVegIcon isVeg={dish.isVeg} size={12} />
                          <span className="font-semibold text-xs text-neutral-900 truncate">
                            {dish.name}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500">
                          ₹{dish.price} • {dish.category}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => addWalkInItem(dish)}
                        className="bg-neutral-900 hover:bg-neutral-800 text-white p-1.5 rounded-lg text-xs cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>

            <form
              onSubmit={submitWalkInOrder}
              className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <h3 className="font-bold text-sm text-neutral-900 pb-3 border-b border-neutral-200">
                  Table Order Pad
                </h3>

                <div className="grid grid-cols-2 gap-2 my-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                      Table
                    </label>
                    <select
                      value={walkInTableId}
                      onChange={(e) => setWalkInTableId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold"
                    >
                      {tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          Table {t.number} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                      Guests
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={walkInGuestCount}
                      onChange={(e) => setWalkInGuestCount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 text-xs"
                    />
                  </div>
                </div>

                <div className="divide-y divide-neutral-100 max-h-48 overflow-y-auto">
                  {walkInCart.length === 0 ? (
                    <p className="text-center py-6 text-neutral-400 text-xs">
                      No items selected.
                    </p>
                  ) : (
                    walkInCart.map((item) => (
                      <div key={item.id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-neutral-900">{item.name}</span>
                          <span className="text-neutral-500 block">₹{item.price}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => removeWalkInItem(item.id)}
                            className="w-5 h-5 bg-neutral-200 rounded font-bold cursor-pointer"
                          >
                            -
                          </button>
                          <span className="font-mono font-bold w-4 text-center">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => addWalkInItem(item)}
                            className="w-5 h-5 bg-neutral-900 text-white rounded font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <input
                  type="text"
                  placeholder="Special instructions..."
                  value={walkInNotes}
                  onChange={(e) => setWalkInNotes(e.target.value)}
                  className="mt-3 w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={walkInCart.length === 0}
                className="w-full bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg text-xs cursor-pointer"
              >
                Place Order for Table
              </button>
            </form>
          </div>
        </div>
      )}

      {/* RESERVATIONS */}
      {activeTab === 'RESERVATIONS' && (
        <div className="space-y-4">
          {reservationFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                reservationFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <span>{reservationFeedback.text}</span>
              <button
                type="button"
                onClick={() => setReservationFeedback(null)}
                className="text-current/70 hover:text-current font-bold px-1.5 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {arrivingReservations.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-xl border border-neutral-200 text-xs text-neutral-500">
              No reservations.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {arrivingReservations.map((res) => {
                const selectedTblId = resTableOverrides[res.id] || res.assignedTableId || tables[0]?.id || 'T1';
                const selectedTblObj = tables.find((t) => t.id === selectedTblId);
                return (
                  <div
                    key={res.id}
                    className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-neutral-500">#{res.id}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 text-neutral-800">
                        {res.status}
                      </span>
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-neutral-900">{res.customerName}</h4>
                      <p className="text-xs text-neutral-500">{res.customerPhone}</p>
                    </div>
                    <div className="bg-neutral-50 rounded-lg p-2.5 text-xs text-neutral-700 space-y-1">
                      <div className="flex justify-between">
                        <span>Date & Time:</span>
                        <span className="font-semibold">
                          {res.reservationDate} at {res.timeSlot}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Guests:</span>
                        <span className="font-semibold">
                          {res.guestCount} ({res.seatingPreference})
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-200/80">
                        <span>Check-In Table:</span>
                        <select
                          value={selectedTblId}
                          onChange={(e) =>
                            setResTableOverrides((prev) => ({ ...prev, [res.id]: e.target.value }))
                          }
                          className="px-2 py-0.5 rounded border border-neutral-300 bg-white text-xs font-semibold text-neutral-900"
                        >
                          {tables.map((t) => (
                            <option key={t.id} value={t.id}>
                              Table {t.number} ({t.status})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyResId === res.id}
                      onClick={() => handleCheckInGuest(res.id, selectedTblId)}
                      className="w-full bg-neutral-900 hover:bg-neutral-800 text-white font-semibold py-2 rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>
                        {busyResId === res.id
                          ? 'Checking In...'
                          : `Check In (Table ${selectedTblObj?.number || res.tableNumber || selectedTblId})`}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* New Service Request Modal */}
      {newServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateServiceRequest}
            className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-neutral-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-neutral-900">New Service Request</h3>
              <button
                type="button"
                onClick={() => setNewServiceModal(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Table</label>
              <select
                value={serviceTableNumber}
                onChange={(e) => setServiceTableNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.number}>
                    Table {t.number}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Type</label>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              >
                <option value="WATER">Water</option>
                <option value="CUTLERY">Cutlery</option>
                <option value="CLEANING">Table Cleaning</option>
                <option value="BILL">Bill Request</option>
                <option value="WAITER">Waiter Assistance</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Details (optional)
              </label>
              <input
                type="text"
                value={serviceNote}
                onChange={(e) => setServiceNote(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewServiceModal(false)}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg cursor-pointer"
              >
                Save Request
              </button>
            </div>
          </form>
        </div>
      )}

      {qrModalTable && (
        <QRCodeModal table={qrModalTable} onClose={() => setQrModalTable(null)} />
      )}
    </div>
  );
}
