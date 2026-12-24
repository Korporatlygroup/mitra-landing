import { createResendMailer, createSmtpMailer, MailSendError, type Mailer } from './mailer';

/** `recordEmail` from the privileged module; callers pass it in, because only actions and routes may use that module. */
type Recorder = (e: { optional: boolean; ok: boolean; used: number | null; quota: boolean }) => Promise<void>;

/** Every email INOK sends goes through here, so the daily budget knows what was used. Counting never blocks or fails a send. */
export function withUsage(create: (onUsed: (used: number) => void) => Mailer, kind: 'essential' | 'optional', record: Recorder): Mailer {
  let used: number | null = null;
  const mailer = create((n) => { used = n; });
  const note = (ok: boolean, quota: boolean) => record({ optional: kind === 'optional', ok, used, quota }).catch(() => undefined);
  return {
    async send(message) {
      used = null;
      let id: string | void;
      try {
        id = await mailer.send(message);
      } catch (err) {
        await note(false, err instanceof MailSendError && err.quota);
        throw err;
      }
      await note(true, false);
      return id;
    },
  };
}

/** Resend when its key is configured, otherwise SMTP (local development and tests). The queues for optional email ask for room in the daily budget first. */
export function getMailer(record: Recorder, kind: 'essential' | 'optional' = 'essential'): Mailer {
  return withUsage((onUsed) => (process.env.RESEND_API_KEY ? createResendMailer(process.env, fetch, onUsed) : createSmtpMailer()), kind, record);
}
