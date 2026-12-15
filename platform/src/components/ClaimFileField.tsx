'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { MAX_UPLOAD_BYTES, REJECT_ERROR_KEY, validateClaimUpload } from '@/lib/upload';

/** File input that runs the server's file checks as soon as a file is chosen, and blocks sending a file that would be refused. */
export default function ClaimFileField({ id, label, hint }: { id: string; label: string; hint: string }) {
  const t = useTranslations('errors');
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const show = (message: string) => {
    ref.current?.setCustomValidity(message);
    setError(message);
  };

  // React resets the form after each action: the message belongs to the file that has just gone.
  useEffect(() => {
    const form = ref.current?.form;
    const clear = () => show('');
    form?.addEventListener('reset', clear);
    return () => form?.removeEventListener('reset', clear);
  }, []);

  async function check(input: HTMLInputElement) {
    show('');
    const file = input.files?.[0];
    if (!file) return;
    // Size first, so an oversize file is never read into memory.
    if (file.size > MAX_UPLOAD_BYTES) return show(t(REJECT_ERROR_KEY.too_large));
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (input.files?.[0] !== file) return; // another file was chosen meanwhile
    const result = validateClaimUpload({ fileName: file.name, declaredMime: file.type, bytes });
    if (!result.ok) show(t(result.errorKey));
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <p id={`${id}-hint`} className="hint">
        {hint}
      </p>
      <input
        ref={ref}
        id={id}
        name="file"
        type="file"
        required
        accept="application/pdf,image/png,image/jpeg"
        aria-describedby={`${id}-hint`}
        aria-invalid={error ? true : undefined}
        onChange={(e) => void check(e.currentTarget)}
      />
      {error ? (
        <p role="alert" className="message message-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
