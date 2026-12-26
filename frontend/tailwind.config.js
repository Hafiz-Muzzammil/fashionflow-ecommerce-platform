/** FashionFlow design tokens — see docs/DESIGN-SYSTEM.md.
 *  One accent only (deep teal #0F766E). No gradients. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: '#FFFFFF',
        surface: '#FAF9F7',
        surface2: '#F5F4F2',
        ink: '#111111',
        muted: '#6B7280',
        line: '#E5E2DE',
        accent: { DEFAULT: '#0F766E', dark: '#0B5E57', light: '#E6F2F0' },
        success: '#15803D',
        warning: '#B45309',
        error: '#B91C1C',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      borderRadius: { sm: '2px', DEFAULT: '4px' },
      maxWidth: { site: '1280px' },
    },
  },
  plugins: [],
};
