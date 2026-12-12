// Server-side authoritative pricing, portion resolution & promo validation

export const PROMO_CODES = {
  WELCOME10: { code: 'WELCOME10', discountType: 'percentage', value: 10, label: '10% Welcome Discount' },
  CHEF20: { code: 'CHEF20', discountType: 'percentage', value: 20, label: '20% Chef Special Offer' },
  FLAT50: { code: 'FLAT50', discountType: 'fixed', value: 50, label: '₹50 Instant Flat Off' }
};

export function getDishPortions(dish) {
  if (!dish) return [];
  if (dish.portions && Array.isArray(dish.portions) && dish.portions.length > 0) {
    return dish.portions;
  }

  const base = Number(dish.price) || 0;
  const name = (dish.name || '').toLowerCase();
  const cat = (dish.category || '').toLowerCase();

  if (name.includes('biryani') || cat.includes('biryani') || cat.includes('rice')) {
    return [
      { id: 'half', name: 'Half', price: base },
      { id: 'full', name: 'Full', price: Math.round((base * 1.647) / 10) * 10 },
      { id: '500g', name: '500 Grams', price: Math.round((base * 2.823) / 10) * 10 },
      { id: '1kg', name: '1 Kg', price: Math.round((base * 4.764) / 10) * 10 }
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

export function resolveAuthoritativeItemPrice(dish, requestedPortion) {
  const basePrice = Number(dish.price);
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    throw new Error(`Invalid menu price configured for "${dish.name}".`);
  }

  if (!requestedPortion || requestedPortion === 'Standard') {
    return { portionName: 'Standard', unitPrice: basePrice };
  }

  const portions = getDishPortions(dish);
  const normalized = String(requestedPortion).trim().toLowerCase();
  const match = portions.find(
    (p) => p.name.toLowerCase() === normalized || p.id.toLowerCase() === normalized
  );
  if (!match) {
    throw new Error(`Invalid portion "${requestedPortion}" for "${dish.name}".`);
  }
  return { portionName: match.name, unitPrice: Number(match.price) };
}

export function inferDishRecipe(dish) {
  if (Array.isArray(dish.recipe) && dish.recipe.length > 0) {
    return dish.recipe;
  }
  const name = (dish.name || '').toLowerCase();
  const cat = (dish.category || '').toLowerCase();

  if (name.includes('biryani')) {
    return [
      ...(name.includes('chicken') ? [{ ingredientId: 'ing-chicken', amount: 250 }] : []),
      ...(name.includes('prawns') || name.includes('kolambi')
        ? [{ ingredientId: 'ing-prawns', amount: 200 }]
        : []),
      ...(name.includes('paneer') || name.includes('veg') ? [{ ingredientId: 'ing-paneer', amount: 150 }] : []),
      { ingredientId: 'ing-rice', amount: 200 },
      { ingredientId: 'ing-onion', amount: 60 },
      { ingredientId: 'ing-oil', amount: 20 },
      { ingredientId: 'ing-spices', amount: 15 }
    ];
  }

  if (name.includes('paneer')) {
    return [
      { ingredientId: 'ing-paneer', amount: 180 },
      { ingredientId: 'ing-onion', amount: 60 },
      { ingredientId: 'ing-tomato', amount: 60 },
      { ingredientId: 'ing-oil', amount: 15 },
      { ingredientId: 'ing-spices', amount: 12 }
    ];
  }

  if (name.includes('prawn') || name.includes('kolambi')) {
    return [
      { ingredientId: 'ing-prawns', amount: 200 },
      { ingredientId: 'ing-onion', amount: 50 },
      { ingredientId: 'ing-oil', amount: 20 },
      { ingredientId: 'ing-spices', amount: 15 }
    ];
  }

  if (name.includes('chicken')) {
    return [
      { ingredientId: 'ing-chicken', amount: 220 },
      { ingredientId: 'ing-onion', amount: 60 },
      { ingredientId: 'ing-tomato', amount: 50 },
      { ingredientId: 'ing-oil', amount: 20 },
      { ingredientId: 'ing-spices', amount: 15 }
    ];
  }

  if (cat.includes('thali') || cat.includes('rice')) {
    return [
      { ingredientId: 'ing-rice', amount: 150 },
      { ingredientId: 'ing-onion', amount: 40 },
      { ingredientId: 'ing-oil', amount: 10 },
      { ingredientId: 'ing-spices', amount: 10 }
    ];
  }

  return [
    { ingredientId: 'ing-oil', amount: 10 },
    { ingredientId: 'ing-spices', amount: 5 }
  ];
}
