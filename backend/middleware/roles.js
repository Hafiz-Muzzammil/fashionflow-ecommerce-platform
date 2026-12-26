// Role-based authorization. Use AFTER authenticateToken.
//   authorizeRoles('Super Admin', 'Store Manager')
//   authorizeRoles('Inventory Manager') etc.
// Roles: Super Admin, Store Manager, Inventory Manager, Order Manager,
// Customer Support, Customer (see database/schema.sql + seed.sql).
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    // Super Admin bypasses role lists — it has complete access by definition.
    if (req.user.role === 'Super Admin') return next();
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You do not have permission to do that.' });
    }
    return next();
  };
}

// Any staff role (anything except Customer) — for admin-area routes.
function authorizeStaff(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }
  if (req.user.role === 'Customer') {
    return res.status(403).json({ success: false, message: 'Staff access only.' });
  }
  return next();
}

module.exports = { authorizeRoles, authorizeStaff };
