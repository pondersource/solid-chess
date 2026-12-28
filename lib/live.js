// Moves that arrive by themselves. Each player writes only to their own
// storage: a copy of the game at a public address that nobody can guess. The
// opponent gets that address in a link, once, and reads the copy from then on.
//
// liveGames() has the methods of storage.js that the page uses, and `live`.
//
// This file is the same in pondersource/chess and pondersource/solid-chess.
import { connect, gameMessage, parseMessage, receive } from './game.js'

const OPEN_GAME = 5_000
const OTHER_GAMES = 60_000
const MAX_SIZE = 50_000

/** `openShared` is RemoteStorage.openShared. */
export function liveGames(remoteStorage, openShared) {
  const games = remoteStorage.chess
  const addresses = new Map() // of our copies, by game id
  const watched = new Map() // { address, interval, stop, file } by game id
  const problems = new Map() // why nothing arrives, by game id
  const silent = new Set() // games of which the opponent's storage did not answer
  const handlers = []
  let queue = Promise.resolve()

  const changed = () => handlers.forEach(handler => handler())

  /** One change at a time, so a move that arrives never crosses one we make. */
  function exclusive(action) {
    const result = queue.then(action)
    queue = result.catch(() => {})
    return result
  }

  async function publish(game) {
    addresses.delete(game.id)
    if (!remoteStorage.canShare().ok) return
    try {
      await games.saveShared(gameMessage(game))
      addresses.set(game.id, await games.share(game.id))
    } catch (error) {
      throw new Error('Saved, but your opponent cannot read it yet. Send them the link.', { cause: error })
    }
    // Upload now instead of at the next round.
    remoteStorage.startSync().catch(() => {})
  }

  async function save(game) {
    await games.save(game)
    if (game.live) await publish(game)
  }

  /** Our copy can be missing or old: another storage, or no network earlier. */
  async function checkCopy(id) {
    const game = await games.get(id)
    if (!game?.live || addresses.has(id) || !remoteStorage.canShare().ok) return
    const copy = await games.getShared(id)
    const { moves, result, follows = false } = gameMessage(game)
    const ahead = copy && copy.moves.length > moves.length
    if (ahead || (copy && copy.moves === moves && copy.result === result && Boolean(copy.follows) === follows)) {
      addresses.set(id, await games.share(id))
    } else {
      await publish(game)
    }
    changed()
  }

  async function arrive(id, address, file) {
    try {
      await exclusive(async () => {
        const game = await games.get(id)
        if (!game?.live || game.theirs !== address) return
        const message = parseMessage(file.data)
        if (message.id !== id) throw new Error('This is another game.')
        const next = connect(receive(game, message), message)
        problems.delete(id)
        if (next !== game) await save(next)
      })
    } catch (error) {
      problems.set(id, error.message)
    }
    changed()
  }

  function follow(id, address, interval) {
    const entry = { address, interval, stop() {} }
    watched.set(id, entry)
    silent.delete(id)
    const onError = () => {
      silent.add(id)
      changed()
    }
    const onSuccess = () => {
      if (silent.delete(id)) changed()
    }
    try {
      entry.stop = openShared(address, { maxSize: MAX_SIZE }).onChange(file => {
        entry.file = file
        if (file) arrive(id, address, file)
      }, { interval, onError, onSuccess })
    } catch {
      problems.set(id, 'The address of your opponent cannot be used.')
    }
  }

  /** Reads the copies of the opponents in these games, the open one often. */
  function watch(all, openId) {
    const wanted = new Map(all.filter(game => game.live && game.theirs && game.result === '*').map(game => [game.id, game]))
    for (const [id, { stop }] of watched) {
      if (wanted.has(id)) continue
      stop()
      watched.delete(id)
      problems.delete(id)
      silent.delete(id)
    }
    for (const [id, { theirs }] of wanted) {
      const interval = id === openId ? OPEN_GAME : OTHER_GAMES
      const entry = watched.get(id)
      if (entry?.address === theirs && entry.interval === interval) continue
      entry?.stop()
      follow(id, theirs, interval)
    }
    if (openId && !addresses.has(openId)) exclusive(() => checkCopy(openId)).catch(() => {})
  }

  /** What the page says about it: a text, and what its button would do. */
  function describe(game) {
    const { ok, reason } = remoteStorage.canShare()
    if (!game.live) {
      if (!ok && !game.theirs) return { text: `Not possible with links only. ${reason}` }
      const reads = game.theirs ? `You read your opponent's copy at ${new URL(game.theirs).host}, which sees your IP address.` : ''
      const shares = ok ? 'Anyone with the secret address in your links can read this game in your storage.' : ''
      return { turnsOn: true, text: ['No more links back and forth.', shares, reads].filter(Boolean).join(' ') }
    }
    const text = silent.has(game.id) ? 'The storage of your opponent does not answer. Trying again.' : problems.get(game.id) ??
      (!game.theirs ? 'On. Send your link once, and open the link you get back.'
        : !addresses.has(game.id) ? `On for the moves of your opponent. Send yours as links. ${reason ?? ''}`.trim()
          : game.followed ? 'On. You both get each other\'s moves.'
            : 'On for the moves of your opponent. They get yours after they open your link and turn this on.')
    return { turnsOn: false, text }
  }

  games.onChange(() => {
    // A move can have arrived before our own last move did, from another device.
    for (const [id, { address, file }] of watched) if (file && problems.has(id)) arrive(id, address, file)
    changed()
  })
  for (const event of ['connected', 'disconnected']) {
    remoteStorage.on(event, () => {
      addresses.clear()
      changed()
    })
  }

  return {
    list: games.list,
    get: games.get,
    save,
    onChange: handler => handlers.push(handler),
    async remove(id) {
      const game = await games.get(id)
      if (game?.live) await games.removeShared(id)
      await games.remove(id)
    },
    live: {
      exclusive,
      watch,
      describe,
      addressOf: game => (game.live ? addresses.get(game.id) : undefined),
      /** Whether the opponent gets our moves without a link. */
      reaches: game => Boolean(game.live && game.followed && addresses.has(game.id)),
      async turn(on, id) {
        const game = await games.get(id)
        if (!game) throw new Error('This game was deleted.')
        await save({ ...game, live: on })
        if (on) return
        addresses.delete(id)
        // Not when it was never shared, or the storage cannot do that.
        if (remoteStorage.canShare().ok) await games.removeShared(id)
      }
    }
  }
}
