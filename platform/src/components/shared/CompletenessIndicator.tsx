import Icon from '@/components/ui/Icon';
import type { Completeness } from '@/lib/profile-completeness';

/**
 * Amber (incomplete) or green (complete) profile indicator for administrators. An icon and words carry the meaning, never colour alone.
 * Information only: it has no effect on a listing's status or on what an administrator may decide.
 */
export default function CompletenessIndicator({ result, labels }: { result: Completeness; labels: { complete: string; incomplete: string; prefix: string } }) {
  const ok = result.complete;
  return (
    <span className={`compl compl-${ok ? 'complete' : 'incomplete'}`} data-completeness={ok ? 'complete' : 'incomplete'}>
      <Icon name={ok ? 'check' : 'alert'} size={16} />
      <span className="sr">{labels.prefix} </span>
      {ok ? labels.complete : labels.incomplete}
    </span>
  );
}
