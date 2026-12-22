import { useLocalSearchParams } from 'expo-router'
import type { ArrKind } from '@shared/arr'
import { ArrTitle } from '@/components/media/ArrTitle'

export default function ExternalDetail() {
  const { source = 'radarr', id = '' } = useLocalSearchParams<{ source: ArrKind; id: string }>()
  return <ArrTitle source={source} id={id} />
}
