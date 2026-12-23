export function toCandidate(record: Record<string, unknown>): Record<string, unknown>;
export const ALLOWED_PROVIDER_TYPES: readonly ['government', 'government_backed_bank'];
export function providerAllowed(record: Record<string, unknown> | null | undefined): boolean;
export function partitionByProvider(records: Record<string, unknown>[]): {
  allowed: Record<string, unknown>[];
  refused: { title: unknown; provider: unknown; provider_type: unknown }[];
};
