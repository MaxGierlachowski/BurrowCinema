import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, HardDrive, Loader2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import { Skeleton } from '@/components/ui/skeleton'
import { ARR_LABEL, deleteArrFiles, type ArrKind } from '@shared/arr'
import { useArrFiles } from '@shared/hooks/useArrFiles'
import { useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { cn } from '@/lib/utils'

type Props = {
  kind: ArrKind
  /** TMDB id (Radarr) or TVDB id (Sonarr). */
  id: string
  title: string
  /** Only the files of this episode of a series. */
  episode?: { season: number; number: number }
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

  const openChange = (next: boolean) => {
    setOpen(next)
    if (next) return
    setConfirming(false)
    files.clear()
  }

  const remove = useMutation({
    mutationFn: () => deleteArrFiles(kind, files.chosen),
    onSuccess: () => {
      toast.success(count === 1 ? 'Datei gelöscht' : `${count} Dateien gelöscht`)
      openChange(false)
      void queryClient.invalidateQueries({ queryKey: ['arr-files', kind, id] })
      void queryClient.invalidateQueries({ queryKey: ['sonarr-episodes', id] })
      refreshStatus(kind, id)
    },
    onError: (err) => toast.error(`${label}: ${err.message}`),
  })

  return (
    <Drawer open={open} onOpenChange={openChange}>
      <DrawerTrigger asChild>
        <Button size="lg" variant="secondary">
          <HardDrive /> Dateien
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md pb-[env(safe-area-inset-bottom)]">
          <DrawerHeader>
            <DrawerTitle>Dateien</DrawerTitle>
            <DrawerDescription>
              Was {label} von {title} gespeichert hat. Gelöschte Dateien verschwinden auch aus Jellyfin, danach kannst du eine andere
              Version anfragen.
            </DrawerDescription>
          </DrawerHeader>

          <div className="max-h-[50vh] space-y-4 overflow-y-auto px-4">
            {files.loading && <Skeleton className="h-24 rounded-xl" />}
            {files.error && <p className="text-sm text-destructive">{files.error}</p>}
            {!files.loading && !files.error && !files.count && (
              <p className="px-1 text-sm text-muted-foreground">{label} hat dafür keine Dateien gespeichert.</p>
            )}
            {files.groups.map((group) => (
              <div key={group.season ?? 'movie'} className="space-y-2">
                {group.season !== undefined && !episode && (
                  <div className="flex items-center justify-between px-1">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Staffel {group.season}</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setConfirming(false)
                        files.toggleGroup(group)
                      }}
                    >
                      {group.all ? 'Keine' : 'Ganze Staffel'}
                    </Button>
                  </div>
                )}
                {group.files.map((file) => {
                  const active = files.chosen.includes(file.id)
                  return (
                    <button
                      key={file.id}
                      onClick={() => {
                        setConfirming(false)
                        files.toggle(file)
                      }}
                      className={cn(
                        'flex w-full gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-accent',
                        active ? 'border-destructive bg-destructive/10' : 'border-border',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border',
                          active && 'border-destructive bg-destructive text-white',
                        )}
                      >
                        {active && <Check className="size-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1 space-y-1">
                        {file.episodes && <span className="block text-xs font-semibold text-muted-foreground">{file.episodes}</span>}
                        <span className="line-clamp-2 text-sm font-medium break-all">{file.name}</span>
                        <span className="block text-xs text-muted-foreground">{file.details}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          <div className="p-4">
            <Button
              size="lg"
              variant="destructive"
              className="w-full"
              disabled={!count || remove.isPending}
              onClick={() => (confirming ? remove.mutate() : setConfirming(true))}
            >
              {remove.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {confirming
                ? `Wirklich ${count === 1 ? '1 Datei' : `${count} Dateien`} löschen?`
                : count
                  ? `${count} löschen`
                  : 'Dateien auswählen'}
            </Button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
