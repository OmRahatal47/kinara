import React, { useState, useMemo } from 'react';
import { useRestaurant } from '../../context/RestaurantContext';
import { VegNonVegIcon } from '../Common/VegNonVegBadge';
import {
  UtensilsCrossed,
  Search,
  Plus,
  Trash2,
  Clock,
  Activity,
  PackageCheck,
  Calendar,
  Users,
  X,
  Layers,
  Check,
  HelpCircle,
  QrCode,
  Edit3,
  AlertCircle
} from 'lucide-react';
import ReceiptModal from '../Common/ReceiptModal';
import QRCodeModal from '../Common/QRCodeModal';

export default function SystemManager() {
  const {
    tables,
    menu,
    inventory,
    orders,
    reservations,
    staff,
    serviceRequests,
    systemLogs,
    diningSessions,
    firebaseError,
    toggleItemStock,
    advanceFulfillmentStatus,
    dispatchDeliveryOrder,
    markOrderDelivered,
    markTakeawayPickedUp,
    updateReservationStatus,
    updateTableStatus,
    resolveServiceRequest,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    updateInventoryStock,
    addStaffMember,
    updateStaffMember,
    toggleStaffStatus,
    deleteStaffMember,
    completeTableCleaning
  } = useRestaurant();

  const [activeTab, setActiveTab] = useState('overview');
  const [selectedTableForQR, setSelectedTableForQR] = useState(null);

  // Orders filter
  const [orderTableFilter, setOrderTableFilter] = useState('ALL');
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [orderSearch, setOrderSearch] = useState('');

  // Reservations filter & modals
  const [resFilter, setResFilter] = useState('ALL');
  const [assignTableModalRes, setAssignTableModalRes] = useState(null);
  const [targetAssignTableId, setTargetAssignTableId] = useState(tables[0]?.id || 'T1');
  const [rejectModalRes, setRejectModalRes] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [resActionError, setResActionError] = useState('');
  const [resSubmitting, setResSubmitting] = useState(false);

  // Menu Add / Edit modal
  const [menuCategoryFilter, setMenuCategoryFilter] = useState('All');
  const [menuSearch, setMenuSearch] = useState('');
  const [showDishModal, setShowDishModal] = useState(false);
  const [editingDish, setEditingDish] = useState(null);
  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState(200);
  const [dishCategory, setDishCategory] = useState('Thali Special');
  const [customCategory, setCustomCategory] = useState('');
  const [dishDesc, setDishDesc] = useState('');
  const [dishIsVeg, setDishIsVeg] = useState(true);
  const [dishStock, setDishStock] = useState(20);

  // Staff Add modal
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('kitchen');
  const [newStaffShift, setNewStaffShift] = useState('Full Day');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');

  // Receipt modal
  const [viewingReceiptOrder, setViewingReceiptOrder] = useState(null);

  const categories = useMemo(() => {
    return ['All', ...new Set(menu.map((item) => item.category))];
  }, [menu]);

  const stats = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => !['SERVED', 'COMPLETED', 'DELIVERED', 'PICKED_UP', 'CANCELLED'].includes(o.fulfillmentStatus || o.status)
    ).length;
    const occupiedTables = tables.filter((t) => t.status === 'occupied' || t.status === 'billed').length;
    const availableTables = tables.filter((t) => t.status === 'available').length;
    const totalReservations = reservations.filter((r) => !['CANCELLED', 'REJECTED'].includes(r.status)).length;
    const lowStockItems = menu.filter((m) => (m.stockCount || 0) <= 3 || !m.inStock).length;
    const pendingServiceCalls = serviceRequests.filter((s) => s.status === 'PENDING').length;

    return {
      activeOrders,
      occupiedTables,
      availableTables,
      totalReservations,
      lowStockItems,
      pendingServiceCalls
    };
  }, [orders, tables, reservations, menu, serviceRequests]);

  const filteredOrders = useMemo(() => {
    return (orders || [])
      .filter((order) => {
        if (orderTableFilter === 'ONLINE') {
          if (order.orderSource !== 'ONLINE_DELIVERY' && order.orderSource !== 'ONLINE_TAKEAWAY' && order.orderType !== 'delivery' && order.orderType !== 'takeaway') {
            return false;
          }
        } else if (orderTableFilter !== 'ALL') {
          if (String(order.tableId) !== orderTableFilter && String(order.tableNumber) !== orderTableFilter) {
            return false;
          }
        }
        const fStatus = order.fulfillmentStatus || order.status;
        if (orderStatusFilter !== 'ALL' && fStatus !== orderStatusFilter) {
          return false;
        }
        if (orderSearch.trim()) {
          const q = orderSearch.toLowerCase();
          const matchId = String(order.id).toLowerCase().includes(q);
          const matchTable = `table ${order.tableNumber || ''}`.toLowerCase().includes(q);
          return matchId || matchTable;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [orders, orderTableFilter, orderStatusFilter, orderSearch]);

  const filteredMenu = useMemo(() => {
    return menu.filter((dish) => {
      const matchCat = menuCategoryFilter === 'All' || dish.category === menuCategoryFilter;
      const q = menuSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        dish.name.toLowerCase().includes(q) ||
        dish.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [menu, menuCategoryFilter, menuSearch]);

  const filteredReservations = useMemo(() => {
    return (reservations || [])
      .filter((res) => resFilter === 'ALL' || res.status === resFilter)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [reservations, resFilter]);

  const openAddDishModal = () => {
    setEditingDish(null);
    setDishName('');
    setDishPrice(200);
    setDishCategory(categories.find((c) => c !== 'All') || 'Starters');
    setCustomCategory('');
    setDishDesc('');
    setDishIsVeg(true);
    setDishStock(20);
    setShowDishModal(true);
  };

  const openEditDishModal = (dish) => {
    setEditingDish(dish);
    setDishName(dish.name);
    setDishPrice(dish.price);
    setDishCategory(dish.category);
    setCustomCategory('');
    setDishDesc(dish.description || '');
    setDishIsVeg(Boolean(dish.isVeg));
    setDishStock(dish.stockCount ?? 20);
    setShowDishModal(true);
  };

  const handleDishSubmit = async (e) => {
    e.preventDefault();
    const finalCategory = customCategory.trim() || dishCategory;
    if (!dishName.trim() || !finalCategory) return;

    if (editingDish) {
      await updateMenuItem(editingDish.id, {
        name: dishName.trim(),
        category: finalCategory,
        price: Number(dishPrice),
        description: dishDesc.trim(),
        isVeg: dishIsVeg,
        stockCount: Number(dishStock),
        inStock: Number(dishStock) > 0
      });
    } else {
      await addMenuItem({
        name: dishName.trim(),
        category: finalCategory,
        price: Number(dishPrice),
        description: dishDesc.trim(),
        isVeg: dishIsVeg,
        stockCount: Number(dishStock)
      });
    }
    setShowDishModal(false);
  };

  const handleAddStaffSubmit = async (e) => {
    e.preventDefault();
    if (!newStaffName.trim()) return;
    await addStaffMember({
      name: newStaffName.trim(),
      role: newStaffRole,
      shift: newStaffShift,
      email: newStaffEmail.trim(),
      phone: newStaffPhone.trim()
    });
    setShowAddStaffModal(false);
    setNewStaffName('');
    setNewStaffEmail('');
    setNewStaffPhone('');
    setNewStaffShift('Full Day');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 min-h-[calc(100vh-80px)] text-neutral-900 font-sans">
      {/* Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">Manager Operations</h1>
          <p className="text-xs text-neutral-500">
            Kokan Kinara • Tables, QR codes, live orders, menu, inventory & staff
          </p>
        </div>
      </div>

      {firebaseError && (
        <div className="mb-5 p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{firebaseError}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex border-b border-neutral-200 mb-6 gap-1 sm:gap-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'orders', label: `Orders (${orders.length})` },
          { id: 'tables', label: `Tables (${tables.length})` },
          { id: 'menu', label: `Menu (${menu.length})` },
          { id: 'reservations', label: `Reservations (${reservations.length})` },
          { id: 'stock', label: `Inventory (${stats.lowStockItems} Low)` },
          { id: 'staff', label: `Staff (${staff.length})` },
          { id: 'support', label: `Service Requests (${stats.pendingServiceCalls})` },
          { id: 'logs', label: 'Audit Log' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 px-3 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'border-neutral-900 text-neutral-900'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium block">Active Orders</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                {stats.activeOrders}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium block">Occupied Tables</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                {stats.occupiedTables}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium block">Available Tables</span>
              <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono">
                {stats.availableTables}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium block">Reservations</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                {stats.totalReservations}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium block">Low Stock</span>
              <div className="text-2xl font-bold text-amber-700 mt-1 font-mono">
                {stats.lowStockItems}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium block">
                Pending Service Requests
              </span>
              <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono">
                {stats.pendingServiceCalls}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200 p-5">
            <h2 className="text-sm font-bold text-neutral-900 mb-3">Recent Live Orders</h2>
            {orders.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4">No orders yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                      <th className="p-2.5 font-semibold">Order ID</th>
                      <th className="p-2.5 font-semibold">Source / Table</th>
                      <th className="p-2.5 font-semibold">Items</th>
                      <th className="p-2.5 font-semibold">Status</th>
                      <th className="p-2.5 font-semibold">Payment</th>
                      <th className="p-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {orders.slice(0, 8).map((ord) => (
                      <tr key={ord.id}>
                        <td className="p-2.5 font-mono font-semibold">#{ord.id}</td>
                        <td className="p-2.5 font-semibold">
                          {ord.tableNumber
                            ? `Table ${ord.tableNumber}`
                            : ord.orderSource === 'ONLINE_TAKEAWAY'
                            ? 'Online Takeaway'
                            : 'Online Delivery'}
                        </td>
                        <td className="p-2.5 text-neutral-600">
                          {ord.items?.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                        </td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-800 text-[10px] font-bold uppercase">
                            {ord.fulfillmentStatus || ord.status}
                          </span>
                        </td>
                        <td className="p-2.5">
                          <span className="text-[11px] font-semibold">
                            {ord.paymentStatus || 'UNPAID'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          ₹{Number(ord.total || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDERS */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-neutral-200 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by Order ID..."
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-300 text-xs"
              />
            </div>

            <select
              value={orderTableFilter}
              onChange={(e) => setOrderTableFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-neutral-300 text-xs font-semibold bg-white"
            >
              <option value="ALL">All Orders</option>
              <option value="ONLINE">Online Orders</option>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  Table {t.number}
                </option>
              ))}
            </select>

            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-neutral-300 text-xs font-semibold bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="PLACED">PLACED</option>
              <option value="ACCEPTED">ACCEPTED</option>
              <option value="PREPARING">PREPARING</option>
              <option value="READY">READY</option>
              <option value="SERVED">SERVED</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
              No orders yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredOrders.map((order) => {
                const fStatus = order.fulfillmentStatus || order.status;
                const isDelivery = order.orderSource === 'ONLINE_DELIVERY' || order.orderType === 'delivery';
                const isTakeaway = order.orderSource === 'ONLINE_TAKEAWAY' || order.orderType === 'takeaway';
                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between pb-2 border-b border-neutral-100">
                        <div>
                          <div className="font-bold text-sm text-neutral-900">
                            {order.tableNumber || order.tableId
                              ? `Table ${order.tableNumber || order.tableId}`
                              : isDelivery
                              ? 'Online Delivery'
                              : 'Online Takeaway'}
                          </div>
                          <div className="font-mono text-xs text-neutral-500">#{order.id}</div>
                          {order.customerName && (
                            <div className="text-[11px] text-neutral-600">{order.customerName}</div>
                          )}
                          <div className="text-[11px] text-neutral-400">
                            {new Date(order.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </div>
                        </div>

                        <div className="text-right space-y-1">
                          <span className="inline-block px-2 py-0.5 rounded bg-neutral-100 text-neutral-800 text-[10px] font-bold uppercase">
                            {fStatus}
                          </span>
                          <div className="text-[11px] font-semibold text-neutral-600">
                            {order.paymentStatus || 'UNPAID'}
                          </div>
                        </div>
                      </div>

                      {isDelivery && order.deliveryAddress && (
                        <div className="p-2 bg-neutral-50 rounded border border-neutral-200 text-xs text-neutral-700">
                          Address: {order.deliveryAddress}
                        </div>
                      )}

                      <div className="divide-y divide-neutral-100 text-xs">
                        {order.items?.map((it, idx) => (
                          <div key={idx} className="py-1.5 flex justify-between">
                            <span>
                              {it.name} × {it.quantity}
                            </span>
                            <span className="font-mono text-neutral-600">
                              ₹{(Number(it.price) * Number(it.quantity)).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {order.specialInstructions && (
                        <div className="p-2 bg-neutral-50 rounded border border-neutral-200 text-xs text-neutral-600">
                          Note: {order.specialInstructions}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-neutral-100 space-y-2">
                      {isDelivery && fStatus === 'READY' && (
                        <button
                          type="button"
                          onClick={() => dispatchDeliveryOrder(order.id, 'Delivery Partner')}
                          className="w-full py-1.5 px-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          Dispatch for Delivery
                        </button>
                      )}
                      {isDelivery && fStatus === 'OUT_FOR_DELIVERY' && (
                        <button
                          type="button"
                          onClick={() => markOrderDelivered(order.id)}
                          className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Mark Delivered
                        </button>
                      )}
                      {isTakeaway && (fStatus === 'READY' || fStatus === 'READY_FOR_PICKUP') && (
                        <button
                          type="button"
                          onClick={() => markTakeawayPickedUp(order.id)}
                          className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Mark Picked Up
                        </button>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-sm text-neutral-900">
                          ₹{Number(order.total || 0).toFixed(2)}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingReceiptOrder(order)}
                            className="px-2.5 py-1 rounded border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold cursor-pointer"
                          >
                            View Bill
                          </button>
                          {!['CANCELLED', 'COMPLETED', 'DELIVERED', 'PICKED_UP'].includes(fStatus) && (
                            <button
                              type="button"
                              onClick={() =>
                                advanceFulfillmentStatus(order.id, 'CANCELLED', {
                                  log: `Order #${order.id} cancelled by Manager`
                                })
                              }
                              className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TABLES */}
      {activeTab === 'tables' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {tables.map((table) => {
            const activeSess = (diningSessions || []).find(
              (s) => s.tableId === table.id && s.status !== 'CLOSED'
            );
            const tableOrders = activeSess
              ? orders.filter((o) => o.diningSessionId === activeSess.id)
              : [];

            return (
              <div
                key={table.id}
                className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-base text-neutral-900">
                      Table {table.number}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                        table.status === 'occupied' || table.status === 'billed'
                          ? 'bg-rose-100 text-rose-800'
                          : table.status === 'reserved'
                          ? 'bg-amber-100 text-amber-800'
                          : table.status === 'cleaning'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {table.status}
                    </span>
                  </div>

                  <div className="text-xs text-neutral-500">
                    <p>
                      {table.section} • Capacity: {table.capacity}
                    </p>
                  </div>

                  {activeSess ? (
                    <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200 text-xs space-y-1">
                      <div className="flex justify-between font-semibold text-neutral-900">
                        <span>{activeSess.customerName}</span>
                        <span>{tableOrders.length} orders</span>
                      </div>
                      <div className="flex justify-between text-neutral-600">
                        <span>Session: {activeSess.status}</span>
                        <span className="font-mono font-bold">
                          ₹{Number(activeSess.total || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-100 text-xs text-neutral-400">
                      No active dining session.
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() => setSelectedTableForQR(table)}
                    className="w-full py-2 px-3 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode size={14} />
                    <span>Generate / View QR</span>
                  </button>

                  {table.status === 'cleaning' ? (
                    <button
                      type="button"
                      onClick={() => completeTableCleaning(table.id)}
                      className="w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Mark Available
                    </button>
                  ) : (
                    <select
                      value={table.status}
                      onChange={(e) => updateTableStatus(table.id, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold bg-white"
                    >
                      <option value="available">Available</option>
                      <option value="occupied">Occupied</option>
                      <option value="reserved">Reserved</option>
                      <option value="cleaning">Cleaning</option>
                    </select>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MENU MANAGEMENT */}
      {activeTab === 'menu' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search menu items..."
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-300 text-xs"
                />
              </div>

              <select
                value={menuCategoryFilter}
                onChange={(e) => setMenuCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-neutral-300 text-xs font-semibold bg-white"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={openAddDishModal}
              className="bg-neutral-900 hover:bg-neutral-800 text-white font-semibold px-4 py-2 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Menu Item
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMenu.map((dish) => (
              <div
                key={dish.id}
                className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={dish.image || '/foods/image.png'}
                    alt={dish.name}
                    className="w-14 h-14 rounded-lg object-cover shrink-0 border border-neutral-200"
                    onError={(e) => {
                      e.target.src = '/foods/image.png';
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <VegNonVegIcon isVeg={dish.isVeg} size={12} />
                      <h4 className="font-bold text-sm text-neutral-900 truncate">{dish.name}</h4>
                    </div>
                    <p className="text-xs text-neutral-500">
                      {dish.category} • <strong className="text-neutral-900">₹{dish.price}</strong>
                    </p>
                    <p className="text-[11px] text-neutral-400 mt-0.5 line-clamp-1">
                      {dish.description}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleItemStock(dish.id)}
                    className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                      dish.inStock
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {dish.inStock ? `In Stock (${dish.stockCount})` : 'Out of Stock'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditDishModal(dish)}
                      className="px-2.5 py-1 rounded border border-neutral-200 hover:bg-neutral-100 text-neutral-700 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMenuItem(dish.id)}
                      className="p-1.5 rounded border border-neutral-200 hover:bg-rose-50 text-neutral-400 hover:text-rose-600 cursor-pointer"
                      title="Remove item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RESERVATIONS */}
      {activeTab === 'reservations' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-neutral-900">Reservations</h2>
            <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg">
              {['ALL', 'PENDING', 'CONFIRMED', 'CHECKED_IN', 'REJECTED'].map((st) => (
                <button
                  type="button"
                  key={st}
                  onClick={() => setResFilter(st)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                    resFilter === st
                      ? 'bg-white text-neutral-900 shadow-2xs'
                      : 'text-neutral-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {filteredReservations.length === 0 ? (
            <div className="bg-white rounded-xl border border-neutral-200 p-12 text-center text-xs text-neutral-500">
              No reservations.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredReservations.map((res) => (
                <div
                  key={res.id}
                  className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-neutral-500">#{res.id}</span>
                    <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-800 text-[10px] font-bold uppercase">
                      {res.status}
                    </span>
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-neutral-900">{res.customerName}</h4>
                    <p className="text-xs text-neutral-500">{res.customerPhone}</p>
                  </div>
                  <div className="bg-neutral-50 rounded-lg p-2.5 text-xs space-y-1 text-neutral-700">
                    <div className="flex justify-between">
                      <span>Date & Time:</span>
                      <span className="font-semibold">
                        {res.reservationDate} at {res.timeSlot}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Guests:</span>
                      <span className="font-semibold">{res.guestCount}</span>
                    </div>
                    {res.tableNumber && (
                      <div className="flex justify-between font-semibold text-emerald-700">
                        <span>Assigned Table:</span>
                        <span>Table {res.tableNumber}</span>
                      </div>
                    )}
                    {res.seatingPreference && (
                      <div className="flex justify-between text-neutral-500">
                        <span>Seating:</span>
                        <span>{res.seatingPreference}</span>
                      </div>
                    )}
                    {res.specialRequests && (
                      <p className="pt-1 border-t border-neutral-200 text-neutral-600 italic">
                        "{res.specialRequests}"
                      </p>
                    )}
                  </div>

                  {res.status === 'PENDING' && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100">
                      <button
                        type="button"
                        onClick={() => {
                          setResActionError('');
                          setAssignTableModalRes(res);
                          setTargetAssignTableId(res.assignedTableId || tables[0]?.id || 'T1');
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-1.5 rounded-lg text-xs cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResActionError('');
                          setRejectModalRes(res);
                        }}
                        className="bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold py-1.5 rounded-lg text-xs cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {res.status === 'CONFIRMED' && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100">
                      <button
                        type="button"
                        onClick={() => {
                          setResActionError('');
                          setAssignTableModalRes(res);
                          setTargetAssignTableId(res.assignedTableId || tables[0]?.id || 'T1');
                        }}
                        className="bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-semibold py-1.5 rounded-lg text-xs cursor-pointer"
                      >
                        Reassign Table
                      </button>
                      <button
                        type="button"
                        onClick={() => updateReservationStatus(res.id, 'CANCELLED', { cancelReason: 'Cancelled by manager' })}
                        className="bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold py-1.5 rounded-lg text-xs cursor-pointer"
                      >
                        Cancel Booking
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* INVENTORY */}
      {activeTab === 'stock' && (
        <div className="space-y-6">
          <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Menu Stock Inventory</h2>
              <p className="text-xs text-neutral-500">
                Live portion counts and item availability.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                    <th className="p-3 font-semibold">Item</th>
                    <th className="p-3 font-semibold">Category</th>
                    <th className="p-3 font-semibold">Price</th>
                    <th className="p-3 font-semibold">Portions</th>
                    <th className="p-3 font-semibold">Status</th>
                    <th className="p-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {menu.map((dish) => (
                    <tr key={dish.id}>
                      <td className="p-3 font-semibold text-neutral-900">{dish.name}</td>
                      <td className="p-3 text-neutral-500">{dish.category}</td>
                      <td className="p-3 font-mono">₹{dish.price}</td>
                      <td className="p-3 font-mono font-bold">{dish.stockCount}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            dish.inStock
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {dish.inStock ? 'In Stock' : 'Out of Stock'}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleItemStock(dish.id)}
                          className="px-2.5 py-1 rounded border border-neutral-200 hover:bg-neutral-100 font-semibold cursor-pointer"
                        >
                          {dish.inStock ? 'Mark Out of Stock' : 'Restock'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Ingredient Inventory</h2>
              <p className="text-xs text-neutral-500">
                Raw kitchen ingredients automatically deducted on completed/ready orders.
              </p>
            </div>
            {!inventory || inventory.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4">No ingredient records loaded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                      <th className="p-3 font-semibold">Ingredient</th>
                      <th className="p-3 font-semibold">Current Stock</th>
                      <th className="p-3 font-semibold">Min Threshold</th>
                      <th className="p-3 font-semibold">Status</th>
                      <th className="p-3 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {inventory.map((ing) => {
                      const isLow = Number(ing.stockQuantity || 0) <= Number(ing.minThreshold || 0);
                      return (
                        <tr key={ing.id}>
                          <td className="p-3 font-semibold text-neutral-900">{ing.name}</td>
                          <td className="p-3 font-mono font-bold">
                            {ing.stockQuantity} {ing.unit || 'g'}
                          </td>
                          <td className="p-3 font-mono text-neutral-500">
                            {ing.minThreshold || 0} {ing.unit || 'g'}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isLow
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {isLow ? 'Low Stock' : 'Healthy'}
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                updateInventoryStock({
                                  ingredientId: ing.id,
                                  stockQuantity: Number(ing.stockQuantity || 0) + 5000
                                })
                              }
                              className="px-2.5 py-1 rounded border border-neutral-200 hover:bg-neutral-100 font-semibold cursor-pointer"
                            >
                              +5000 {ing.unit || 'g'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STAFF */}
      {activeTab === 'staff' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-neutral-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Staff Roster</h2>
              <p className="text-xs text-neutral-500">Registered staff members.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddStaffModal(true)}
              className="bg-neutral-900 hover:bg-neutral-800 text-white font-semibold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Staff
            </button>
          </div>

          {staff.length === 0 ? (
            <div className="bg-white p-12 rounded-xl border border-neutral-200 text-center text-xs text-neutral-500">
              No staff members added.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {staff.map((member) => (
                <div
                  key={member.id}
                  className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-bold text-sm text-neutral-900">{member.name}</h4>
                      <span className="text-[11px] font-semibold uppercase text-neutral-500">
                        {member.role}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleStaffStatus(member.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                          member.status === 'active' || member.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-neutral-200 text-neutral-600'
                        }`}
                      >
                        {member.status || (member.isActive ? 'active' : 'inactive')}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteStaffMember(member.id)}
                        className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-xs text-neutral-500 space-y-0.5">
                    {member.email && <p>Email: {member.email}</p>}
                    {member.phone && <p>Phone: {member.phone}</p>}
                    {member.shift && <p>Shift: {member.shift}</p>}
                  </div>
                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs">
                    <span className="text-neutral-500">Role:</span>
                    <select
                      value={member.role}
                      onChange={(e) => updateStaffMember(member.id, { role: e.target.value })}
                      className="px-2 py-1 rounded border border-neutral-300 text-xs font-semibold bg-white"
                    >
                      <option value="kitchen">Chef / Kitchen</option>
                      <option value="waiter">Waiter</option>
                      <option value="cashier">Cashier</option>
                      <option value="manager">Manager</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SERVICE REQUESTS */}
      {activeTab === 'support' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-neutral-900">Service Requests</h2>
          {serviceRequests.length === 0 ? (
            <div className="text-center py-10 text-xs text-neutral-500">
              No service requests yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {serviceRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs bg-white px-2 py-0.5 rounded border border-neutral-200">
                        Table {req.tableNumber || req.tableId}
                      </span>
                      <span className="font-bold text-xs text-amber-800 uppercase">{req.type}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                          req.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600 mt-1">{req.details || req.description}</p>
                  </div>

                  {req.status === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => resolveServiceRequest(req.id)}
                      className="bg-neutral-900 hover:bg-neutral-800 text-white font-semibold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AUDIT LOG */}
      {activeTab === 'logs' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-neutral-900">Audit Log</h2>
          {systemLogs.length === 0 ? (
            <div className="text-center py-10 text-xs text-neutral-500">
              No audit logs yet.
            </div>
          ) : (
            <div className="space-y-2">
              {systemLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-lg bg-neutral-50 border border-neutral-100 text-xs flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="font-bold text-neutral-900 mr-2">[{log.sender}]</span>
                    <span className="text-neutral-700">{log.message}</span>
                  </div>
                  <span className="text-[11px] text-neutral-400 font-mono shrink-0">
                    {log.time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT DISH MODAL */}
      {showDishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleDishSubmit}
            className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-neutral-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-neutral-900">
                {editingDish ? 'Edit Menu Item' : 'Add Menu Item'}
              </h3>
              <button
                type="button"
                onClick={() => setShowDishModal(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Item Name *
              </label>
              <input
                type="text"
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Category *
                </label>
                <select
                  value={dishCategory}
                  onChange={(e) => setDishCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm bg-white"
                >
                  {categories
                    .filter((c) => c !== 'All')
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Price (₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  value={dishPrice}
                  onChange={(e) => setDishPrice(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Or New Category Name (optional)
              </label>
              <input
                type="text"
                placeholder="Leave blank to use selected category"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Description
              </label>
              <textarea
                rows="2"
                value={dishDesc}
                onChange={(e) => setDishDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={dishIsVeg}
                  onChange={(e) => setDishIsVeg(e.target.checked)}
                />
                <span>Vegetarian</span>
              </label>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-neutral-700">Stock:</span>
                <input
                  type="number"
                  min="0"
                  value={dishStock}
                  onChange={(e) => setDishStock(e.target.value)}
                  className="w-20 px-2 py-1 rounded-lg border border-neutral-300 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDishModal(false)}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg cursor-pointer"
              >
                {editingDish ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD STAFF MODAL */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleAddStaffSubmit}
            className="bg-white rounded-xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-neutral-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-neutral-900">Add Staff Member</h3>
              <button
                type="button"
                onClick={() => setShowAddStaffModal(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Full Name *</label>
              <input
                type="text"
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Role *</label>
              <select
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm bg-white"
              >
                <option value="kitchen">Chef / Kitchen</option>
                <option value="waiter">Waiter</option>
                <option value="cashier">Cashier</option>
                <option value="manager">Manager</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Shift</label>
              <select
                value={newStaffShift}
                onChange={(e) => setNewStaffShift(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm bg-white"
              >
                <option value="Full Day">Full Day</option>
                <option value="Morning Shift">Morning Shift</option>
                <option value="Evening Shift">Evening Shift</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Email</label>
              <input
                type="email"
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Phone</label>
              <input
                type="tel"
                value={newStaffPhone}
                onChange={(e) => setNewStaffPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddStaffModal(false)}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg cursor-pointer"
              >
                Add Staff
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ASSIGN TABLE MODAL */}
      {assignTableModalRes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setResActionError('');
              setResSubmitting(true);
              const res = await updateReservationStatus(assignTableModalRes.id, 'CONFIRMED', {
                assignedTableId: targetAssignTableId
              });
              setResSubmitting(false);
              if (res?.success) {
                setAssignTableModalRes(null);
              } else {
                setResActionError(res?.error || 'Could not confirm reservation.');
              }
            }}
            className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-neutral-200"
          >
            <h3 className="font-bold text-sm text-neutral-900">
              {assignTableModalRes.status === 'CONFIRMED' ? 'Reassign Table' : 'Confirm Reservation'} #{assignTableModalRes.id}
            </h3>
            {resActionError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {resActionError}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Assign Table
              </label>
              <select
                value={targetAssignTableId}
                onChange={(e) => setTargetAssignTableId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm bg-white"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    Table {t.number} ({t.status} • {t.capacity} seats)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setResActionError('');
                  setAssignTableModalRes(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resSubmitting}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {resSubmitting ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REJECT RESERVATION MODAL */}
      {rejectModalRes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setResActionError('');
              setResSubmitting(true);
              const res = await updateReservationStatus(rejectModalRes.id, 'REJECTED', {
                rejectionReason
              });
              setResSubmitting(false);
              if (res?.success) {
                setRejectModalRes(null);
                setRejectionReason('');
              } else {
                setResActionError(res?.error || 'Could not reject reservation.');
              }
            }}
            className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-neutral-200"
          >
            <h3 className="font-bold text-sm text-neutral-900">
              Reject Reservation #{rejectModalRes.id}
            </h3>
            {resActionError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {resActionError}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Reason *</label>
              <textarea
                rows="3"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setResActionError('');
                  setRejectModalRes(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resSubmitting}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {resSubmitting ? 'Saving...' : 'Reject'}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedTableForQR && (
        <QRCodeModal table={selectedTableForQR} onClose={() => setSelectedTableForQR(null)} />
      )}

      {viewingReceiptOrder && (
        <ReceiptModal order={viewingReceiptOrder} onClose={() => setViewingReceiptOrder(null)} />
      )}
    </div>
  );
}
