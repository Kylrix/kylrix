interface MailerooEmailInput {
  to: string
  subject: string
  html: string
  text?: string
  from?: string
}

interface MailerooEmailResult {
  success: boolean
  error?: string
}

function parseAddress(value: string): { address: string; display_name?: string } {
  const trimmed = String(value || '').trim()
  const match = trimmed.match(/^(.*)<([^>]+)>$/)
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, '')
    return { address: match[2].trim(), display_name: name || undefined }
  }
  return { address: trimmed }
}

function htmlToPlain(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function sendMailerooEmail(input: MailerooEmailInput): Promise<MailerooEmailResult> {
  const apiKey = process.env.MAILEROO_API_KEY
  if (!apiKey) {
    return { success: false, error: 'MAILEROO_API_KEY is not configured' }
  }
  const to = String(input.to || '').trim()
  if (!to) {
    return { success: false, error: 'No email recipient provided' }
  }
  const endpoint = process.env.MAILEROO_API_URL || 'https://smtp.maileroo.com/api/v2/emails'
  const from = parseAddress(input.from || process.env.EMAIL_FROM || 'Kylrix <no-reply@kylrix.space>')

  const payload = JSON.stringify({
    from,
    to: [{ address: to }],
    subject: input.subject,
    html: input.html,
    plain: input.text || htmlToPlain(input.html),
  })

  const post = () =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': apiKey,
      },
      body: payload,
      signal: AbortSignal.timeout(15_000),
    })

  try {
    let response: Response
    try {
      response = await post()
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      response = await post()
    }

    if (response.status === 503) {
      const retryAfter = Number(response.headers.get('retry-after'))
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 30_000
      await new Promise((resolve) => setTimeout(resolve, delayMs))
      response = await post()
    }

    const body = (await response.json().catch(() => null)) as {
      message?: string
      error?: string | { message?: string }
    } | null
    if (!response.ok) {
      const message =
        body?.message ||
        (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
        response.statusText ||
        'send failed'
      return { success: false, error: `Maileroo ${response.status}: ${message}` }
    }
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Maileroo request failed',
    }
  }
}
