import type { MembershipPlanKey } from './plans';

/** Presentational data for Settings > Membership & Billing. Teammates fill it from the billing backend; this UI never computes or invents billing facts. */
export type MembershipStatus = 'beta_pending' | 'beta_active' | 'active' | 'past_due' | 'canceled' | 'expired';

export interface PaymentMethodView {
  id: string;
  brand: string;
  last4: string;
  expiry?: string;
  isDefault: boolean;
}

export interface InvoiceView {
  id: string;
  number: string;
  /** ISO date. */
  date: string;
  /** Amount in sen (minor units); null when unknown. */
  amountMinor: number | null;
  currency: string;
  status: 'paid' | 'open' | 'failed' | 'void' | 'refunded';
  hostedUrl?: string;
  pdfUrl?: string;
}

export interface BillingInfoView {
  name?: string;
  email?: string;
  address?: string;
  taxId?: string;
}

export interface MembershipBillingView {
  plan: MembershipPlanKey;
  status: MembershipStatus;
  /** Fee currently charged, in whole currency units (RM0 during beta). Null when unknown. */
  currentFee: number | null;
  /** Fee after beta / at next renewal. Null when unknown. */
  nextFee: number | null;
  currency: string;
  /** ISO dates; null when not known. */
  startDate: string | null;
  endDate: string | null;
  cancelAtPeriodEnd: boolean;
  paymentMethods: PaymentMethodView[];
  billingInfo: BillingInfoView | null;
  invoices: InvoiceView[];
}

/** Outcome banner shown after returning from checkout/portal (read from the URL by the page; never used to activate anything). */
export type BillingNotice = 'success' | 'failed' | 'cancelled' | null;
