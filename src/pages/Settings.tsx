import { Check, Copy, LogOut, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Page, PageHeader } from '@/components/AppShell'
import { PasswordDialog } from '@/components/PasswordDialog'
import { PlayDefaultsCard } from '@/components/PlayDefaultsCard'
import { ARR_HINT, ArrForm, ConnectedIcon } from '@/components/ArrConnect'
import { DRAW_SERVER_HINT, DrawServerForm } from '@/components/DrawServerSetup'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth, useSession } from '@shared/hooks/useAuth'
import { ARR_LABEL, getArrSettings, type ArrKind } from '@shared/arr'
import { isDemo } from '@shared/demo'
import { getDrawServer } from '@shared/draws'
import { supportAvailable } from '@shared/support'

function ArrCard({ kind }: { kind: ArrKind }) {
  const [connected, setConnected] = useState(() => Boolean(getArrSettings()[kind]))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {ARR_LABEL[kind]}
          {connected && <ConnectedIcon />}
        </CardTitle>
        <CardDescription>{ARR_HINT(kind)}</CardDescription>
      </CardHeader>
      <CardContent>
        <ArrForm kind={kind} onChange={setConnected} />
      </CardContent>
    </Card>
  )
}

function DrawServerCard() {
  const [connected, setConnected] = useState(() => Boolean(getDrawServer()))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Auslosung
          {connected && <ConnectedIcon />}
        </CardTitle>
        <CardDescription>{DRAW_SERVER_HINT}</CardDescription>
      </CardHeader>
      <CardContent>
        <DrawServerForm onChange={setConnected} />
      </CardContent>
    </Card>
  )
}

/** The MCP address of the Burrow Cinema server, for Claude and other MCP clients. */
function McpCard() {
  const server = getDrawServer()
  const [copied, setCopied] = useState(false)
  if (!server) return null
  const url = `${server}/mcp`
  return (
    <Card>
      <CardHeader>
        <CardTitle>Claude verbinden</CardTitle>
        <CardDescription>
          In Claude unter Einstellungen, Connectors einen eigenen Connector mit dieser Adresse hinzufügen und mit deinem Jellyfin Account anmelden.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2 text-sm">{url}</code>
        <Button
          variant="secondary"
          onClick={() =>
            navigator.clipboard.writeText(url).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }
        >
          {copied ? <Check /> : <Copy />} {copied ? 'Kopiert' : 'Kopieren'}
        </Button>
      </CardContent>
    </Card>
  )
}

function SupportCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Hilfe und Support</CardTitle>
        <CardDescription>Etwas klappt nicht oder dir fehlt etwas? Schreib uns direkt.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="secondary" size="lg" asChild>
          <Link to="/support">
            <MessageCircle /> Schreib uns
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

export default function Settings() {
  const session = useSession()
  const demo = isDemo(session)
  const { signOut } = useAuth()

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Einstellungen" />
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{demo ? 'Demo Modus' : 'Jellyfin'}</CardTitle>
            <CardDescription>
              {demo ? (
                'Ausgedachte Filme und Serien, ohne Jellyfin Server. Änderungen gelten nur bis zum Neuladen.'
              ) : (
                <>
                  Angemeldet als <span className="text-foreground">{session.userName}</span> auf {session.server}
                </>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {!demo && <PasswordDialog />}
            <Button variant="secondary" size="lg" onClick={signOut}><LogOut /> {demo ? 'Demo beenden' : 'Abmelden'}</Button>
          </CardContent>
        </Card>
        <ArrCard kind="radarr" />
        <ArrCard kind="sonarr" />
        <PlayDefaultsCard />
        <DrawServerCard />
        <McpCard />
        {supportAvailable() && <SupportCard />}
        <p className="px-1 text-xs text-muted-foreground">
          API Keys, Server Adressen und Ordner werden in deinem Jellyfin Profil gespeichert und
          sind auf allen Geräten verfügbar.
        </p>
      </div>
    </Page>
  )
}
