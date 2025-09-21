const mongoose = require('mongoose');
const AppError = require('../utils/appError');

class DataBase {
    static async connectDB () {
        try {
            await mongoose.connect(process.env.MONGO_URI, {
                useNewUrlparser: true,
                useUnifiedTopology: true,
            });
            console.log('MongoDB connected successfully...');
        } catch (error) {
            error instanceof AppError ? error : new AppError ('MongoDB coonection failed:', error.messsage);
            process.exit(1)
        }
    };
}

module.exports = DataBase;