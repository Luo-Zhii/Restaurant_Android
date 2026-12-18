// Lỗi có kèm mã HTTP
class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// Đọc id tren URL và kiểm tra là số nguyên dương
function parseId(value) {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Mã không hợp lệ');
    return id;
}

// Chuỗi bắt buộc, không được rỗng
function requireText(value, fieldName) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) throw new HttpError(400, `Vui lòng nhập ${fieldName}`);
    return text;
}

// Chuỗi không bắt buộc
function optionalText(value) {
    return typeof value === 'string' ? value.trim() : '';
}

// Số nguyên nằm trong khoảng [min, max]
function requireInt(value, fieldName, min, max) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
        throw new HttpError(400, `${fieldName} không hợp lệ`);
    }
    return number;
}

module.exports = { HttpError, parseId, requireText, optionalText, requireInt };