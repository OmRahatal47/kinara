// Official Kokan Kinara Restaurant Data (Pure Veg & Non-Veg Menu)

export const DEFAULT_TODAYS_SPECIAL_IDS = [
  'kk-thali-1', // Surmai Thali
  'kk-thali-2', // Pomfret Thali
  'kk-thali-3', // Prawns / Kolambi Thali
  'kk-thali-7', // Special Mutton Thali
  'kk-thali-10', // Gavran Chicken Thali
  'kk-sea-1',   // Surmai Tawa Rava Fry
  'kk-sea-3',   // Paplet Tawa Rava Fry
  'kk-rice-1',  // Chicken Dum Biryani
  'kk-drink-1', // Authentic Kokani Solkadhi
  'kk-drink-3'  // Ukadiche Modak
];

export const DEFAULT_WEEKLY_BEST_IDS = [
  'kk-thali-1', // Surmai Thali
  'kk-sea-3',   // Paplet Tawa Rava Fry
  'kk-rice-1',  // Chicken Dum Biryani
  'kk-drink-1', // Authentic Kokani Solkadhi
  'kk-sea-8',   // Fresh Bombil Rava Fry
  'kk-snack-3'  // Kothimbir Vadi
];

export const DEFAULT_MONTHLY_BEST_IDS = [
  'kk-thali-3',  // Prawns / Kolambi Thali
  'kk-thali-7',  // Special Mutton Thali
  'kk-veg-3',    // Paneer Peshwai
  'kk-drink-3',  // Ukadiche Modak
  'kk-sea-10',   // Surmai Malvani Handi
  'kk-meat-1',   // Mutton Fry Special
  'kk-thali-10'  // Gavran Chicken Thali
];

const RAW_MENU = [
  // ==========================================
  // 1. Thali Special
  // ==========================================
  {
    id: 'kk-thali-1',
    name: 'Surmai Thali',
    category: 'Thali Special',
    price: 440,
    description: 'Fresh Kingfish (Surmai) Fry, authentic Malvani fish curry, Solkadhi, Tandul Bhakri/Chapati, Indrayani rice & salad.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80',
    prepTime: '15-20 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-thali-2',
    rating: 5.0,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-2',
    name: 'Pomfret Thali',
    category: 'Thali Special',
    price: 440,
    description: 'Crispy rava-fried Pomfret fish, rich Malvani curry, Solkadhi, fresh Bhakri/Chapati, rice and onion salad.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=600&q=80',
    prepTime: '15-20 mins',
    inStock: true,
    stockCount: 15,
    suggestedAlternativeId: 'kk-thali-1',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-3',
    name: 'Prawns / Kolambi Thali',
    category: 'Thali Special',
    price: 440,
    description: 'Golden crispy fried prawns, savory Kolambi curry, refreshing Solkadhi, choice of Bhakri, steamed Indrayani rice.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1559742811-822873691df8?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-thali-1',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-4',
    name: 'Rawas Thali',
    category: 'Thali Special',
    price: 440,
    description: 'Indian Salmon (Rawas) tawa fry with coastal spiced curry, fresh Bhakri, Solkadhi and fragrant rice.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 12,
    suggestedAlternativeId: 'kk-thali-1',
    rating: 4.8,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-5',
    name: 'Bangda / Mackerel Thali',
    category: 'Thali Special',
    price: 300,
    description: 'Traditional coastal Bangda tawa fry, tangy kokum-infused fish curry, Solkadhi, hot Bhakri and rice.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=600&q=80',
    prepTime: '12-15 mins',
    inStock: true,
    stockCount: 22,
    suggestedAlternativeId: 'kk-thali-1',
    rating: 4.8,
    spicyLevel: 3
  },
  {
    id: 'kk-thali-6',
    name: 'Crab / Khekda Thali',
    category: 'Thali Special',
    price: 360,
    description: 'Authentic sea crab cooked in roasted coconut Malvani masala, served with Solkadhi, Bhakri, and Indrayani rice.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
    prepTime: '20 mins',
    inStock: true,
    stockCount: 10,
    suggestedAlternativeId: 'kk-thali-1',
    rating: 4.9,
    spicyLevel: 3
  },
  {
    id: 'kk-thali-7',
    name: 'Special Mutton Thali',
    category: 'Thali Special',
    price: 450,
    description: 'Tender Bokad mutton sukka, rich Pandhra/Tambda rassa, Solkadhi, Jowar/Bajra Bhakri, rice, and kanda-limbu.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1545247181-516773cae754?auto=format&fit=crop&w=600&q=80',
    prepTime: '15-20 mins',
    inStock: true,
    stockCount: 16,
    suggestedAlternativeId: 'kk-thali-8',
    rating: 5.0,
    spicyLevel: 3
  },
  {
    id: 'kk-thali-8',
    name: 'Mutton Sadhi Thali',
    category: 'Thali Special',
    price: 370,
    description: 'Traditional goat mutton curry, aromatic rassa, 2 Bhakri or Chapatis, Indrayani rice, and fresh onion.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-thali-7',
    rating: 4.8,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-9',
    name: 'Special Chicken Thali',
    category: 'Thali Special',
    price: 350,
    description: 'Crispy fried chicken sukka, flavorful Malvani chicken gravy, aalani soup, 2 Bhakris, and Indrayani rice.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-thali-10',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-10',
    name: 'Gavran Chicken Thali',
    category: 'Thali Special',
    price: 380,
    description: 'Free-range country chicken cooked in fiery traditional spices, aalani soup, Bhakri, and rice.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=600&q=80',
    prepTime: '20 mins',
    inStock: true,
    stockCount: 14,
    suggestedAlternativeId: 'kk-thali-9',
    rating: 5.0,
    spicyLevel: 3
  },
  {
    id: 'kk-thali-11',
    name: 'Gharghuti Veg Thali',
    category: 'Thali Special',
    price: 180,
    description: 'Homestyle paneer/veg sabzi, dal fry, 3 chapatis or 2 bhakris, Indrayani rice, papad, pickle & sweet.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80',
    prepTime: '10-12 mins',
    inStock: true,
    stockCount: 30,
    suggestedAlternativeId: 'kk-thali-12',
    rating: 4.8,
    spicyLevel: 1
  },
  {
    id: 'kk-thali-12',
    name: 'Pithla Bhakri Thali',
    category: 'Thali Special',
    price: 160,
    description: 'Authentic village style hot besan pithla, 2 hot Jowar/Bajra Bhakris, thecha (green chilli chutney), kanda & taak.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '10 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-thali-11',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-thali-13',
    name: 'Punjabi Veg Thali',
    category: 'Thali Special',
    price: 250,
    description: 'Paneer Butter Masala, Mixed Veg, Dal Tadka, Jeera Rice, 2 Butter Rotis, Gulab Jamun, Papad & Salad.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-thali-11',
    rating: 4.9,
    spicyLevel: 1
  },

  // ==========================================
  // 2. Seafood Special
  // ==========================================
  {
    id: 'kk-sea-1',
    name: 'Surmai Tawa Rava Fry',
    category: 'Seafood',
    price: 330,
    description: 'Fresh Kingfish coated in spiced semolina (rava) crust and shallow-fried golden on tawa with lemon wedges.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=600&q=80',
    prepTime: '12-15 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-sea-2',
    rating: 5.0,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-2',
    name: 'Surmai Masala',
    category: 'Seafood',
    price: 350,
    description: 'Surmai fish steaks simmered in traditional Konkani coconut-garlic-triphala red gravy.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 15,
    suggestedAlternativeId: 'kk-sea-1',
    rating: 4.9,
    spicyLevel: 3
  },
  {
    id: 'kk-sea-3',
    name: 'Paplet Tawa Rava Fry',
    category: 'Seafood',
    price: 350,
    description: 'Whole silver Pomfret marinated in chili paste & kokum, crusted in crispy semolina and shallow-fried.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 14,
    suggestedAlternativeId: 'kk-sea-4',
    rating: 5.0,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-4',
    name: 'Paplet Tandoori',
    category: 'Seafood',
    price: 350,
    description: 'Whole Pomfret roasted to smoky perfection in clay tandoor with aromatic tandoori masala.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
    prepTime: '18 mins',
    inStock: true,
    stockCount: 10,
    suggestedAlternativeId: 'kk-sea-3',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-5',
    name: 'Kolambi Tawa Rava Fry',
    category: 'Seafood',
    price: 320,
    description: 'Juicy butterflied tiger prawns crusted with seasoned rava, pan-fried to crisp perfection.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1559742811-822873691df8?auto=format&fit=crop&w=600&q=80',
    prepTime: '10-12 mins',
    inStock: true,
    stockCount: 22,
    suggestedAlternativeId: 'kk-sea-6',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-6',
    name: 'Kolambi Masala Curry',
    category: 'Seafood',
    price: 340,
    description: 'Succulent prawns tossed in rich coastal onion-tomato gravy with freshly ground coconut masala.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1559742811-822873691df8?auto=format&fit=crop&w=600&q=80',
    prepTime: '12 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-sea-5',
    rating: 4.8,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-7',
    name: 'Kolambi Tandoor / Prawns',
    category: 'Seafood',
    price: 300,
    description: 'Jumbo prawns skewered and char-grilled in tandoor with mustard oil, yogurt, and coastal spices.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1559742811-822873691df8?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 12,
    suggestedAlternativeId: 'kk-sea-5',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-8',
    name: 'Fresh Bombil Rava Fry',
    category: 'Seafood',
    price: 240,
    description: 'Fresh Bombay Duck fillets marinated in spicy green masala, rava-coated, and fried extra crispy outside, melt-in-mouth inside.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=600&q=80',
    prepTime: '10-12 mins',
    inStock: true,
    stockCount: 16,
    suggestedAlternativeId: 'kk-sea-1',
    rating: 5.0,
    spicyLevel: 2
  },
  {
    id: 'kk-sea-9',
    name: 'Khekda Masala / Crab',
    category: 'Seafood',
    price: 250,
    description: 'Fresh whole crabs cooked in thick roasted coconut gravy with ginger, garlic, and special Malvani garam masala.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
    prepTime: '18 mins',
    inStock: true,
    stockCount: 8,
    suggestedAlternativeId: 'kk-sea-6',
    rating: 4.8,
    spicyLevel: 3
  },
  {
    id: 'kk-sea-10',
    name: 'Surmai Malvani Handi',
    category: 'Seafood',
    price: 600,
    description: 'Family clay pot handi of fresh Kingfish cooked in royal Malvani coastal gravy (Serves 2-3).',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80',
    prepTime: '20 mins',
    inStock: true,
    stockCount: 10,
    suggestedAlternativeId: 'kk-sea-2',
    rating: 5.0,
    spicyLevel: 3
  },

  // ==========================================
  // 3. Meat & Poultry
  // ==========================================
  {
    id: 'kk-meat-1',
    name: 'Mutton Fry Special',
    category: 'Meat & Poultry',
    price: 320,
    description: 'Tender Bokad goat mutton slow-cooked with dry-roasted coconut, black peppercorns, and caramelized onions.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1545247181-516773cae754?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-meat-2',
    rating: 5.0,
    spicyLevel: 3
  },
  {
    id: 'kk-meat-2',
    name: 'Mutton Masala',
    category: 'Meat & Poultry',
    price: 350,
    description: 'Goat mutton cooked in dark spiced Maharashtrian gravy infused with bay leaves, cloves, and stone flowers.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1545247181-516773cae754?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-meat-1',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-meat-3',
    name: 'Mutton Kharda',
    category: 'Meat & Poultry',
    price: 330,
    description: 'Fiery mutton tossed in coarse crushed green chilli thecha and garlic on hot cast-iron skillet.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1545247181-516773cae754?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 12,
    suggestedAlternativeId: 'kk-meat-1',
    rating: 4.9,
    spicyLevel: 3
  },
  {
    id: 'kk-meat-4',
    name: 'Mutton Malvani Handi',
    category: 'Meat & Poultry',
    price: 650,
    description: 'Earthen pot full of tender goat mutton in authentic Malvani spice blend (Serves 2-3).',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1545247181-516773cae754?auto=format&fit=crop&w=600&q=80',
    prepTime: '20 mins',
    inStock: true,
    stockCount: 8,
    suggestedAlternativeId: 'kk-meat-2',
    rating: 5.0,
    spicyLevel: 3
  },
  {
    id: 'kk-meat-5',
    name: 'Chicken Masala Fry',
    category: 'Meat & Poultry',
    price: 180,
    description: 'Chicken pieces braised with roasted spices, garlic, curry leaves, and dry coconut.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=600&q=80',
    prepTime: '12 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-meat-6',
    rating: 4.8,
    spicyLevel: 2
  },
  {
    id: 'kk-meat-6',
    name: 'Butter Chicken Plate',
    category: 'Meat & Poultry',
    price: 280,
    description: 'Smoked tandoori chicken cooked in rich velvety tomato, butter, and cashew cream gravy.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 22,
    suggestedAlternativeId: 'kk-meat-5',
    rating: 4.9,
    spicyLevel: 1
  },
  {
    id: 'kk-meat-7',
    name: 'Chicken Malvani Handi',
    category: 'Meat & Poultry',
    price: 350,
    description: 'Clay pot cooked chicken in fiery Malvani roasted coconut curry (Serves 2).',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=600&q=80',
    prepTime: '18 mins',
    inStock: true,
    stockCount: 15,
    suggestedAlternativeId: 'kk-meat-6',
    rating: 4.9,
    spicyLevel: 3
  },
  {
    id: 'kk-meat-8',
    name: 'Chicken Tandoori Half',
    category: 'Meat & Poultry',
    price: 230,
    description: 'Charcoal grilled chicken half marinated in mustard oil, Kashmiri chilli, and hung curd.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?auto=format&fit=crop&w=600&q=80',
    prepTime: '18 mins',
    inStock: true,
    stockCount: 16,
    suggestedAlternativeId: 'kk-meat-9',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-meat-9',
    name: 'Chicken Angara Kebab',
    category: 'Meat & Poultry',
    price: 250,
    description: 'Smoky, fiery boneless chicken chunks roasted on skewers with crushed pepper and chili glaze.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1599488615731-7e5c2823ff28?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 14,
    suggestedAlternativeId: 'kk-meat-8',
    rating: 4.8,
    spicyLevel: 3
  },
  {
    id: 'kk-meat-10',
    name: 'Chicken Lollipop',
    category: 'Meat & Poultry',
    price: 200,
    description: 'Crispy fried frenched chicken winglets tossed with garlic and Schezwan dip (6 pieces).',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1625813506062-0aeb1d7a094b?auto=format&fit=crop&w=600&q=80',
    prepTime: '12 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-meat-5',
    rating: 4.8,
    spicyLevel: 2
  },

  // ==========================================
  // 4. Veg Mains
  // ==========================================
  {
    id: 'kk-veg-1',
    name: 'Paneer Butter Masala',
    category: 'Veg Mains',
    price: 240,
    description: 'Soft cottage cheese cubes cooked in rich, sweet and creamy tomato-butter gravy with kasuri methi.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '12-15 mins',
    inStock: true,
    stockCount: 24,
    suggestedAlternativeId: 'kk-veg-2',
    rating: 4.9,
    spicyLevel: 1
  },
  {
    id: 'kk-veg-2',
    name: 'Paneer Tikka Masala',
    category: 'Veg Mains',
    price: 260,
    description: 'Tandoor-charred spiced paneer cubes in onion-capsicum spiced red masala sauce.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-veg-1',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-veg-3',
    name: 'Paneer Peshwai',
    category: 'Veg Mains',
    price: 280,
    description: 'Royal Maharashtrian style paneer preparation with saffron cream, roasted nuts, and whole spices.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 15,
    suggestedAlternativeId: 'kk-veg-4',
    rating: 5.0,
    spicyLevel: 1
  },
  {
    id: 'kk-veg-4',
    name: 'Paneer Malvani',
    category: 'Veg Mains',
    price: 280,
    description: 'Fresh paneer tossed in fiery coastal Malvani roasted masala with fresh grated coconut.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 16,
    suggestedAlternativeId: 'kk-veg-1',
    rating: 4.8,
    spicyLevel: 3
  },
  {
    id: 'kk-veg-5',
    name: 'Kaju Paneer Masala',
    category: 'Veg Mains',
    price: 220,
    description: 'Whole roasted cashew nuts and fresh paneer simmered in aromatic golden onion-cashew gravy.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-veg-6',
    rating: 4.9,
    spicyLevel: 1
  },
  {
    id: 'kk-veg-6',
    name: 'Kaju Masala',
    category: 'Veg Mains',
    price: 230,
    description: 'Crunchy whole cashews in royal spiced tomato and onion gravy with fresh coriander.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80',
    prepTime: '12 mins',
    inStock: true,
    stockCount: 16,
    suggestedAlternativeId: 'kk-veg-5',
    rating: 4.8,
    spicyLevel: 1
  },
  {
    id: 'kk-veg-7',
    name: 'Veg Kolhapuri',
    category: 'Veg Mains',
    price: 230,
    description: 'Assorted garden vegetables in authentic fiery Kolhapuri red chilli paste and dry coconut.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 22,
    suggestedAlternativeId: 'kk-veg-8',
    rating: 4.8,
    spicyLevel: 3
  },
  {
    id: 'kk-veg-8',
    name: 'Veg Maratha',
    category: 'Veg Mains',
    price: 230,
    description: 'Spiced vegetable cutlet dumplings served in bold Maharashtrian brown onion gravy.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-veg-7',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-veg-9',
    name: 'Shev Bhaji Special',
    category: 'Veg Mains',
    price: 150,
    description: 'Khandeshi style spicy rassa served with crispy seasoned gram-flour shev.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '10 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-veg-10',
    rating: 4.8,
    spicyLevel: 3
  },
  {
    id: 'kk-veg-10',
    name: 'Dal Tadka',
    category: 'Veg Mains',
    price: 160,
    description: 'Yellow lentils tempered with ghee, cumin, garlic, dried red chillies, and fresh coriander.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80',
    prepTime: '10 mins',
    inStock: true,
    stockCount: 30,
    suggestedAlternativeId: 'kk-veg-1',
    rating: 4.8,
    spicyLevel: 1
  },

  // ==========================================
  // 5. Starters & Snacks
  // ==========================================
  {
    id: 'kk-snack-1',
    name: 'Paneer Tikka Tandoori',
    category: 'Starters',
    price: 220,
    description: 'Juicy cottage cheese cubes marinated in tandoori yogurt spice and roasted with onions and peppers.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80',
    prepTime: '12-15 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-snack-2',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-snack-2',
    name: 'Veg Harabhara Kebab',
    category: 'Starters',
    price: 200,
    description: 'Pan-fried patties made with spinach, green peas, potatoes, and fragrant spices with mint chutney.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=600&q=80',
    prepTime: '10 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-snack-1',
    rating: 4.7,
    spicyLevel: 1
  },
  {
    id: 'kk-snack-3',
    name: 'Kothimbir Vadi',
    category: 'Starters',
    price: 80,
    description: 'Traditional Maharashtrian savory snack made of fresh coriander leaves, besan, and toasted sesame, fried crisp.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '8 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-snack-4',
    rating: 5.0,
    spicyLevel: 1
  },
  {
    id: 'kk-snack-4',
    name: 'Alu Vadi',
    category: 'Starters',
    price: 90,
    description: 'Colocasia leaves layered with spiced sweet-tangy tamarind-gram flour paste, steamed and crisped in oil.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '8 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-snack-3',
    rating: 4.9,
    spicyLevel: 1
  },
  {
    id: 'kk-snack-5',
    name: 'Kanda Bhaji / Onion Pakoda',
    category: 'Starters',
    price: 90,
    description: 'Crispy golden fried julienned onion fritters seasoned with carom seeds and green chillies.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '8 mins',
    inStock: true,
    stockCount: 30,
    suggestedAlternativeId: 'kk-snack-3',
    rating: 4.8,
    spicyLevel: 2
  },
  {
    id: 'kk-snack-6',
    name: 'Nachani Masala Papad',
    category: 'Starters',
    price: 60,
    description: 'Crispy finger millet (ragi) papad topped with chopped onions, tomatoes, coriander, chaat masala, and sev.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '5 mins',
    inStock: true,
    stockCount: 30,
    suggestedAlternativeId: 'kk-snack-5',
    rating: 4.7,
    spicyLevel: 1
  },

  // ==========================================
  // 6. Biryani & Rice
  // ==========================================
  {
    id: 'kk-rice-1',
    name: 'Chicken Dum Biryani',
    category: 'Biryani & Rice',
    price: 260,
    description: 'Long-grain basmati rice and marinated chicken slow-cooked in sealed handi with saffron and caramelized onions.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
    prepTime: '15-18 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-rice-2',
    rating: 5.0,
    spicyLevel: 2
  },
  {
    id: 'kk-rice-2',
    name: 'Mutton Dum Biryani',
    category: 'Biryani & Rice',
    price: 400,
    description: 'Fragrant Basmati rice cooked with succulent goat meat, mint, saffron, and whole spices under dum.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
    prepTime: '20 mins',
    inStock: true,
    stockCount: 15,
    suggestedAlternativeId: 'kk-rice-1',
    rating: 5.0,
    spicyLevel: 2
  },
  {
    id: 'kk-rice-3',
    name: 'Prawns / Kolambi Biryani',
    category: 'Biryani & Rice',
    price: 350,
    description: 'Special coastal biryani featuring fresh tiger prawns cooked with fragrant basmati and kokum masala.',
    dietary: 'Non-Veg',
    image: 'https://images.unsplash.com/photo-1559742811-822873691df8?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 14,
    suggestedAlternativeId: 'kk-rice-1',
    rating: 4.9,
    spicyLevel: 2
  },
  {
    id: 'kk-rice-4',
    name: 'Paneer Biryani',
    category: 'Biryani & Rice',
    price: 200,
    description: 'Layered Basmati rice with marinated paneer cubes, saffron, mint, and fried onions, served with raita.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
    prepTime: '15 mins',
    inStock: true,
    stockCount: 18,
    suggestedAlternativeId: 'kk-rice-5',
    rating: 4.8,
    spicyLevel: 2
  },
  {
    id: 'kk-rice-5',
    name: 'Dal Khichdi Tadka',
    category: 'Biryani & Rice',
    price: 180,
    description: 'Comforting Moong dal and rice tempered with pure cow ghee, garlic, hing, and cumin seeds.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80',
    prepTime: '10 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-rice-4',
    rating: 4.9,
    spicyLevel: 1
  },
  {
    id: 'kk-rice-6',
    name: 'Indrayani Jeera Rice',
    category: 'Biryani & Rice',
    price: 120,
    description: 'Authentic sticky aromatic Indrayani rice tossed in pure ghee and roasted cumin seeds.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80',
    prepTime: '8 mins',
    inStock: true,
    stockCount: 30,
    suggestedAlternativeId: 'kk-rice-5',
    rating: 4.8,
    spicyLevel: 0
  },

  // ==========================================
  // 7. Bhakri, Roti & Breads
  // ==========================================
  {
    id: 'kk-bread-1',
    name: 'Tandul / Rice Bhakri',
    category: 'Bhakri & Breads',
    price: 40,
    description: 'Traditional hot Konkani rice flour flatbread hand-patted and baked on clay tawa. Best paired with fish & mutton curry.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '5-8 mins',
    inStock: true,
    stockCount: 50,
    suggestedAlternativeId: 'kk-bread-2',
    rating: 5.0,
    spicyLevel: 0
  },
  {
    id: 'kk-bread-2',
    name: 'Jowar Bhakri',
    category: 'Bhakri & Breads',
    price: 30,
    description: 'Wholesome sorghum flatbread baked over open flame, healthy and traditional.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '5 mins',
    inStock: true,
    stockCount: 45,
    suggestedAlternativeId: 'kk-bread-1',
    rating: 4.8,
    spicyLevel: 0
  },
  {
    id: 'kk-bread-3',
    name: 'Bajra Bhakri',
    category: 'Bhakri & Breads',
    price: 30,
    description: 'Rustic pearl millet flatbread, rich in iron and traditional village flavor.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '5 mins',
    inStock: true,
    stockCount: 40,
    suggestedAlternativeId: 'kk-bread-1',
    rating: 4.8,
    spicyLevel: 0
  },
  {
    id: 'kk-bread-4',
    name: 'Butter Garlic Naan',
    category: 'Bhakri & Breads',
    price: 70,
    description: 'Oven baked tandoori naan brushed with melted butter and sprinkled with minced fresh garlic and coriander.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '5 mins',
    inStock: true,
    stockCount: 35,
    suggestedAlternativeId: 'kk-bread-5',
    rating: 4.9,
    spicyLevel: 0
  },
  {
    id: 'kk-bread-5',
    name: 'Butter Roti',
    category: 'Bhakri & Breads',
    price: 25,
    description: 'Crisp whole wheat tandoori roti generously topped with fresh dairy butter.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '4 mins',
    inStock: true,
    stockCount: 60,
    suggestedAlternativeId: 'kk-bread-4',
    rating: 4.8,
    spicyLevel: 0
  },
  {
    id: 'kk-bread-6',
    name: 'Butter Naan',
    category: 'Bhakri & Breads',
    price: 55,
    description: 'Soft clay-oven tandoori naan brushed generously with melted butter.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
    prepTime: '5 mins',
    inStock: true,
    stockCount: 40,
    suggestedAlternativeId: 'kk-bread-4',
    rating: 4.9,
    spicyLevel: 0
  },

  // ==========================================
  // 8. Beverages & Desserts
  // ==========================================
  {
    id: 'kk-drink-1',
    name: 'Authentic Kokani Solkadhi',
    category: 'Drinks & Desserts',
    price: 35,
    description: 'Signature coastal drink made of freshly squeezed thick coconut milk, pink kokum agal, green chillies, garlic & cilantro.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80',
    prepTime: '2 mins',
    inStock: true,
    stockCount: 40,
    suggestedAlternativeId: 'kk-drink-2',
    rating: 5.0,
    spicyLevel: 1
  },
  {
    id: 'kk-drink-2',
    name: 'Masala Chaas / Taak',
    category: 'Drinks & Desserts',
    price: 30,
    description: 'Chilled spiced buttermilk blended with roasted cumin, rock salt, ginger, and fresh mint.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?auto=format&fit=crop&w=600&q=80',
    prepTime: '2 mins',
    inStock: true,
    stockCount: 30,
    suggestedAlternativeId: 'kk-drink-1',
    rating: 4.8,
    spicyLevel: 0
  },
  {
    id: 'kk-drink-3',
    name: 'Ukadiche Modak',
    category: 'Drinks & Desserts',
    price: 40,
    description: 'Traditional steamed rice flour dumplings filled with grated coconut, jaggery, nutmeg, cardamom, and a drizzle of pure ghee.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=600&q=80',
    prepTime: '5 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-drink-4',
    rating: 5.0,
    spicyLevel: 0
  },
  {
    id: 'kk-drink-4',
    name: 'Gulab Jamun',
    category: 'Drinks & Desserts',
    price: 50,
    description: 'Warm golden khoya dumplings soaked in fragrant cardamom and saffron rose syrup (2 pieces).',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?auto=format&fit=crop&w=600&q=80',
    prepTime: '3 mins',
    inStock: true,
    stockCount: 20,
    suggestedAlternativeId: 'kk-drink-3',
    rating: 4.8,
    spicyLevel: 0
  },
  {
    id: 'kk-drink-5',
    name: 'Matka Kulfi',
    category: 'Drinks & Desserts',
    price: 65,
    description: 'Dense, creamy malai kulfi set in traditional earthen clay pot, garnished with pistachios and saffron.',
    dietary: 'Veg',
    image: 'https://images.unsplash.com/photo-1501443762994-82bd5dace89a?auto=format&fit=crop&w=600&q=80',
    prepTime: '2 mins',
    inStock: true,
    stockCount: 25,
    suggestedAlternativeId: 'kk-drink-4',
    rating: 4.9,
    spicyLevel: 0
  }
];

export const INITIAL_MENU = RAW_MENU.map(item => ({
  ...item,
  isVeg: item.dietary === 'Veg',
  isTodaysSpecial: DEFAULT_TODAYS_SPECIAL_IDS.includes(item.id),
  isWeeklyBest: DEFAULT_WEEKLY_BEST_IDS.includes(item.id),
  isMonthlyBest: DEFAULT_MONTHLY_BEST_IDS.includes(item.id)
}));

export const DEFAULT_SYSTEM_CONFIG = {
  restaurantName: 'Kokan Kinara',
  tagline: 'Malvan Coastal Dining',
  taxRate: 0.05,
  currencySymbol: '₹',
  allowMultiRoundOrders: true,
  autoActivateSessionOnQRScan: true
};

export const INITIAL_TABLES = [
  { id: 'T1', number: 1, capacity: 2, section: 'Indoor AC', status: 'available', qrToken: 'kk-qr-t1-9a7f' },
  { id: 'T2', number: 2, capacity: 4, section: 'Window View', status: 'available', qrToken: 'kk-qr-t2-4c8d' },
  { id: 'T3', number: 3, capacity: 4, section: 'Window View', status: 'available', qrToken: 'kk-qr-t3-7e2a' },
  { id: 'T4', number: 4, capacity: 6, section: 'Family Hall', status: 'available', qrToken: 'kk-qr-t4-1b5e' },
  { id: 'T5', number: 5, capacity: 2, section: 'Garden Patio', status: 'available', qrToken: 'kk-qr-t5-8f3c' },
  { id: 'T6', number: 6, capacity: 8, section: 'VIP Lounge', status: 'available', qrToken: 'kk-qr-t6-2d9b' },
  { id: 'T7', number: 7, capacity: 4, section: 'Garden Patio', status: 'available', qrToken: 'kk-qr-t7-5a1e' },
  { id: 'T8', number: 8, capacity: 6, section: 'Rooftop Terrace', status: 'available', qrToken: 'kk-qr-t8-3c4f' }
];

export const DINING_SESSION_STATUSES = {
  ACTIVE: 'ACTIVE',
  BILL_REQUESTED: 'BILL_REQUESTED',
  BILL_GENERATED: 'BILL_GENERATED',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  CLOSED: 'CLOSED'
};

export const INITIAL_DINING_SESSIONS = [];

export const ORDER_SOURCES = {
  ONLINE_DELIVERY: 'ONLINE_DELIVERY',
  ONLINE_TAKEAWAY: 'ONLINE_TAKEAWAY',
  OFFLINE_DINE_IN_QR: 'OFFLINE_DINE_IN_QR',
  STAFF_DINE_IN: 'STAFF_DINE_IN'
};

export const RESERVATION_STATUSES = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  CHECKED_IN: 'CHECKED_IN',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  REJECTED: 'REJECTED',
  NO_SHOW: 'NO_SHOW'
};

export const INITIAL_RESERVATIONS = [];

export const INITIAL_STAFF = [];

export const INITIAL_SERVICE_REQUESTS = [];

export const INITIAL_ORDERS = [];

export const PROMO_CODES = {
  WELCOME10: { code: 'WELCOME10', discountType: 'percentage', value: 10, label: '10% Welcome Discount' },
  CHEF20: { code: 'CHEF20', discountType: 'percentage', value: 20, label: '20% Chef Special Offer' },
  FLAT50: { code: 'FLAT50', discountType: 'fixed', value: 50.00, label: '₹50 Instant Flat Off' }
};
