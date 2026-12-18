import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { screenClass } from '@/lib/screenClass'
import { ARR_LABEL, getArrSettings, getRequestOptions, type ArrKind } from '@shared/arr'
import { defaultProfile, resolvePlayDefaults, type KindDefaults, type PlayDefaults } from '@shared/playFlow'
import { getSettings, updateSettings } from '@shared/userSettings'

const AUTO = 'auto'
const LONG_MINUTES = [120, 150, 180]
const hours = (minutes: number) => `Ab ${Math.floor(minutes / 60)} Std.${minutes % 60 ? ` ${minutes % 60} Min.` : ''}`

/** Two or more buttons, the chosen one filled. */
function Toggle<T extends string | number | boolean>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string
  hint?: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={String(option.value)}
            role="radio"
            aria-checked={option.value === value}
            size="sm"
            variant={option.value === value ? 'default' : 'secondary'}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

function Choose({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full sm:w-72" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Quality profiles of one Radarr/Sonarr: per screen class, and for Radarr the rule for long films. */
function KindDefaultsChoices({ kind, value, onChange }: { kind: ArrKind; value: KindDefaults; onChange: (value: KindDefaults) => void }) {
  const options = useQuery({ queryKey: ['arr-options', kind], queryFn: () => getRequestOptions(kind), staleTime: 5 * 60_000 })
  const profiles = options.data?.profiles ?? []
  if (!profiles.length) return null
  const list = profiles.map((p) => ({ value: String(p.id), label: p.name }))
  const withAuto = (screen: 'uhd' | 'hd') => [
    { value: AUTO, label: `Automatisch (${defaultProfile(profiles, screen)?.name ?? '–'})` },
    ...list,
  ]
  const set = (change: Partial<KindDefaults>) => onChange({ ...value, ...change })
  const pick = (id: string) => (id === AUTO ? undefined : Number(id))
  const label = ARR_LABEL[kind]
  return (
    <>
      <Choose
        label={`${label}: Qualitätsprofil auf 4K-Bildschirmen`}
        value={String(value.uhd ?? AUTO)}
        options={withAuto('uhd')}
        onChange={(id) => set({ uhd: pick(id) })}
      />
      <Choose
        label={`${label}: Qualitätsprofil auf Full-HD-Bildschirmen`}
        value={String(value.hd ?? AUTO)}
        options={withAuto('hd')}
        onChange={(id) => set({ hd: pick(id) })}
      />
      {kind === 'radarr' && (
        <>
          <Toggle
            label="Lange Filme"
            hint="Ab dieser Länge gilt ein eigenes Qualitätsprofil."
            options={[{ value: 0, label: 'Aus' }, ...LONG_MINUTES.map((minutes) => ({ value: minutes, label: hours(minutes) }))]}
            value={value.long?.minutes ?? 0}
            onChange={(minutes) => set({ long: minutes ? { minutes, profileId: value.long?.profileId ?? profiles[0].id } : undefined })}
          />
          {value.long && (
            <Choose
              label="Qualitätsprofil für lange Filme"
              value={String(value.long.profileId)}
              options={list}
              onChange={(id) => set({ long: { minutes: value.long!.minutes, profileId: Number(id) } })}
            />
          )}
        </>
      )}
    </>
  )
}

const ON_OFF = [
  { value: true, label: 'An' },
  { value: false, label: 'Aus' },
]

/** "Abspielen": what one press does for titles that are not in Jellyfin yet. Same settings as in the app. */
export function PlayDefaultsCard() {
  const [settings, setSettings] = useState<PlayDefaults>(() => getSettings().playDefaults ?? {})
  const resolved = resolvePlayDefaults(settings)
  const update = (change: Partial<PlayDefaults>) => {
    const next = { ...settings, ...change }
    setSettings(next)
    void updateSettings({ playDefaults: next })
  }
  const kinds = (['radarr', 'sonarr'] as const).filter((kind) => getArrSettings()[kind])
  if (!kinds.length) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Abspielen</CardTitle>
        <CardDescription>
          Für Titel, die noch nicht in Jellyfin sind: ein Klick auf Abspielen fragt sie so an. „Andere Wahl“ geht immer. Gilt für alle deine
          Geräte. Dieser Bildschirm: {screenClass() === 'uhd' ? '4K' : 'Full HD'}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Toggle
          label="Bereitstellung"
          hint={resolved.download ? 'Die Datei wird geladen.' : 'Wird beim Abspielen gestreamt, ohne Download.'}
          options={[
            { value: false, label: 'On Demand' },
            { value: true, label: 'Download' },
          ]}
          value={resolved.download}
          onChange={(download) => update({ download })}
        />
        {kinds.map((kind) => (
          <KindDefaultsChoices key={kind} kind={kind} value={settings[kind] ?? {}} onChange={(value) => update({ [kind]: value })} />
        ))}
        <Toggle
          label="Starten, sobald bereit"
          hint="Im Browser: die Seite wechselt zum Titel in Jellyfin. In den Apps startet der Player."
          options={ON_OFF}
          value={resolved.autoStart}
          onChange={(autoStart) => update({ autoStart })}
        />
        <Toggle
          label="Vorher immer fragen"
          hint="Zeigt bei jedem Abspielen erst „Andere Wahl“."
          options={ON_OFF}
          value={resolved.askFirst}
          onChange={(askFirst) => update({ askFirst })}
        />
        {getArrSettings().sonarr && (
          <Toggle
            label="Nächste Folge vorbereiten"
            hint="In den Apps: fehlt die nächste Folge, wird sie On Demand angefragt, während die aktuelle läuft."
            options={ON_OFF}
            value={resolved.prepareNext}
            onChange={(prepareNext) => update({ prepareNext })}
          />
        )}
      </CardContent>
    </Card>
  )
}
