import React, { useState, useMemo } from 'react';
import { useRestaurant } from '../../context/RestaurantContext';
import {
  ShieldCheck,
  Users,
  Settings,
  Lock,
  Activity,
  Database,
  Plus,
  Trash2,
  RefreshCw,
  Download,
  BarChart3,
  Truck,
  ShoppingBag,
  UtensilsCrossed,
  Flame,
  PieChart,
  PackageCheck,
  X,
  TrendingUp,
  Sparkles,
  AlertTriangle,
  Clock
} from 'lucide-react';
import {
  RevenueForecastChart,
  HourlyRushChart,
  DonutBreakdownChart,
  HorizontalRankBarChart
} from './AdminCharts';
import {
  buildPredictiveForecast,
  buildHourlyDistribution,
  buildPaymentMethodBreakdown,
  predictDishStockouts,
  predictIngredientDepletion,
  computeReservationForecast,
  buildOperationalInsights,
  requestGeminiPredictiveBrief
} from '../../utils/predictiveAnalytics';

export default function AdminAnalytics() {
  const {
    orders,
    payments,
    diningSessions,
    reservations,
    menu,
    inventory,
    tables,
    staff,
    systemLogs,
    systemConfig,
    isFirebaseConnected,
    firebaseError,
    addStaffMember,
    updateStaffMember,
    toggleStaffStatus,
    deleteStaffMember,
    addTable,
    deleteTable,
    regenerateTableQRToken,
    updateSystemConfig,
    clearAllOrders
  } = useRestaurant();

  const [activeTab, setActiveTab] = useState('analytics'); // 'analytics' | 'food' | 'customers' | 'operations' | 'users' | 'config' | 'security' | 'logs' | 'backup'
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Add User Modal
  const [showAddUser, setShowAddUser] = useState(false);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userRole, setUserRole] = useState('waiter');
  const [userPhone, setUserPhone] = useState('');
  const [userError, setUserError] = useState('');

  // Add Table Form
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState(4);
  const [newTableSection, setNewTableSection] = useState('Indoor AC');
  const [tableMsg, setTableMsg] = useState('');

  // System Config Form
  const [restName, setRestName] = useState(systemConfig.restaurantName || 'Kokan Kinara');
  const [taxPercent, setTaxPercent] = useState(Math.round((systemConfig.taxRate || 0.05) * 100));
  const [configSaved, setConfigSaved] = useState(false);

  // Optional Gemini Strategy Brief State (never required for local predictive models)
  const [showGeminiBox, setShowGeminiBox] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState(() => {
    try {
      return sessionStorage.getItem('kk_gemini_key') || '';
    } catch {
      return '';
    }
  });
  const [geminiQuestion, setGeminiQuestion] = useState('');
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState('');
  const [geminiAdvice, setGeminiAdvice] = useState('');

  // -------------------------------------------------------------
  // FULL REAL-TIME RESTAURANT ANALYTICS (NO FAKE DATA)
  // -------------------------------------------------------------
  const salesMetrics = useMemo(() => {
    let totalRevenue = 0;
    let settledRevenue = 0;
    let pendingRevenue = 0;
    let onlineDeliveryRev = 0;
    let onlineTakeawayRev = 0;
    let dineInRev = 0;
    let onlineDeliveryCount = 0;
    let onlineTakeawayCount = 0;
    let dineInCount = 0;

    (orders || []).forEach((order) => {
      if (order.status === 'CANCELLED' || order.fulfillmentStatus === 'CANCELLED') return;
      const amount = Number(order.total || order.totalAmount || order.subtotal || 0);
      totalRevenue += amount;

      if (order.paymentStatus === 'PAID') settledRevenue += amount;
      else pendingRevenue += amount;

      const source = (order.orderSource || '').toUpperCase();
      const type = (order.orderType || '').toLowerCase();

      if (source === 'ONLINE_DELIVERY' || type === 'delivery') {
        onlineDeliveryRev += amount;
        onlineDeliveryCount += 1;
      } else if (source === 'ONLINE_TAKEAWAY' || type === 'takeaway') {
        onlineTakeawayRev += amount;
        onlineTakeawayCount += 1;
      } else {
        dineInRev += amount;
        dineInCount += 1;
      }
    });

    const validOrdersCount = onlineDeliveryCount + onlineTakeawayCount + dineInCount;
    const onlineRevenue = onlineDeliveryRev + onlineTakeawayRev;
    const averageOrderValue = validOrdersCount > 0 ? totalRevenue / validOrdersCount : 0;

    return {
      totalRevenue,
      settledRevenue,
      pendingRevenue,
      onlineRevenue,
      offlineRevenue: dineInRev,
      onlineDeliveryRev,
      onlineTakeawayRev,
      dineInRev,
      onlineDeliveryCount,
      onlineTakeawayCount,
      dineInCount,
      onlineOrderCount: onlineDeliveryCount + onlineTakeawayCount,
      averageOrderValue,
      totalOrders: validOrdersCount
    };
  }, [orders]);

  const foodMetrics = useMemo(() => {
    const dishSalesMap = {};
    (orders || []).forEach((order) => {
      if (order.status === 'CANCELLED' || order.fulfillmentStatus === 'CANCELLED') return;
      (order.items || []).forEach((item) => {
        const key = item.name;
        if (!dishSalesMap[key]) {
          dishSalesMap[key] = {
            id: item.id || key,
            name: item.name,
            category: item.category || 'Menu',
            price: Number(item.price) || 0,
            quantitySold: 0,
            revenueGenerated: 0
          };
        }
        const qty = Number(item.quantity) || 1;
        const unitPrice = Number(item.price) || 0;
        dishSalesMap[key].quantitySold += qty;
        dishSalesMap[key].revenueGenerated += qty * unitPrice;
      });
    });

    const dishList = Object.values(dishSalesMap).filter((d) => d.quantitySold > 0);
    const topSellingDishes = [...dishList].sort((a, b) => b.quantitySold - a.quantitySold);

    const categoryMap = {};
    dishList.forEach((dish) => {
      if (!categoryMap[dish.category]) {
        categoryMap[dish.category] = { category: dish.category, quantity: 0, revenue: 0 };
      }
      categoryMap[dish.category].quantity += dish.quantitySold;
      categoryMap[dish.category].revenue += dish.revenueGenerated;
    });

    return {
      topSellingDishes,
      categoryStats: Object.values(categoryMap).sort((a, b) => b.revenue - a.revenue),
      totalDishesSold: dishList.reduce((s, d) => s + d.quantitySold, 0)
    };
  }, [orders]);

  const customerMetrics = useMemo(() => {
    const map = {};
    (orders || []).forEach((order) => {
      if (order.status === 'CANCELLED' || order.fulfillmentStatus === 'CANCELLED') return;
      const identifier =
        order.customer?.email ||
        order.customerPhone ||
        order.customer?.phone ||
        order.customerName ||
        (order.tableNumber ? `Table ${order.tableNumber} Guest` : null);
      if (!identifier) return;

      if (!map[identifier]) {
        map[identifier] = {
          name: order.customerName || order.customer?.name || identifier,
          contact: order.customer?.email || order.customerPhone || order.customer?.phone || 'Dine-In',
          orderCount: 0,
          totalSpend: 0
        };
      }
      map[identifier].orderCount += 1;
      map[identifier].totalSpend += Number(order.total || order.totalAmount || 0);
    });

    const list = Object.values(map).sort((a, b) => b.totalSpend - a.totalSpend);
    const repeatCustomers = list.filter((c) => c.orderCount > 1).length;
    const repeatRate = list.length > 0 ? Math.round((repeatCustomers / list.length) * 100) : 0;

    return {
      totalCustomers: list.length,
      repeatCustomers,
      newCustomers: list.length - repeatCustomers,
      repeatRate,
      list
    };
  }, [orders]);

  const operationsMetrics = useMemo(() => {
    const occupiedCount = tables.filter((t) => t.status === 'occupied' || t.status === 'billed').length;
    const reservedCount = tables.filter((t) => t.status === 'reserved').length;
    const availableCount = tables.filter((t) => t.status === 'available').length;
    const utilization = tables.length > 0 ? Math.round((occupiedCount / tables.length) * 100) : 0;

    const activeSessionsCount = (diningSessions || []).filter((s) => s.status !== 'CLOSED').length;
    const closedSessionsCount = (diningSessions || []).filter((s) => s.status === 'CLOSED').length;
    const confirmedReservations = (reservations || []).filter(
      (r) => r.status === 'CONFIRMED' || r.status === 'CHECKED_IN'
    ).length;

    const lowStock = menu.filter((m) => !m.inStock || (m.stockCount || 0) <= 3);
    const totalPortions = menu.reduce((s, m) => s + (Number(m.stockCount) || 0), 0);

    return {
      occupiedCount,
      reservedCount,
      availableCount,
      utilization,
      totalTables: tables.length,
      activeSessionsCount,
      closedSessionsCount,
      totalReservations: (reservations || []).length,
      confirmedReservations,
      lowStock,
      totalPortions,
      totalMenuItems: menu.length
    };
  }, [tables, diningSessions, reservations, menu]);

  // -------------------------------------------------------------
  // CHARTS & PREDICTIVE AI ENGINE (100% REAL DATA, ZERO MOCKS)
  // -------------------------------------------------------------
  const forecastData = useMemo(() => buildPredictiveForecast(orders, 7), [orders]);
  const hourlyData = useMemo(() => buildHourlyDistribution(orders), [orders]);
  const paymentMix = useMemo(
    () => buildPaymentMethodBreakdown(payments, orders),
    [payments, orders]
  );
  const stockoutPredictions = useMemo(
    () => predictDishStockouts(orders, menu),
    [orders, menu]
  );
  const ingredientPredictions = useMemo(
    () => predictIngredientDepletion(orders, inventory, menu),
    [orders, inventory, menu]
  );
  const reservationForecast = useMemo(
    () => computeReservationForecast(reservations, tables),
    [reservations, tables]
  );
  const operationalInsights = useMemo(
    () =>
      buildOperationalInsights({
        salesMetrics,
        forecast: forecastData,
        hourly: hourlyData,
        stockoutPredictions,
        ingredientPredictions,
        reservationForecast,
        topDishes: foodMetrics.topSellingDishes
      }),
    [
      salesMetrics,
      forecastData,
      hourlyData,
      stockoutPredictions,
      ingredientPredictions,
      reservationForecast,
      foodMetrics.topSellingDishes
    ]
  );

  const handleAskGemini = async (e) => {
    e.preventDefault();
    setGeminiError('');
    setGeminiLoading(true);
    try {
      if (geminiApiKey.trim()) {
        try {
          sessionStorage.setItem('kk_gemini_key', geminiApiKey.trim());
        } catch {
          // ignore storage limits
        }
      }
      const snapshot = {
        totalOrders: salesMetrics.totalOrders,
        totalRevenue: salesMetrics.totalRevenue,
        dineInRevenue: salesMetrics.offlineRevenue,
        onlineRevenue: salesMetrics.onlineRevenue,
        averageOrderValue: Number(salesMetrics.averageOrderValue.toFixed(2)),
        forecastConfidence: forecastData.confidence,
        predictedNextDayRevenue: forecastData.nextDayRevenue,
        projected7DayRevenue: forecastData.projected7DayRevenue,
        peakHour: hourlyData.peakHour?.label || null,
        topDishes: foodMetrics.topSellingDishes.slice(0, 5).map((d) => ({
          name: d.name,
          qty: d.quantitySold,
          revenue: d.revenueGenerated
        })),
        atRiskStockItems: stockoutPredictions
          .filter((d) => d.risk !== 'HEALTHY')
          .slice(0, 6)
          .map((d) => ({
            name: d.name,
            stockCount: d.stockCount,
            dailyVelocity: d.dailyVelocity,
            risk: d.risk
          })),
        upcomingReservedGuests: reservationForecast.upcomingGuests
      };
      const text = await requestGeminiPredictiveBrief({
        apiKey: geminiApiKey,
        snapshot,
        question: geminiQuestion.trim()
      });
      setGeminiAdvice(text);
    } catch (err) {
      setGeminiError(err?.message || 'Could not generate Gemini strategy notes.');
    } finally {
      setGeminiLoading(false);
    }
  };

  const handleAddUser = async (e) => {
    e.preventDefault();
    if (!userName.trim()) return;
    setUserError('');
    const res = await addStaffMember({
      name: userName.trim(),
      email: userEmail.trim(),
      password: userPassword,
      role: userRole,
      phone: userPhone.trim()
    });
    if (res?.success) {
      setShowAddUser(false);
      setUserName('');
      setUserEmail('');
      setUserPassword('');
      setUserPhone('');
    } else {
      setUserError(res?.error || 'Could not provision user.');
    }
  };

  const handleAddTable = async (e) => {
    e.preventDefault();
    const res = await addTable({
      number: Number(newTableNumber),
      capacity: Number(newTableCapacity),
      section: newTableSection
    });
    if (res?.success) {
      setNewTableNumber('');
      setTableMsg(`Table ${res.table.number} added.`);
    } else {
      setTableMsg(res?.error || 'Could not add table.');
    }
    setTimeout(() => setTableMsg(''), 3000);
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    const res = await updateSystemConfig({
      restaurantName: restName.trim() || 'Kokan Kinara',
      taxRate: Math.max(0, Number(taxPercent) / 100)
    });
    if (res?.success) {
      setConfigSaved(true);
      setTimeout(() => setConfigSaved(false), 3000);
    }
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      systemConfig,
      tables,
      menu,
      inventory,
      staff,
      diningSessions,
      orders,
      payments,
      reservations,
      systemLogs
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kokan-kinara-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 min-h-[calc(100vh-80px)] text-neutral-900 font-sans">
      {firebaseError && (
        <div className="mb-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {firebaseError}
        </div>
      )}
      {/* Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-neutral-900 text-white flex items-center justify-center shrink-0">
            <BarChart3 size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900">Admin Dashboard & Restaurant Analytics</h1>
            <p className="text-xs text-neutral-500">
              {systemConfig.restaurantName} • Real-time revenue, dish performance, table utilization, user roles & system controls
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50">
            Database:{' '}
            <span className={isFirebaseConnected && !firebaseError ? 'text-emerald-700' : 'text-rose-700'}>
              {isFirebaseConnected && !firebaseError ? 'Connected' : 'Disconnected'}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-neutral-200 mb-6 gap-2 overflow-x-auto">
        {[
          { id: 'analytics', label: 'Sales & Graphs', icon: BarChart3 },
          { id: 'predictive', label: 'AI Predictive Analysis', icon: Sparkles },
          { id: 'food', label: 'Dish & Category Analytics', icon: Flame },
          { id: 'operations', label: 'Tables & Inventory', icon: UtensilsCrossed },
          { id: 'customers', label: 'Customer Insights', icon: Users },
          { id: 'users', label: `Users & Roles (${staff.length})`, icon: ShieldCheck },
          { id: 'config', label: 'Restaurant Config', icon: Settings },
          { id: 'security', label: 'QR Security', icon: Lock },
          { id: 'logs', label: `Audit Logs (${systemLogs.length})`, icon: Activity },
          { id: 'backup', label: 'Backup & Data', icon: Database }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-3 text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-neutral-900 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: FULL SALES & CHANNEL REVENUE ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">Total Recorded Sales</span>
              <div className="text-2xl font-bold text-neutral-900 font-mono mt-1">
                ₹{salesMetrics.totalRevenue.toFixed(2)}
              </div>
              <span className="text-xs text-neutral-500 mt-1 block">
                {salesMetrics.totalOrders} total orders (₹{salesMetrics.settledRevenue.toFixed(2)} paid)
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">Online Revenue</span>
              <div className="text-2xl font-bold text-neutral-900 font-mono mt-1">
                ₹{salesMetrics.onlineRevenue.toFixed(2)}
              </div>
              <span className="text-xs text-neutral-500 mt-1 block">
                {salesMetrics.onlineOrderCount} orders (
                {salesMetrics.totalRevenue > 0
                  ? Math.round((salesMetrics.onlineRevenue / salesMetrics.totalRevenue) * 100)
                  : 0}
                %)
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">Offline Dine-In Revenue</span>
              <div className="text-2xl font-bold text-neutral-900 font-mono mt-1">
                ₹{salesMetrics.offlineRevenue.toFixed(2)}
              </div>
              <span className="text-xs text-neutral-500 mt-1 block">
                {salesMetrics.dineInCount} orders (
                {salesMetrics.totalRevenue > 0
                  ? Math.round((salesMetrics.offlineRevenue / salesMetrics.totalRevenue) * 100)
                  : 0}
                %)
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">Average Order Value</span>
              <div className="text-2xl font-bold text-emerald-700 font-mono mt-1">
                ₹{salesMetrics.averageOrderValue.toFixed(2)}
              </div>
              <span className="text-xs text-neutral-500 mt-1 block">
                Uncollected: ₹{salesMetrics.pendingRevenue.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-5">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Revenue by Channel</h2>
              <p className="text-xs text-neutral-500">
                Real-time breakdown across Online Delivery, Takeaway, and Offline Table Dine-In.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-neutral-800">
                    <Truck className="w-4 h-4" /> Online Doorstep Delivery
                  </span>
                  <span className="font-mono">
                    ₹{salesMetrics.onlineDeliveryRev.toFixed(2)} ({salesMetrics.onlineDeliveryCount} orders)
                  </span>
                </div>
                <div className="h-2.5 bg-neutral-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-neutral-900 rounded-full transition-all"
                    style={{
                      width: `${
                        salesMetrics.totalRevenue > 0
                          ? (salesMetrics.onlineDeliveryRev / salesMetrics.totalRevenue) * 100
                          : 0
                      }%`
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-neutral-800">
                    <ShoppingBag className="w-4 h-4" /> Online Self Takeaway
                  </span>
                  <span className="font-mono">
                    ₹{salesMetrics.onlineTakeawayRev.toFixed(2)} ({salesMetrics.onlineTakeawayCount} orders)
                  </span>
                </div>
                <div className="h-2.5 bg-neutral-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-600 rounded-full transition-all"
                    style={{
                      width: `${
                        salesMetrics.totalRevenue > 0
                          ? (salesMetrics.onlineTakeawayRev / salesMetrics.totalRevenue) * 100
                          : 0
                      }%`
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-neutral-800">
                    <UtensilsCrossed className="w-4 h-4" /> Offline Table Dine-In
                  </span>
                  <span className="font-mono">
                    ₹{salesMetrics.dineInRev.toFixed(2)} ({salesMetrics.dineInCount} orders)
                  </span>
                </div>
                <div className="h-2.5 bg-neutral-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{
                      width: `${
                        salesMetrics.totalRevenue > 0
                          ? (salesMetrics.dineInRev / salesMetrics.totalRevenue) * 100
                          : 0
                      }%`
                    }}
                  />
                </div>
              </div>
            </div>

            {salesMetrics.totalOrders === 0 && (
              <div className="text-center py-6 bg-neutral-50 rounded-lg border border-dashed border-neutral-200 text-xs text-neutral-500">
                No analytics data available yet. Metrics update live as orders are placed.
              </div>
            )}
          </div>

          <RevenueForecastChart
            historical={forecastData.historical}
            showForecast={false}
            title="Daily Revenue Trend"
            subtitle="Recorded daily revenue from active & completed Firestore orders"
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <DonutBreakdownChart
              title="Channel Revenue Split"
              subtitle="Live proportion of Dine-In vs Delivery vs Takeaway"
              centerLabel="Sales"
              emptyMessage="No sales recorded across channels yet."
              segments={[
                { label: 'Table Dine-In', value: salesMetrics.dineInRev, color: '#059669' },
                { label: 'Online Delivery', value: salesMetrics.onlineDeliveryRev, color: '#171717' },
                { label: 'Online Takeaway', value: salesMetrics.onlineTakeawayRev, color: '#d97706' }
              ]}
            />

            <DonutBreakdownChart
              title="Payment Method Mix"
              subtitle="Recorded settlement share by Cash, UPI & Card"
              centerLabel="Settled"
              emptyMessage="No settled payments recorded yet."
              segments={paymentMix.map((m, idx) => ({
                label: m.label,
                value: m.amount,
                color: ['#171717', '#059669', '#d97706', '#525252'][idx % 4]
              }))}
            />
          </div>

          <HourlyRushChart bars={hourlyData.bars} peakHour={hourlyData.peakHour} />
        </div>
      )}

      {/* TAB: AI PREDICTIVE ANALYSIS */}
      {activeTab === 'predictive' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-neutral-900">
                  AI Predictive Demand & Inventory Forecasting
                </h2>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold uppercase">
                  Local Engine Active
                </span>
              </div>
              <p className="text-xs text-neutral-500">
                Real-time weighted regression, hourly rush clustering & stockout velocity computed directly from Firestore (no external API required).
              </p>
            </div>
            <div className="text-right text-xs font-mono shrink-0 bg-neutral-50 px-3 py-2 rounded-lg border border-neutral-200">
              <div className="font-bold text-neutral-900">Confidence: {forecastData.confidence}</div>
              <div className="text-neutral-500">
                {forecastData.totalOrdersAnalyzed} orders / {forecastData.activeDaysCount} active days
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">
                Predicted Next-Day Revenue
              </span>
              <div className="text-2xl font-bold text-neutral-900 font-mono mt-1">
                {forecastData.hasData ? `₹${forecastData.nextDayRevenue.toFixed(0)}` : '—'}
              </div>
              <span className="text-xs text-neutral-500 mt-1 block">
                {forecastData.hasData
                  ? `Est. ~${forecastData.nextDayOrders} order(s) tomorrow`
                  : 'Needs live order history'}
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">
                Projected 7-Day Revenue
              </span>
              <div className="text-2xl font-bold text-emerald-700 font-mono mt-1">
                {forecastData.hasData ? `₹${forecastData.projected7DayRevenue.toFixed(0)}` : '—'}
              </div>
              <span className="text-xs text-neutral-500 mt-1 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                {forecastData.hasData
                  ? `~${forecastData.projected7DayOrders} projected orders (${
                      forecastData.trendDirection === 'up'
                        ? 'upward trend'
                        : forecastData.trendDirection === 'down'
                          ? 'softening trend'
                          : 'steady baseline'
                    })`
                  : 'Waiting for orders'}
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">
                Predicted Peak Kitchen Hour
              </span>
              <div className="text-2xl font-bold text-neutral-900 font-mono mt-1">
                {hourlyData.peakHour ? hourlyData.peakHour.label : '—'}
              </div>
              <span className="text-xs text-neutral-500 mt-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {hourlyData.peakHour
                  ? `${hourlyData.peakHour.orders} orders recorded at peak`
                  : 'No hourly pattern yet'}
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200">
              <span className="text-xs font-semibold text-neutral-500 block">
                Stockout Risk Items
              </span>
              <div className="text-2xl font-bold text-rose-700 font-mono mt-1">
                {
                  stockoutPredictions.filter(
                    (d) => d.risk === 'CRITICAL' || d.risk === 'OUT_OF_STOCK'
                  ).length
                }
              </div>
              <span className="text-xs text-neutral-500 mt-1 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                {ingredientPredictions.filter((i) => i.status === 'CRITICAL').length} raw ingredient alert(s)
              </span>
            </div>
          </div>

          <RevenueForecastChart
            historical={forecastData.historical}
            forecast={forecastData.forecast}
            showForecast={true}
            title="7-Day Sales Forecast vs Historical Baseline"
            subtitle="Solid line shows actual daily sales; dashed emerald line and band project the next 7 days"
          />

          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              Automated Operational Signals
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {operationalInsights.map((insight, idx) => (
                <div
                  key={idx}
                  className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                    insight.level === 'warning'
                      ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                      : insight.level === 'positive'
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        : 'bg-neutral-50 border-neutral-200 text-neutral-900'
                  }`}
                >
                  <div className="font-bold">{insight.title}</div>
                  <p className="opacity-85 leading-relaxed">{insight.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Menu Item Velocity & Stockout Forecast
                </h3>
                <p className="text-xs text-neutral-500">
                  Estimated days of portion stock remaining at current sales pace
                </p>
              </div>
              {stockoutPredictions.length === 0 ? (
                <div className="text-xs text-neutral-500 py-8 text-center">No menu items found.</div>
              ) : (
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                        <th className="p-2.5 font-semibold">Dish</th>
                        <th className="p-2.5 font-semibold text-right">Stock</th>
                        <th className="p-2.5 font-semibold text-right">Pace/Day</th>
                        <th className="p-2.5 font-semibold text-right">Est. Runway</th>
                        <th className="p-2.5 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {stockoutPredictions.slice(0, 10).map((item) => (
                        <tr key={item.id}>
                          <td className="p-2.5 font-semibold text-neutral-900">{item.name}</td>
                          <td className="p-2.5 text-right font-mono">{item.stockCount}</td>
                          <td className="p-2.5 text-right font-mono">{item.dailyVelocity}</td>
                          <td className="p-2.5 text-right font-mono">
                            {item.daysRemaining !== null ? `${item.daysRemaining}d` : '—'}
                          </td>
                          <td className="p-2.5 text-right">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                item.risk === 'OUT_OF_STOCK' || item.risk === 'CRITICAL'
                                  ? 'bg-rose-100 text-rose-800'
                                  : item.risk === 'LOW'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {item.risk.replace(/_/g, ' ')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Ingredient Depletion Runway
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Raw ingredient usage velocity & days until minimum reorder threshold
                  </p>
                </div>
                {ingredientPredictions.length === 0 ? (
                  <div className="text-xs text-neutral-500 py-6 text-center">
                    No kitchen ingredient records configured.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-100 text-xs max-h-52 overflow-y-auto">
                    {ingredientPredictions.map((ing) => (
                      <div key={ing.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-neutral-900">{ing.name}</span>
                          <span className="text-neutral-500 ml-2">
                            {ing.stockQuantity}
                            {ing.unit} (min {ing.minThreshold}
                            {ing.unit})
                          </span>
                        </div>
                        <span className="font-mono text-neutral-700 shrink-0">
                          {ing.dailyUsage > 0
                            ? `${ing.dailyUsage}${ing.unit}/day • ${ing.daysUntilThreshold}d to min`
                            : '0 usage/day'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Upcoming Reservation Load
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Booked party seats relative to {reservationForecast.totalSeats} total dining seats
                  </p>
                </div>
                {!reservationForecast.hasData ? (
                  <div className="text-xs text-neutral-500 py-4 text-center bg-neutral-50 rounded-lg border border-dashed border-neutral-200">
                    No upcoming table reservations booked yet.
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {reservationForecast.byDate.slice(0, 5).map((row) => (
                      <div key={row.date} className="space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span>
                            {row.date} ({row.bookings} bookings)
                          </span>
                          <span className="font-mono">
                            {row.guests} guests ({row.seatLoadPercent}% capacity)
                          </span>
                        </div>
                        <div className="h-2 bg-neutral-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-neutral-900 rounded-full"
                            style={{ width: `${row.seatLoadPercent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Optional Gemini AI Strategy Assistant */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Optional Gemini Strategy Assistant
                </h3>
                <p className="text-xs text-neutral-500">
                  Gemini API is <strong>not required</strong> for the charts or statistical predictions above. Optionally connect your own key for written strategy notes on live numbers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGeminiBox((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-semibold cursor-pointer shrink-0"
              >
                {showGeminiBox ? 'Hide Gemini Panel' : 'Connect Gemini Key (Optional)'}
              </button>
            </div>

            {showGeminiBox && (
              <form onSubmit={handleAskGemini} className="pt-2 border-t border-neutral-100 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    placeholder="Paste Gemini API key (kept only in this browser session)"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-neutral-300 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Optional question (e.g. Which items should we prep extra for dinner?)"
                    value={geminiQuestion}
                    onChange={(e) => setGeminiQuestion(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-neutral-300 text-xs"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={geminiLoading}
                    className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {geminiLoading ? 'Analyzing Live Snapshot...' : 'Generate Gemini Summary'}
                  </button>
                  {geminiError && <span className="text-xs text-rose-700 font-medium">{geminiError}</span>}
                </div>
                {geminiAdvice && (
                  <div className="p-3.5 rounded-lg bg-neutral-50 border border-neutral-200 text-xs text-neutral-800 whitespace-pre-wrap leading-relaxed">
                    {geminiAdvice}
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DISH & CATEGORY ANALYTICS */}
      {activeTab === 'food' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <HorizontalRankBarChart
              title="Top Selling Dishes (Visual Share)"
              subtitle="Portions ordered across live kitchen tickets"
              items={foodMetrics.topSellingDishes}
              valueKey="quantitySold"
              labelKey="name"
              color="#171717"
              formatValue={(v, it) => `${v} sold (₹${Number(it.revenueGenerated || 0).toFixed(0)})`}
              emptyMessage="No dish sales recorded yet."
            />

            <HorizontalRankBarChart
              title="Category Revenue Distribution"
              subtitle="Revenue contribution per menu category"
              items={foodMetrics.categoryStats}
              valueKey="revenue"
              labelKey="category"
              color="#059669"
              formatValue={(v, it) => `₹${Number(v).toFixed(0)} (${it.quantity} sold)`}
              emptyMessage="No category revenue recorded yet."
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <div>
                <h2 className="text-sm font-bold text-neutral-900 flex items-center gap-1.5">
                  <Flame className="w-4 h-4" /> Top Selling Dishes
                </h2>
                <p className="text-xs text-neutral-500">Ranked by real quantity ordered</p>
              </div>
              <span className="text-xs font-semibold bg-neutral-100 px-2.5 py-1 rounded">
                {foodMetrics.totalDishesSold} sold
              </span>
            </div>

            {foodMetrics.topSellingDishes.length === 0 ? (
              <div className="text-center py-10 text-xs text-neutral-500">
                No dish sales recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {foodMetrics.topSellingDishes.slice(0, 10).map((dish, idx) => (
                  <div key={dish.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded bg-neutral-100 font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <div>
                        <div className="font-semibold text-neutral-900">{dish.name}</div>
                        <div className="text-[11px] text-neutral-500">
                          {dish.category} • ₹{dish.price}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-bold text-neutral-900">{dish.quantitySold} sold</div>
                      <div className="text-[11px] text-neutral-500">
                        ₹{dish.revenueGenerated.toFixed(2)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
            <div className="pb-3 border-b border-neutral-200">
              <h2 className="text-sm font-bold text-neutral-900 flex items-center gap-1.5">
                <PieChart className="w-4 h-4" /> Category Revenue Breakdown
              </h2>
              <p className="text-xs text-neutral-500">Real sales split across menu categories</p>
            </div>

            {foodMetrics.categoryStats.length === 0 ? (
              <div className="text-center py-10 text-xs text-neutral-500">
                No category revenue recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {foodMetrics.categoryStats.map((cat) => (
                  <div
                    key={cat.category}
                    className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-neutral-900">{cat.category}</div>
                      <div className="text-neutral-500">{cat.quantity} portions sold</div>
                    </div>
                    <div className="font-mono font-bold text-sm text-neutral-900">
                      ₹{cat.revenue.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 3: TABLES, SESSIONS & INVENTORY ANALYTICS */}
      {activeTab === 'operations' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">Table Utilization</span>
              <div className="text-2xl font-bold font-mono mt-1">{operationsMetrics.utilization}%</div>
              <span className="text-xs text-neutral-500">
                {operationsMetrics.occupiedCount} of {operationsMetrics.totalTables} occupied
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">Active Sessions</span>
              <div className="text-2xl font-bold font-mono mt-1">
                {operationsMetrics.activeSessionsCount}
              </div>
              <span className="text-xs text-neutral-500">
                {operationsMetrics.closedSessionsCount} closed
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">Reservations</span>
              <div className="text-2xl font-bold font-mono mt-1">
                {operationsMetrics.totalReservations}
              </div>
              <span className="text-xs text-neutral-500">
                {operationsMetrics.confirmedReservations} confirmed
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">Stock Capacity</span>
              <div className="text-2xl font-bold font-mono mt-1">
                {operationsMetrics.totalPortions}
              </div>
              <span className="text-xs text-neutral-500">
                {operationsMetrics.lowStock.length} low/out of stock
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
              <h2 className="text-sm font-bold text-neutral-900">Live Table Status</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {tables.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-lg border border-neutral-200 bg-neutral-50 text-xs space-y-1"
                  >
                    <div className="font-bold text-neutral-900">Table {t.number}</div>
                    <div className="text-neutral-500">{t.section}</div>
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        t.status === 'available'
                          ? 'bg-emerald-100 text-emerald-800'
                          : t.status === 'occupied'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
              <h2 className="text-sm font-bold text-neutral-900 flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4" /> Low Stock Alerts ({operationsMetrics.lowStock.length})
              </h2>
              {operationsMetrics.lowStock.length === 0 ? (
                <p className="text-xs text-neutral-500 py-4">
                  All {operationsMetrics.totalMenuItems} menu items are stocked.
                </p>
              ) : (
                <div className="divide-y divide-neutral-100 text-xs max-h-60 overflow-y-auto">
                  {operationsMetrics.lowStock.map((item) => (
                    <div key={item.id} className="py-2 flex justify-between">
                      <span className="font-semibold text-neutral-900">{item.name}</span>
                      <span className="font-mono text-rose-700 font-bold">
                        {item.inStock ? `${item.stockCount} left` : 'Out of Stock'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CUSTOMER INSIGHTS */}
      {activeTab === 'customers' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">Unique Guests / Customers</span>
              <div className="text-2xl font-bold font-mono mt-1">
                {customerMetrics.totalCustomers}
              </div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">Repeat Customers</span>
              <div className="text-2xl font-bold font-mono mt-1">
                {customerMetrics.repeatCustomers}
              </div>
              <span className="text-xs text-neutral-500">{customerMetrics.repeatRate}% repeat rate</span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 block">First-Time Diners</span>
              <div className="text-2xl font-bold font-mono mt-1">
                {customerMetrics.newCustomers}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-neutral-900">Customer Order Summary</h2>
            {customerMetrics.list.length === 0 ? (
              <div className="text-center py-10 text-xs text-neutral-500">
                No customer records yet.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs">
                {customerMetrics.list.map((c, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-neutral-900">{c.name}</div>
                      <div className="text-neutral-500">{c.contact}</div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-bold">{c.orderCount} orders</div>
                      <div className="text-emerald-700 font-semibold">₹{c.totalSpend.toFixed(2)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: USERS & ROLES */}
      {activeTab === 'users' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">User & Role Management</h2>
              <p className="text-xs text-neutral-500">
                Manage staff accounts, roles, and activation status.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddUser(true)}
              className="bg-neutral-900 hover:bg-neutral-800 text-white font-semibold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} /> Add User
            </button>
          </div>

          {staff.length === 0 ? (
            <div className="text-center py-10 text-xs text-neutral-500 border border-dashed border-neutral-200 rounded-lg">
              No staff members added.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                    <th className="p-3 font-semibold">Name</th>
                    <th className="p-3 font-semibold">Email</th>
                    <th className="p-3 font-semibold">Role</th>
                    <th className="p-3 font-semibold">Account Status</th>
                    <th className="p-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {staff.map((member) => {
                    const active = member.status === 'active' || member.isActive;
                    return (
                      <tr key={member.id}>
                        <td className="p-3 font-semibold text-neutral-900">{member.name}</td>
                        <td className="p-3 text-neutral-500">{member.email || '—'}</td>
                        <td className="p-3">
                          <select
                            value={member.role}
                            onChange={(e) => updateStaffMember(member.id, { role: e.target.value })}
                            className="px-2 py-1 rounded border border-neutral-300 text-xs font-semibold bg-white"
                          >
                            <option value="kitchen">Chef / Kitchen</option>
                            <option value="waiter">Waiter</option>
                            <option value="cashier">Cashier</option>
                            <option value="manager">Manager</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => toggleStaffStatus(member.id)}
                            className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                              active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-neutral-200 text-neutral-600'
                            }`}
                          >
                            {active ? 'Active' : 'Deactivated'}
                          </button>
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => deleteStaffMember(member.id)}
                            className="p-1.5 text-neutral-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 size={14} />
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
      )}

      {/* TAB 6: RESTAURANT & SYSTEM CONFIG */}
      {activeTab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveConfig}
            className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-sm font-bold text-neutral-900">System Configuration</h2>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Restaurant Name
              </label>
              <input
                type="text"
                value={restName}
                onChange={(e) => setRestName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                GST / Tax Rate (%)
              </label>
              <input
                type="number"
                min="0"
                max="30"
                value={taxPercent}
                onChange={(e) => setTaxPercent(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            {configSaved && (
              <p className="text-xs text-emerald-700 font-semibold">Configuration saved.</p>
            )}
            <button
              type="submit"
              className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Save Configuration
            </button>
          </form>

          <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-neutral-900">Tables Configuration</h2>
            <form onSubmit={handleAddTable} className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min="1"
                placeholder="Table #"
                value={newTableNumber}
                onChange={(e) => setNewTableNumber(e.target.value)}
                required
                className="px-2.5 py-2 rounded-lg border border-neutral-300 text-xs"
              />
              <input
                type="number"
                min="1"
                placeholder="Seats"
                value={newTableCapacity}
                onChange={(e) => setNewTableCapacity(e.target.value)}
                required
                className="px-2.5 py-2 rounded-lg border border-neutral-300 text-xs"
              />
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="Section"
                  value={newTableSection}
                  onChange={(e) => setNewTableSection(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-neutral-300 text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-2 bg-neutral-900 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
            </form>
            {tableMsg && <p className="text-xs text-neutral-700">{tableMsg}</p>}

            <div className="divide-y divide-neutral-100 text-xs max-h-64 overflow-y-auto">
              {tables.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-neutral-900">Table {t.number}</span>
                    <span className="text-neutral-500 ml-2">
                      {t.section} • {t.capacity} seats
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteTable(t.id)}
                    className="p-1 text-neutral-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: QR SECURITY */}
      {activeTab === 'security' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">Table QR Token Security</h2>
            <p className="text-xs text-neutral-500">
              Regenerating a token invalidates older QR codes for that table.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                  <th className="p-3 font-semibold">Table</th>
                  <th className="p-3 font-semibold">Section</th>
                  <th className="p-3 font-semibold">QR Token</th>
                  <th className="p-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {tables.map((t) => (
                  <tr key={t.id}>
                    <td className="p-3 font-bold">Table {t.number}</td>
                    <td className="p-3 text-neutral-500">{t.section}</td>
                    <td className="p-3 font-mono text-neutral-700">{t.qrToken}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => regenerateTableQRToken(t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw size={12} /> Regenerate Token
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 8: AUDIT LOGS */}
      {activeTab === 'logs' && (
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-neutral-900">System Audit Logs</h2>
          {systemLogs.length === 0 ? (
            <div className="text-center py-10 text-xs text-neutral-500">
              No audit logs yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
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

      {/* TAB 9: BACKUP & DATA */}
      {activeTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-neutral-900">Export Data Backup</h2>
            <p className="text-xs text-neutral-500">
              Download a JSON snapshot of restaurant configuration, tables, menu, staff, orders, and logs.
            </p>
            <button
              type="button"
              onClick={handleExportBackup}
              className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Download size={14} /> Download JSON Backup
            </button>
          </div>

          <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-neutral-900">Clear Transactional Data</h2>
            <p className="text-xs text-neutral-500">
              Clear all recorded orders, dining sessions, and service requests while keeping menu and table configuration intact.
            </p>
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 size={14} /> Clear Transactional Records
            </button>
          </div>
        </div>
      )}

      {/* ADD USER MODAL */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddUser}
            className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-neutral-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-neutral-900">Add Staff User</h3>
              <button
                type="button"
                onClick={() => setShowAddUser(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Name *</label>
              <input
                type="text"
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Email</label>
              <input
                type="email"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Login Password (optional for Auth account)
              </label>
              <input
                type="password"
                minLength={6}
                placeholder="Min 6 chars to enable direct sign-in"
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            {userError && <p className="text-xs text-rose-700 font-semibold">{userError}</p>}
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Role *</label>
              <select
                value={userRole}
                onChange={(e) => setUserRole(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm bg-white"
              >
                <option value="kitchen">Chef / Kitchen</option>
                <option value="waiter">Waiter</option>
                <option value="cashier">Cashier</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">Phone</label>
              <input
                type="tel"
                value={userPhone}
                onChange={(e) => setUserPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddUser(false)}
                className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg cursor-pointer"
              >
                Add User
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CLEAR CONFIRMATION MODAL */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-neutral-200">
            <h3 className="font-bold text-sm text-neutral-900">Clear All Transactional Data?</h3>
            <p className="text-xs text-neutral-600">
              This will permanently remove all recorded orders, dining sessions, and service requests from Firebase.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3.5 py-1.5 rounded-lg border border-neutral-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await clearAllOrders();
                    setShowClearConfirm(false);
                  } catch (err) {
                    setUserError(err?.message || 'Failed to clear transactional data.');
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
