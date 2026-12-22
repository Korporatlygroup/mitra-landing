import type { MembershipBillingView } from './types';

/** Synthetic examples for local screenshots and tests ONLY (the page loads them solely when NODE_ENV !== 'production'). Not real billing data. */
export const PREVIEW_VIEWS: Record<string, MembershipBillingView> = {
  beta: {
    plan: 'founding', status: 'beta_active', currentFee: 0, nextFee: 99, currency: 'MYR', startDate: '2026-12-01', endDate: null,
    cancelAtPeriodEnd: false, paymentMethods: [], billingInfo: null, invoices: [],
  },
  paid: {
    plan: 'standard', status: 'active', currentFee: 399, nextFee: 399, currency: 'MYR', startDate: '2027-03-01', endDate: '2028-03-01',
    cancelAtPeriodEnd: false,
    paymentMethods: [{ id: 'pm1', brand: 'Visa', last4: '4242', expiry: '08/2029', isDefault: true }, { id: 'pm2', brand: 'Mastercard', last4: '4444', expiry: '01/2028', isDefault: false }],
    billingInfo: { name: 'Example Sdn Bhd', email: 'billing@example.test', address: '1 Jalan Contoh, 50000 Kuala Lumpur', taxId: 'Not provided' },
    invoices: [
      { id: 'in1', number: 'INV-0002', date: '2027-03-01', amountMinor: 39900, currency: 'MYR', status: 'paid', hostedUrl: 'https://example.test/i/2', pdfUrl: 'https://example.test/p/2' },
      { id: 'in2', number: 'INV-0001', date: '2026-03-01', amountMinor: 39900, currency: 'MYR', status: 'failed' },
    ],
  },
  cancelling: {
    plan: 'standard', status: 'active', currentFee: 399, nextFee: null, currency: 'MYR', startDate: '2027-03-01', endDate: '2028-03-01',
    cancelAtPeriodEnd: true, paymentMethods: [{ id: 'pm1', brand: 'Visa', last4: '4242', isDefault: true }], billingInfo: null, invoices: [],
  },
  pastdue: {
    plan: 'standard', status: 'past_due', currentFee: 399, nextFee: 399, currency: 'MYR', startDate: '2027-03-01', endDate: '2028-03-01',
    cancelAtPeriodEnd: false, paymentMethods: [{ id: 'pm1', brand: 'Visa', last4: '0341', isDefault: true }], billingInfo: null,
    invoices: [{ id: 'in3', number: 'INV-0003', date: '2027-03-01', amountMinor: 39900, currency: 'MYR', status: 'failed' }],
  },
};
