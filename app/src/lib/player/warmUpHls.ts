/**
 * Apple's player gives each variant of an HLS stream about 6 s to deliver its first piece ("No response for map"),
 * then moves on to the next variant. Jellyfin lists the stream it prefers first and, for HDR films, a re-encoded SDR
 * H.264 fallback after it. Over the internet, with a server starting cold from network storage, those 6 s run out and
 * the server ends up re-encoding the film. So the first variant is started here, with time to spare, until its first
 * segment is ready; the player then finds the same stream running and starts on it. Jellyfin knows a stream by file,
 * User-Agent, device and play session, so the requests here must carry the player's User-Agent.
 */
const WARM_UP_MS = 30_000

/** Resolves a playlist entry against the playlist's address, for the forms HLS playlists use. */
function resolveUri(base: string, ref: string) {
  if (/^https?:\/\//i.test(ref)) return ref
  if (ref.startsWith('/')) return (/^https?:\/\/[^/]+/i.exec(base)?.[0] ?? '') + ref
  return base.split('?')[0].replace(/[^/]*$/, '') + ref
}

const uriLines = (playlist: string) => playlist.split(/\r?\n/).filter((line) => line && !line.startsWith('#'))

/**
 * Best effort: returns when the first segment of the preferred variant is ready, on any error, or after 30 s. The
 * address of that variant's playlist comes back when it is ready (undefined otherwise, or for a single playlist).
 */
export async function warmUpHls(
  url: string,
  headers: Record<string, string> | undefined,
  signal: AbortSignal,
): Promise<string | undefined> {
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal.addEventListener('abort', stop)
  const timer = setTimeout(stop, WARM_UP_MS)
  const get = async (target: string) => {
    const response = await fetch(target, { headers, signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response
  }
  try {
    const master = await (await get(url)).text()
    const isMaster = master.includes('#EXT-X-STREAM-INF')
    const variantUrl = isMaster ? resolveUri(url, uriLines(master)[0] ?? '') : url
    const variant = isMaster ? await (await get(variantUrl)).text() : master
    const map = /#EXT-X-MAP:.*?URI="([^"]+)"/.exec(variant)?.[1]
    if (map) await (await get(resolveUri(variantUrl, map))).arrayBuffer()
    // The answer's headers mean the server has written the segment; the body is left to the player.
    const segment = uriLines(variant)[0]
    if (segment) await get(resolveUri(variantUrl, segment))
    return isMaster ? variantUrl : undefined
  } catch {
    // The player tries on its own.
    return undefined
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    controller.abort()
  }
}
