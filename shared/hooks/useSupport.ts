import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getMessages, sendMessage, supportAvailable } from '../support'

const KEY = ['support']

/** The support chat, reloaded every few seconds while it is open. */
export function useSupport(app: string) {
  const queryClient = useQueryClient()
  const chat = useQuery({ queryKey: KEY, queryFn: getMessages, enabled: supportAvailable(), refetchInterval: 6000, staleTime: 0 })
  const send = useMutation({
    mutationFn: async (text: string) => {
      const messages = await sendMessage(text, app)
      // A reload that started before must not bring back the list without the new message.
      await queryClient.cancelQueries({ queryKey: KEY })
      queryClient.setQueryData(KEY, messages)
    },
  })
  return { messages: chat.data ?? [], failed: chat.isError || send.isError, send }
}
