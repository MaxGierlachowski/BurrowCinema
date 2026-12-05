import { useQuery } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { useState } from 'react'
import { Initials } from '@/components/DrawParts'
import { Input } from '@/components/ui/input'
import { useSession } from '@shared/hooks/useAuth'
import { getUsers, userImageUrl } from '@shared/jellyfin'
import { cn } from '@/lib/utils'

/** Searchable list of the other Jellyfin users with a check per person, for draws and shared folders. */
export function UserPicker({ selected, onToggle }: { selected: Record<string, string>; onToggle: (id: string, name: string) => void }) {
  const session = useSession()
  const [search, setSearch] = useState('')
  const users = useQuery({ queryKey: ['users'], queryFn: () => getUsers(session) })
  const visible = (users.data ?? []).filter((u) => u.Name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <>
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Jellyfin Benutzer suchen" className="h-10 pl-9" />
      </div>
      <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border p-1">
        {users.isLoading && <p className="p-3 text-sm text-muted-foreground">Lade Benutzer …</p>}
        {users.isSuccess && visible.length === 0 && <p className="p-3 text-sm text-muted-foreground">Niemand gefunden.</p>}
        {visible.map((user) => {
          const active = user.Id in selected
          const image = userImageUrl(session, user)
          return (
            <button
              key={user.Id}
              type="button"
              onClick={() => onToggle(user.Id, user.Name)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent"
            >
              {image ? <img src={image} alt="" className="size-8 rounded-full object-cover" /> : <Initials name={user.Name} />}
              <span className="flex-1 font-medium">{user.Name}</span>
              <span className={cn('grid size-6 place-items-center rounded-md border', active && 'border-primary bg-primary text-primary-foreground')}>
                {active && <Check className="size-4" />}
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
