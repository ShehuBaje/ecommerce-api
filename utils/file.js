const fs = require('fs').promises;
const appError = require('../utils/appError');

class UtilFile {
    static async readJSON(filePath) {
        try {
            const data = await fs.readFile(filePath, 'utf-8');
            return JSON.parse(data || '[]');
        } catch (error) {
            if (error.code === 'ENOENT') return [];
            throw new appError('Failed to read file.', 500);
        }
    }

    static async writeJSON(filePath, data) {
        try {
            await fs.writeFile(filePath, JSON.stringify(data, null, 2));
        } catch (error) {
            throw new appError('Failed to write file.', 500);
        }
    }
}

module.exports = UtilFile;