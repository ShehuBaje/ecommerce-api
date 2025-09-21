const mongoose = require('mongoose');
const appError = require('../utils/appError');

const CURRENCIES = ['USD', 'NGN', 'EUR', 'GBP'];
const QUALITIES = ['New', 'Used', 'Refurbished'];
const SI_UNITS = ['g', 'kg', 'tonne', 'cm', 'm'];

const PUBLIC_PRODUCT_PROJECTION = { __v: 0 };

const PUBLIC_MINIMAL = [
  { path: 'vendorId', select: 'name email' },
  { path: 'createdBy', select: 'name email' },
];

function slugify(name = '') {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-]/g, '');
}

function computeDiscountPercentage(price, discountPrice) {
  if (price == null || discountPrice == null) return null;
  if (typeof price !== 'number' || price <= 0) return null;
  const discount = (1 - discountPrice / price) * 100;
  return Number(discount.toFixed(2));
}

function escapeRegex(s = '') {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    quality: { type: String, enum: QUALITIES, default: 'New' },
    quantity: { type: Number, required: true, min: 0 },
    description: { type: String, default: '' },
    expiryDate: { type: Date, default: null },
    category: { type: String, default: 'Uncategorized', trim: true },
    brand: { type: String, trim: true },
    stockKeepingUnit: { type: String, required: true, unique: true, trim: true },
    currency: { type: String, enum: CURRENCIES, default: 'USD' },
    unit: { type: String, default: 'piece' },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    discountPrice: { type: Number, min: 0, default: null },
    discountPercentage: { type: Number, min: 0, max: 100, default: null },
    taxRate: { type: Number, default: 0, min: 0 },
    images: [{ type: String }],
    videos: [{ type: String }],
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    totalReview: { type: Number, default: 0, min: 0 },
    tags: [{ type: String }],
    slug: { type: String, unique: true, index: true },
    metaTitle: { type: String },
    metaDescription: { type: String },

    weight: {
      value: { type: Number, min: 0, default: 0 },
      unit: { type: String, enum: SI_UNITS, default: 'kg' },
    },

    dimensions: {
      length: { type: Number, min: 0, default: 0 },
      width: { type: Number, min: 0, default: 0 },
      height: { type: Number, min: 0, default: 0 },
      unit: { type: String, enum: SI_UNITS, default: 'cm' },
    },

    shippingClass: { type: String, default: 'Standard' },

    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    soldCount: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    toJSON: { getters: true, virtuals: true },
    toObject: { getters: true, virtuals: true },
  }
);

productSchema.index({ stockKeepingUnit: 1 }, { unique: true });
productSchema.index({ slug: 1 }, { unique: true });
productSchema.index({ name: 'text', category: 'text', tags: 'text', brand: 'text' });
productSchema.index({ category: 1 });
productSchema.index({ name: 1 });

productSchema.pre('save', function (next) {
  if (this.isModified('name') || !this.slug) {
    this.slug = slugify(this.name);
  }

  if (this.isModified('price') || this.isModified('discountPrice')) {
    this.discountPercentage = computeDiscountPercentage(this.price, this.discountPrice);
  }

  next();
});

// pre findOneAndUpdate hook (query middleware)
// NOTE: modify the update object (not `this` document)
productSchema.pre('findOneAndUpdate', async function (next) {
  const update = this.getUpdate() || {};
  const $set = update.$set || {};
  // Merge root-level update fields and $set into a single patch object
  const patch = { ...update, ...$set };

  // If name changed, compute slug on the patch
  if (patch.name) {
    patch.slug = slugify(patch.name);
  }

  const current = await this.model.findOne(this.getQuery()).select('price discountPrice').lean();

  const nextPrice = patch.price ?? ($set.price ?? current?.price);
  const nextDiscountPrice = patch.discountPrice ?? ($set.discountPrice ?? current?.discountPrice);

  const computed = computeDiscountPercentage(nextPrice, nextDiscountPrice);
  if (computed != null) {
    patch.discountPercentage = computed;
  }

  if (update.$set !== undefined) {
    update.$set = { ...update.$set, ...patch };
    // Remove conflicting top-level fields if present
    ['name', 'slug', 'price', 'discountPrice', 'discountPercentage'].forEach((k) => {
      if (k in update) delete update[k];
    });
  } else {
    Object.assign(update, patch);
  }

  this.setOptions({ runValidators: true, new: true });
  this.setUpdate(update);
  next();
});

// virtual
productSchema.virtual('inStock').get(function () {
  return this.quantity > 0;
});

// statics
productSchema.statics.createProduct = async function (data) {
  const exists = await this.findOne({ stockKeepingUnit: data.stockKeepingUnit }).lean();
  if (exists) throw new appError('Product with this SKU already exists', 409);

  if (data.slug) {
    const slugExists = await this.findOne({ slug: data.slug }).lean();
    if (slugExists) throw new appError('Product with this slug already exists', 409);
  }

  const product = await this.create(data);
  return product;
};

productSchema.statics.getAllProducts = async function ({ populate = false, lean = true } = {}) {
  let query = this.find({}, PUBLIC_PRODUCT_PROJECTION);
  if (populate) query = query.populate(PUBLIC_MINIMAL);
  if (lean) query = query.lean({ getters: true, virtuals: true });
  return query.exec();
};

productSchema.statics.getProductById = async function (id, { populate = true, lean = true } = {}) {
  let query = this.findById(id, PUBLIC_PRODUCT_PROJECTION);
  if (populate) query = query.populate(PUBLIC_MINIMAL);
  if (lean) query = query.lean({ getters: true, virtuals: true });

  const product = await query.exec();
  if (!product) throw new appError('Product does not exist', 404);
  return product;
};

productSchema.statics.getBySlug = async function (slug, { populate = false, lean = true } = {}) {
  let query = this.findOne({ slug }, PUBLIC_PRODUCT_PROJECTION);
  if (populate) query = query.populate(PUBLIC_MINIMAL);
  if (lean) query = query.lean({ getters: true, virtuals: true });

  const product = await query.exec();
  if (!product) throw new appError('Product not found', 404);
  return product;
};

productSchema.statics.searchProducts = async function (
  query,
  { lean = true, limit = 20, page = 1, sort = { createdAt: -1 } } = {}
) {
  if (!query || !query.trim()) return [];

  const safe = escapeRegex(query.trim());
  const regex = new RegExp(safe, 'i');

  const filter = {
    $or: [
      { name: regex },
      { brand: regex },
      { stockKeepingUnit: regex },
      { tags: regex },
      { category: regex },
    ],
  };

  const cappedLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const cappedPage = Math.max(1, Number(page) || 1);

  let q = this.find(filter, PUBLIC_PRODUCT_PROJECTION)
    .sort(sort)
    .limit(cappedLimit)
    .skip(Math.max(0, (cappedPage - 1) * cappedLimit));

  if (lean) q = q.lean({ getters: true, virtuals: true });
  return q.exec();
};

productSchema.statics.deleteProduct = async function (id) {
  const product = await this.findByIdAndDelete(id);
  if (!product) throw new appError('Product not found', 404);
  return true;
};

productSchema.statics.getLowStockProducts = async function ({ lean = true } = {}) {
  const query = this.find(
    { $expr: { $lte: ['$quantity', '$lowStockThreshold'] } },
    PUBLIC_PRODUCT_PROJECTION
  );
  return (lean ? query.lean({ getters: true, virtuals: true }) : query).exec();
};

productSchema.statics.getExpiredProducts = async function ({ lean = true } = {}) {
  const query = this.find({ expiryDate: { $lte: new Date() } }, PUBLIC_PRODUCT_PROJECTION);
  return (lean ? query.lean({ getters: true, virtuals: true }) : query).exec();
};

productSchema.statics.incrementSoldCount = async function (id, amount = 1) {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const updated = await this.findByIdAndUpdate(
    id,
    { $inc: { soldCount: safeAmount } },
    { new: true, runValidators: true }
  );
  if (!updated) throw new appError('Product not found', 404);
  return updated;
};

const Product = mongoose.model('Product', productSchema);
module.exports = Product;