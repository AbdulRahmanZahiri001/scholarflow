import { lookup as dnsLookup } from 'node:dns'
import { get } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { NextRequest, NextResponse } from 'next/server'
import { requireApiUser } from '@/lib/api-auth'

export const runtime = 'nodejs'

const MAX_BYTES = 2 * 1024 * 1024
const TIMEOUT_MS = 10_000
const MAX_REDIRECTS = 3

// Students choose the address, so it must never reach a private network.
const blocked = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) blocked.addSubnet(network, prefix, 'ipv4')

class FeedError extends Error {}

// Runs for the connection itself, so the checked address is the one used.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, family: 4, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4)
    if (addresses.length === 0 || addresses.some(({ address }) => blocked.check(address, 'ipv4'))) {
      return callback(new FeedError('This address is not allowed.'), '', 4)
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, 4)
  })
}

function parseFeedUrl(value: string, base?: URL): URL {
  let url: URL
  try {
    url = new URL(value.replace(/^webcals?:/i, 'https:'), base)
  } catch {
    throw new FeedError('Enter a full calendar link, starting with https://')
  }
  if (url.protocol !== 'https:') throw new FeedError('Only https:// calendar links are supported.')
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')) || (url.port && url.port !== '443')) {
    throw new FeedError('This address is not allowed.')
  }
  return url
}

function download(url: URL, signal: AbortSignal, redirects = 0): Promise<string> {
  return new Promise((resolve, reject) => {
    get(url, { lookup: publicLookup, signal, headers: { Accept: 'text/calendar' } }, (response) => {
      const status = response.statusCode ?? 0
      const { location } = response.headers
      if (status >= 300 && status < 400 && location) {
        response.destroy()
        if (redirects >= MAX_REDIRECTS) return reject(new FeedError('This link redirects too many times.'))
        try {
          download(parseFeedUrl(location, url), signal, redirects + 1).then(resolve, reject)
        } catch (error) {
          reject(error)
        }
        return
      }
      if (status !== 200) {
        response.destroy()
        return reject(new FeedError('The calendar site did not return a file. Check that the link is public.'))
      }
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_BYTES) {
          reject(new FeedError('This calendar is too large (over 2 MB).'))
          response.destroy()
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      response.on('error', reject)
    }).on('error', reject)
  })
}

export async function POST(req: NextRequest) {
  const access = await requireApiUser()
  if (!access.ok) return access.response

  const body = await req.json().catch(() => null) as { url?: unknown } | null
  if (typeof body?.url !== 'string' || body.url.length > 2000) {
    return NextResponse.json({ error: 'Enter a calendar link.' }, { status: 400 })
  }

  try {
    const content = await download(parseFeedUrl(body.url.trim()), AbortSignal.timeout(TIMEOUT_MS))
    // Never pass other kinds of pages back to the browser
    if (!content.includes('BEGIN:VCALENDAR')) throw new FeedError('This link is not an .ics calendar.')
    return NextResponse.json({ content })
  } catch (error) {
    const message = error instanceof FeedError ? error.message : 'Could not open this calendar link.'
    return NextResponse.json({ error: message }, { status: 422 })
  }
}
