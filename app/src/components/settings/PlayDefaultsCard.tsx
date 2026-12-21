import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { ARR_LABEL, getArrSettings, getRequestOptions, type ArrKind } from '@shared/arr'
import { defaultProfile, resolvePlayDefaults, type KindDefaults, type PlayDefaults } from '@shared/playFlow'
import { getSettings, updateSettings } from '@shared/userSettings'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Choice, type Option } from '@/components/ui/choice'
import { useScreenClass } from '@/lib/screenClass'
import { t } from '@shared/i18n'

const ON_OFF: Option<boolean>[] = [
  { value: true, label: t('An') },
  { value: false, label: t('Aus') },
]
const DELIVERY: Option<boolean>[] = [
  { value: false, label: 'On Demand' },
  { value: true, label: 'Download' },
]
/** 0 = off. */
const LONG_MINUTES: Option<number>[] = [0, 120, 150, 180].map((value) => ({
  value,
  label: value ? t`Ab ${Math.floor(value / 60)} Std.${value % 60 ? t` ${value % 60} Min.` : ''}` : t('Aus'),
}))
/** 0 = chosen automatically for the screen. */
const AUTO = 0

/** Quality profiles of one Radarr/Sonarr: per screen class, and for Radarr the rule for long films. */
function KindDefaultsChoices({ kind, value, onChange }: { kind: ArrKind; value: KindDefaults; onChange: (value: KindDefaults) => void }) {
  const options = useQuery({ queryKey: ['arr-options', kind], queryFn: () => getRequestOptions(kind), staleTime: 5 * 60_000 })
  const profiles = options.data?.profiles ?? []
  if (!profiles.length) return null
  const choices = (screen: 'uhd' | 'hd'): Option<number>[] => [
    { value: AUTO, label: t`Automatisch (${defaultProfile(profiles, screen)?.name ?? '–'})` },
    ...profiles.map((p) => ({ value: p.id, label: p.name })),
  ]
  const set = (change: Partial<KindDefaults>) => onChange({ ...value, ...change })
  const label = ARR_LABEL[kind]
  return (
    <>
      <Choice
        label={t`${label}: Qualitätsprofil auf 4K-Bildschirmen`}
        options={choices('uhd')}
        value={value.uhd ?? AUTO}
        onChange={(uhd) => set({ uhd: uhd || undefined })}
      />
      <Choice
        label={t`${label}: Qualitätsprofil auf Full-HD-Bildschirmen`}
        options={choices('hd')}
        value={value.hd ?? AUTO}
        onChange={(hd) => set({ hd: hd || undefined })}
      />
      {kind === 'radarr' && (
        <>
          <Choice
            label={t('Lange Filme')}
            hint={t('Ab dieser Länge gilt ein eigenes Qualitätsprofil.')}
            options={LONG_MINUTES}
            value={value.long?.minutes ?? 0}
            onChange={(minutes) => set({ long: minutes ? { minutes, profileId: value.long?.profileId ?? profiles[0].id } : undefined })}
          />
          {value.long && (
            <Choice
              label={t('Qualitätsprofil für lange Filme')}
              options={profiles.map((p) => ({ value: p.id, label: p.name }))}
              value={value.long.profileId}
              onChange={(profileId) => set({ long: { minutes: value.long!.minutes, profileId } })}
            />
          )}
        </>
      )}
    </>
  )
}

/** "Abspielen": what one press does for titles that are not in Jellyfin yet. Follows the Jellyfin user. */
export function PlayDefaultsCard() {
  const [settings, setSettings] = useState<PlayDefaults>(() => getSettings().playDefaults ?? {})
  const resolved = resolvePlayDefaults(settings)
  const screen = useScreenClass()
  const update = (change: Partial<PlayDefaults>) => {
    const next = { ...settings, ...change }
    setSettings(next)
    void updateSettings({ playDefaults: next })
  }
  const kinds = (['radarr', 'sonarr'] as const).filter((kind) => getArrSettings()[kind])
  if (!kinds.length) return null

  return (
    <Card>
      <CardTitle>{t('Abspielen')}</CardTitle>
      <CardDescription>
        {t('Für Titel, die noch nicht in Jellyfin sind: ein Druck auf Abspielen fragt sie so an und startet sie. „Andere Wahl“ geht immer. Dieser Bildschirm:')} {screen === 'uhd' ? '4K' : 'Full HD'}.
      </CardDescription>
      <Choice
        label={t('Bereitstellung')}
        hint={resolved.download ? t('Die Datei wird geladen.') : t('Wird beim Abspielen gestreamt, ohne Download.')}
        options={DELIVERY}
        value={resolved.download}
        onChange={(download) => update({ download })}
      />
      {kinds.map((kind) => (
        <KindDefaultsChoices key={kind} kind={kind} value={settings[kind] ?? {}} onChange={(value) => update({ [kind]: value })} />
      ))}
      <Choice
        label={t('Starten, sobald bereit')}
        hint={t('Nur wenn die Seite des Titels noch offen ist.')}
        options={ON_OFF}
        value={resolved.autoStart}
        onChange={(autoStart) => update({ autoStart })}
      />
      <Choice
        label={t('Vorher immer fragen')}
        hint={t('Zeigt bei jedem Abspielen erst „Andere Wahl“.')}
        options={ON_OFF}
        value={resolved.askFirst}
        onChange={(askFirst) => update({ askFirst })}
      />
      {getArrSettings().sonarr && (
        <Choice
          label={t('Nächste Folge vorbereiten')}
          hint={t('Fehlt die nächste Folge, wird sie On Demand angefragt, während die aktuelle läuft.')}
          options={ON_OFF}
          value={resolved.prepareNext}
          onChange={(prepareNext) => update({ prepareNext })}
        />
      )}
    </Card>
  )
}
