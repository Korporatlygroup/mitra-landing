import { NextResponse } from 'next/server';

export function GET() {
  const key = process.env.INDEXNOW_KEY?.trim();
  return key ? new NextResponse(key, { headers: { 'content-type': 'text/plain; charset=utf-8' } }) : new NextResponse('Not configured', { status: 404 });
}
