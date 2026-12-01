import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, SlidersHorizontal } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import { ARR_LABEL, getRequestOptions, requestArr, requestSeason, type ArrKind, type RequestOptions } from '@shared/arr'
import { useArrStatus, useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { getSettings, updateSettings } from '@shared/userSettings'
import { OptionList } from '@/components/media/OptionList'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'

const formatSpace = (bytes?: number) => (bytes ? `${(bytes / 1024 ** 4).toFixed(1)} TB frei` : undefined)

type Props = {
  kind: ArrKind
  /** TMDB id (Radarr) or TVDB id (Sonarr). */
  id: string
  title: string
  /** Guess until Radarr/Sonarr answered, e.g. from the search results. */
  inArr?: boolean
  /** Request only this season of a series. */
  season?: number
  /** Own trigger instead of the button, e.g. a season card. */
  trigger?: (open: () => void) => ReactNode
}

/**
 * Request a title, or switch the quality profile when it is already in Radarr/Sonarr (nothing found, or a
 * downloaded title that should be replaced in another quality). With a season only that season is requested.
 */
export function RequestButton({ kind, id, title, inArr, season, trigger }: Props) {
  const label = ARR_LABEL[kind]
  const queryClient = useQueryClient()
  const refreshStatus = useRefreshArrStatus()
  const status = useArrStatus(kind, id)
  const change = status ? status.phase !== 'none' : !!inArr
  const [open, setOpen] = useState(false)
  const [profile, setProfile] = useState<string>()
  const [folder, setFolder] = useState<string>()

  const options = useQuery({ queryKey: ['arr-options', kind], queryFn: () => getRequestOptions(kind), enabled: open })
  const profiles = options.data?.profiles ?? []
  const folders = options.data?.folders ?? []

  // Preselect what was used last time, otherwise the first entry.
  const last: Partial<RequestOptions> = getSettings().lastRequest?.[kind] ?? {}
  const preferred = change ? status?.profileId : last.qualityProfileId
  const profileId = profile ?? String((profiles.find((p) => p.id === preferred) ?? profiles[0])?.id ?? '')
  const profileName = profiles.find((p) => String(p.id) === profileId)?.name
  const folderPath = folder ?? (folders.find((f) => f.path === last.rootFolderPath) ?? folders[0])?.path ?? ''

  const request = useMutation({
    mutationFn: () => {
      const chosen = { qualityProfileId: Number(profileId), rootFolderPath: folderPath }
      updateSettings({ lastRequest: { ...getSettings().lastRequest, [kind]: chosen } }).catch(() => undefined)
      return season === undefined ? requestArr(kind, id, chosen) : requestSeason(id, season, chosen)
    },
    onSuccess: () => {
      haptic.success()
      const what = season === undefined ? title : `Staffel ${season} von ${title}`
      toast.success(change ? `${label} sucht ${what} jetzt mit ${profileName}` : `${what} wurde in ${label} angefragt`)
      setOpen(false)
      queryClient.invalidateQueries({ queryKey: ['arr-item', kind, id] })
      queryClient.invalidateQueries({ queryKey: ['arr-search', kind] })
      refreshStatus(kind, id)
    },
    onError: (err) => {
      haptic.error()
      toast.error(`${label}: ${err.message}`)
    },
  })

  const sheetTitle =
    season !== undefined
      ? `Staffel ${season} anfragen`
      : change
        ? 'Qualitätsprofil ändern'
        : `${kind === 'radarr' ? 'Film' : 'Serie'} anfragen`
  const description =
    season !== undefined
      ? `${label} lädt Staffel ${season} von ${title}. Das Profil gilt für die ganze Serie.`
      : change
        ? `${title} bekommt das gewählte Profil und ${label} sucht sofort erneut. Eine vorhandene Datei ersetzt ${label}, wenn das neue Profil sie als Verbesserung sieht.`
        : `${title} wird in ${label} hinzugefügt und sofort gesucht.`

  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : change ? (
        <Button size="lg" variant="secondary" icon={SlidersHorizontal} onPress={() => setOpen(true)}>
          Profil ändern
        </Button>
      ) : (
        <Button size="lg" icon={Download} onPress={() => setOpen(true)}>
          Anfragen
        </Button>
      )}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={sheetTitle}
        description={description}
        footer={
          <Button
            size="lg"
            className="w-full"
            icon={change && season === undefined ? SlidersHorizontal : Download}
            haptics={false}
            loading={request.isPending}
            disabled={!profileId || (!change && !folderPath)}
            onPress={() => request.mutate()}
          >
            {season !== undefined ? 'Staffel anfragen' : change ? 'Profil ändern und suchen' : 'Jetzt anfragen'}
          </Button>
        }
      >
        <View className="gap-5">
          {options.isLoading && <Skeleton className="h-40 rounded-lg" />}
          {options.isError && <Text className="text-sm text-destructive">{options.error.message}</Text>}
          {profiles.length > 0 && (
            <OptionList
              title="Qualitätsprofil"
              value={profileId}
              onChange={setProfile}
              options={profiles.map((p) => ({ value: String(p.id), label: p.name }))}
            />
          )}
          {!change && folders.length > 1 && (
            <OptionList
              title="Speicherort"
              value={folderPath}
              onChange={setFolder}
              options={folders.map((f) => ({ value: f.path, label: f.path, hint: formatSpace(f.freeSpace) }))}
            />
          )}
        </View>
      </Sheet>
    </>
  )
}
