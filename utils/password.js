const bcrypt = require('bcryptjs');
const appError = require('../utils/appError');

class Password {
    static async hashPassword(password) {
        try {
            const salt = await bcrypt.genSalt(10);
            return await bcrypt.hash(password, salt);
        } catch (error) {
            throw new appError('Error hashing password.', 500)
        }
    }

    static async comparePassword(plain, hashed) {
        try {
            return await bcrypt.compare(plain, hashed);
        } catch (error) {
            throw new appError('Failed to verify password.', 500);
        }
    }
}

module.exports = Password;