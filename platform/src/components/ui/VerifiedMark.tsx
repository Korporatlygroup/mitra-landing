import { BadgeCheck } from 'lucide-react';

/**
 * Small check beside a business name. Rendered only for a business with an approved INOK review; unverified businesses show nothing at all.
 * The label is the translated word "Verified" (title and accessible name).
 */
export default function VerifiedMark({ label, size = 18 }: { label: string; size?: number }) {
  return (
    <span className="verified-mark" role="img" aria-label={label} title={label} data-testid="verified-mark">
      <BadgeCheck size={size} aria-hidden="true" />
    </span>
  );
}
