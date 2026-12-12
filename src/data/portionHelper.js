/**
 * Generates portion options matching the restaurant menu.
 * Shared across UI CustomizationModal and Firestore restaurantService price verification.
 */
export function getDishPortions(dish) {
  if (!dish) return [];
  if (dish.portions && Array.isArray(dish.portions) && dish.portions.length > 0) {
    return dish.portions;
  }

  const base = Number(dish.price) || 300;
  const name = (dish.name || '').toLowerCase();
  const cat = (dish.category || '').toLowerCase();

  if (name.includes('biryani') || cat.includes('biryani') || cat.includes('rice')) {
    const half = base;
    const full = Math.round((base * 1.647) / 10) * 10;
    const g500 = Math.round((base * 2.823) / 10) * 10;
    const kg1 = Math.round((base * 4.764) / 10) * 10;

    return [
      { id: 'half', name: 'Half', price: half },
      { id: 'full', name: 'Full', price: full },
      { id: '500g', name: '500 Grams', price: g500 },
      { id: '1kg', name: '1 Kg', price: kg1 }
    ];
  }

  if (cat.includes('seafood') || cat.includes('meat') || cat.includes('mains')) {
    return [
      { id: 'half', name: 'Half', price: base },
      { id: 'full', name: 'Full', price: Math.round((base * 1.65) / 10) * 10 },
      { id: '500g', name: '500 Grams', price: Math.round((base * 2.8) / 10) * 10 },
      { id: '1kg', name: '1 Kg (Handi)', price: Math.round((base * 4.75) / 10) * 10 }
    ];
  }

  if (cat.includes('starters')) {
    return [
      { id: 'regular', name: 'Regular Portion (6 Pcs)', price: base },
      { id: 'large', name: 'Full Plate (12 Pcs)', price: Math.round((base * 1.75) / 10) * 10 }
    ];
  }

  if (cat.includes('bhakri') || cat.includes('breads')) {
    return [
      { id: 'single', name: '1 Piece', price: base },
      { id: 'double', name: '2 Pieces', price: base * 2 },
      { id: 'pack4', name: 'Pack of 4 Pieces', price: Math.round((base * 3.8) / 5) * 5 }
    ];
  }

  if (cat.includes('drinks') || cat.includes('desserts')) {
    return [
      { id: 'single', name: 'Single Serving', price: base },
      { id: 'double', name: 'Double Serving', price: Math.round((base * 1.9) / 5) * 5 },
      { id: 'pack4', name: 'Family Pack (4 Servings)', price: Math.round((base * 3.6) / 10) * 10 }
    ];
  }

  return [
    { id: 'regular', name: 'Standard Portion', price: base },
    { id: 'special', name: 'Special Large (+ Solkadhi & Extra Bhakri)', price: base + 80 }
  ];
}
