const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const appError = require('../utils/appError');

const ALLOWED_ROLES = ['customer', 'admin', 'vendor', 'support'];

const addressSchema = new mongoose.Schema({
    recipientName: { type: String, required: true },
    line1: { type: String, required: true },
    line2: { type: String },
    city: { type: String, required: true },
    state: { type: String, required: true },
    country: { type: String, required: true },
    postalCode: { type: String }
}, { _id: true });

const userSchema = new mongoose.Schema({
    name: { type: String, required: [true, 'Name is required'], trim: true },
    email: {
        type: String,
        required: [true, 'Email is reequired'],
        trim: true,
        lowercase: true,
        unique: true,
        validate: {
            validator: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
            message: 'Invalid email format'
        }
    },
    password: { type: String, require: [true, 'Password is required'], minlength: 8, select: false },
    role: { type: String, enum: ALLOWED_ROLES, default: 'customer' },
    phoneNumber: {
        type: String,
        validate: {
            validator: v => !v || /^[+\d()\s-]{7,20}$/.test(v),
            message: 'Invalid phone number format.'
        }
    },
    addresses: [addressSchema],
    profileImage: { type: String },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    emailVerified: { type: Boolean, default: false },
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    preferences: {
        currency: { type: String, default: 'Naira' },
        language: { type: String, default: 'en' }
    },
    lastLogin: { type: Date }

}, { timestamps: true });

userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    this.password = await bcrypt.hash(this.password, 12);
    next();
});

userSchema.methods.correctPassword = async function (candidatePassword, userPassword) {
    return await bcrypt.compare(candidatePassword, userPassword);
};

userSchema.methods.toSafeObject = function () {
    const obj = this.toObject();
    delete obj.password;
    return obj;
};

userSchema.statics.createUser = async function (data) {
    const { name, email, password } = data || {};
    if (!name?.trim() || !email?.trim() || !password?.trim()) {
        throw new appError('Missing required user field: name, email, password:', 400)
    }
    const existing = await this.findOne({ email: email.toLowerCase() });
    if (existing) {
        throw new appError('User already exists.', 409);
    }
    const user = await this.create({ ...data });
    return user.toSafeObject();
};

userSchema.statics.loginUser = async function (email, password) {
    const user = await this.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user) {
        throw new appError('User not found.', 404);
    };
    const valid = await user.correctPassword(password, user.password);
    if (!valid) {
        throw new appError('Invalid credentials.', 401);
    };

    user.lastLogin = new Date();
    await user.save();
    return user.toSafeObject();
};

userSchema.statics.getUserById = async function (id, { safe = true } = {}) {
    const user = await this.findById(id);
    if (!user) throw new appError('User not found', 404);
    return safe ? user.toSafeObject() : user;
};

userSchema.statics.getUserByEmail = async function (email, { safe = true } = {}) {
    const user = await this.findByOne({ email: email.toLowerCase() });
    if (!user) throw new appError('User not found.', 404);
    return safe ? user.toSafeObject() : user;
};

userSchema.statics.getAllUsers = async function ({ safe = true } = {}) {
    const users = await this.find();
    return safe ? users.map(u => u.toSafeObject()) : users;
};

userSchema.statics.updateUser = async function (id, updateData = {}) {
    const user = await this.findById(id).select('+password');
    if (!user) throw new appError('User not found', 404);

    if (updateData.password) {
        user.password = updateData.password;
        delete updateData.password
    };

    Object.assign(user, updateData);
    await user.save();
    return user.toSafeObject();
};

userSchema.statics.deleteUserById = async function (id) {
    const user = await this.findByIdAndDelete(id);
    if (!user) throw new appError('User not found', 404);
    return true;
};

userSchema.statics.addToWishlist = async function (userId, productId) {
    const updatedUser = await this.findByIdAndUpdate(userId,
        { $addToSet: { wishlist: productId } },
        { new: true }
    );

    if (!updatedUser) throw new appError('User not found.', 404);
    return updatedUser.toSafeObject();
};

userSchema.statics.removeFromWishlist = async function (userId, productId) {
    const updatedUser = await this.findByIdAndUpdate(userId,
        { $pull: { wishlist: productId } },
        { new: true }
    );

    if (!updatedUser) throw new appError('User not found.', 404);
    return updatedUser.toSafeObject();
};

userSchema.statics.addAddress = async function (userId, address) {
    const user = await this.findById(userId);
    if (!user) throw new appError('User not found.', 404);

    user.addresses.push(address);
    await user.save();
    return user.addresses;
};

userSchema.statics.removeAddress = async function (userId, addressId) {
    const user = await this.findById(userId);
    if (!user) throw new appError('User not found.', 404);

    user.addresses = user.addresses.filter(a => a._id.toString() !== addressId.toString());
    await user.save();
    return user.addresses;
};

const User = mongoose.model('User', userSchema);
module.exports = User;
