import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/** A section that could not load: what happened in words, and one way forward. It is announced (role=alert). */
export default function ErrorState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="err-x" role="alert">
      <span className="err-x-ico" aria-hidden="true">
        <TriangleAlert size={22} />
      </span>
      <h2>{title}</h2>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}
