import { getConnInfo } from '@hono/node-server/conninfo'
import { clientIp } from '@mxgi/app-kit/server'
import type { Context } from 'hono'

/**
 * The client's address for rate limits. The headers of the proxy in front (Dokploy, Traefik) count only when the request
 * comes from a private network, and only the address the proxy itself added: clients can send whatever they like before it.
 */
export const addressOf = (c: Context) => clientIp(getConnInfo(c).remote.address ?? '', c.req.raw.headers, true)
