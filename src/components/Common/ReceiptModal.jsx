import React from 'react';
import { Printer, X } from 'lucide-react';

export default function ReceiptModal({ order, onClose }) {
  if (!order) return null;

  const handlePrint = () => {
    window.print();
  };

  const subtotal = Number(order.subtotal) || 0;
  const taxAmount = Number(order.taxAmount) || 0;
  const discountAmount = Number(order.discountAmount) || 0;
  const total = Number(order.total) || 0;

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 font-mono text-neutral-900"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white text-neutral-900 rounded-xl p-6 shadow-xl relative border border-neutral-200"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-600 transition-colors cursor-pointer"
          aria-label="Close receipt"
        >
          <X size={16} />
        </button>

        <div className="text-center border-b border-dashed border-neutral-300 pb-4 mb-4">
          <h2 className="text-xl font-bold tracking-tight text-neutral-900 font-sans">
            KOKAN KINARA
          </h2>
          <p className="text-xs text-neutral-500 font-sans mt-0.5">
            Dine-In Tax Receipt
          </p>
        </div>

        <div className="text-xs text-neutral-700 mb-4 space-y-1">
          <div className="flex justify-between">
            <span>Receipt #:</span>
            <strong className="text-neutral-900">{order.receiptNumber || order.id}</strong>
          </div>
          <div className="flex justify-between">
            <span>Reference ID:</span>
            <strong className="text-neutral-900">#{order.id}</strong>
          </div>
          <div className="flex justify-between">
            <span>Date & Time:</span>
            <span>{new Date(order.paidAt || order.createdAt).toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span>Table:</span>
            <strong className="text-neutral-900">
              {order.tableNumber ? `Table ${order.tableNumber}` : 'Dine-In'}
            </strong>
          </div>
          <div className="flex justify-between">
            <span>Guest:</span>
            <span className="text-neutral-900 font-semibold">
              {order.customerName || (order.tableNumber ? `Table ${order.tableNumber} Guest` : 'Guest')}
            </span>
          </div>
        </div>

        <div className="border-t border-b border-neutral-300 py-3 mb-3">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-neutral-500 text-left border-b border-dashed border-neutral-300 text-[11px]">
                <th className="pb-1.5 font-semibold">Item</th>
                <th className="pb-1.5 text-center font-semibold">Qty</th>
                <th className="pb-1.5 text-right font-semibold">Rate</th>
                <th className="pb-1.5 text-right font-semibold">Amt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {(order.items || []).map((item, idx) => (
                <tr key={idx} className="text-neutral-900">
                  <td className="py-1.5 pr-2 max-w-[170px] truncate">{item.name}</td>
                  <td className="py-1.5 text-center font-bold">{item.quantity}</td>
                  <td className="py-1.5 text-right">₹{(Number(item.price) || 0).toFixed(2)}</td>
                  <td className="py-1.5 text-right font-bold">
                    ₹{((Number(item.price) || 0) * (Number(item.quantity) || 1)).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="text-xs text-neutral-700 space-y-1 mb-4">
          <div className="flex justify-between">
            <span>Subtotal:</span>
            <span>₹{subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span>GST (5%):</span>
            <span>₹{taxAmount.toFixed(2)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-neutral-800 font-semibold">
              <span>Discount:</span>
              <span>-₹{discountAmount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold text-neutral-900 border-t border-dashed border-neutral-300 pt-2 mt-1">
            <span>TOTAL:</span>
            <span>₹{total.toFixed(2)}</span>
          </div>
          {order.paymentMethod && (
            <div className="flex justify-between text-xs mt-1 text-neutral-900 font-semibold">
              <span>Payment Mode:</span>
              <span>PAID via {order.paymentMethod}</span>
            </div>
          )}
        </div>

        <div className="text-center border-t border-dashed border-neutral-300 pt-3 text-[11px] text-neutral-500 font-sans">
          Thank you for dining at Kokan Kinara.
        </div>

        <div className="flex gap-2.5 mt-5 font-sans">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 py-2.5 rounded-lg bg-neutral-900 text-white font-semibold text-xs flex items-center justify-center gap-2 hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <Printer size={15} /> Print Receipt
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold text-xs transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
