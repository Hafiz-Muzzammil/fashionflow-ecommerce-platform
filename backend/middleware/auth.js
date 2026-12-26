// JWT authentication middleware.
// Verifies `Authorization: Bearer <token>` and attaches req.user.
// No token / invalid / expired token -> 401. This is the API's authority;
// frontend route guards are only UX, never security.
const jwt = require('jsonwebtoken');

function authenticateToken(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // Payload: { userId, email, role, customerId? }
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Session expired or invalid. Please log in again.' });
  }
}

module.exports = { authenticateToken };
