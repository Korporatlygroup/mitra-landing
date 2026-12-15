/** Local-only harness for `npm run test:scanner`: POST bytes, get the ScanOutcome from the real container class. Never deployed. */
export { ClamAvScanner } from '../../cloudflare/scanner-container';

export default {
  async fetch(request: Request, env: { CLAMAV: { getByName(n: string): { scan(b: Uint8Array): Promise<unknown> } } }) {
    return Response.json(await env.CLAMAV.getByName('scanner').scan(new Uint8Array(await request.arrayBuffer())));
  },
};
