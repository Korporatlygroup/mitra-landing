import { BookOpen, CalendarDays, FileText, GraduationCap, Landmark, Megaphone, Wallet, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { InfoList, InfoRow } from '../InfoRow';
import StatusIndicator, { type IndicatorTone } from '../StatusIndicator';

export type OpportunityKind = 'grant' | 'financing' | 'training' | 'event' | 'tender' | 'resource' | 'announcement';

export const KIND_ICONS: Record<OpportunityKind, LucideIcon> = {
  grant: Landmark,
  financing: Wallet,
  training: GraduationCap,
  event: CalendarDays,
  tender: FileText,
  resource: BookOpen,
  announcement: Megaphone,
};

export interface CardFact {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}

export interface OpportunityCardProps {
  kind: OpportunityKind;
  /** The type in words ("Grant"), shown beside the icon. */
  kindLabel: string;
  title: string;
  href: string;
  provider?: string | null;
  /** Read by screen readers before the provider name, such as "Agency". */
  providerLabel?: string;
  status?: { label: string; tone: IndicatorTone; prefix?: string; code?: string };
  /** A headline figure, such as the funding amount. */
  headline?: ReactNode;
  summary?: string | null;
  summaryLang?: string;
  /** Only facts that are known. Unknown values are left out, never shown as "not confirmed" rows. */
  facts: CardFact[];
  /** Anything under the facts, such as why this is recommended. */
  extra?: ReactNode;
  /** Save or bookmark control. */
  action?: ReactNode;
  viewLabel: string;
  layout?: 'grid' | 'list';
  /** A picture across the top of the card (public cards). */
  media?: ReactNode;
  /** Extra attributes on the list item (for example data-programme). */
  data?: Record<`data-${string}`, string>;
}

/**
 * The shared card of every opportunity type: type and status, title, provider, one headline figure, a short summary, the facts that
 * matter for this type, then View and Save. Type-specific cards are in ./cards. Always use inside a list (<ul>).
 */
export default function OpportunityCard({ kind, kindLabel, title, href, provider, providerLabel, status, headline, summary, summaryLang, facts, extra, action, viewLabel, layout = 'grid', media, data }: OpportunityCardProps) {
  const Icon = KIND_ICONS[kind];
  return (
    <li className={`opc opc-${kind} opc-${layout}${media ? ' opc-has-media' : ''}`} {...data}>
      {media ? <div className="opc-media">{media}</div> : null}
      <div className="opc-top">
        <span className="opc-ico" aria-hidden="true">
          <Icon size={20} strokeWidth={1.9} />
        </span>
        <span className="opc-kind">{kindLabel}</span>
        {status ? (
          <span className="opc-status" data-status={status.code}>
            <StatusIndicator label={status.label} tone={status.tone} hiddenPrefix={status.prefix} />
          </span>
        ) : null}
      </div>
      <div className="opc-main">
        <h2 className="opc-title">
          <Link href={href}>{title}</Link>
        </h2>
        {provider ? (
          <p className="opc-provider">
            {providerLabel ? <span className="sr">{providerLabel}: </span> : null}
            {provider}
          </p>
        ) : null}
        {headline ? <p className="opc-headline">{headline}</p> : null}
        {summary ? (
          <p className="opc-summary" lang={summaryLang}>
            {summary}
          </p>
        ) : null}
      </div>
      <div className="opc-side">
        {facts.length ? (
          <InfoList compact>
            {facts.map((f) => (
              <InfoRow key={f.label} icon={f.icon} label={f.label}>
                {f.value}
              </InfoRow>
            ))}
          </InfoList>
        ) : null}
        {extra}
        <div className="opc-foot">
          <Link href={href} className="btn btn-secondary btn-sm">
            {viewLabel}
            <span className="sr">: {title}</span>
          </Link>
          {action}
        </div>
      </div>
    </li>
  );
}
