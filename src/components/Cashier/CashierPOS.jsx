import React, { useState, useMemo, useEffect } from 'react';
import { useRestaurant } from '../../context/RestaurantContext';
import {
  CreditCard,
  QrCode,
  Banknote,
  Printer,
  CheckCircle2,
  UtensilsCrossed,
  Receipt
} from 'lucide-react';
import ReceiptModal from '../Common/ReceiptModal';

export default function CashierPOS() {
  const {
    orders,
    payments,
    diningSessions,
    firebaseError,
    generateSessionBill,
    settleSessionPayment
  } = useRestaurant();

  const [activeTab, setActiveTab] = useState('billing'); // 'billing' | 'history'
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [cashTendered, setCashTendered] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [viewingReceiptOrder, setViewingReceiptOrder] = useState(null);

  const openSessions = useMemo(
    () =>
      (diningSessions || [])
        .filter((s) => s.status !== 'CLOSED')
        .sort((a, b) => {
          if (a.status === 'BILL_REQUESTED' && b.status !== 'BILL_REQUESTED') return -1;
          if (b.status === 'BILL_REQUESTED' && a.status !== 'BILL_REQUESTED') return 1;
          return new Date(b.openedAt) - new Date(a.openedAt);
        }),
    [diningSessions]
  );

  const closedSessions = useMemo(
    () =>
      (diningSessions || [])
        .filter((s) => s.status === 'CLOSED')
        .sort((a, b) => new Date(b.closedAt || b.openedAt) - new Date(a.closedAt || a.openedAt)),
    [diningSessions]
  );

  useEffect(() => {
    if (!selectedSessionId || !diningSessions.some((s) => s.id === selectedSessionId)) {
      if (openSessions.length > 0) {
        setSelectedSessionId(openSessions[0].id);
      } else {
        setSelectedSessionId(null);
      }
    }
  }, [openSessions, diningSessions, selectedSessionId]);

  const activeSession = useMemo(() => {
    return (diningSessions || []).find((s) => s.id === selectedSessionId) || null;
  }, [diningSessions, selectedSessionId]);

  const consolidatedSessionBill = useMemo(() => {
    if (!activeSession) return null;
    return generateSessionBill(activeSession.id);
  }, [activeSession, orders, generateSessionBill]);

  // Real revenue metrics from separate payments records
  const successfulPayments = useMemo(
    () => (payments || []).filter((p) => p.paymentStatus === 'SUCCESS'),
    [payments]
  );

  const settledRevenue = useMemo(
    () =>
      successfulPayments.length > 0
        ? successfulPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        : closedSessions.reduce((sum, s) => sum + (Number(s.total) || 0), 0),
    [successfulPayments, closedSessions]
  );

  const pendingRevenue = useMemo(
    () => openSessions.reduce((sum, s) => sum + (Number(s.total) || 0), 0),
    [openSessions]
  );

  const targetTotal = consolidatedSessionBill?.total ?? activeSession?.total ?? 0;
  const cashGiven = parseFloat(cashTendered) || 0;
  const changeDue = Math.max(0, cashGiven - targetTotal);

  const handleSettleSession = async () => {
    if (!activeSession) return;
    setPaymentError('');
    setIsProcessing(true);

    const tendered = paymentMethod === 'Cash' && cashTendered !== '' ? Number(cashTendered) : null;
    const result = await settleSessionPayment(activeSession.id, paymentMethod, tendered);
    setIsProcessing(false);

    if (result?.success) {
      setViewingReceiptOrder({
        id: activeSession.id,
        receiptNumber: result.receiptNumber,
        orderType: 'dine-in',
        tableNumber: activeSession.tableNumber,
        customerName: activeSession.customerName || `Table ${activeSession.tableNumber} Guest`,
        createdAt: activeSession.openedAt,
        paidAt: new Date().toISOString(),
        paymentMethod,
        items: result.items || consolidatedSessionBill?.items || [],
        subtotal: result.subtotal ?? consolidatedSessionBill?.subtotal ?? 0,
        taxAmount: result.tax ?? consolidatedSessionBill?.tax ?? 0,
        total: result.total ?? targetTotal
      });
      setShowReceiptModal(true);
      setCashTendered('');
    } else {
      setPaymentError(result?.error || 'Payment could not be completed.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 min-h-[calc(100vh-80px)] text-neutral-900 font-sans">
      {(firebaseError || paymentError) && (
        <div className="mb-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {paymentError || firebaseError}
        </div>
      )}
      {/* Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-800 flex items-center justify-center shrink-0">
            <CreditCard size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900">Cashier & Billing</h1>
            <p className="text-xs text-neutral-500">
              Kokan Kinara • Generate table bills, process Cash / UPI / Card payments & print receipts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="px-4 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-center">
            <div className="text-base font-bold text-neutral-900 font-mono">
              ₹{settledRevenue.toFixed(2)}
            </div>
            <div className="text-[11px] text-neutral-500">Settled</div>
          </div>
          <div className="px-4 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-center">
            <div className="text-base font-bold text-amber-700 font-mono">
              ₹{pendingRevenue.toFixed(2)}
            </div>
            <div className="text-[11px] text-neutral-500">Uncollected</div>
          </div>
          <div className="px-4 py-2 bg-neutral-50 border border-neutral-200 rounded-lg text-center">
            <div className="text-base font-bold text-neutral-900 font-mono">
              {payments && payments.length > 0 ? payments.length : closedSessions.length}
            </div>
            <div className="text-[11px] text-neutral-500">Payments</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 mb-6 bg-white border border-neutral-200 p-1 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('billing')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
            activeTab === 'billing'
              ? 'bg-neutral-900 text-white'
              : 'text-neutral-600 hover:bg-neutral-100'
          }`}
        >
          Active Table Bills ({openSessions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
            activeTab === 'history'
              ? 'bg-neutral-900 text-white'
              : 'text-neutral-600 hover:bg-neutral-100'
          }`}
        >
          Payment History ({payments && payments.length > 0 ? payments.length : closedSessions.length})
        </button>
      </div>

      {activeTab === 'billing' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
          {/* Left Queue */}
          <div className="bg-white p-4 rounded-xl border border-neutral-200 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
              <h2 className="text-sm font-bold text-neutral-900">Active Dining Sessions</h2>
              <span className="text-xs text-neutral-500">{openSessions.length} open</span>
            </div>

            {openSessions.length === 0 ? (
              <div className="text-center py-10 text-xs text-neutral-500">
                No active dining sessions.
              </div>
            ) : (
              <div className="space-y-2 max-h-[580px] overflow-y-auto">
                {openSessions.map((sess) => {
                  const isSelected = selectedSessionId === sess.id;
                  const isBillReq = sess.status === 'BILL_REQUESTED';
                  return (
                    <button
                      type="button"
                      key={sess.id}
                      onClick={() => setSelectedSessionId(sess.id)}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-neutral-900 text-white border-neutral-900'
                          : isBillReq
                          ? 'bg-amber-50 border-amber-300 text-neutral-900'
                          : 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200 text-neutral-900'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-sm">Table {sess.tableNumber}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : isBillReq
                              ? 'bg-amber-200 text-amber-900'
                              : 'bg-neutral-200 text-neutral-700'
                          }`}
                        >
                          {isBillReq ? 'Bill Requested' : sess.status}
                        </span>
                      </div>
                      <div
                        className={`flex justify-between text-xs ${
                          isSelected ? 'text-neutral-300' : 'text-neutral-600'
                        }`}
                      >
                        <span>
                          {sess.orderIds?.length || 0} orders
                        </span>
                        <span className="font-mono font-bold">
                          ₹{Number(sess.total || 0).toFixed(2)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Billing Terminal */}
          {activeSession ? (
            <div className="bg-white p-6 rounded-xl border border-neutral-200 space-y-5">
              <div className="flex flex-wrap justify-between items-start gap-4 border-b border-neutral-200 pb-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h2 className="text-xl font-bold text-neutral-900">
                      Table {activeSession.tableNumber}
                    </h2>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 text-neutral-800 border border-neutral-200">
                      {activeSession.status}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500">
                    {activeSession.customerName || `Table ${activeSession.tableNumber} Guest`} •{' '}
                    {activeSession.section}
                  </p>
                </div>

                <div className="text-right text-xs text-neutral-500 font-mono">
                  <div>Session: {activeSession.id}</div>
                  <div>
                    Opened: {new Date(activeSession.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>

              {/* Consolidated Bill Table */}
              <div>
                <h3 className="text-xs font-bold uppercase text-neutral-500 mb-2">
                  Consolidated Bill ({consolidatedSessionBill?.ordersCount || 0} orders)
                </h3>
                <div className="border border-neutral-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                        <th className="p-3 font-semibold">Item</th>
                        <th className="p-3 text-center font-semibold">Portion</th>
                        <th className="p-3 text-center font-semibold">Qty</th>
                        <th className="p-3 text-right font-semibold">Rate</th>
                        <th className="p-3 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {consolidatedSessionBill?.items?.length > 0 ? (
                        consolidatedSessionBill.items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="p-3 font-medium text-neutral-900">{item.name}</td>
                            <td className="p-3 text-center text-neutral-500">
                              {item.selectedPortion || 'Standard'}
                            </td>
                            <td className="p-3 text-center font-bold">{item.quantity}</td>
                            <td className="p-3 text-right font-mono">₹{item.price.toFixed(2)}</td>
                            <td className="p-3 text-right font-mono font-bold">
                              ₹{item.totalAmount.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-neutral-400">
                            No items ordered yet in this session.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment Method & Settlement */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="space-y-3">
                  <div className="text-xs font-bold uppercase text-neutral-500">
                    Payment Method
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'Cash', label: 'Cash', icon: Banknote },
                      { id: 'UPI', label: 'UPI', icon: QrCode },
                      { id: 'Card', label: 'Card', icon: CreditCard }
                    ].map((m) => {
                      const Icon = m.icon;
                      const isSel = paymentMethod === m.id;
                      return (
                        <button
                          type="button"
                          key={m.id}
                          disabled={activeSession.status === 'CLOSED'}
                          onClick={() => setPaymentMethod(m.id)}
                          className={`p-3 rounded-lg flex items-center justify-center gap-2 text-xs font-semibold border cursor-pointer ${
                            isSel
                              ? 'bg-neutral-900 text-white border-neutral-900'
                              : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                          }`}
                        >
                          <Icon size={15} />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {paymentMethod === 'Cash' && activeSession.status !== 'CLOSED' && (
                    <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 space-y-2">
                      <label className="block text-xs text-neutral-600 font-medium">
                        Cash Received (₹)
                      </label>
                      <input
                        type="number"
                        placeholder="Enter amount"
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-white border border-neutral-300 text-sm font-mono"
                      />
                      <div className="flex justify-between text-xs font-mono">
                        <span className="text-neutral-500">Change Due:</span>
                        <span className="font-bold text-emerald-700">₹{changeDue.toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 flex flex-col justify-between space-y-4">
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-neutral-600">
                      <span>Subtotal</span>
                      <span className="font-mono">
                        ₹{(consolidatedSessionBill?.subtotal || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-neutral-600">
                      <span>GST (5%)</span>
                      <span className="font-mono">
                        ₹{(consolidatedSessionBill?.tax || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-neutral-900 font-bold text-base border-t border-neutral-200 pt-2">
                      <span>Total Due</span>
                      <span className="font-mono">₹{targetTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {activeSession.status === 'CLOSED' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setViewingReceiptOrder({
                          id: activeSession.id,
                          receiptNumber: activeSession.receiptNumber || activeSession.id,
                          orderType: 'dine-in',
                          tableNumber: activeSession.tableNumber,
                          customerName:
                            activeSession.customerName || `Table ${activeSession.tableNumber} Guest`,
                          createdAt: activeSession.openedAt,
                          paidAt: activeSession.closedAt,
                          paymentMethod: activeSession.paymentMethod || 'UPI',
                          items: consolidatedSessionBill?.items || [],
                          subtotal: consolidatedSessionBill?.subtotal || 0,
                          taxAmount: consolidatedSessionBill?.tax || 0,
                          total: targetTotal
                        });
                        setShowReceiptModal(true);
                      }}
                      className="w-full py-2.5 px-4 rounded-lg bg-neutral-900 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Printer size={15} /> Print Receipt
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSettleSession}
                      disabled={
                        isProcessing ||
                        !consolidatedSessionBill ||
                        consolidatedSessionBill.items.length === 0
                      }
                      className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {isProcessing
                        ? 'Processing...'
                        : `Complete Payment & Close Session (₹${targetTotal.toFixed(2)})`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-16 px-4 text-center bg-white border border-neutral-200 rounded-xl">
              <UtensilsCrossed size={32} className="text-neutral-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-neutral-900">No active dining sessions.</h3>
              <p className="text-xs text-neutral-500 mt-1">
                Active table sessions appear here when customers scan a table QR code.
              </p>
            </div>
          )}
        </div>
      ) : (
        /* PAYMENT HISTORY (SEPARATE PAYMENTS COLLECTION) */
        <div className="bg-white rounded-xl border border-neutral-200 p-5">
          <h2 className="text-sm font-bold text-neutral-900 mb-4">Payment History</h2>
          {(!payments || payments.length === 0) && closedSessions.length === 0 ? (
            <div className="text-center py-12 text-xs text-neutral-500">
              No payment records.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                    <th className="p-3 font-semibold">Receipt # / Payment ID</th>
                    <th className="p-3 font-semibold">Source / Table</th>
                    <th className="p-3 font-semibold">Method</th>
                    <th className="p-3 font-semibold">Status</th>
                    <th className="p-3 font-semibold">Time</th>
                    <th className="p-3 text-right font-semibold">Total</th>
                    <th className="p-3 text-right font-semibold">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {(payments && payments.length > 0 ? payments : closedSessions).map((rec) => {
                    const sessId = rec.sessionId || rec.id;
                    const bill = sessId ? generateSessionBill(sessId) : null;
                    const amount = rec.amount ?? rec.total ?? 0;
                    const payStatus = rec.paymentStatus || 'SUCCESS';
                    return (
                      <tr key={rec.id}>
                        <td className="p-3 font-mono font-semibold">
                          {rec.receiptNumber || rec.paymentId || rec.id}
                        </td>
                        <td className="p-3 font-semibold">
                          {rec.tableNumber ? `Table ${rec.tableNumber}` : 'Online Order'}
                        </td>
                        <td className="p-3">{rec.paymentMethod || 'UPI'}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              payStatus === 'SUCCESS' || payStatus === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : payStatus === 'REFUNDED' || payStatus === 'FAILED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {payStatus}
                          </span>
                        </td>
                        <td className="p-3 text-neutral-500">
                          {rec.createdAt || rec.closedAt
                            ? new Date(rec.createdAt || rec.closedAt).toLocaleString()
                            : '—'}
                        </td>
                        <td className="p-3 text-right font-mono font-bold">
                          ₹{Number(amount).toFixed(2)}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const ordMatch = rec.orderId
                                ? orders.find((o) => o.id === rec.orderId)
                                : null;
                              setViewingReceiptOrder({
                                id: rec.sessionId || rec.orderId || rec.id,
                                receiptNumber: rec.receiptNumber || rec.paymentId || rec.id,
                                orderType: rec.tableNumber ? 'dine-in' : 'online',
                                tableNumber: rec.tableNumber || null,
                                customerName:
                                  rec.customerName ||
                                  (rec.tableNumber ? `Table ${rec.tableNumber} Guest` : 'Guest'),
                                createdAt: rec.createdAt || rec.openedAt,
                                paidAt: rec.createdAt || rec.closedAt,
                                paymentMethod: rec.paymentMethod || 'UPI',
                                items: bill?.items || ordMatch?.items || [],
                                subtotal: rec.subtotal ?? ordMatch?.subtotal ?? 0,
                                taxAmount: rec.taxAmount ?? rec.tax ?? ordMatch?.taxAmount ?? 0,
                                total: Number(amount)
                              });
                              setShowReceiptModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold cursor-pointer"
                          >
                            <Receipt size={13} /> View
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

      {showReceiptModal && viewingReceiptOrder && (
        <ReceiptModal order={viewingReceiptOrder} onClose={() => setShowReceiptModal(false)} />
      )}
    </div>
  );
}
