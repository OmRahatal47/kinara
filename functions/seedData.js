// Canonical restaurant configuration seed (NO transactional/demo data)

export const SEED_SYSTEM_CONFIG = {
  restaurantName: 'Kokan Kinara',
  tagline: 'Malvan Coastal Dining',
  taxRate: 0.05,
  currencySymbol: '₹',
  allowMultiRoundOrders: true,
  autoActivateSessionOnQRScan: true
};

export const SEED_TABLES = [
  { id: 'T1', number: 1, capacity: 2, section: 'Indoor AC', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t1-9a7f' },
  { id: 'T2', number: 2, capacity: 4, section: 'Window View', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t2-4c8d' },
  { id: 'T3', number: 3, capacity: 4, section: 'Window View', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t3-7e2a' },
  { id: 'T4', number: 4, capacity: 6, section: 'Family Hall', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t4-1b5e' },
  { id: 'T5', number: 5, capacity: 2, section: 'Garden Patio', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t5-8f3c' },
  { id: 'T6', number: 6, capacity: 8, section: 'VIP Lounge', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t6-2d9b' },
  { id: 'T7', number: 7, capacity: 4, section: 'Garden Patio', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t7-5a1e' },
  { id: 'T8', number: 8, capacity: 6, section: 'Rooftop Terrace', status: 'available', activeSessionId: null, qrToken: 'kk-qr-t8-3c4f' }
];

export const SEED_INGREDIENTS = [
  { id: 'ing-chicken', name: 'Chicken', unit: 'g', stockQuantity: 25000, minThreshold: 3000 },
  { id: 'ing-rice', name: 'Rice', unit: 'g', stockQuantity: 40000, minThreshold: 5000 },
  { id: 'ing-paneer', name: 'Paneer', unit: 'g', stockQuantity: 15000, minThreshold: 2000 },
  { id: 'ing-prawns', name: 'Prawns', unit: 'g', stockQuantity: 12000, minThreshold: 2000 },
  { id: 'ing-onion', name: 'Onion', unit: 'g', stockQuantity: 30000, minThreshold: 4000 },
  { id: 'ing-tomato', name: 'Tomato', unit: 'g', stockQuantity: 25000, minThreshold: 3000 },
  { id: 'ing-oil', name: 'Oil', unit: 'ml', stockQuantity: 20000, minThreshold: 2500 },
  { id: 'ing-spices', name: 'Spices', unit: 'g', stockQuantity: 10000, minThreshold: 1500 }
];
