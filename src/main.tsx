import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, Navigate, RouterProvider } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { BurrowMark } from '@/components/BurrowMark'
import { Toaster } from '@/components/ui/sonner'
import { getLanguage, setLanguage } from '@shared/i18n'
import { configurePlatform } from '@shared/platform'
import { AuthProvider, useAuth } from '@shared/hooks/useAuth'
import { rememberBundledServer } from '@shared/draws'
import { syncSettings } from '@shared/userSettings'
import DrawDetail from '@/pages/DrawDetail'
import Draws from '@/pages/Draws'
import DrawStats from '@/pages/DrawStats'
import ExternalDetail from '@/pages/ExternalDetail'
import FolderDetail from '@/pages/FolderDetail'
import Downloads from '@/pages/Downloads'
import Folders from '@/pages/Folders'
import ItemDetail from '@/pages/ItemDetail'
import Library from '@/pages/Library'
import Login from '@/pages/Login'
import NewDraw from '@/pages/NewDraw'
import Search from '@/pages/Search'
import Settings from '@/pages/Settings'
import Support from '@/pages/Support'
import { DiscoverTitle } from '@/components/Discover'
import { toast } from 'sonner'
import './index.css'

configurePlatform({
  storage: localStorage,
  deviceName: 'Web Browser',
  notify: toast,
  blocksInsecureRequests: location.protocol === 'https:',
  // The all in one Docker image serves the app and the API from the same address.
  bundledServer: import.meta.env.VITE_SAME_ORIGIN_API === 'true' ? location.origin : undefined,
  supportServer: import.meta.env.VITE_SUPPORT_SERVER || undefined,
})

// The web app is German, but the support page is linked from the English store pages as well.
if (location.hash.startsWith('#/support')) {
  setLanguage(navigator.language)
  document.documentElement.lang = getLanguage()
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false } },
})

function Protected() {
  const { session } = useAuth()
  // Radarr, Sonarr and server settings live in the Jellyfin profile; load them before any page reads them.
  const settings = useQuery({
    queryKey: ['user-settings', session?.userId],
    queryFn: async () => {
      const result = await syncSettings(session!)
      rememberBundledServer()
      return result
    },
    enabled: !!session,
    staleTime: Infinity,
  })

  if (!session) return <Navigate to="/login" replace />
  if (settings.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center text-primary">
        <BurrowMark className="size-10 animate-pulse" />
      </div>
    )
  }
  return <AppShell />
}

const router = createHashRouter([
  { path: '/login', element: <Login /> },
  // Open to everyone: the store pages and the QR code on the TV lead here.
  { path: '/support', element: <Support /> },
  {
    element: <Protected />,
    children: [
      { index: true, element: <Library /> },
      { path: 'search', element: <Search /> },
      { path: 'item/:id', element: <ItemDetail /> },
      { path: 'external/:source/:id', element: <ExternalDetail /> },
      { path: 'discover/tv/:id', element: <DiscoverTitle /> },
      { path: 'draws', element: <Draws /> },
      { path: 'draws/new', element: <NewDraw /> },
      { path: 'draws/stats', element: <DrawStats /> },
      { path: 'draws/:id', element: <DrawDetail /> },
      { path: 'folders', element: <Folders /> },
      { path: 'folders/:id', element: <FolderDetail /> },
      { path: 'downloads', element: <Downloads /> },
      { path: 'settings', element: <Settings /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster position="top-center" />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
