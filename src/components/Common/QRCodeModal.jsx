import React, { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { X, Download, Printer, Copy, Check, ExternalLink } from 'lucide-react';

export default function QRCodeModal({ table, onClose, onOpenDineIn }) {
  const [copied, setCopied] = useState(false);
  const qrWrapperRef = useRef(null);

  if (!table) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const dineInUrl = `${origin}/dine-in?table=${encodeURIComponent(table.id)}&token=${encodeURIComponent(table.qrToken)}`;

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(dineInUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadQR = () => {
    const sourceCanvas = qrWrapperRef.current?.querySelector('canvas');
    if (!sourceCanvas) return;

    // Export a clean white card PNG containing header, QR code, and scan instruction
    const exportCanvas = document.createElement('canvas');
    const width = 400;
    const height = 490;
    exportCanvas.width = width;
    exportCanvas.height = height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`Table ${table.number}`, width / 2, 62);

    ctx.fillStyle = '#4b5563';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('Kokan Kinara', width / 2, 90);

    ctx.fillStyle = '#6b7280';
    ctx.font = '14px sans-serif';
    ctx.fillText('Scan to View Menu', width / 2, 116);

    const qrSize = 270;
    const qrX = (width - qrSize) / 2;
    const qrY = 140;
    ctx.drawImage(sourceCanvas, qrX, qrY, qrSize, qrSize);

    ctx.fillStyle = '#6b7280';
    ctx.font = '12px monospace';
    ctx.fillText(table.section || 'Dining Hall', width / 2, 445);

    const link = document.createElement('a');
    link.download = `kokan-kinara-table-${table.number}-qr.png`;
    link.href = exportCanvas.toDataURL('image/png');
    link.click();
  };

  const handlePrint = () => {
    const sourceCanvas = qrWrapperRef.current?.querySelector('canvas');
    const dataUrl = sourceCanvas ? sourceCanvas.toDataURL('image/png') : '';
    const printWindow = window.open('', '_blank', 'width=460,height=600');
    if (!printWindow) {
      window.print();
      return;
    }
    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Table ${table.number} - Kokan Kinara QR</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; color: #111; }
            .card { border: 2px solid #111; border-radius: 12px; padding: 32px 36px; text-align: center; width: 320px; }
            h1 { margin: 0 0 4px; font-size: 26px; }
            h2 { margin: 0 0 8px; font-size: 16px; color: #374151; font-weight: 700; }
            p { margin: 0 0 20px; font-size: 13px; color: #6b7280; }
            img { width: 240px; height: 240px; display: block; margin: 0 auto 16px; }
            .meta { font-size: 12px; color: #6b7280; font-family: monospace; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>Table ${table.number}</h1>
            <h2>Kokan Kinara</h2>
            <p>Scan to View Menu</p>
            ${dataUrl ? `<img src="${dataUrl}" alt="Table ${table.number} QR Code" />` : ''}
            <div class="meta">${table.section || 'Dining Hall'} • Seats ${table.capacity}</div>
          </div>
          <script>
            window.onload = function () { window.print(); };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-neutral-200 relative text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-0.5 pt-1">
          <h3 className="text-xl font-bold text-neutral-900">Table {table.number}</h3>
          <p className="text-sm font-semibold text-neutral-700">Kokan Kinara</p>
          <p className="text-xs text-neutral-500">Scan to View Menu</p>
        </div>

        <div
          ref={qrWrapperRef}
          className="p-4 bg-white border border-neutral-200 rounded-lg flex flex-col items-center justify-center"
        >
          <QRCodeCanvas
            value={dineInUrl}
            size={210}
            level="H"
            includeMargin={true}
            bgColor="#ffffff"
            fgColor="#111827"
          />
          <span className="mt-2 text-[11px] text-neutral-500 font-mono">
            {table.section || 'Dining Hall'} • {table.capacity} seats
          </span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-50 rounded-lg border border-neutral-200">
          <input
            type="text"
            readOnly
            value={dineInUrl}
            className="bg-transparent text-[11px] font-mono text-neutral-600 w-full outline-none truncate"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="p-1.5 bg-white hover:bg-neutral-100 text-neutral-700 rounded border border-neutral-200 transition-colors shrink-0 cursor-pointer"
            title="Copy QR URL"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        {(origin.includes('localhost') || origin.includes('127.0.0.1')) && (
          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-left">
            Local preview tip: to scan from a phone on the same Wi-Fi, run <code className="font-mono font-semibold">npm run dev -- --host</code> and open via your computer&apos;s LAN IP instead of localhost.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadQR}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download QR</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold rounded-lg border border-neutral-200 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print QR</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            if (onOpenDineIn) {
              onOpenDineIn(table.id, table.qrToken);
            } else {
              window.open(dineInUrl, '_blank');
            }
          }}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 text-xs font-medium rounded-lg border border-neutral-200 transition-colors cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Open Table {table.number} Menu</span>
        </button>
      </div>
    </div>
  );
}
