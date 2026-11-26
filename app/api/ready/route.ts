import { NextResponse } from 'next/server';
import { getConfig } from '@/lib/config';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    getConfig();
    return NextResponse.json({ status: 'ready' });
  } catch (error) {
    return NextResponse.json(
      { status: 'not_ready', reason: error instanceof Error ? error.message : String(error) },
      { status: 503 },
    );
  }
}
