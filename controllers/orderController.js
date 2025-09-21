const OrderModel = require('../models/orderModel');
const appError = require('../utils/appError');


class OrderController {
    static async createOrder(req, res, next) {
        try {
            const newOrder = await OrderModel.createOrder(req.body);
            res.status(201).json({status: 'Success', data: newOrder});
        } catch (error) {
            next(error);
        }
    }

    static async getAllOrders(req, res, next) {
        try {
            const orders = await OrderModel.getAllOrders();
            res.status(200).json({status: 'Success', data: orders});
        } catch (error) {
            next(error);
        }
    }

    static async getOrderById(req, res, next) {
        try {
            const orders = await OrderModel.getOrderById(req.params.orderId);
            res.status(200).json({status: 'Success', data: orders});
        } catch (error) {
            next(error);
        }
    }

    static async getOrdersByUser(req, res, next) {
        try {
            const orders = await OrderModel.getOrdersByUser(req.params.userId);
            res.status(200).json({status: 'Success', results: orders.length, data: orders});
        } catch (error) {
            next(error);
        }
    }

    static async updateOrder(req, res, next) {
        try {
            const updatedOrder = await OrderModel.updateOrder(req.params.orderId, req.body);
            res.status(200).json({status: 'Success', data: updatedOrder});
        } catch (error) {
            next(error);
        }
    }
    
    static async deleteOrder(req, res, next) {
        try {
            await OrderModel.deleteOrder(req.params.orderId);
            res.status(204).json({status: 'Success', message: 'Order successfully deleted.'});
        } catch (error) {
            next(error);
        }
    }
}

module.exports = OrderController;