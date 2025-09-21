const jwt = require('jsonwebtoken');
const appError = require('../utils/appError');

const SECRET = 'ecommerce_secret_key';
const EXPIRES_IN = '1d';

class JwtUtil {
    static signToken(payload) {
        try {
            return jwt.sign(payload, SECRET, {expiresIn: EXPIRES_IN});
        } catch (error) {
            throw new appError('Error signing token.', 500);
        }
    }

    static verifyToken(token) {
        try {
            return jwt.verify(token, SECRET);
        } catch (error) {
            throw new appError('Invalid or expired token', 401);
        }
    } 
}

module.exports = JwtUtil;