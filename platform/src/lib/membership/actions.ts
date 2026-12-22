/**
 * Single interface the billing backend wires into the Membership & Billing UI. Every function is a stub today:
 * the buttons render and are focusable, but nothing happens until the implementation below is replaced.
 */
export interface MembershipActions {
  /** Start paid checkout / change plan. */
  changePlan(): void | Promise<void>;
  /** Open the payment-method manager. */
  managePaymentMethods(): void | Promise<void>;
  /** Edit billing information (name, address, tax id). */
  editBillingInfo(): void | Promise<void>;
  /** Open subscription management. */
  manageSubscription(): void | Promise<void>;
  /** Cancel membership (the UI confirms first). */
  cancelMembership(): void | Promise<void>;
  /** Register interest in the standard plan. */
  registerInterest(): void | Promise<void>;
}

const noop = () => undefined;

export const membershipActions: MembershipActions = {
  changePlan: noop,
  managePaymentMethods: noop,
  editBillingInfo: noop,
  manageSubscription: noop,
  cancelMembership: noop,
  registerInterest: noop,
};

export type MembershipActionKey = keyof MembershipActions;
