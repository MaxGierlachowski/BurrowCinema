import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, HardDrive, Trash2 } from 'lucide-react-native'
import { useState } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import { ARR_LABEL, deleteArrFiles, type ArrFile, type ArrKind } from '@shared/arr'
import { useArrFiles } from '@shared/hooks/useArrFiles'
import { useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

type Props = {
  kind: ArrKind
  /** TMDB id (Radarr) or TVDB id (Sonarr). */
  id: string
  title: string
  /** Only the files of this episode of a series. */
  episode?: { season: number; number: number }
}

function FileRow({ file, active, onPress }: { file: ArrFile; active: boolean; onPress: () => void }) {
  return (
    <Focusable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: active }}
      onPress={() => {
        haptic.select()
        onPress()
      }}
      className={cn(
        'flex-row gap-3 rounded-xl border px-3 py-3 active:bg-accent',
        active ? 'border-destructive bg-destructive/10' : 'border-border',
      )}
    >
      <View
        className={cn(
          'mt-0.5 size-5 items-center justify-center rounded-md border border-input',
          active && 'border-destructive bg-destructive',
        )}
      >
        {active && <Icon as={Check} size={14} color="#fff" />}
      </View>
      <View className="flex-1 gap-1">
        {!!file.episodes && <Text className="text-xs font-semibold text-muted-foreground">{file.episodes}</Text>}
        <Text className="text-sm font-medium" numberOfLines={2}>
          {file.name}
        </Text>
        <Text className="text-xs text-muted-foreground">{file.details}</Text>
      </View>
    </Focusable>
  )
}

/**
 * Lists the files Radarr/Sonarr keep for a movie, a series or one episode, and deletes the chosen ones, e.g. a
 * downloaded file before the title is requested again On Demand. A whole season can be chosen at once.
 */
export function FilesButton({ kind, id, title, episode }: Props) {
  const label = ARR_LABEL[kind]
  const queryClient = useQueryClient()
  const refreshStatus = useRefreshArrStatus()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const files = useArrFiles(kind, id, { season: episode?.season, episode: episode?.number }, open)
  const count = files.chosen.length

  const close = () => {
    setOpen(false)
    setConfirming(false)
    files.clear()
  }

  const remove = useMutation({
    mutationFn: () => deleteArrFiles(kind, files.chosen),
    onSuccess: () => {
      haptic.success()
      toast.success(count === 1 ? t('Datei gelöscht') : t`${count} Dateien gelöscht`)
      close()
      void queryClient.invalidateQueries({ queryKey: ['arr-files', kind, id] })
      void queryClient.invalidateQueries({ queryKey: ['sonarr-episodes', id] })
      refreshStatus(kind, id)
    },
    onError: (err) => {
      haptic.error()
      toast.error(`${label}: ${err.message}`)
    },
  })

  return (
    <>
      <Button size="lg" variant="secondary" icon={HardDrive} onPress={() => setOpen(true)}>
        {t('Dateien')}
      </Button>
      <Sheet
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={t('Dateien')}
        description={t`Was ${label} von ${title} gespeichert hat. Gelöschte Dateien verschwinden auch aus Jellyfin, danach kannst du eine andere Version anfragen.`}
        footer={
          <Button
            size="lg"
            variant="destructive"
            icon={Trash2}
            disabled={!count}
            loading={remove.isPending}
            onPress={() => (confirming ? remove.mutate() : setConfirming(true))}
          >
            {confirming
              ? t`Wirklich ${count === 1 ? t('1 Datei') : t`${count} Dateien`} löschen?`
              : count
                ? t`${count} löschen`
                : t('Dateien auswählen')}
          </Button>
        }
      >
        <View className="gap-4">
          {files.loading && <Skeleton className="h-24 rounded-xl" />}
          {files.error && <Text className="text-sm text-destructive">{files.error}</Text>}
          {!files.loading && !files.error && !files.count && (
            <Text className="px-1 text-sm text-muted-foreground">{label} {t('hat dafür keine Dateien gespeichert.')}</Text>
          )}
          {files.groups.map((group) => (
            <View key={group.season ?? 'movie'} className="gap-2">
              {group.season !== undefined && !episode && (
                <View className="flex-row items-center justify-between px-1">
                  <Text className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('Staffel')} {group.season}</Text>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => {
                      setConfirming(false)
                      files.toggleGroup(group)
                    }}
                  >
                    {group.all ? t('Keine') : t('Ganze Staffel')}
                  </Button>
                </View>
              )}
              {group.files.map((file) => (
                <FileRow
                  key={file.id}
                  file={file}
                  active={files.chosen.includes(file.id)}
                  onPress={() => {
                    setConfirming(false)
                    files.toggle(file)
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      </Sheet>
    </>
  )
}
