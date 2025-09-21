const UserModel = require('../models/userModel');
const appError = require('../utils/appError');

class UserController {
    static async createUser(req, res, next) {
        try {
            const newUser = await UserModel.createUser(req.body);
            res.status(201).json({status: 'Success', data: newUser});
        } catch (error) {
            next(error)
        }
    }

    static async loginUser(req, res, next) {
        try {
            const {email, password} = req.body;
            const user = await UserModel.loginUser(email, password);
            res.status(201).json({status: 'Success', data: user});
        } catch (error) {
            next(error);
        }
    }

    static async getUserById(req, res, next) {
        try {
            const user = await UserModel.getUserById(req.params.id);
            res.status(200).json({status: 'Success', data: user});
        } catch (error) {
            next(error);
        }
    }

    static async getAllUsers(req, res, next) {
        try {
            const users = await UserModel.getAllUsers({safe: true});
            res.status(200).json({status: 'Success', result: users.length, data: users});
        } catch (error) {
            next(error);
        }
    }

    static async findUserByEmail(req, res, next) {
        try {
            const user = await UserModel.findUserByEmail(req.body.email);
            res.status(200).json({status: 'Success', data: user});
        } catch (error) {
            next(error);
        }
    }

    static async updateUserById(req, res, next) {
        try {
            const updatedUser = await UserModel.updateUserById(req.params.id, req.body);
            res.status(200).json({status: 'Success', data: updatedUser})
        } catch (error) {
            next(error);
        }
    }

    static async deleteUserById(req, res, next) {
        try {
            await UserModel.deleteUserById(req.params.id);
            res.status(204).send();
        } catch (error) {
            next(error);
        }
    }

    static async addToWishlist(req, res, next) {
        try {
            const wishlist = await UserModel.addToWishlist(req.params.id, req.body.productId);
            res.status(200).json({status: 'Success', data: wishlist});
        } catch (error) {
            next(error);
        }
    }

    static async removeFromWishlist(req, res, next) {
        try {
            const wishlist = await UserModel.removeFromWishlist(req.params.id, req.body.productId);
            res.status(200).json({status: 'Success', data: wishlist});
        } catch (error) {
            next(error);
        }
    }

    static async addAddress(req, res, next) {
        try {
            const addresses = await UserModel.addAddress(req.params.id, req.body);
            res.status(200).json({status: 'Success', data: addresses});
        } catch (error) {
            next(error);
        }
    }

    static async removeAddress(req, res, next) {
        try {
            const removeAddress = await UserModel.removeAddress(req.params.id, req.params.addressId);
            res.status(200).json({status: 'Success', data: removeAddress});
        } catch (error) {
            next(error);
        }
    }
}

module.exports = UserController;