import { Loader2, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Logo } from '@/components/AppShell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { locale, t } from '@shared/i18n'
import { useSupport } from '@shared/hooks/useSupport'
import { ISSUES_PAGE, supportAvailable, type SupportMessage } from '@shared/support'

const PRIVACY_PAGE = `${import.meta.env.BASE_URL}privacy.html`

function Bubble({ text, fromTeam, author, at }: Omit<SupportMessage, 'id'>) {
  const time = at ? new Date(at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) : ''
  return (
    <div className={cn('max-w-[85%]', fromTeam ? 'self-start' : 'self-end')}>
      <p
        className={cn(
          'rounded-2xl px-4 py-2.5 break-words whitespace-pre-wrap',
          fromTeam ? 'rounded-bl-md border bg-card' : 'rounded-br-md bg-primary text-primary-foreground',
        )}
      >
        {text}
      </p>
      <p className={cn('mt-1 text-xs text-muted-foreground', !fromTeam && 'text-right')}>{[author, time].filter(Boolean).join(' · ')}</p>
    </div>
  )
}

/** The support chat. Needs no login, so it also helps when signing in fails. */
export default function Support() {
  const { messages, failed, send } = useSupport('Burrow Cinema Web')
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (text.trim()) send.mutate(text.trim(), { onSuccess: () => setText('') })
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <Link to="/">
          <Logo />
        </Link>
        <a href={PRIVACY_PAGE} className="text-sm text-muted-foreground hover:text-foreground">
          {t('Datenschutz')}
        </a>
      </header>
      <main className="flex flex-1 flex-col gap-3 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">{t('Hilfe und Support')}</h1>
        <p className="mb-2 text-sm text-muted-foreground">
          {t('Die Antwort erscheint hier in diesem Browser. Schau später einfach noch einmal vorbei.')}{' '}
          {t('Bitte keine Passwörter oder API Keys schicken.')}
        </p>
        <Bubble text={t('Hallo! Wobei können wir helfen?')} fromTeam author="Burrow Cinema" at={0} />
        {messages.map(({ id, ...message }) => (
          <Bubble key={id} {...message} />
        ))}
        {(failed || !supportAvailable()) && (
          <p className="text-sm text-destructive">
            {t('Der Support ist gerade nicht erreichbar.')}{' '}
            <a href={ISSUES_PAGE} className="underline">
              {t('Problem auf GitHub melden')}
            </a>
          </p>
        )}
      </main>
      <form onSubmit={submit} className="sticky bottom-0 flex gap-2 bg-background py-4">
        <Input
          aria-label={t('Nachricht')}
          placeholder={t('Nachricht schreiben')}
          maxLength={4000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-11"
        />
        <Button type="submit" size="lg" className="h-11" disabled={!text.trim() || send.isPending || !supportAvailable()}>
          {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} {t('Senden')}
        </Button>
      </form>
      <div ref={end} />
    </div>
  )
}
