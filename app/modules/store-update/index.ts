import { NativeModule, requireOptionalNativeModule } from 'expo'
import type { InstallFacts } from '@shared/storeUpdate'

export type PlayUpdate = { version: string; downloaded: boolean; flexible: boolean }

declare class StoreUpdateModule extends NativeModule<{ onDownloaded: () => void }> {
  /** Version name and build number (versionCode) of the installed app. */
  version: string
  build: string
  installFacts(): Promise<InstallFacts>
  /** Android only from here on, see android/…/StoreUpdateModule.kt. */
  check(): Promise<PlayUpdate | null>
  start(): Promise<boolean>
  complete(): Promise<void>
}

/** How this copy was installed, and Google Play's in-app updates. */
export const StoreUpdate = requireOptionalNativeModule<StoreUpdateModule>('StoreUpdate')
