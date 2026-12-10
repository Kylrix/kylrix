import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/better-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);

  if (!process.env.AGENTID_CLIENT_ID || !process.env.AGENTID_CLIENT_SECRET) {
    return NextResponse.redirect(new URL('/?error=agentid_not_configured', url));
  }

  try {
    const { headers, response } = await auth.api.signInSocial({
      body: {
        provider: 'agentid',
        callbackURL: '/app?auth=success',
        loginHint: url.searchParams.get('login_hint') ?? undefined,
      },
      headers: request.headers,
      returnHeaders: true,
    });

    if (!response?.url) {
      return NextResponse.redirect(new URL('/?error=agentid_failed', url));
    }

    const redirect = NextResponse.redirect(response.url);
    for (const cookie of headers.getSetCookie()) {
      redirect.headers.append('Set-Cookie', cookie);
    }
    return redirect;
  } catch (error) {
    console.error('[agentid] failed to start sign-in', error);
    return NextResponse.redirect(new URL('/?error=agentid_failed', url));
  }
}
