/**
 * Infers per-serving ingredient usage for a menu item when an explicit
 * `dish.recipe` array is not stored on the Firestore menu document.
 */
export const inferDishRecipe = (dish = {}) => {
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

  if (cat.includes('thali') || cat.includes('rice') || name.includes('thali')) {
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
};
