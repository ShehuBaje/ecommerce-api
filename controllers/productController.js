const ProductModel = require('../models/productModel');
const appError = require('../utils/appError');

class ProductController {
    static async createProduct(req, res, next) {
        try {
            const newProduct = await ProductModel.createProduct(req.body);
            res.status(201).json({ status: 'Success', data: newProduct });
        } catch (error) {
            next(error);
        }
    }

    static async getAllProducts(req, res, next) {
        try {
            const products = await ProductModel.getAllProducts();
            res.status(200).json({ status: 'Success', results: products.length, data: products });
        } catch (error) {
            next(error);
        }
    }

    static async getProductById(req, res, next) {
        try {
            const product = await ProductModel.getProductById(req.params.id);
            res.status(200).json({ status: 'Success', data: product });
        } catch (error) {
            next(error);
        }
    }

    static async searchProducts(req, res, next) {
        try {
            const query = req.query.q;
            if (!query) throw new appError('Search query is required', 400);

            const products = await ProductModel.searchProducts(query);
            res.status(200).json({ status: 'Success', results: products.length, data: products });
        } catch (error) {
            next(error);
        }
    }

    static async updateProduct(req, res, next) {
        try {
            const updatedProduct = await ProductModel.updateProduct(req.params.id, req.body);
            res.status(200).json({ status: 'Success', data: updatedProduct });
        } catch (error) {
            next(error);
        }
    }

    static async deleteProduct(req, res, next) {
        try {
            await ProductModel.deleteProduct(req.params.id);
            res.status(204).json({ status: 'Success', message: 'Product deleted successfully.' });
        } catch (error) {
            next(error);
        }
    }

    static async getLowStockProducts(req, res, next) {
        try {
            const products = await ProductModel.getLowStockProducts();
            res.status(200).json({ status: 'Success', results: products.length, data: products });
        } catch (error) {
            next(error);
        }
    }

    static async getProductsByVendor(req, res, next) {
        try {
            const products = await ProductModel.getProductsByVendor(req.params.vendorId);
            res.status(200).json({ status: 'Success', results: products.length, data: products });
        } catch (error) {
            next(error);
        }
    }

    static async getExpiredProducts(req, res, next) {
        try {
            const products = await ProductModel.getExpiredProducts();
            res.status(200).json({ status: 'Success', results: products.length, data: products });
        } catch (error) {
            next(error);
        }
    }
}

module.exports = ProductController;