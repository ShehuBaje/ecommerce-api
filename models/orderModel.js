const mongoose = require('mongoose');
const appError = require('../utils/appError');
const Product = require('./productModel');


const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];
const ORDER_STATUSES = ['Processing', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Returned'];
const PAYMENT_METHODS = ['Card', 'BankTransfer', 'PayPal', 'CashOnDelivery', 'Wallet'];

const PUBLIC_ORDER_PPROJECTION = { __v: 0 };
const ALLOWED_TRANSITIONS = {
    Processing: ['Confirmed', 'Cancelled'],
    Confirmed: ['Packed', 'Cancelled'],
    Packed: ['Shipped', 'Cancelled'],
    Shipped: ['Delivered', 'Returned'],
    Delivered: ['Returned'],
    Cancelled: [],
    Returned: []
};

const addressSchema = new mongoose.Schema(
    {
        recipientName: { type: String, required: true, trim: true },
        line1: { type: String, required: true, trim: true },
        line2: { type: String, required: true, default: '' },
        city: { type: String, required: true, trim: true },
        state: { type: String, required: true, trim: true },
        country: { type: String, required: true, trim: true },
        postalCode: { type: String, required: true, default: '' },
        phoneNumber: {
            type: String,
            validate: {
                validator: (v) => !v || /^[+\d()\s-]{7,20}$/.test(v),
                message: 'Invalid phone number format'
            }
        }
    },
    { _id: false }
);

const orderItemSchema = new mongoose.Schema(
    {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
        name: { type: String, required: true, trim: true },
        stockKeepingUnit: { type: String, required: true, trim: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true, min: 0 },
        currency: { type: String, required: true, enum: ['NGN', 'USD', 'EUR', 'GBP'] },
        taxRate: { type: Number, required: true, min: 0, default: 0 },
        lineSubtotal: { type: Number, required: true, min: 0 },   // unitPrice * quantity
        lineTax: { type: Number, required: true, min: 0 },  // lineSubtotal * taxRate/100
        lineTotal: { type: Number, requiredd: true, min: 0 }, //lineSubtotal + lineTax
    },
    { _id: false }
);

const orderSchema = new mongoose.Schema(
    {
        userId: { types: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        vendorId: { types: mongoose.Schema.types.ObjectId, ref: 'User', required: true, index: true },

        items: {
            type: [orderItemSchema],
            validate: [(arr) => Array.isArray(arr) && arr.length > 0, 'Order must contain atleast one item.']
        },

        currency: { type: String, enum: ['USD', 'NGN', 'EUR', 'GBP'], required: true },
        subtotal: { type: String, required: true, min: 0, default: 0 },
        taxTotal: { type: String, required: true, min: 0, default: 0 },
        shippingFee: { type: Number, required: true, min: 0, default: 0 },
        discountTotal: { type: Number, required: true, min: 0, default: 0 },
        grandTotal: { type: Number, required: true, min: 0, default: 0 },


        shippingAddress: { type: addressSchema, required: true },
        billingAddress: { type: addressSchema, required: true },


        paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
        paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
        orderStatus: { type: String, enum: ORDER_STATUSES, default: 'Processing', index: true },
        transactttionalId: { type: String, default: null, index: true },
        paidAt: { type: Date, default: null },
        confirmedAt: { type: Date, defaul: null },
        shippedAt: { type: Date, defaultt: null },
        DeliveredAt: { type: Date, deafult: null },
        cancelledAt: { type: Date, default: null },
        cnancellationReason: { type: String, default: '' },
        returnedAt: { type: Date, default: null },

        trackingNumber: { type: String, default: null, index: true },
        shippingClass: { type: String, default: 'Standard' },

        notes: { type: String, default: '' }
    },
    {
        timestamps: true,
        toJSON: { getters: true, virtuals: true },
        toObject: { getters: true, virtuals: true }
    }
);

orderSchema.index({userId: 1, createdAt: -1});
orderSchema.index({vendorId: 1, createdAt: -1});
orderSchema.index({orderStatus: 1, createdAt: -1});
orderSchema.index({paymentStatus: 1, createdAt: -1});

orderSchema.virtuals('isPaid').get(function () {
    return this.paymentStatus === 'paid' && !!this.paidAt;
});
orderSchema.virtuals(isShipped).get(function () {
    return this.orderStatus === 'shipped' && !!this.shippedAt;
});
orderSchema.virtuals(isDelivered).get(function () {
    return this.orderStatus === 'delivered' && !!this.deliveredAt
});

function round2(n) {
    return Number (Number(n || 0).toFixed(2));
};

function ensureSameCurrency(item) {
    const set = new Set(item.map((i) => i.currency));
    return set.size === 1 ? [...set][0] : null;
}