// models/orderModel.js
const mongoose = require('mongoose');
const appError = require('../utils/appError');
const Product = require('./productModel'); // used for inventory + price snapshots

// --- CONSTANTS ----------------------------------------------------------------
const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];
const ORDER_STATUSES = ['Processing', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Returned'];
const PAYMENT_METHODS = ['Card', 'BankTransfer', 'PayPal', 'CashOnDelivery', 'Wallet'];

// Projection used in list/read operations
const PUBLIC_ORDER_PROJECTION = { __v: 0 };

// Allowed status transitions (simple example: tighten/expand as needed)
const ALLOWED_TRANSITIONS = {
  Processing: ['Confirmed', 'Cancelled'],
  Confirmed: ['Packed', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered', 'Returned'],
  Delivered: ['Returned'],
  Cancelled: [],
  Returned: []
};

// --- SUBSCHEMAS ---------------------------------------------------------------

const addressSchema = new mongoose.Schema(
  {
    recipientName: { type: String, required: true, trim: true },
    line1: { type: String, required: true, trim: true },
    line2: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    postalCode: { type: String, trim: true, default: '' },
    phoneNumber: {
      type: String,
      validate: {
        validator: (v) => !v || /^[+\d()\s-]{7,20}$/.test(v),
        message: 'Invalid phone number format.'
      }
    }
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true, trim: true },             // snapshot
    stockKeepingUnit: { type: String, required: true, trim: true }, // snapshot
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },            // price at purchase (after discount if any)
    currency: { type: String, required: true, enum: ['USD', 'NGN', 'EUR', 'GBP'] },
    taxRate: { type: Number, required: true, min: 0, default: 0 },  // snapshot from product
    lineSubtotal: { type: Number, required: true, min: 0 },         // unitPrice * quantity
    lineTax: { type: Number, required: true, min: 0 },              // lineSubtotal * taxRate/100
    lineTotal: { type: Number, required: true, min: 0 }             // lineSubtotal + lineTax
  },
  { _id: false }
);

// --- MAIN SCHEMA --------------------------------------------------------------

const orderSchema = new mongoose.Schema(
  {
    // Primary actors
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true }, // single-vendor orders (your previous design)

    // Items
    items: {
      type: [orderItemSchema],
      validate: [(arr) => Array.isArray(arr) && arr.length > 0, 'Order must contain at least one item.']
    },

    // Currencies & totals
    currency: { type: String, enum: ['USD', 'NGN', 'EUR', 'GBP'], required: true },
    subtotal: { type: Number, required: true, min: 0, default: 0 },
    taxTotal: { type: Number, required: true, min: 0, default: 0 },
    shippingFee: { type: Number, required: true, min: 0, default: 0 },
    discountTotal: { type: Number, required: true, min: 0, default: 0 },
    grandTotal: { type: Number, required: true, min: 0, default: 0 }, // subtotal + taxTotal + shippingFee - discountTotal (non-negative)

    // Addresses
    shippingAddress: { type: addressSchema, required: true },
    billingAddress: { type: addressSchema, required: true },

    // Payment & fulfillment
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
    orderStatus: { type: String, enum: ORDER_STATUSES, default: 'Processing', index: true },

    transactionId: { type: String, default: null, index: true },
    paidAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: '' },
    returnedAt: { type: Date, default: null },

    // Logistics
    trackingNumber: { type: String, default: null, index: true },
    shippingClass: { type: String, default: 'Standard' },

    // Notes / meta
    notes: { type: String, default: '' }
  },
  {
    timestamps: true,
    toJSON: { getters: true, virtuals: true },
    toObject: { getters: true, virtuals: true }
  }
);

// --- INDEXES ------------------------------------------------------------------
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ vendorId: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, createdAt: -1 });

// --- VIRTUALS -----------------------------------------------------------------
orderSchema.virtual('isPaid').get(function () {
  return this.paymentStatus === 'Paid' && !!this.paidAt;
});
orderSchema.virtual('isShipped').get(function () {
  return this.orderStatus === 'Shipped' && !!this.shippedAt;
});
orderSchema.virtual('isDelivered').get(function () {
  return this.orderStatus === 'Delivered' && !!this.deliveredAt;
});

// --- HELPERS ------------------------------------------------------------------
function round2(n) {
  return Number(Number(n || 0).toFixed(2));
}

function ensureSameCurrency(items) {
  const set = new Set(items.map((i) => i.currency));
  return set.size === 1 ? [...set][0] : null;
}

function computeTotals(items = [], { shippingFee = 0, discountTotal = 0 } = {}) {
  const subtotal = round2(items.reduce((s, it) => s + it.lineSubtotal, 0));
  const taxTotal = round2(items.reduce((s, it) => s + it.lineTax, 0));
  const grand = round2(Math.max(0, subtotal + taxTotal + (shippingFee || 0) - (discountTotal || 0)));
  return { subtotal, taxTotal, grandTotal: grand };
}

// --- PRE-SAVE: sanity checks & total recompute --------------------------------
orderSchema.pre('save', function (next) {
  if (!this.items || this.items.length === 0) {
    return next(new appError('Order must contain at least one item.', 400));
  }

  // currency coherence
  const cur = ensureSameCurrency(this.items);
  if (!cur) return next(new appError('All items must share the same currency.', 400));
  this.currency = cur;

  // recompute totals
  const totals = computeTotals(this.items, {
    shippingFee: this.shippingFee,
    discountTotal: this.discountTotal
  });
  this.subtotal = totals.subtotal;
  this.taxTotal = totals.taxTotal;
  this.grandTotal = totals.grandTotal;

  // billing fallback (if not filled by service/controller)
  if (!this.billingAddress) this.billingAddress = this.shippingAddress;

  next();
});

// --- PRE findOneAndUpdate: keep totals consistent -----------------------------
orderSchema.pre('findOneAndUpdate', async function (next) {
  const update = this.getUpdate() || {};
  const $set = update.$set || {};
  const patch = { ...update, ...$set };

  // If items or monetary fields change, recompute derived totals
  const touchingItems =
    Array.isArray(patch.items) ||
    ($set.items && Array.isArray($set.items)) ||
    patch.shippingFee !== undefined ||
    patch.discountTotal !== undefined;

  if (touchingItems) {
    // fetch current doc to merge if needed
    const current = await this.model.findOne(this.getQuery()).lean();
    const nextItems = patch.items ?? $set.items ?? current.items ?? [];
    const shippingFee = patch.shippingFee ?? $set.shippingFee ?? current.shippingFee ?? 0;
    const discountTotal = patch.discountTotal ?? $set.discountTotal ?? current.discountTotal ?? 0;

    const cur = ensureSameCurrency(nextItems);
    if (!cur) return next(new appError('All items must share the same currency.', 400));

    const totals = computeTotals(nextItems, { shippingFee, discountTotal });

    // write back into $set
    const mergedSet = {
      ...(update.$set || {}),
      currency: cur,
      subtotal: totals.subtotal,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal
    };

    update.$set = mergedSet;
    // avoid conflicts with top-level fields
    ['currency', 'subtotal', 'taxTotal', 'grandTotal'].forEach((k) => {
      if (k in update) delete update[k];
    });
  }

  this.setOptions({ runValidators: true, new: true });
  this.setUpdate(update);
  next();
});

// --- STATICS ------------------------------------------------------------------

/**
 * Create an order with:
 *  - Product existence + stock checks
 *  - Price/tax snapshots from Product
 *  - Atomic inventory reservation (decrement) in a transaction
 *  - Auto totals calculation
 */
orderSchema.statics.createOrder = async function (data = {}) {
  const {
    userId,
    vendorId,
    items = [],
    shippingAddress,
    billingAddress,
    paymentMethod,
    shippingFee = 0,
    discountTotal = 0,
    notes
  } = data;

  if (!userId) throw new appError('Order must have a userId.', 400);
  if (!vendorId) throw new appError('Order must have a vendorId.', 400);
  if (!Array.isArray(items) || items.length === 0) {
    throw new appError('Order must contain at least one item.', 400);
  }
  if (!shippingAddress) throw new appError('Shipping address is required.', 400);
  if (!paymentMethod) throw new appError('Payment method is required.', 400);
  if (!PAYMENT_METHODS.includes(paymentMethod)) throw new appError('Invalid payment method.', 400);

  // Start a transaction so stock updates + order create are atomic
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    // Build item snapshots from Product
    const snapItems = [];
    for (const it of items) {
      const { productId, quantity } = it || {};
      if (!productId || !quantity || quantity <= 0) {
        throw new appError('Each item must include valid productId and quantity (>0).', 400);
      }

      // Fetch the product
      const prod = await Product.findById(productId)
        .select('name price discountPrice taxRate currency stockKeepingUnit quantity vendorId')
        .session(session);

      if (!prod) throw new appError('One of the products was not found.', 404);
      if (String(prod.vendorId) !== String(vendorId)) {
        throw new appError('All items must belong to the same vendor for this order.', 400);
      }
      if (prod.quantity < quantity) {
        throw new appError(`Insufficient stock for product ${prod.name}.`, 409);
      }

      const unitPrice = prod.discountPrice != null ? prod.discountPrice : prod.price;
      const lineSubtotal = round2(unitPrice * quantity);
      const lineTax = round2(lineSubtotal * (Number(prod.taxRate || 0) / 100));
      const lineTotal = round2(lineSubtotal + lineTax);

      snapItems.push({
        productId: prod._id,
        name: prod.name,
        stockKeepingUnit: prod.stockKeepingUnit,
        quantity,
        unitPrice,
        currency: prod.currency,
        taxRate: prod.taxRate || 0,
        lineSubtotal,
        lineTax,
        lineTotal
      });
    }

    // Currency coherence
    const cur = ensureSameCurrency(snapItems);
    if (!cur) throw new appError('All items must share the same currency.', 400);

    const totals = computeTotals(snapItems, { shippingFee, discountTotal });

    // Reserve stock (decrement)
    for (const it of items) {
      await Product.findByIdAndUpdate(
        it.productId,
        { $inc: { quantity: -Math.abs(it.quantity) } },
        { new: false, runValidators: true, session }
      );
    }

    // Create order
    const order = await this.create(
      [
        {
          userId,
          vendorId,
          items: snapItems,
          currency: cur,
          subtotal: totals.subtotal,
          taxTotal: totals.taxTotal,
          shippingFee: round2(shippingFee),
          discountTotal: round2(discountTotal),
          grandTotal: totals.grandTotal,
          shippingAddress,
          billingAddress: billingAddress || shippingAddress,
          paymentMethod,
          paymentStatus: 'Pending',
          orderStatus: 'Processing',
          notes: notes || ''
        }
      ],
      { session }
    );

    await session.commitTransaction();
    session.endSession();
    return order[0];
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    // Important: we did not increment soldCount yet; only stock reserve occurred
    throw err instanceof appError ? err : new appError(err.message, 500);
  }
};

/**
 * Mark payment as successful and increment soldCount.
 * Optionally pass transactionId and paidAt (defaults now).
 */
orderSchema.statics.markPaid = async function (orderId, { transactionId = null, paidAt = null } = {}) {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const order = await this.findById(orderId).session(session);
    if (!order) throw new appError('Order not found.', 404);
    if (order.paymentStatus === 'Paid') {
      await session.commitTransaction(); session.endSession();
      return order;
    }

    order.paymentStatus = 'Paid';
    order.paidAt = paidAt || new Date();
    await order.save({ session });

    // increment soldCount for products
    for (const it of order.items) {
      await Product.findByIdAndUpdate(
        it.productId,
        { $inc: { soldCount: Math.abs(it.quantity) } },
        { session, new: false, runValidators: true }
      );
    }

    await session.commitTransaction();
    session.endSession();
    return order;
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err instanceof appError ? err : new appError(err.message, 500);
  }
};

/**
 * Cancel an order, optionally restock (if not shipped/delivered).
 * If already shipped/delivered, business rule may forbid auto-restock here.
 */
orderSchema.statics.cancelOrder = async function (orderId, { reason = '' } = {}) {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const order = await this.findById(orderId).session(session);
    if (!order) throw new appError('Order not found.', 404);

    if (['Shipped', 'Delivered', 'Returned'].includes(order.orderStatus)) {
      throw new appError('Order cannot be cancelled at this stage.', 400);
    }
    if (order.orderStatus === 'Cancelled') {
      await session.commitTransaction(); session.endSession();
      return order;
    }

    // Restock only if not shipped
    for (const it of order.items) {
      await Product.findByIdAndUpdate(
        it.productId,
        { $inc: { quantity: Math.abs(it.quantity) } },
        { session, new: false, runValidators: true }
      );
    }

    order.orderStatus = 'Cancelled';
    order.cancelledAt = new Date();
    order.cancellationReason = reason || '';
    // If payment was captured, a refund flow would be triggered externally.
    await order.save({ session });

    await session.commitTransaction();
    session.endSession();
    return order;
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err instanceof appError ? err : new appError(err.message, 500);
  }
};

/**
 * Update order status with guard rails (allowed transitions + timestamps).
 */
orderSchema.statics.updateOrderStatus = async function (orderId, nextStatus) {
  if (!ORDER_STATUSES.includes(nextStatus)) throw new appError('Invalid order status.', 400);

  const order = await this.findById(orderId);
  if (!order) throw new appError('Order not found.', 404);

  const allowed = ALLOWED_TRANSITIONS[order.orderStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new appError(`Cannot move from ${order.orderStatus} to ${nextStatus}.`, 400);
  }

  order.orderStatus = nextStatus;
  if (nextStatus === 'Confirmed') order.confirmedAt = new Date();
  if (nextStatus === 'Shipped') order.shippedAt = new Date();
  if (nextStatus === 'Delivered') order.deliveredAt = new Date();
  if (nextStatus === 'Returned') order.returnedAt = new Date();

  await order.save();
  return order;
};

/**
 * Attach/update tracking number.
 */
orderSchema.statics.setTrackingNumber = async function (orderId, trackingNumber) {
  const updated = await this.findByIdAndUpdate(
    orderId,
    { $set: { trackingNumber } },
    { new: true, runValidators: true }
  );
  if (!updated) throw new appError('Order not found.', 404);
  return updated;
};

// --- QUERIES ------------------------------------------------------------------

orderSchema.statics.getAllOrders = async function ({ lean = true, populate = true } = {}) {
  let q = this.find({}, PUBLIC_ORDER_PROJECTION).sort({ createdAt: -1 });
  if (populate) {
    q = q.populate([
      { path: 'userId', select: 'name email' },
      { path: 'vendorId', select: 'name email' },
      { path: 'items.productId', select: 'name stockKeepingUnit price discountPrice' }
    ]);
  }
  if (lean) q = q.lean({ getters: true, virtuals: true });
  return q.exec();
};

orderSchema.statics.getOrderById = async function (id, { populate = true, lean = true } = {}) {
  let q = this.findById(id, PUBLIC_ORDER_PROJECTION);
  if (populate) {
    q = q.populate([
      { path: 'userId', select: 'name email' },
      { path: 'vendorId', select: 'name email' },
      { path: 'items.productId', select: 'name stockKeepingUnit price discountPrice' }
    ]);
  }
  if (lean) q = q.lean({ getters: true, virtuals: true });

  const order = await q.exec();
  if (!order) throw new appError('Order not found.', 404);
  return order;
};

orderSchema.statics.getOrdersByUser = async function (userId, { lean = true, populate = true } = {}) {
  let q = this.find({ userId }, PUBLIC_ORDER_PROJECTION).sort({ createdAt: -1 });
  if (populate) q = q.populate([{ path: 'items.productId', select: 'name stockKeepingUnit' }]);
  if (lean) q = q.lean({ getters: true, virtuals: true });
  const orders = await q.exec();
  if (!orders || orders.length === 0) throw new appError('User has no orders.', 404);
  return orders;
};

orderSchema.statics.getOrdersByVendor = async function (vendorId, { lean = true, populate = true } = {}) {
  let q = this.find({ vendorId }, PUBLIC_ORDER_PROJECTION).sort({ createdAt: -1 });
  if (populate) q = q.populate([{ path: 'userId', select: 'name email' }]);
  if (lean) q = q.lean({ getters: true, virtuals: true });
  return q.exec();
};

orderSchema.statics.getOrdersByStatus = async function (status, { lean = true } = {}) {
  if (!ORDER_STATUSES.includes(status)) throw new appError('Invalid order status.', 400);
  let q = this.find({ orderStatus: status }, PUBLIC_ORDER_PROJECTION).sort({ createdAt: -1 });
  if (lean) q = q.lean({ getters: true, virtuals: true });
  return q.exec();
};

// --- ANALYTICS / REPORTS ------------------------------------------------------

/**
 * Revenue by date range (grandTotal sum), optionally filtered by vendor.
 * Returns array of { _id: { y, m, d }, revenue, count }
 */
orderSchema.statics.getRevenueByDateRange = async function ({ start, end, vendorId = null } = {}) {
  const match = {
    paymentStatus: 'Paid',
    ...(start ? { createdAt: { $gte: new Date(start) } } : {}),
    ...(end ? { createdAt: { ...(start ? { $gte: new Date(start) } : {}), $lte: new Date(end) } } : {})
  };
  if (vendorId) match.vendorId = new mongoose.Types.ObjectId(vendorId);

  const pipeline = [
    { $match: match },
    {
      $group: {
        _id: {
          y: { $year: '$createdAt' },
          m: { $month: '$createdAt' },
          d: { $dayOfMonth: '$createdAt' }
        },
        revenue: { $sum: '$grandTotal' },
        count: { $sum: 1 }
      }
    },
    { $sort: { '_id.y': 1, '_id.m': 1, '_id.d': 1 } }
  ];

  return this.aggregate(pipeline).exec();
};

// --- DELETE (hard) ------------------------------------------------------------

orderSchema.statics.deleteOrder = async function (id) {
  const deleted = await this.findByIdAndDelete(id);
  if (!deleted) throw new appError('Order not found.', 404);
  return true;
};

// --- MODEL --------------------------------------------------------------------
const Order = mongoose.model('Order', orderSchema);
module.exports = Order;