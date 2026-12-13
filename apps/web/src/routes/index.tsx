import { createFileRoute } from '@tanstack/react-router'
import { PROTOCOL_VERSION } from '@kylrix/protocol'
import { createKylrixClient } from '@kylrix/sdk'

export const Route = createFileRoute('/')({ component: Home })

const client = createKylrixClient({ baseUrl: 'https://kylrix.space' })

function Home() {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold">Kylrix on TanStack Start</h1>
      <p className="mt-4 text-lg">
        Workspace packages are live: protocol {PROTOCOL_VERSION}, sdk{' '}
        {client.protocolVersion}.
      </p>
      <p className="mt-2 text-sm text-gray-500">
        Environment is injected at runtime by <code>kylrix exec</code>; this
        file holds no secret values.
      </p>
    </div>
  )
}
