'use client';

import { START_EVENT } from './GuideProvider';

/** Restarts the tour for this person's role (the guide provider listens for the event). */
export default function TourButton({ label }: { label: string }) {
  return <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.dispatchEvent(new Event(START_EVENT))}>{label}</button>;
}
