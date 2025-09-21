const CartModel = require('../models/cartModel');
const appError = require('../utils/appError');

class CartController {
    static async createCart(req, res, next) {
        try {
            const newCart = await CartModel.createCart(req.params.userId);
            res.status(201).json({status: 'Success', data: newCart});
        } catch (error) {
            next(error);
        }
    }

    static async getCartByUserId(req, res, next){
        try {
            const cart = await CartModel.getCartByUserId(req.params.userId);
            res.status(200).json({status: 'Success', data: cart});
        } catch (error) {
            next(error);
        }
    }

    static async addItemToCart(req, res, next) {
        try {
            const carts = await CartModel.addItemToCart(req.params.userId, req.body);
            res.status(200).json({status: 'Success', data: carts});
        } catch (error) {
            next(error);
        }
    }

    static async removeItemFromCart(req, res, next) {
        try {
            const carts = await CartModel.removeItemFromCart(req.params.userId, req.params.productId);
            res.status(200).json({status: 'Success', data: carts});
        } catch (error) {
            next(error);
        }
    }
    
    static async clearCart(req, res, next) {
        try {
            const carts = await CartModel.clearCart(req.params.userId);
            res.status(200).json({status: 'Success', data: carts});
        } catch (error) {
            next(error);
        }
    }
}

module.exports = CartController;