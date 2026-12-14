import { auth } from './auth'

// Server-side start for AgentID links that carry a login hint. The in-app
// button can call authClient.signIn.social directly; this route exists so
// /agentid?login_hint=... works as a shareable sign-in URL.
export async function initiateAgentIdSignIn(request: Request): Promise<Response> {
  const url = new URL(request.url)

  if (!process.env.AGENTID_CLIENT_ID || !process.env.AGENTID_CLIENT_SECRET) {
    return Response.redirect(new URL('/?error=agentid_not_configured', url), 302)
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
    })

    if (!response.url) {
      return Response.redirect(new URL('/?error=agentid_failed', url), 302)
    }

    const redirect = new Response(null, {
      status: 302,
      headers: { Location: response.url },
    })
    for (const cookie of headers.getSetCookie()) {
      redirect.headers.append('Set-Cookie', cookie)
    }
    return redirect
  } catch (error) {
    console.error('[agentid] failed to start sign-in', error)
    return Response.redirect(new URL('/?error=agentid_failed', url), 302)
  }
}
