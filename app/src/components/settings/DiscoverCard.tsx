import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import { seerrSource } from '@shared/discover/seerr'
import { discoverSettings, setDiscover, TMDB_URL } from '@shared/discover/source'
import { tmdbKeyGetter, tmdbSource } from '@shared/discover/tmdb'
import { normalizeUrl } from '@shared/storage'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Choice, type Option } from '@/components/ui/choice'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { isTV } from '@/lib/tv'
import { locale, t } from '@shared/i18n'

const ON_OFF: Option<boolean>[] = [
  { value: true, label: t('An') },
  { value: false, label: t('Aus') },
]

type Field = { key: string; label: string; placeholder?: string; secret?: boolean }

/** Fields, a test before saving, and Trennen; values go into the Jellyfin profile. */
function ConnectionForm({
  title,
  hint,
  fields,
  saved,
  test,
  save,
}: {
  title: string
  hint: string
  fields: Field[]
  saved?: Record<string, string>
  test: (values: Record<string, string>) => Promise<unknown>
  save: (values: Record<string, string> | undefined) => Promise<void>
}) {
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...saved }))
  const [connected, setConnected] = useState(!!saved)
  const [busy, setBusy] = useState(false)
  const store = (next: Record<string, string> | undefined) =>
    save(next).catch(() => toast.warning(t('Nur auf diesem Gerät gespeichert, Jellyfin Profil nicht erreichbar')))

  const connect = async () => {
    const clean = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, k === 'url' ? normalizeUrl(v) : v.trim()]))
    setBusy(true)
    try {
      await test(clean)
      await store(clean)
      setValues(clean)
      setConnected(true)
      haptic.success()
      toast.success(t`${title} verbunden`)
    } catch (err) {
      haptic.error()
      toast.error(`${title}: ${err instanceof TypeError ? t('nicht erreichbar') : (err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View className="gap-3 border-t border-border pt-4">
      <View>
        <Text className="font-medium">{title}</Text>
        <Text className="text-xs text-muted-foreground">{hint}</Text>
      </View>
      {fields.map((field) => (
        <View key={field.key}>
          <Label>{field.label}</Label>
          <Input
            value={values[field.key] ?? ''}
            onChangeText={(text) => setValues((v) => ({ ...v, [field.key]: text }))}
            placeholder={field.placeholder}
            secureTextEntry={field.secret}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      ))}
      <View className="flex-row gap-2">
        <Button loading={busy} disabled={fields.some((f) => !values[f.key])} onPress={connect}>
          {connected ? t('Erneut testen') : t('Verbinden')}
        </Button>
        {connected && (
          <Button
            variant="ghost"
            onPress={() => {
              store(undefined)
              setValues({})
              setConnected(false)
            }}
          >
            {t('Trennen')}
          </Button>
        )}
      </View>
    </View>
  )
}

async function testAi({ url, apiKey }: Record<string, string>) {
  const res = await fetch(`${url}/models`, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined })
  if (res.status === 401 || res.status === 403) throw new Error(t('KI Schlüssel ungültig'))
  if (!res.ok) throw new Error(t`Fehler ${res.status}`)
}

/** Entdecken: where the titles come from, personal suggestions and the optional model. */
export function DiscoverCard() {
  const settings = discoverSettings()
  const [personal, setPersonal] = useState(settings.personal !== false)
  const [hidden, setHidden] = useState(settings.hidden?.length ?? 0)
  const queryClient = useQueryClient()
  return (
    <Card>
      <CardTitle>{t('Entdecken')}</CardTitle>
      <CardDescription>
        {t(
          'Neue Filme und Serien, die noch nicht in Jellyfin sind. Die Titel kommen von deinem eigenen TMDB Key, sonst von Seerr oder vom Burrow Cinema Server, wenn dort ein TMDB Key hinterlegt ist.',
        )}
      </CardDescription>
      <Choice
        label={t('Persönliche Vorschläge')}
        hint={t('Nach deinen Sternen, gesehenen Titeln und Favoriten')}
        options={ON_OFF}
        value={personal}
        onChange={(value) => {
          setPersonal(value)
          void setDiscover({ personal: value })
        }}
      />
      {/* Typing keys with a remote is no fun; they come from the Jellyfin profile, set on the phone. */}
      {isTV && (
        <Text className="text-sm text-muted-foreground">
          {t('TMDB Key, Seerr und KI trägst du in der App auf dem Handy ein, sie gelten dann auch hier.')}
        </Text>
      )}
      {!isTV && (
        <>
          <ConnectionForm
            title="TMDB"
            hint={t('Kostenloser API Key von themoviedb.org, unter Einstellungen, API.')}
            fields={[{ key: 'apiKey', label: 'API Key', secret: true }]}
            saved={settings.tmdb && { apiKey: settings.tmdb.apiKey }}
            test={({ apiKey }) => tmdbSource(tmdbKeyGetter(settings.tmdb?.url ?? TMDB_URL, apiKey), 'TMDB', locale()).genres('movie')}
            save={(values) => setDiscover({ tmdb: values && { ...settings.tmdb, apiKey: values.apiKey } })}
          />
          <ConnectionForm
            title="Seerr"
            hint={t('Jellyseerr oder Overseerr; den API Key findest du dort unter Einstellungen, Allgemein.')}
            fields={[
              { key: 'url', label: t('Adresse'), placeholder: 'seerr.example.com' },
              { key: 'apiKey', label: 'API Key', secret: true },
            ]}
            saved={settings.seerr}
            test={(values) => seerrSource({ url: values.url, apiKey: values.apiKey }, locale()).genres('movie')}
            save={(values) => setDiscover({ seerr: values && { url: values.url, apiKey: values.apiKey } })}
          />
          <ConnectionForm
            title={t('KI Vorschläge (optional)')}
            hint={t(
              'Eine OpenAI kompatible Schnittstelle, die Tools unterstützt. Sie sieht deine Lieblingstitel, Genres und Antworten beim Swipen, sonst nichts.',
            )}
            fields={[
              { key: 'url', label: t('Adresse'), placeholder: 'https://api.openai.com/v1' },
              { key: 'apiKey', label: 'API Key', secret: true },
              { key: 'model', label: t('Modell') },
            ]}
            saved={settings.ai}
            test={testAi}
            save={(values) => setDiscover({ ai: values && { url: values.url, apiKey: values.apiKey, model: values.model } })}
          />
        </>
      )}
      {hidden > 0 && (
        <Button
          variant="secondary"
          className="self-start"
          onPress={() => {
            setHidden(0)
            queryClient.setQueryData(['discover-hidden'], [])
            void setDiscover({ hidden: [] })
            toast.success(t('Ausgeblendete Titel werden wieder vorgeschlagen'))
          }}
        >
          {t`${hidden} ausgeblendete Titel zurücksetzen`}
        </Button>
      )}
      <Text className="text-xs text-muted-foreground">
        {t('Dieses Produkt nutzt die TMDB API, ist aber nicht von TMDB unterstützt oder zertifiziert.')}
      </Text>
    </Card>
  )
}
