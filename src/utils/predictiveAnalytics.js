import { inferDishRecipe } from './dishRecipes.js';

/**
 * Local real-time statistical forecasting and demand analytics engine.
 * Operates strictly on real Firestore operational records — never fabricates
 * synthetic baselines or dummy revenue figures.
 */

export const parseRecordDate = (record) => {
  if (!record) return null;
  const raw = record.createdAtIso || record.createdAt || record.paidAt || record.openedAt;
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw?.toDate === 'function') {
    const d = raw.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'object' && typeof raw.seconds === 'number') {
    return new Date(raw.seconds * 1000);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const toLocalDateKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatShortDayLabel = (date) =>
  date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

const formatHourLabel = (hour) => {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
};

const getValidOrders = (orders = []) =>
  (orders || []).filter(
    (o) => o && o.status !== 'CANCELLED' && o.fulfillmentStatus !== 'CANCELLED'
  );

const getOrderAmount = (order) =>
  Number(order.total || order.totalAmount || order.subtotal || 0);

/**
 * Ordinary Least Squares linear regression over evenly spaced y-values.
 */
export const computeLinearRegression = (values = []) => {
  const n = values.length;
  if (n === 0) return { slope: 0, intercept: 0, residualStdErr: 0 };
  if (n === 1) return { slope: 0, intercept: values[0], residualStdErr: values[0] * 0.15 };

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;

  let sse = 0;
  for (let i = 0; i < n; i += 1) {
    const fitted = slope * i + intercept;
    sse += (values[i] - fitted) ** 2;
  }
  const df = Math.max(1, n - 2);
  const residualStdErr = Math.sqrt(sse / df);

  return { slope, intercept, residualStdErr };
};

const computeWeightedAverage = (values = []) => {
  if (values.length === 0) return 0;
  let weightSum = 0;
  let weightedTotal = 0;
  values.forEach((val, idx) => {
    const w = idx + 1;
    weightedTotal += val * w;
    weightSum += w;
  });
  return weightSum > 0 ? weightedTotal / weightSum : 0;
};

/**
 * Builds daily historical series + 7-day predictive revenue & order volume forecast.
 */
export const buildPredictiveForecast = (orders = [], forecastDays = 7) => {
  const valid = getValidOrders(orders);
  const datedOrders = valid
    .map((order) => ({ order, date: parseRecordDate(order) }))
    .filter((entry) => entry.date !== null);

  if (datedOrders.length === 0) {
    return {
      hasData: false,
      activeDaysCount: 0,
      totalOrdersAnalyzed: 0,
      confidence: 'No Data',
      trendDirection: 'flat',
      growthRatePercent: 0,
      historical: [],
      forecast: [],
      nextDayRevenue: 0,
      nextDayOrders: 0,
      projected7DayRevenue: 0,
      projected7DayOrders: 0
    };
  }

  const dayMap = new Map();
  let earliestTime = Infinity;

  datedOrders.forEach(({ order, date }) => {
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (dayStart.getTime() < earliestTime) earliestTime = dayStart.getTime();

    const key = toLocalDateKey(dayStart);
    if (!dayMap.has(key)) {
      dayMap.set(key, {
        dateKey: key,
        dateObj: dayStart,
        label: formatShortDayLabel(dayStart),
        revenue: 0,
        orders: 0,
        dineInRevenue: 0,
        onlineRevenue: 0
      });
    }
    const bucket = dayMap.get(key);
    const amt = getOrderAmount(order);
    const src = String(order.orderSource || '').toUpperCase();
    const isOnline =
      src === 'ONLINE_DELIVERY' ||
      src === 'ONLINE_TAKEAWAY' ||
      order.orderType === 'delivery' ||
      order.orderType === 'takeaway';

    bucket.revenue += amt;
    bucket.orders += 1;
    if (isOnline) bucket.onlineRevenue += amt;
    else bucket.dineInRevenue += amt;
  });

  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const windowMin = new Date(todayStart.getTime() - 13 * 86400000);
  const startDay = new Date(Math.max(earliestTime, windowMin.getTime()));

  const historical = [];
  for (let t = startDay.getTime(); t <= todayStart.getTime(); t += 86400000) {
    const d = new Date(t);
    const key = toLocalDateKey(d);
    const existing = dayMap.get(key);
    historical.push(
      existing || {
        dateKey: key,
        dateObj: d,
        label: formatShortDayLabel(d),
        revenue: 0,
        orders: 0,
        dineInRevenue: 0,
        onlineRevenue: 0
      }
    );
  }

  const activeDaysCount = Array.from(dayMap.values()).filter((d) => d.orders > 0).length;
  const revenues = historical.map((d) => d.revenue);
  const counts = historical.map((d) => d.orders);

  const revReg = computeLinearRegression(revenues);
  const cntReg = computeLinearRegression(counts);
  const revWma = computeWeightedAverage(revenues);
  const cntWma = computeWeightedAverage(counts);

  // Per-weekday multipliers when at least 7 calendar days are observed
  const weekdayTotals = Array.from({ length: 7 }, () => ({ sum: 0, n: 0 }));
  historical.forEach((d) => {
    const dow = d.dateObj.getDay();
    weekdayTotals[dow].sum += d.revenue;
    weekdayTotals[dow].n += 1;
  });
  const globalMeanRev =
    revenues.reduce((s, v) => s + v, 0) / Math.max(1, revenues.length);

  const minObservedRev = Math.min(...revenues);
  const maxObservedRev = Math.max(...revenues);
  const minMarginRev = Math.max(revWma * 0.18, revReg.residualStdErr);
  const baseIndex = historical.length;

  const forecast = [];
  for (let step = 0; step < forecastDays; step += 1) {
    const targetDate = new Date(todayStart.getTime() + (step + 1) * 86400000);
    const dow = targetDate.getDay();
    const xIdx = baseIndex + step;

    const regPredRev = Math.max(0, revReg.slope * xIdx + revReg.intercept);
    let predRev = activeDaysCount < 2 ? revWma : 0.55 * revWma + 0.45 * regPredRev;

    if (historical.length >= 7 && globalMeanRev > 0 && weekdayTotals[dow].n > 0) {
      const dowAvg = weekdayTotals[dow].sum / weekdayTotals[dow].n;
      const factor = Math.max(0.75, Math.min(1.25, dowAvg / globalMeanRev));
      predRev *= factor;
    }

    if (activeDaysCount < 4 && maxObservedRev > 0) {
      predRev = Math.min(maxObservedRev * 1.45, Math.max(minObservedRev * 0.6, predRev));
    }
    predRev = Math.max(0, Number(predRev.toFixed(2)));

    const regPredCnt = Math.max(0, cntReg.slope * xIdx + cntReg.intercept);
    let predOrders = activeDaysCount < 2 ? cntWma : 0.55 * cntWma + 0.45 * regPredCnt;
    predOrders = Math.max(0, Math.round(predOrders));

    const horizonSpread = minMarginRev * (1 + step * 0.08);
    forecast.push({
      dateKey: toLocalDateKey(targetDate),
      label: formatShortDayLabel(targetDate),
      predictedRevenue: predRev,
      lowRevenue: Number(Math.max(0, predRev - horizonSpread).toFixed(2)),
      highRevenue: Number((predRev + horizonSpread).toFixed(2)),
      predictedOrders: predOrders
    });
  }

  let confidence = 'Single-Day Baseline';
  if (activeDaysCount >= 7 && datedOrders.length >= 25) confidence = 'High';
  else if (activeDaysCount >= 4 && datedOrders.length >= 10) confidence = 'Moderate';
  else if (activeDaysCount >= 2) confidence = 'Early Trend';

  const growthRatePercent =
    activeDaysCount >= 2 && revWma > 0
      ? Number((((forecast[forecast.length - 1]?.predictedRevenue || revWma) - revWma) / revWma * 100).toFixed(1))
      : 0;

  let trendDirection = 'stable';
  if (activeDaysCount >= 2) {
    if (revReg.slope > Math.max(50, revWma * 0.03)) trendDirection = 'up';
    else if (revReg.slope < -Math.max(50, revWma * 0.03)) trendDirection = 'down';
  }

  return {
    hasData: true,
    activeDaysCount,
    totalOrdersAnalyzed: datedOrders.length,
    confidence,
    trendDirection,
    growthRatePercent,
    historical,
    forecast,
    nextDayRevenue: forecast[0]?.predictedRevenue || 0,
    nextDayOrders: forecast[0]?.predictedOrders || 0,
    projected7DayRevenue: Number(
      forecast.reduce((sum, d) => sum + d.predictedRevenue, 0).toFixed(2)
    ),
    projected7DayOrders: forecast.reduce((sum, d) => sum + d.predictedOrders, 0)
  };
};

/**
 * Aggregates hourly demand and identifies peak service rush windows.
 */
export const buildHourlyDistribution = (orders = []) => {
  const valid = getValidOrders(orders);
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHourLabel(hour),
    orders: 0,
    revenue: 0
  }));

  let counted = 0;
  valid.forEach((order) => {
    const dt = parseRecordDate(order);
    if (!dt) return;
    const h = dt.getHours();
    hourBuckets[h].orders += 1;
    hourBuckets[h].revenue += getOrderAmount(order);
    counted += 1;
  });

  if (counted === 0) {
    return {
      hasData: false,
      bars: [],
      peakHour: null,
      secondaryHour: null
    };
  }

  const activeHours = hourBuckets.filter((b) => b.orders > 0).map((b) => b.hour);
  const minHour = Math.min(10, ...activeHours);
  const maxHour = Math.max(22, ...activeHours);
  const bars = hourBuckets.slice(minHour, maxHour + 1);

  const ranked = [...hourBuckets]
    .filter((b) => b.orders > 0)
    .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue);

  return {
    hasData: true,
    bars,
    peakHour: ranked[0] || null,
    secondaryHour: ranked[1] || null
  };
};

/**
 * Calculates payment method split strictly from real payment & settled order records.
 */
export const buildPaymentMethodBreakdown = (payments = [], orders = []) => {
  const map = new Map();
  const addEntry = (methodLabel, amount) => {
    const key = methodLabel || 'Other';
    if (!map.has(key)) {
      map.set(key, { label: key, amount: 0, count: 0 });
    }
    const row = map.get(key);
    row.amount += Number(amount) || 0;
    row.count += 1;
  };

  if (Array.isArray(payments) && payments.length > 0) {
    payments.forEach((p) => {
      if (p.paymentStatus === 'FAILED' || p.paymentStatus === 'CANCELLED') return;
      addEntry(p.paymentMethod || 'UPI', p.amount || 0);
    });
  } else {
    getValidOrders(orders)
      .filter((o) => o.paymentStatus === 'PAID')
      .forEach((o) => {
        addEntry(o.paymentMethod || 'UPI', getOrderAmount(o));
      });
  }

  return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
};

const computeObservedSpanDays = (validOrders) => {
  const dates = validOrders.map(parseRecordDate).filter(Boolean);
  if (dates.length === 0) return 1;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const earliestDayStart = Math.min(
    ...dates.map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime())
  );
  const spanDays = Math.round((todayStart - earliestDayStart) / 86400000) + 1;
  return Math.max(1, spanDays);
};

/**
 * Predicts per-dish velocity and days remaining until stockout.
 */
export const predictDishStockouts = (orders = [], menu = []) => {
  const valid = getValidOrders(orders);
  const observedDays = computeObservedSpanDays(valid);
  const soldById = new Map();
  const soldByName = new Map();

  valid.forEach((order) => {
    (order.items || []).forEach((it) => {
      const qty = Number(it.quantity) || 1;
      if (it.id) {
        soldById.set(it.id, (soldById.get(it.id) || 0) + qty);
      }
      if (it.name) {
        soldByName.set(it.name, (soldByName.get(it.name) || 0) + qty);
      }
    });
  });

  const rows = (menu || []).map((dish) => {
    const qtySold = soldById.get(dish.id) ?? soldByName.get(dish.name) ?? 0;
    const stockCount = Math.max(0, Number(dish.stockCount ?? 0));
    const dailyVelocity = Number((qtySold / observedDays).toFixed(2));
    const daysRemaining =
      dailyVelocity > 0 ? Number((stockCount / dailyVelocity).toFixed(1)) : null;

    let risk = 'HEALTHY';
    if (!dish.inStock || stockCount <= 0) risk = 'OUT_OF_STOCK';
    else if ((daysRemaining !== null && daysRemaining <= 2) || stockCount <= 3) risk = 'CRITICAL';
    else if ((daysRemaining !== null && daysRemaining <= 5) || stockCount <= 6) risk = 'LOW';

    return {
      id: dish.id,
      name: dish.name,
      category: dish.category,
      stockCount,
      inStock: Boolean(dish.inStock),
      qtySold,
      dailyVelocity,
      daysRemaining,
      suggestedRestock:
        dailyVelocity > 0 ? Math.max(0, Math.ceil(dailyVelocity * 7 - stockCount)) : 0,
      risk
    };
  });

  const riskRank = { OUT_OF_STOCK: 0, CRITICAL: 1, LOW: 2, HEALTHY: 3 };
  return rows.sort(
    (a, b) =>
      riskRank[a.risk] - riskRank[b.risk] ||
      b.dailyVelocity - a.dailyVelocity ||
      a.stockCount - b.stockCount
  );
};

/**
 * Estimates ingredient consumption rates and reorder runway based on ordered recipes.
 */
export const predictIngredientDepletion = (orders = [], inventory = [], menu = []) => {
  const valid = getValidOrders(orders);
  const observedDays = computeObservedSpanDays(valid);
  const totalUsedByIng = new Map();
  const menuById = new Map((menu || []).map((m) => [m.id, m]));
  const menuByName = new Map((menu || []).map((m) => [m.name, m]));

  valid.forEach((order) => {
    (order.items || []).forEach((item) => {
      const qty = Number(item.quantity) || 1;
      const resolvedDish = menuById.get(item.id) || menuByName.get(item.name) || item;
      inferDishRecipe({ ...resolvedDish, ...item, recipe: resolvedDish.recipe || item.recipe }).forEach((part) => {
        totalUsedByIng.set(
          part.ingredientId,
          (totalUsedByIng.get(part.ingredientId) || 0) + Number(part.amount || 0) * qty
        );
      });
    });
  });

  const rank = { CRITICAL: 0, LOW: 1, HEALTHY: 2 };
  return (inventory || [])
    .map((ing) => {
      const currentQty = Math.max(0, Number(ing.stockQuantity || 0));
      const threshold = Math.max(0, Number(ing.minThreshold || 0));
      const used = totalUsedByIng.get(ing.id) || 0;
      const dailyUsage = Number((used / observedDays).toFixed(1));
      const daysUntilThreshold =
        dailyUsage > 0 ? Number(Math.max(0, (currentQty - threshold) / dailyUsage).toFixed(1)) : null;

      let status = 'HEALTHY';
      if (currentQty <= threshold || (daysUntilThreshold !== null && daysUntilThreshold <= 2)) {
        status = 'CRITICAL';
      } else if (daysUntilThreshold !== null && daysUntilThreshold <= 5) {
        status = 'LOW';
      }

      return {
        id: ing.id,
        name: ing.name,
        unit: ing.unit || 'g',
        stockQuantity: currentQty,
        minThreshold: threshold,
        dailyUsage,
        daysUntilThreshold,
        status
      };
    })
    .sort((a, b) => rank[a.status] - rank[b.status] || b.dailyUsage - a.dailyUsage);
};

/**
 * Forecasts upcoming reservation demand relative to total restaurant seats.
 */
export const computeReservationForecast = (reservations = [], tables = []) => {
  const totalSeats = (tables || []).reduce((s, t) => s + (Number(t.capacity) || 0), 0);
  const todayKey = toLocalDateKey(new Date());

  const activeUpcoming = (reservations || []).filter(
    (r) =>
      r.reservationDate >= todayKey &&
      ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(r.status)
  );

  if (activeUpcoming.length === 0) {
    return {
      hasData: false,
      totalSeats,
      upcomingCount: 0,
      upcomingGuests: 0,
      peakDay: null,
      byDate: []
    };
  }

  const byDateMap = new Map();
  activeUpcoming.forEach((r) => {
    const dateKey = r.reservationDate;
    if (!byDateMap.has(dateKey)) {
      byDateMap.set(dateKey, { date: dateKey, bookings: 0, guests: 0 });
    }
    const row = byDateMap.get(dateKey);
    row.bookings += 1;
    row.guests += Number(r.guestCount) || 2;
  });

  const byDate = Array.from(byDateMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({
      ...row,
      seatLoadPercent: totalSeats > 0 ? Math.min(100, Math.round((row.guests / totalSeats) * 100)) : 0
    }));

  const peakDay = [...byDate].sort((a, b) => b.guests - a.guests)[0] || null;
  return {
    hasData: true,
    totalSeats,
    upcomingCount: activeUpcoming.length,
    upcomingGuests: activeUpcoming.reduce((s, r) => s + (Number(r.guestCount) || 2), 0),
    peakDay,
    byDate
  };
};

/**
 * Generates deterministic, verifiable operational insights directly from real metrics.
 */
export const buildOperationalInsights = ({
  salesMetrics,
  forecast,
  hourly,
  stockoutPredictions,
  ingredientPredictions,
  reservationForecast,
  topDishes
}) => {
  const insights = [];

  if (!forecast.hasData) {
    return [
      {
        level: 'info',
        title: 'Waiting for Order History',
        detail:
          'Predictive revenue, hourly rush, and dish stockout models populate automatically as live orders arrive in Firestore.'
      }
    ];
  }

  insights.push({
    level: forecast.trendDirection === 'up' ? 'positive' : 'info',
    title: `Revenue Forecast (${forecast.confidence} Confidence)`,
    detail: `Based on ${forecast.totalOrdersAnalyzed} real order(s) across ${forecast.activeDaysCount} active day(s), projected next-day revenue is ₹${forecast.nextDayRevenue.toFixed(0)} and projected 7-day total is ₹${forecast.projected7DayRevenue.toFixed(0)}.`
  });

  if (hourly.hasData && hourly.peakHour) {
    insights.push({
      level: 'info',
      title: `Predicted Kitchen Rush: ${hourly.peakHour.label}`,
      detail: `${hourly.peakHour.orders} historical order(s) concentrated around ${hourly.peakHour.label} (₹${hourly.peakHour.revenue.toFixed(0)}). Ensure prep and floor staff coverage ahead of this slot.`
    });
  }

  const criticalDishes = stockoutPredictions.filter(
    (d) => d.risk === 'CRITICAL' || d.risk === 'OUT_OF_STOCK'
  );
  if (criticalDishes.length > 0) {
    const names = criticalDishes
      .slice(0, 3)
      .map((d) => `${d.name} (${d.stockCount === 0 ? 'Out of Stock' : `${d.stockCount} left`})`)
      .join(', ');
    insights.push({
      level: 'warning',
      title: `${criticalDishes.length} Menu Item(s) Need Attention`,
      detail: `Priority restock: ${names}.`
    });
  }

  const criticalIng = ingredientPredictions.filter((i) => i.status === 'CRITICAL');
  if (criticalIng.length > 0) {
    insights.push({
      level: 'warning',
      title: `${criticalIng.length} Raw Ingredient(s) Low`,
      detail: `${criticalIng
        .slice(0, 3)
        .map((i) => `${i.name} (${i.stockQuantity}${i.unit})`)
        .join(', ')} at or near minimum threshold.`
    });
  }

  if (salesMetrics.totalRevenue > 0) {
    const dineShare = Math.round((salesMetrics.offlineRevenue / salesMetrics.totalRevenue) * 100);
    insights.push({
      level: 'info',
      title: 'Channel Mix Signal',
      detail: `Table Dine-In contributes ${dineShare}% (₹${salesMetrics.offlineRevenue.toFixed(0)}) while Online contributes ${100 - dineShare}% (₹${salesMetrics.onlineRevenue.toFixed(0)}).`
    });
  }

  if (topDishes.length > 0) {
    const leader = topDishes[0];
    insights.push({
      level: 'positive',
      title: `Top Demand Driver: ${leader.name}`,
      detail: `${leader.quantitySold} portions ordered (₹${leader.revenueGenerated.toFixed(0)} generated). Keep its key ingredients prioritized during peak hours.`
    });
  }

  if (reservationForecast.hasData && reservationForecast.peakDay) {
    insights.push({
      level: 'info',
      title: `Upcoming Reservation Peak: ${reservationForecast.peakDay.date}`,
      detail: `${reservationForecast.peakDay.bookings} booking(s) for ${reservationForecast.peakDay.guests} guests (${reservationForecast.peakDay.seatLoadPercent}% of dining hall capacity).`
    });
  }

  return insights;
};

/**
 * Optional client-side Gemini REST narrative request (only called when the Admin
 * chooses to supply their own API key). Never requires storing secrets in code.
 */
export const requestGeminiPredictiveBrief = async ({ apiKey, snapshot, question = '' }) => {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('Enter a valid Gemini API key first, or rely on the built-in local forecasts.');
  }

  const prompt = [
    'You are an operations analyst for the coastal Indian restaurant "Kokan Kinara".',
    'Analyze ONLY the verified live JSON summary below and provide 4 concise, actionable bullet recommendations.',
    'Do NOT invent or extrapolate fake dollar/rupee numbers that contradict the snapshot.',
    question ? `Admin Question: ${question}` : '',
    `Live Analytics Snapshot:\n${JSON.stringify(snapshot, null, 2)}`
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 500 }
      })
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Gemini request failed (${response.status}). Verify your API key/quota. ${errText.slice(0, 120)}`
    );
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('\n').trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return text;
};
