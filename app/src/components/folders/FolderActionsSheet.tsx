import { LogOut, Pencil, Trash2, Users } from 'lucide-react-native'
import { View } from 'react-native'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { t } from '@shared/i18n'

type Props = {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onRename: () => void
  onDelete: () => void
  /** Only the owner shares and deletes; everyone else can leave a shared folder. */
  owner: boolean
  shared: boolean
  onShare: () => void
}

/** Native counterpart of the web folder dropdown menu. */
export function FolderActionsSheet({ title, open, onOpenChange, onRename, onDelete, owner, shared, onShare }: Props) {
  // Let this sheet fade out before the next one (rename) opens; two modals at once can swallow the second.
  const run = (action: () => void) => () => {
    onOpenChange(false)
    setTimeout(action, 300)
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title}>
      <View className="gap-2">
        <Button variant="secondary" size="lg" icon={Pencil} onPress={run(onRename)}>
          {t('Umbenennen')}
        </Button>
        {owner && (
          <Button variant="secondary" size="lg" icon={Users} onPress={run(onShare)}>
            {t('Teilen')}
          </Button>
        )}
        <Button variant="destructive" size="lg" icon={owner ? Trash2 : LogOut} onPress={run(onDelete)}>
          {owner ? (shared ? t('Für alle löschen') : t('Löschen')) : t('Ordner verlassen')}
        </Button>
      </View>
    </Sheet>
  )
}
