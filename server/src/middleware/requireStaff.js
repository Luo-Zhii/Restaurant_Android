const config = require('../config');

// Chặn các API dành cho nhân viên: request phải gửi header 'x-staff-pin' đúng mã PIN
function requireStaff(req, res, next) {
    if (req.get('x-staff-pin') !== config.staffPin) {
        return res.status(401).json({ message: 'Sai mã PIN nhân viên' });
    }
    next();
}
module.exports = requireStaff;