/**
 * The ClamAV container (deploy/clamav) as a Durable Object. It has no route and no public address: the only way in is the
 * `CLAMAV` binding of this Worker, and the only thing the Worker can ask is "scan these bytes". clamd listens on 3310 inside
 * the container. Outbound internet is on so that freshclam can update signatures. Nothing about a file is logged.
 */
import { DurableObject } from 'cloudflare:workers';
import { MAX_SIGNATURE_AGE_DAYS, instreamFrames, parseClamdReply, parseVersion, unavailable, type ScanOutcome } from '../src/server/clamd-protocol';

const PORT = 3310;
/** clamd needs about 40 s to load its signatures on half a vCPU; allow for a slow host and a first image pull. */
const READY_TIMEOUT_MS = 150_000;
const SCAN_TIMEOUT_MS = 60_000;
/** Cost control: the instance stops this long after the last scan, and only due documents ever wake it. */
const SLEEP_AFTER_MS = 5 * 60_000;

export class ClamAvScanner extends DurableObject {
  private scanning = 0;

  async scan(bytes: Uint8Array): Promise<ScanOutcome> {
    this.scanning++;
    try {
      const version = await this.ready();
      if (!version) return unavailable('not_ready');
      const age = Date.now() - version.signaturesAt.getTime();
      // A freshly started container may still be updating an old image's database: the document is retried later.
      if (age > MAX_SIGNATURE_AGE_DAYS * 86_400_000) return unavailable('stale_signatures');
      return parseClamdReply(await this.exchange(instreamFrames(bytes), SCAN_TIMEOUT_MS), version.engine);
    } catch (error) {
      console.error('scanner: scan failed', error instanceof Error ? error.message : String(error));
      return unavailable('container_error');
    } finally {
      this.scanning--;
      await this.ctx.storage.setAlarm(Date.now() + SLEEP_AFTER_MS);
    }
  }

  /** Stops an idle container. */
  async alarm() {
    if (this.scanning > 0) await this.ctx.storage.setAlarm(Date.now() + SLEEP_AFTER_MS);
    else if (this.ctx.container!.running) await this.ctx.container!.destroy();
  }

  /** Starts the container if it is asleep and waits until clamd answers VERSION with a loaded database. */
  private async ready() {
    const began = Date.now();
    console.log('scanner: starting', { running: this.ctx.container!.running });
    const container = this.ctx.container!;
    if (!container.running) {
      container.start({ enableInternet: true });
      container.monitor().catch(() => console.error('scanner: container exited with an error'));
    }
    // Set before any waiting, so that a run that dies cannot leave the container up.
    await this.ctx.storage.setAlarm(Date.now() + READY_TIMEOUT_MS + SLEEP_AFTER_MS);
    try {
      // Keeps the instance alive between scans while this object is idle; the alarm is what stops it.
      await container.setInactivityTimeout(SLEEP_AFTER_MS);
    } catch {
      // not offered by every runtime
    }
    let last = 'no reply';
    while (Date.now() - began < READY_TIMEOUT_MS) {
      try {
        const reply = await this.exchange([new TextEncoder().encode('zVERSION\0')], 5_000);
        const version = parseVersion(reply);
        if (version) {
          console.log('scanner: ready', { ms: Date.now() - began, engine: version.engine });
          return version;
        }
        last = `reply: ${reply.slice(0, 80)}`;
      } catch (error) {
        last = error instanceof Error ? error.message : String(error); // not listening yet
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    console.error('scanner: not ready', { ms: Date.now() - began, running: this.ctx.container!.running, last });
    return null;
  }

  /** One command and its NUL-terminated reply over a new TCP connection to clamd. */
  private async exchange(frames: Iterable<Uint8Array>, timeoutMs: number): Promise<string> {
    const socket = this.ctx.container!.getTcpPort(PORT).connect(`10.0.0.1:${PORT}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    });
    const talk = async () => {
      await socket.opened;
      const writer = socket.writable.getWriter();
      for (const frame of frames) await writer.write(frame);
      writer.releaseLock();
      const decoder = new TextDecoder();
      let reply = '';
      const reader = socket.readable.getReader();
      while (!reply.includes('\0')) {
        const { value, done } = await reader.read();
        if (done) break;
        reply += decoder.decode(value, { stream: true });
      }
      return reply;
    };
    try {
      return await Promise.race([talk(), timeout]);
    } finally {
      clearTimeout(timer);
      socket.close().catch(() => undefined);
    }
  }
}
