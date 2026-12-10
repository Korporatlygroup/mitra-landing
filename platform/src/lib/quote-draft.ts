/** The quotation editor's starting values when there is no saved draft: the version the buyer last saw. */
export interface DraftSourceVersion {
  scope_text: string; exclusions: string | null; tax_treatment: string; delivery_timing: string; terms_text: string | null; valid_until: string;
  delivery_fee: string | number; tax_amount: string | number;
  booking_date: string | null; completion_by: string | null; deposit_terms: string | null; cancellation_option: string | null; cancellation_text: string | null;
}
export interface DraftSourceLine { description: string; quantity: string | number; unit: string; unit_price: string | number }

/** `today` is YYYY-MM-DD in Malaysia time. Dates already past are left blank: the database would refuse to send them again. */
export function draftFromVersion(v: DraftSourceVersion, lines: DraftSourceLine[], today: string): Record<string, unknown> {
  const ahead = (value: string | null) => (value && value.slice(0, 10) >= today ? value : '');
  return {
    scope: v.scope_text, exclusions: v.exclusions ?? '', tax_treatment: v.tax_treatment, delivery_timing: v.delivery_timing, terms: v.terms_text ?? '',
    valid_until: ahead(v.valid_until), delivery_fee: String(v.delivery_fee), tax_amount: String(v.tax_amount),
    booking_date: ahead(v.booking_date), completion_by: ahead(v.completion_by), deposit_terms: v.deposit_terms ?? '',
    cancellation_option: v.cancellation_option ?? '', cancellation_text: v.cancellation_text ?? '',
    lines: lines.map((l) => ({ description: l.description, quantity: String(l.quantity), unit: l.unit, unit_price: String(l.unit_price) })),
  };
}
