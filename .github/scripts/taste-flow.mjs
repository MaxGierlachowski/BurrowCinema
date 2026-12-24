// Checks what the server remembers for Swipen (server/src/taste.ts), against the server and mock started by server.yml.
const BASE = 'http://127.0.0.1:8788/api/taste'
const ok = (cond, msg) => {
  console.log(cond ? 'ok  ' : 'FAIL', msg)
  if (!cond) process.exitCode = 1
}
const call = (path = '', method = 'GET', body) =>
  fetch(BASE + path, { method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', Authorization: 'MediaBrowser Token="tok"' } })
const taste = async () => (await call()).json()

ok((await fetch(BASE)).status === 401, 'nobody reads it without a login')
await call('', 'DELETE')
ok((await taste()).swipes.length === 0, 'starts empty')

await call('/swipes/movie:9001', 'PUT', { title: 'Salzwiesen', year: 2025, genres: [18], answer: 'like' })
await call('/swipes/tv:7001', 'PUT', { title: 'Grenzgänger', answer: 'nope' })
ok((await taste()).swipes.length === 2, 'two answers saved')
await call('/swipes/movie:9001', 'PUT', { title: 'Salzwiesen', year: 2025, genres: [18], answer: 'good' })
const film = (await taste()).swipes.find((s) => s.key === 'movie:9001')
ok(film.answer === 'good' && film.genres[0] === 18 && film.year === 2025, 'a new answer replaces the old one')
ok((await call('/swipes/movie:9001', 'PUT', { title: 'Salzwiesen', answer: 'maybe' })).status === 400, 'an unknown answer is rejected')
ok((await call('/swipes/x', 'PUT', { title: 'x', answer: 'like' })).status === 400, 'a malformed key is rejected')

ok((await call('/swipes/movie:9002', 'PUT', { title: 'Hochwasser', answer: 'later' })).status === 204, 'a title can be put off')
await call('/swipes/movie:9002', 'DELETE')

await call('/text', 'PUT', { text: 'Mag ruhige Dramen.', textSwipes: 2 })
await call('/swipes/tv:7001', 'DELETE')
const after = await taste()
ok(after.text === 'Mag ruhige Dramen.' && after.textSwipes === 2 && after.swipes.length === 1, 'text saved, answer taken back')
await call('', 'DELETE')
ok((await taste()).text === '' && (await taste()).swipes.length === 0, 'everything forgotten')
