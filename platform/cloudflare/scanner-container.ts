/**
 * The ClamAV container (deploy/clamav) as a Durable Object. It has no route and no public address: the only way in is the
 * `CLAMAV` binding of this Worker, and the only thing the Worker can ask is "scan these bytes". clamd listens on 3310 inside
 * the container. Outbound internet is on so that freshclam can update signatures. Nothing about a file is logged.
 */
import { Container } from '@cloudflare/containers';
import { MAX_SIGNATURE_AGE_DAYS, instreamFrames, parseClamdReply, parseVersion, unavailable, type ScanOutcome } from '../src/server/clamd-protocol';

const PORT = 3310;
/** clamd needs about 40 s to load its signatures on half a vCPU; allow for a slow host and a first image pull. */
const READY_TIMEOUT_MS = 150_000;
const SCAN_TIMEOUT_MS = 60_000;

export class ClamAvScanner extends Container {
  /** Cost control: the instance stops five minutes after the last scan, and only due documents ever wake it. */
  sleepAfter = '5m';
  enableInternet = true;

  async scan(bytes: Uint8Array): Promise<ScanOutcome> {
    try {
      this.renewActivityTimeout();
      const version = await this.ready();
      if (!version) return unavailable('not_ready');
      const age = Date.now() - version.signaturesAt.getTime();
      // A freshly started container may still be updating an old image's database: the document is retried later.
      if (age > MAX_SIGNATURE_AGE_DAYS * 86_400_000) return unavailable('stale_signatures');
      return parseClamdReply(await this.exchange(instreamFrames(bytes), SCAN_TIMEOUT_MS), version.engine);
    } catch {
      return unavailable('container_error');
    } finally {
      this.renewActivityTimeout();
    }
  }

  /** Starts the container if it is asleep and waits until clamd answers VERSION with a loaded database. */
  private async ready() {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    await this.start();
    while (Date.now() < deadline) {
      try {
        const version = parseVersion(await this.exchange([new TextEncoder().encode('zVERSION\0')], 5_000));
        if (version) return version;
      } catch {
        // not listening yet
      }
      this.renewActivityTimeout();
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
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
