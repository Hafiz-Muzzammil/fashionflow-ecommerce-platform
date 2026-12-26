// Shared express-validator chains. Every write route validates input
// BEFORE touching the database. See routes/* for usage.
const { body, param, query, validationResult } = require('express-validator');

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Please check the form and try again.',
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  return next();
}

const registerValidation = [
  body('fullName').trim().isLength({ min: 3 }).withMessage('Full name is required (min 3 characters).'),
  body('email').isEmail().withMessage('A valid email address is required.').normalizeEmail(),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters.'),
  body('phone').optional().isMobilePhone('any').withMessage('Phone number looks invalid.'),
];

const loginValidation = [
  body('email').isEmail().withMessage('A valid email address is required.').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required.'),
];

const productValidation = [
  body('name').trim().isLength({ min: 3 }).withMessage('Product name is required.'),
  body('categoryId').isInt({ min: 1 }).withMessage('Category is required.'),
  body('basePrice').isFloat({ min: 0 }).withMessage('Price must be 0 or more.'),
  body('originalPrice').optional().isFloat({ min: 0 }).withMessage('Original price must be 0 or more.'),
  body('costPrice').optional().isFloat({ min: 0 }).withMessage('Cost price must be 0 or more.'),
];

const cartItemValidation = [
  body('variantId').isInt({ min: 1 }).withMessage('Variant is required.'),
  body('quantity').isInt({ min: 1, max: 10 }).withMessage('Quantity must be between 1 and 10.'),
];

const couponValidation = [
  body('code').trim().isLength({ min: 3 }).withMessage('Coupon code is required.'),
  body('discountType').isIn(['Percentage', 'FixedAmount']).withMessage('Discount type must be Percentage or FixedAmount.'),
  body('discountValue').isFloat({ gt: 0 }).withMessage('Discount value must be greater than 0.'),
  body('validTo').isISO8601().withMessage('Expiry date is required.'),
];

module.exports = {
  handleValidation,
  registerValidation,
  loginValidation,
  productValidation,
  cartItemValidation,
  couponValidation,
  body,
  param,
  query,
};
