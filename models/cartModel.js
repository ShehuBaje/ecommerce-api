const { readJSON, writeJSON } = require('../utils/file');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const appError = require('../utils/appError');

const dataFile = path.join(__dirname, '../data/carts.json');

class CartModel {
    constructor({ userId, items = [] }) {
        this.id = uuidv4();
        this.userId = userId;
        this.items = Array.isArray(items) ? items : [];
        this.totalItems = this._calculateTotalItems();
        this.totalPrice = this._calculateTotalPrice();
        this.createdAt = new Date().toISOString();
        this.updatedAt = null;
    }

    _calculateTotalItems() {
        return this.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    }

    _calculateTotalPrice() {
        return this.items.reduce((sum, item) => 
            sum + (Number(item.price || 0) * Number(item.quantity || 0)), 0
        );
    }

    static async _readCarts() {
        return await readJSON(dataFile);
    }

    static async _writeCarts(carts) {
        await writeJSON(dataFile, carts);
    }

    static _validateCartItem(product, { isUpdate = false } = {}) {
        if (!product || !product.productId) {
            throw new appError('Invalid product data.', 400);
        }
        if (!isUpdate && (!product.quantity || product.quantity <= 0)) {
            throw new appError('Quantity must be greater than zero.', 400);
        }
        if (product.price !== undefined && (isNaN(product.price) || product.price < 0)) {
            throw new appError('Invalid product price.', 400);
        }
    }

    static async createCart(userId) {
        try {
            const carts = await this._readCarts();
            if (carts.find(c => c.userId === userId)) {
            throw new appError('Cart already exists for this user.', 409);
        }
            const newCart = new CartModel({ userId, items: [] });
            carts.push(newCart);
            await this._writeCarts(carts);
            return newCart;
        } catch (error) {
            throw (error instanceof appError) ? error : new appError(error.message, 500);
        }
    }

    static async getCartByUserId(userId) {
        try {
            const carts = await this._readCarts();
            const cart = carts.find(c => c.userId === userId);
            if (!cart) throw new appError('Cart not found.', 404);
            return cart;
        } catch (error) {
            throw (error instanceof appError) ? error : new appError(error.message, 500);
        }
    }

    static async addItemToCart(userId, product) {
        try {
            this._validateCartItem(product);

            const carts = await this._readCarts();
            let cart = carts.find(c => c.userId === userId);

            if (!cart) {
            cart = new CartModel({ userId, items: [] });
            carts.push(cart);
        }

            const itemIndex = cart.items.findIndex(i => i.productId === product.productId);
            if (itemIndex > -1) {
            cart.items[itemIndex].quantity += Number(product.quantity);
        } else {
                cart.items.push({
                productId: product.productId,
                name: product.name || '',
                price: Number(product.price) || 0,
                quantity: Number(product.quantity) || 1
            });
        }

               cart.totalItems = cart._calculateTotalItems();
               cart.totalPrice = cart._calculateTotalPrice();
               cart.updatedAt = new Date().toISOString();

               await this._writeCarts(carts);
               return cart;
        } catch (error) {
            throw (error instanceof appError) ? error : new appError(error.message, 500);
        }
    }

    static async removeItemFromCart(userId, productId) {
        try{
            const carts = await this._readCarts();
            const cart = carts.find(c => c.userId === userId);
            if (!cart) throw new appError('Cart not found.', 404);

            cart.items = cart.items.filter(item => item.productId !== productId);

            cart.totalItems = cart._calculateTotalItems();
            cart.totalPrice = cart._calculateTotalPrice();
            cart.updatedAt = new Date().toISOString();

            await this._writeCarts(carts);
            return cart;
        } catch (error) {
            throw (error instanceof appError) ? error : new appError(error.message, 500);
        }
    }

    static async clearCart(userId) {
        try {
            const carts = await this._readCarts();
            const index = carts.findIndex(c => c.userId === userId);
            if (index === -1) throw new appError('Cart not found.', 404);

            carts[index].items = [];
            carts[index].totalItems = 0;
            carts[index].totalPrice = 0;
            carts[index].updatedAt = new Date().toISOString();

            await this._writeCarts(carts);
            return carts[index];
        } catch (error) {
            throw (error instanceof appError) ? error : new appError(error.message, 500);
        }
    }
}

module.exports = CartModel;