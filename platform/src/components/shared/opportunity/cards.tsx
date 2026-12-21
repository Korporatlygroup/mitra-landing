import { BadgeCheck, Banknote, Building2, CalendarClock, CalendarDays, Clock, FileText, Hash, MapPin, Monitor, Percent, Users } from 'lucide-react';
import OpportunityCard, { type CardFact, type OpportunityCardProps } from './OpportunityCard';

/** Everything a card needs that does not depend on the type. */
export type BaseCard = Omit<OpportunityCardProps, 'kind' | 'facts' | 'headline'>;

type Value = string | null | undefined;
const facts = (...rows: [CardFact['icon'], string, Value][]): CardFact[] => rows.flatMap(([icon, label, value]) => (value ? [{ icon, label, value }] : []));

/** Grant or subsidy: agency, funding, closing date, who it is for. */
export function GrantCard({ labels, funding, closes, eligibility, ...base }: BaseCard & { funding?: Value; closes?: Value; eligibility?: Value; labels: { closes: string; eligibility: string } }) {
  return <OpportunityCard {...base} kind="grant" headline={funding} facts={facts([CalendarClock, labels.closes, closes], [Users, labels.eligibility, eligibility])} />;
}

/** Financing: amount, repayment terms, rate, provider. */
export function FinancingCard({ labels, amount, terms, rate, closes, ...base }: BaseCard & { amount?: Value; terms?: Value; rate?: Value; closes?: Value; labels: { terms: string; rate: string; closes: string } }) {
  return <OpportunityCard {...base} kind="financing" headline={amount} facts={facts([Banknote, labels.terms, terms], [Percent, labels.rate, rate], [CalendarClock, labels.closes, closes])} />;
}

/** Training: subject, provider, how it is delivered, duration or dates, registration closing. */
export function TrainingCard({ labels, subject, delivery, starts, closes, ...base }: BaseCard & { subject?: Value; delivery?: Value; starts?: Value; closes?: Value; labels: { subject: string; delivery: string; starts: string; closes: string } }) {
  return <OpportunityCard {...base} kind="training" facts={facts([BadgeCheck, labels.subject, subject], [Monitor, labels.delivery, delivery], [CalendarDays, labels.starts, starts], [CalendarClock, labels.closes, closes])} />;
}

/** Trade event: dates, place, organiser. */
export function EventCard({ labels, dates, location, ...base }: BaseCard & { dates?: Value; location?: Value; labels: { dates: string; location: string } }) {
  return <OpportunityCard {...base} kind="event" facts={facts([CalendarDays, labels.dates, dates], [MapPin, labels.location, location])} />;
}

/** Government tender: authority, reference, closing date and time. */
export function TenderCard({ labels, reference, closes, ...base }: BaseCard & { reference?: Value; closes?: Value; labels: { reference: string; closes: string } }) {
  return <OpportunityCard {...base} kind="tender" facts={facts([Hash, labels.reference, reference], [Clock, labels.closes, closes])} />;
}

/** Business resource: who publishes it and how it is reached. */
export function ResourceCard({ labels, source, access, ...base }: BaseCard & { source?: Value; access?: Value; labels: { source: string; access: string } }) {
  return <OpportunityCard {...base} kind="resource" facts={facts([Building2, labels.source, source], [FileText, labels.access, access])} />;
}

/** Announcement: issuer and date. */
export function AnnouncementCard({ labels, issued, ...base }: BaseCard & { issued?: Value; labels: { issued: string } }) {
  return <OpportunityCard {...base} kind="announcement" facts={facts([CalendarDays, labels.issued, issued])} />;
}
