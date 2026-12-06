/** Why a new password cannot be saved yet, or undefined when it can. */
export function passwordProblem(next: string, repeat: string) {
  if (!next) return 'Neues Passwort fehlt'
  if (next !== repeat) return 'Die beiden neuen Passwörter sind nicht gleich'
  return undefined
}
