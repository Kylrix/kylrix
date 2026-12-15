import { createAuthClient } from 'better-auth/react'
import { oauthProviderClient } from '@better-auth/oauth-provider/client'
import { passkeyClient } from '@better-auth/passkey/client'
import { emailOTPClient, multiSessionClient, usernameClient } from 'better-auth/client/plugins'

export const authClient = createAuthClient({
  plugins: [
    emailOTPClient(),
    usernameClient(),
    passkeyClient(),
    oauthProviderClient(),
    multiSessionClient(),
  ],
})
