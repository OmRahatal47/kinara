import React, { useState, useMemo, useEffect } from 'react';
import { useRestaurant } from '../../context/RestaurantContext';
import VegNonVegBadge, { VegNonVegIcon } from '../Common/VegNonVegBadge';
import CustomizationModal from './CustomizationModal';
import {
  UtensilsCrossed,
  Search,
  CheckCircle2,
  Plus,
  Minus,
  ChevronDown,
  ChevronUp,
  Bell,
  GlassWater,
  Receipt,
  Check,
  QrCode,
  ArrowRight,
  AlertCircle
} from 'lucide-react';

export default function DineInQRPortal({ tableIdParam, tokenParam, onNavigateHome }) {
  const {
    menu,
    orders,
    diningSessions,
    firebaseError,
    qrSessionContext,
    ensureDiningSessionForTable,
    createDineInQROrder,
    requestBillForSession,
    generateSessionBill,
    createServiceRequest
  } = useRestaurant();

  const [currentTableId, setCurrentTableId] = useState(() => {
    if (tableIdParam) return tableIdParam;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('table') || '';
    }
    return '';
  });

  const [currentToken, setCurrentToken] = useState(() => {
    if (tokenParam) return tokenParam;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('token') || '';
    }
    return '';
  });

  const [activeTab, setActiveTab] = useState('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [dietFilter, setDietFilter] = useState('ALL');

  const [roundCart, setRoundCart] = useState([]);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [guestNameInput, setGuestNameInput] = useState('');
  const [isCartSheetOpen, setIsCartSheetOpen] = useState(false);
  const [orderPlacing, setOrderPlacing] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderSuccessMessage, setOrderSuccessMessage] = useState('');
  const [customizingDish, setCustomizingDish] = useState(null);

  const [serviceMessage, setServiceMessage] = useState('');
  const [sessionInitializing, setSessionInitializing] = useState(() =>
    Boolean(currentTableId && currentToken)
  );

  useEffect(() => {
    if (tableIdParam) setCurrentTableId(tableIdParam);
    if (tokenParam) setCurrentToken(tokenParam);
  }, [tableIdParam, tokenParam]);

  // Automatically validate Table + QR token and open/reuse atomic dining session via backend
  useEffect(() => {
    if (!currentTableId || !currentToken) {
      setSessionInitializing(false);
      return;
    }

    let cancelled = false;
    setSessionInitializing(true);
    ensureDiningSessionForTable(currentTableId, currentToken).finally(() => {
      if (!cancelled) setSessionInitializing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [currentTableId, currentToken, ensureDiningSessionForTable]);

  const activeTable = qrSessionContext.validated ? qrSessionContext.table : null;
  const activeSession = useMemo(() => {
    if (!qrSessionContext.validated || !qrSessionContext.sessionId) return null;
    return diningSessions.find((s) => s.id === qrSessionContext.sessionId) || null;
  }, [diningSessions, qrSessionContext]);

  const categories = useMemo(() => {
    return ['All', ...new Set(menu.map((item) => item.category))];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    return menu.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.description || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
      const isVeg = item.isVeg !== undefined ? Boolean(item.isVeg) : item.dietary === 'Veg';
      const matchesDiet =
        dietFilter === 'ALL' ||
        (dietFilter === 'VEG' && isVeg) ||
        (dietFilter === 'NON_VEG' && !isVeg);
      return matchesSearch && matchesCategory && matchesDiet;
    });
  }, [menu, searchQuery, selectedCategory, dietFilter]);

  const sessionOrders = useMemo(() => {
    if (!activeSession) return [];
    return (orders || [])
      .filter((o) => o.diningSessionId === activeSession.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [orders, activeSession]);

  const cartSubtotal = useMemo(() => {
    return roundCart.reduce(
      (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
      0
    );
  }, [roundCart]);

  const cartCount = useMemo(() => {
    return roundCart.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
  }, [roundCart]);

  const handleAddToCart = (dish, quantity = 1, notes = '', selectedPortion = null, customPrice = null) => {
    const price = customPrice !== null ? customPrice : dish.price;
    const portion = selectedPortion || 'Standard';
    const cartKey = `${dish.id}-${portion}`;

    setRoundCart((prev) => {
      const existingIdx = prev.findIndex((item) => item.cartKey === cartKey);
      if (existingIdx > -1) {
        const updated = [...prev];
        updated[existingIdx].quantity += quantity;
        if (notes) updated[existingIdx].notes = notes;
        return updated;
      }
      return [
        ...prev,
        {
          ...dish,
          isVeg: dish.isVeg !== undefined ? Boolean(dish.isVeg) : dish.dietary === 'Veg',
          cartKey,
          price,
          selectedPortion: portion,
          quantity,
          notes
        }
      ];
    });
    setCustomizingDish(null);
  };

  const handleUpdateCartQuantity = (cartKey, delta) => {
    setRoundCart((prev) =>
      prev
        .map((item) => {
          if (item.cartKey === cartKey) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const handlePlaceRoundOrder = async () => {
    if (roundCart.length === 0 || !activeTable) return;
    setOrderError('');
    setOrderPlacing(true);

    const result = await createDineInQROrder({
      tableId: activeTable.id,
      qrToken: currentToken,
      items: roundCart,
      specialInstructions,
      customerName: guestNameInput.trim() || `Table ${activeTable.number} Guest`
    });

    setOrderPlacing(false);
    if (result?.success) {
      setRoundCart([]);
      setSpecialInstructions('');
      setIsCartSheetOpen(false);
      setOrderSuccessMessage(`Order #${result.order.id} placed for Table ${activeTable.number}.`);
      setActiveTab('orders');
      setTimeout(() => setOrderSuccessMessage(''), 5000);
    } else {
      setOrderError(result?.error || 'Failed to place order. Please try again.');
    }
  };

  const handleTriggerServiceCall = async (type, details = '') => {
    if (!activeTable) return;
    const res = await createServiceRequest({
      tableId: activeTable.id,
      tableNumber: activeTable.number,
      type,
      details: details || `Table ${activeTable.number} requested ${type}`
    });
    if (res?.success) {
      setServiceMessage(`${type} request sent to staff.`);
      setTimeout(() => setServiceMessage(''), 4000);
    } else {
      setOrderError(res?.error || 'Could not send request.');
    }
  };

  const handleRequestFinalBill = async () => {
    if (!activeSession) return;
    const res = await requestBillForSession(activeSession.id);
    if (res?.success) {
      setServiceMessage('Bill requested. Staff will bring your bill shortly.');
      setTimeout(() => setServiceMessage(''), 5000);
    } else {
      setOrderError(res?.error || 'Could not request bill.');
    }
  };

  if (sessionInitializing && !qrSessionContext.validated && !qrSessionContext.error) {
    return (
      <div className="min-h-screen bg-neutral-50 text-neutral-700 flex items-center justify-center p-4 text-sm font-medium">
        Connecting to Table QR session...
      </div>
    );
  }

  // Invalid or Missing QR Code State (No Demo/Testing Controls)
  if (!qrSessionContext.validated || !activeTable) {
    const isMissingParams = !currentTableId && !currentToken;
    const isConnectionIssue =
      qrSessionContext.error && !qrSessionContext.error.includes('Invalid table QR code');
    return (
      <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-xl p-6 border border-neutral-200 shadow-sm text-center space-y-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto border ${
              isMissingParams
                ? 'bg-neutral-100 text-neutral-800 border-neutral-200'
                : 'bg-rose-50 text-rose-600 border-rose-200'
            }`}
          >
            <QrCode className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-neutral-900">Kokan Kinara</h1>
            <h2
              className={`text-base font-semibold ${
                isMissingParams ? 'text-neutral-900' : 'text-rose-700'
              }`}
            >
              {isConnectionIssue
                ? qrSessionContext.error
                : isMissingParams
                  ? 'Scan Your Table QR Code'
                  : 'Invalid table QR code.'}
            </h2>
            <p className="text-xs text-neutral-500">
              {isConnectionIssue
                ? 'Please verify backend connectivity or try scanning again.'
                : isMissingParams
                  ? 'Point your phone camera at the QR code placed on your dining table to open the menu and send orders directly to our kitchen.'
                  : 'Please scan the official QR code placed on your dining table to open the menu.'}
            </p>
          </div>
          {onNavigateHome && (
            <button
              type="button"
              onClick={onNavigateHome}
              className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Return Home
            </button>
          )}
        </div>
      </div>
    );
  }

  const consolidatedBill = activeSession ? generateSessionBill(activeSession.id) : null;

  const getOrderStepIndex = (status) => {
    if (status === 'SERVED' || status === 'COMPLETED') return 3;
    if (status === 'READY' || status === 'ORDER_READY') return 2;
    if (status === 'PREPARING' || status === 'KITCHEN_PREPARING') return 1;
    return 0; // PLACED or ACCEPTED
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 pb-28 font-sans">
      {/* Clean Header Identifying Restaurant & Table */}
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-neutral-900 leading-tight">
              Kokan Kinara
            </h1>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="inline-block px-2 py-0.5 rounded bg-neutral-900 text-white text-xs font-bold">
                Table {activeTable.number}
              </span>
              <span className="text-xs text-neutral-500">{activeTable.section}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg border border-neutral-200 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                activeTab === 'menu'
                  ? 'bg-white text-neutral-900 shadow-2xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-white text-neutral-900 shadow-2xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Orders {sessionOrders.length > 0 && `(${sessionOrders.length})`}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bill')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                activeTab === 'bill'
                  ? 'bg-white text-neutral-900 shadow-2xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Bill
            </button>
          </div>
        </div>

        {firebaseError && (
          <div className="mt-2 max-w-3xl mx-auto p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{firebaseError}</span>
          </div>
        )}

        {serviceMessage && (
          <div className="mt-2 max-w-3xl mx-auto p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-lg flex items-center justify-between">
            <span>{serviceMessage}</span>
            <Check className="w-4 h-4 shrink-0" />
          </div>
        )}

        {orderSuccessMessage && (
          <div className="mt-2 max-w-3xl mx-auto p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-lg flex items-center justify-between">
            <span>{orderSuccessMessage}</span>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          </div>
        )}

        {orderError && (
          <div className="mt-2 max-w-3xl mx-auto p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium rounded-lg">
            {orderError}
          </div>
        )}
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* Quick Table Service Bar */}
        <section className="bg-white p-3 rounded-lg border border-neutral-200">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => handleTriggerServiceCall('WATER', `Table ${activeTable.number} requested water`)}
              className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-neutral-50 hover:bg-neutral-100 text-neutral-800 border border-neutral-200 text-center cursor-pointer"
            >
              <GlassWater className="w-4 h-4 text-neutral-600 mb-1" />
              <span className="text-[11px] font-semibold">Water</span>
            </button>
            <button
              type="button"
              onClick={() => handleTriggerServiceCall('CUTLERY', `Table ${activeTable.number} requested cutlery`)}
              className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-neutral-50 hover:bg-neutral-100 text-neutral-800 border border-neutral-200 text-center cursor-pointer"
            >
              <UtensilsCrossed className="w-4 h-4 text-neutral-600 mb-1" />
              <span className="text-[11px] font-semibold">Cutlery</span>
            </button>
            <button
              type="button"
              onClick={() => handleTriggerServiceCall('WAITER', `Table ${activeTable.number} requested waiter`)}
              className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-neutral-50 hover:bg-neutral-100 text-neutral-800 border border-neutral-200 text-center cursor-pointer"
            >
              <Bell className="w-4 h-4 text-neutral-600 mb-1" />
              <span className="text-[11px] font-semibold">Call Waiter</span>
            </button>
            <button
              type="button"
              onClick={handleRequestFinalBill}
              disabled={!activeSession || activeSession.status === 'BILL_REQUESTED' || activeSession.status === 'CLOSED'}
              className={`flex flex-col items-center justify-center py-2 px-1 rounded-lg border text-center cursor-pointer disabled:opacity-60 ${
                activeSession?.status === 'BILL_REQUESTED'
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200 text-neutral-800'
              }`}
            >
              <Receipt className="w-4 h-4 text-neutral-600 mb-1" />
              <span className="text-[11px] font-semibold">
                {activeSession?.status === 'BILL_REQUESTED' ? 'Bill Requested' : 'Get Bill'}
              </span>
            </button>
          </div>
        </section>

        {/* TAB 1: MENU */}
        {activeTab === 'menu' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Search menu items..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-neutral-200 bg-white text-sm focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <div className="flex items-center bg-white border border-neutral-200 rounded-lg p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDietFilter('ALL')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      dietFilter === 'ALL' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietFilter('VEG')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer ${
                      dietFilter === 'VEG' ? 'bg-emerald-600 text-white' : 'text-emerald-700'
                    }`}
                  >
                    <VegNonVegIcon isVeg={true} size={11} /> Veg
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietFilter('NON_VEG')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer ${
                      dietFilter === 'NON_VEG' ? 'bg-rose-600 text-white' : 'text-rose-700'
                    }`}
                  >
                    <VegNonVegIcon isVeg={false} size={11} /> Non-Veg
                  </button>
                </div>

                <div className="h-4 w-px bg-neutral-200 shrink-0" />

                {categories.map((cat) => (
                  <button
                    type="button"
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                      selectedCategory === cat
                        ? 'bg-neutral-900 text-white border-neutral-900'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {filteredMenu.length === 0 ? (
              <div className="bg-white p-8 rounded-lg border border-neutral-200 text-center text-xs text-neutral-500">
                No menu items match your search.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredMenu.map((dish) => {
                  const isVeg = dish.isVeg !== undefined ? Boolean(dish.isVeg) : dish.dietary === 'Veg';
                  const inCartItem = roundCart.find((i) => i.id === dish.id);

                  return (
                    <div
                      key={dish.id}
                      className="bg-white rounded-lg border border-neutral-200 p-3.5 flex gap-3 justify-between"
                    >
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <VegNonVegBadge isVeg={isVeg} size="sm" showLabel={false} />
                          <h3 className="font-semibold text-sm text-neutral-900">{dish.name}</h3>
                        </div>
                        <div className="text-sm font-bold text-neutral-900">₹{dish.price}</div>
                        <p className="text-xs text-neutral-500 line-clamp-2">{dish.description}</p>
                        <div className="flex items-center gap-2 pt-1 text-[11px] text-neutral-500">
                          <span>{dish.category}</span>
                          {!dish.inStock && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-[10px]">
                              Out of Stock
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="w-24 shrink-0 flex flex-col items-center justify-between">
                        <div className="w-24 h-20 rounded-lg overflow-hidden bg-neutral-100 border border-neutral-200">
                          <img
                            src={dish.image || '/foods/image.png'}
                            alt={dish.name}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.target.src = '/foods/image.png';
                            }}
                          />
                        </div>

                        {dish.inStock ? (
                          inCartItem ? (
                            <div className="flex items-center justify-between w-full mt-2 bg-neutral-900 text-white rounded-lg px-2 py-1 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() => handleUpdateCartQuantity(inCartItem.cartKey, -1)}
                                className="p-0.5 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span>{inCartItem.quantity}</span>
                              <button
                                type="button"
                                onClick={() => handleUpdateCartQuantity(inCartItem.cartKey, 1)}
                                className="p-0.5 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCustomizingDish(dish)}
                              className="mt-2 w-full py-1.5 px-2 bg-white hover:bg-neutral-50 text-neutral-900 border border-neutral-300 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" /> Add
                            </button>
                          )
                        ) : (
                          <span className="mt-2 text-[11px] text-neutral-400 font-semibold">
                            Unavailable
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: LIVE ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-lg border border-neutral-200 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-sm text-neutral-900">
                  Table {activeTable.number} Orders
                </h2>
                <p className="text-xs text-neutral-500">
                  Live order status from kitchen to your table.
                </p>
              </div>
              <span className="px-2.5 py-1 bg-neutral-100 text-neutral-700 text-xs font-semibold rounded border border-neutral-200">
                {sessionOrders.length} {sessionOrders.length === 1 ? 'Order' : 'Orders'}
              </span>
            </div>

            {sessionInitializing && sessionOrders.length === 0 ? (
              <div className="bg-white p-8 rounded-lg border border-neutral-200 text-center text-xs text-neutral-500">
                Connecting table session...
              </div>
            ) : sessionOrders.length === 0 ? (
              <div className="bg-white p-10 rounded-lg border border-neutral-200 text-center space-y-3">
                <h3 className="font-semibold text-sm text-neutral-900">No orders yet.</h3>
                <p className="text-xs text-neutral-500">
                  Add items from the menu to place your first order for Table {activeTable.number}.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('menu')}
                  className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  View Menu
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {sessionOrders.map((ord, idx) => {
                  const fStatus = ord.fulfillmentStatus || ord.status;
                  const stepIdx = getOrderStepIndex(fStatus);
                  const isReady = fStatus === 'READY' || fStatus === 'ORDER_READY';
                  const steps = ['Order Placed', 'Preparing', 'Ready', 'Served'];

                  return (
                    <div
                      key={ord.id}
                      className="bg-white rounded-lg border border-neutral-200 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm text-neutral-900">
                              #{ord.id}
                            </span>
                            <span className="text-xs text-neutral-500">
                              Round {sessionOrders.length - idx}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-500">
                            Placed: {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase ${
                            fStatus === 'SERVED' || fStatus === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : isReady
                              ? 'bg-amber-100 text-amber-800'
                              : fStatus === 'PREPARING' || fStatus === 'ACCEPTED'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-neutral-100 text-neutral-800'
                          }`}
                        >
                          {fStatus === 'ACCEPTED' ? 'Accepted' : fStatus}
                        </span>
                      </div>

                      {isReady && (
                        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                          Your order is ready.
                        </div>
                      )}

                      {/* 4-Step Progress Tracker */}
                      <div className="grid grid-cols-4 gap-1 pt-1">
                        {steps.map((label, sIdx) => {
                          const completed = sIdx <= stepIdx;
                          return (
                            <div key={label} className="text-center">
                              <div
                                className={`h-1.5 rounded-full mb-1 ${
                                  completed ? 'bg-neutral-900' : 'bg-neutral-200'
                                }`}
                              />
                              <span
                                className={`text-[10px] font-semibold ${
                                  completed ? 'text-neutral-900' : 'text-neutral-400'
                                }`}
                              >
                                {label}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="divide-y divide-neutral-100 text-xs pt-1">
                        {ord.items?.map((it, i) => (
                          <div key={i} className="py-1.5 flex items-start justify-between gap-2">
                            <div>
                              <span className="font-semibold text-neutral-900">
                                {it.name} × {it.quantity}
                              </span>
                              {it.selectedPortion && it.selectedPortion !== 'Standard' && (
                                <span className="text-[11px] text-neutral-500 ml-1">
                                  ({it.selectedPortion})
                                </span>
                              )}
                              {it.notes && (
                                <p className="text-[11px] text-neutral-500">Note: {it.notes}</p>
                              )}
                            </div>
                            <span className="font-semibold text-neutral-900">
                              ₹{(Number(it.price) * Number(it.quantity)).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {ord.specialInstructions && (
                        <div className="p-2 bg-neutral-50 rounded border border-neutral-200 text-xs text-neutral-700">
                          Special Instructions: {ord.specialInstructions}
                        </div>
                      )}

                      <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs">
                        <span className="text-neutral-500">
                          Payment: {ord.paymentStatus || 'UNPAID'}
                        </span>
                        <span className="font-bold text-neutral-900">
                          Total: ₹{Number(ord.total || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: BILL */}
        {activeTab === 'bill' && (
          <div className="bg-white rounded-lg border border-neutral-200 p-5 space-y-4 font-mono text-xs">
            <div className="text-center border-b border-dashed border-neutral-300 pb-3 font-sans">
              <h3 className="font-bold text-base text-neutral-900">KOKAN KINARA</h3>
              <p className="text-xs text-neutral-500">
                Table {activeTable.number} • {activeTable.section}
              </p>
              {activeSession && (
                <p className="text-[11px] text-neutral-400">Session: {activeSession.id}</p>
              )}
            </div>

            {!consolidatedBill || consolidatedBill.items.length === 0 ? (
              <p className="text-center text-neutral-500 py-6 font-sans text-xs">
                No items ordered yet.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex justify-between font-bold text-neutral-500 text-[11px] border-b border-neutral-200 pb-1">
                    <span>Item</span>
                    <span>Qty × Rate</span>
                    <span>Amount</span>
                  </div>
                  {consolidatedBill.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-neutral-800">
                      <span className="truncate max-w-[160px]">
                        {it.name}
                        {it.selectedPortion && it.selectedPortion !== 'Standard'
                          ? ` (${it.selectedPortion})`
                          : ''}
                      </span>
                      <span className="text-neutral-500">
                        {it.quantity} × ₹{it.price}
                      </span>
                      <span className="font-bold">₹{it.totalAmount.toFixed(2)}</span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-dashed border-neutral-300 pt-3 space-y-1.5">
                  <div className="flex justify-between text-neutral-600">
                    <span>Subtotal</span>
                    <span>₹{consolidatedBill.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>GST (5%)</span>
                    <span>₹{consolidatedBill.tax.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-neutral-900 pt-2 border-t border-neutral-200">
                    <span>Grand Total</span>
                    <span>₹{consolidatedBill.total.toFixed(2)}</span>
                  </div>
                </div>

                <div className="p-3 bg-neutral-50 rounded border border-neutral-200 text-center font-sans space-y-1">
                  <span className="text-[11px] font-bold uppercase text-neutral-700">
                    Status: {activeSession?.status || 'ACTIVE'}
                  </span>
                  <p className="text-[11px] text-neutral-500">
                    {activeSession?.status === 'BILL_REQUESTED'
                      ? 'Bill requested. Cashier/Waiter will settle your bill shortly.'
                      : 'Request your bill when you are ready to pay.'}
                  </p>
                </div>

                {activeSession &&
                  activeSession.status !== 'BILL_REQUESTED' &&
                  activeSession.status !== 'CLOSED' && (
                    <button
                      type="button"
                      onClick={handleRequestFinalBill}
                      className="w-full py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-xs rounded-lg font-sans flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Receipt className="w-4 h-4" /> Request Bill
                    </button>
                  )}
              </>
            )}
          </div>
        )}
      </main>

      {/* STICKY BOTTOM CART BAR */}
      {activeTab === 'menu' && roundCart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-neutral-200 p-3 shadow-lg">
          <div className="max-w-3xl mx-auto">
            {isCartSheetOpen && (
              <div className="mb-3 pb-3 border-b border-neutral-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-900">
                    Your Cart — Table {activeTable.number}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCartSheetOpen(false)}
                    className="text-xs text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    Hide
                  </button>
                </div>

                <div className="divide-y divide-neutral-100 max-h-44 overflow-y-auto">
                  {roundCart.map((item) => (
                    <div key={item.cartKey} className="py-2 flex items-center justify-between text-xs gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-neutral-900 truncate">{item.name}</p>
                        <span className="text-[11px] text-neutral-500">{item.selectedPortion}</span>
                        {item.notes && (
                          <span className="block text-[11px] text-neutral-500">Note: {item.notes}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="flex items-center gap-2 bg-neutral-100 rounded px-2 py-0.5 font-bold">
                          <button
                            type="button"
                            onClick={() => handleUpdateCartQuantity(item.cartKey, -1)}
                            className="cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => handleUpdateCartQuantity(item.cartKey, 1)}
                            className="cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="font-semibold text-neutral-900 w-16 text-right">
                          ₹{(item.price * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Special instructions (e.g. Less spicy)"
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 text-xs focus:outline-none focus:border-neutral-900"
                  />
                  <input
                    type="text"
                    placeholder={`Guest name (optional, default: Table ${activeTable.number} Guest)`}
                    value={guestNameInput}
                    onChange={(e) => setGuestNameInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-200 text-xs focus:outline-none focus:border-neutral-900"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsCartSheetOpen(!isCartSheetOpen)}
                className="flex items-center gap-2 text-left cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-neutral-900 text-white flex items-center justify-center font-bold text-xs">
                  {cartCount}
                </div>
                <div>
                  <span className="text-xs font-bold text-neutral-900 flex items-center gap-1">
                    Cart ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                    {isCartSheetOpen ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <p className="text-[11px] text-neutral-500">Subtotal: ₹{cartSubtotal.toFixed(2)}</p>
                </div>
              </button>

              <button
                type="button"
                onClick={handlePlaceRoundOrder}
                disabled={orderPlacing}
                className="py-2.5 px-5 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-xs rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>{orderPlacing ? 'Placing Order...' : 'Place Order'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {customizingDish && (
        <CustomizationModal
          dish={customizingDish}
          onClose={() => setCustomizingDish(null)}
          onAddToCart={handleAddToCart}
        />
      )}
    </div>
  );
}
