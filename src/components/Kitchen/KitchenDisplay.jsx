import React, { useState, useMemo } from 'react';
import { useRestaurant } from '../../context/RestaurantContext';
import { Clock, CheckCircle2, ChefHat, AlertCircle, Truck, UtensilsCrossed } from 'lucide-react';

export default function KitchenDisplay() {
  const { orders, firebaseError, advanceFulfillmentStatus } = useRestaurant();
  const [viewMode, setViewMode] = useState('SPLIT'); // 'SPLIT' | 'ONLINE' | 'OFFLINE'
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // 'ACTIVE' | 'PLACED' | 'PREPARING' | 'READY'

  const formatTime = (isoString) => {
    if (!isoString) return '';
    try {
      return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const isOnlineOrder = (order) =>
    order.orderSource === 'ONLINE_DELIVERY' ||
    order.orderSource === 'ONLINE_TAKEAWAY' ||
    order.orderType === 'delivery' ||
    order.orderType === 'takeaway';

  const isOfflineOrder = (order) =>
    !isOnlineOrder(order) &&
    (order.orderSource === 'OFFLINE_DINE_IN_QR' ||
      order.orderSource === 'STAFF_DINE_IN' ||
      order.orderType === 'dine-in' ||
      Boolean(order.tableId || order.tableNumber));

  const filterByStatus = (list) =>
    list.filter((order) => {
      const fStatus = order.fulfillmentStatus || order.status;
      if (['SERVED', 'COMPLETED', 'DELIVERED', 'PICKED_UP', 'CANCELLED'].includes(fStatus)) {
        return false;
      }
      if (statusFilter === 'ACTIVE') return true;
      if (statusFilter === 'PLACED') return fStatus === 'PLACED' || fStatus === 'NEW';
      if (statusFilter === 'PREPARING') {
        return fStatus === 'ACCEPTED' || fStatus === 'PREPARING' || fStatus === 'KITCHEN_PREPARING';
      }
      if (statusFilter === 'READY') return fStatus === 'READY' || fStatus === 'ORDER_READY';
      return true;
    });

  const onlineOrders = useMemo(() => {
    if (!orders) return [];
    return filterByStatus(orders.filter(isOnlineOrder)).sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );
  }, [orders, statusFilter]);

  const offlineOrders = useMemo(() => {
    if (!orders) return [];
    return filterByStatus(orders.filter(isOfflineOrder)).sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );
  }, [orders, statusFilter]);

  const allActive = useMemo(
    () =>
      (orders || []).filter((o) => {
        const fStatus = o.fulfillmentStatus || o.status;
        return !['SERVED', 'COMPLETED', 'DELIVERED', 'PICKED_UP', 'CANCELLED'].includes(fStatus);
      }),
    [orders]
  );

  const countNew = allActive.filter((o) =>
    ['PLACED', 'NEW'].includes(o.fulfillmentStatus || o.status)
  ).length;
  const countPreparing = allActive.filter((o) =>
    ['ACCEPTED', 'PREPARING', 'KITCHEN_PREPARING'].includes(o.fulfillmentStatus || o.status)
  ).length;
  const countReady = allActive.filter((o) =>
    ['READY', 'ORDER_READY'].includes(o.fulfillmentStatus || o.status)
  ).length;

  const renderTicketCard = (order, channel) => {
    const fStatus = order.fulfillmentStatus || order.status;
    const isPlaced = fStatus === 'PLACED' || fStatus === 'NEW';
    const isAccepted = fStatus === 'ACCEPTED';
    const isPreparing = fStatus === 'PREPARING' || fStatus === 'KITCHEN_PREPARING';
    const isReady = fStatus === 'READY' || fStatus === 'ORDER_READY';

    return (
      <div
        key={order.id}
        className={`rounded-xl bg-white border p-4 flex flex-col justify-between ${
          isPlaced
            ? 'border-amber-400'
            : isReady
            ? 'border-emerald-400'
            : 'border-neutral-200'
        }`}
      >
        <div className="space-y-3">
          <div className="flex items-start justify-between pb-3 border-b border-neutral-200 gap-2">
            <div>
              {channel === 'OFFLINE' ? (
                <div className="text-lg font-extrabold text-neutral-900 tracking-tight">
                  TABLE {order.tableNumber || order.tableId || '—'}
                </div>
              ) : (
                <div className="text-base font-extrabold text-neutral-900 tracking-tight">
                  {order.orderSource === 'ONLINE_TAKEAWAY' ? 'ONLINE TAKEAWAY' : 'ONLINE DELIVERY'}
                </div>
              )}
              <div className="text-xs font-mono text-neutral-500">ORDER #{order.id}</div>
              {channel === 'ONLINE' && order.customerName && (
                <div className="text-xs text-neutral-700 font-medium mt-0.5">
                  {order.customerName}
                  {order.customerPhone ? ` • ${order.customerPhone}` : ''}
                </div>
              )}
            </div>

            <span
              className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase shrink-0 ${
                isPlaced
                  ? 'bg-amber-100 text-amber-900'
                  : isAccepted
                  ? 'bg-blue-100 text-blue-900'
                  : isPreparing
                  ? 'bg-neutral-900 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {fStatus}
            </span>
          </div>

          {channel === 'ONLINE' && order.deliveryAddress && (
            <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg text-xs text-neutral-700">
              <span className="font-bold uppercase text-[10px] text-neutral-500 block mb-0.5">
                Delivery Address
              </span>
              <span>{order.deliveryAddress}</span>
            </div>
          )}

          <div className="divide-y divide-neutral-100">
            {(order.items || []).map((item, idx) => (
              <div key={idx} className="py-2 flex items-start justify-between gap-2 text-sm">
                <div>
                  <span className="font-semibold text-neutral-900">{item.name}</span>
                  {item.selectedPortion && item.selectedPortion !== 'Standard' && (
                    <span className="text-xs text-neutral-500 ml-1.5">
                      ({item.selectedPortion})
                    </span>
                  )}
                  {item.notes && (
                    <p className="text-xs text-neutral-600 mt-0.5">Note: {item.notes}</p>
                  )}
                </div>
                <span className="font-mono font-bold text-neutral-900 shrink-0">
                  × {item.quantity}
                </span>
              </div>
            ))}
          </div>

          {(order.specialInstructions || order.deliveryInstructions) && (
            <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg text-xs text-neutral-800">
              <span className="font-bold uppercase text-[10px] text-neutral-500 block mb-0.5">
                Special Instructions
              </span>
              <span>{order.specialInstructions || order.deliveryInstructions}</span>
            </div>
          )}

          <div className="flex items-center gap-1.5 text-xs text-neutral-500 pt-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Placed: {formatTime(order.createdAt)}</span>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-neutral-100">
          {isPlaced && (
            <button
              type="button"
              onClick={() => advanceFulfillmentStatus(order.id, 'ACCEPTED')}
              className="w-full py-2.5 px-4 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              ACCEPT ORDER
            </button>
          )}

          {isAccepted && (
            <button
              type="button"
              onClick={() => advanceFulfillmentStatus(order.id, 'PREPARING')}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              START PREPARING
            </button>
          )}

          {isPreparing && (
            <button
              type="button"
              onClick={() => advanceFulfillmentStatus(order.id, 'READY')}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              MARK READY
            </button>
          )}

          {isReady && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold text-center">
              {channel === 'OFFLINE'
                ? 'Food is ready. Waiting for Waiter to serve.'
                : 'Food is ready for delivery dispatch.'}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 min-h-[calc(100vh-80px)] text-neutral-900 font-sans">
      {/* Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 mb-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-800 flex items-center justify-center shrink-0">
            <ChefHat size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 tracking-tight">KITCHEN DISPLAY</h1>
            <p className="text-xs text-neutral-500">
              Kokan Kinara • Separate queues for Online Orders & Offline Dine-In Orders
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-center min-w-[76px]">
            <div className="text-lg font-bold text-neutral-900 font-mono">{countNew}</div>
            <div className="text-[11px] text-neutral-500 font-semibold uppercase">New</div>
          </div>
          <div className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-center min-w-[76px]">
            <div className="text-lg font-bold text-neutral-900 font-mono">{countPreparing}</div>
            <div className="text-[11px] text-neutral-500 font-semibold uppercase">Preparing</div>
          </div>
          <div className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-center min-w-[76px]">
            <div className="text-lg font-bold text-emerald-700 font-mono">{countReady}</div>
            <div className="text-[11px] text-emerald-700 font-semibold uppercase">Ready</div>
          </div>
        </div>
      </div>

      {/* Controls Bar: Channel View Mode + Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-1.5 bg-white border border-neutral-200 p-1 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setViewMode('SPLIT')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              viewMode === 'SPLIT'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            Both ({onlineOrders.length + offlineOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('ONLINE')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'ONLINE'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            <Truck size={13} /> Online Orders ({onlineOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('OFFLINE')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'OFFLINE'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            <UtensilsCrossed size={13} /> Offline Orders ({offlineOrders.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-neutral-200 p-1 rounded-lg w-fit">
          {[
            { id: 'ACTIVE', label: 'All Active' },
            { id: 'PLACED', label: 'New' },
            { id: 'PREPARING', label: 'Preparing' },
            { id: 'READY', label: 'Ready' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-neutral-900 text-white'
                  : 'text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {firebaseError && (
        <div className="mb-5 p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{firebaseError}</span>
        </div>
      )}

      {/* Two-Part Kitchen Dashboard */}
      <div
        className={`grid gap-6 ${
          viewMode === 'SPLIT' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* PART 1: ONLINE ORDERS */}
        {(viewMode === 'SPLIT' || viewMode === 'ONLINE') && (
          <section className="bg-white border border-neutral-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-neutral-800" />
                <h2 className="text-sm font-bold text-neutral-900 uppercase tracking-wide">
                  Online Orders (Delivery / Takeaway)
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-neutral-100 text-neutral-800 text-xs font-mono font-bold">
                {onlineOrders.length}
              </span>
            </div>

            {onlineOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-500">
                <CheckCircle2 className="w-7 h-7 text-neutral-300 mx-auto mb-2" />
                No live online orders.
              </div>
            ) : (
              <div
                className={`grid gap-4 ${
                  viewMode === 'ONLINE'
                    ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1'
                }`}
              >
                {onlineOrders.map((order) => renderTicketCard(order, 'ONLINE'))}
              </div>
            )}
          </section>
        )}

        {/* PART 2: OFFLINE DINE-IN ORDERS */}
        {(viewMode === 'SPLIT' || viewMode === 'OFFLINE') && (
          <section className="bg-white border border-neutral-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="w-4 h-4 text-neutral-800" />
                <h2 className="text-sm font-bold text-neutral-900 uppercase tracking-wide">
                  Offline Orders (Table Dine-In)
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-neutral-100 text-neutral-800 text-xs font-mono font-bold">
                {offlineOrders.length}
              </span>
            </div>

            {offlineOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-500">
                <CheckCircle2 className="w-7 h-7 text-neutral-300 mx-auto mb-2" />
                No live dine-in table orders.
              </div>
            ) : (
              <div
                className={`grid gap-4 ${
                  viewMode === 'OFFLINE'
                    ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1'
                }`}
              >
                {offlineOrders.map((order) => renderTicketCard(order, 'OFFLINE'))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
