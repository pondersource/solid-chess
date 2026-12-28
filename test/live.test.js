import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gameLink, gameMessage, newGame, play, readLink, receive } from '../lib/game.js'
import { liveGames } from '../lib/live.js'

const HERE = 'https://ann.example/public/chess/games/'
const THERE = 'https://bob.example/public/chess/games/'
const settle = () => new Promise(resolve => setTimeout(resolve, 10))
const copyOf = value => value && structuredClone(value)

/** A storage in memory, and what the opponent's address answers. */
function setup({ ok = true } = {}) {
  const mine = new Map()
  const shared = new Map()
  const opened = []
  const changes = []
  const events = {}
  const state = { ok, failing: false }
  const remoteStorage = {
    canShare: () => (state.ok ? { ok: true } : { ok: false, reason: 'Documents stay private.' }),
    startSync: async () => {},
    on: (name, handler) => { events[name] = handler },
    chess: {
      list: async () => [...mine.values()].map(copyOf),
      get: async id => copyOf(mine.get(id)),
      save: async game => { mine.set(game.id, copyOf(game)) },
      remove: async id => { mine.delete(id) },
      getShared: async id => copyOf(shared.get(id)),
      saveShared: async message => {
        if (state.failing) throw new Error('offline')
        shared.set(message.id, copyOf(message))
      },
      removeShared: async id => { shared.delete(id) },
      share: async id => HERE + id,
      onChange: handler => changes.push(handler)
    }
  }
  const openShared = address => ({
    onChange(callback, options) {
      const entry = { address, options, stopped: false, send: message => callback({ data: JSON.stringify(message) }) }
      opened.push(entry)
      return () => { entry.stopped = true }
    }
  })
  const games = liveGames(remoteStorage, openShared)
  return { games, mine, shared, opened, state, events, otherDevice: () => changes.forEach(handler => handler()) }
}

/** A game after 1. e4, on both sides, that White has turned on. */
async function started(options) {
  const all = setup(options)
  const white = { ...play(newGame({ me: 'white' }), 'e4'), live: true, theirs: '' }
  const black = receive(undefined, readLink(gameLink(white, 'https://chess.example/')))
  white.theirs = THERE + white.id
  await all.games.save(white)
  all.games.live.watch([white], white.id)
  await settle()
  return { ...all, white, black: { ...black, live: true, theirs: HERE + white.id } }
}

test('a link gives the address of our copy only when there is one', () => {
  const game = newGame({ me: 'white' })
  const read = address => readLink(gameLink(game, 'https://chess.example/', address))
  assert.equal(read().at, '')
  assert.equal(read(HERE + 'a').at, HERE + 'a')
  assert.equal(read('javascript:alert(1)').at, '')
})

test('a move of the opponent arrives and our copy answers it', async () => {
  const { games, mine, shared, opened, white, black } = await started()
  assert.equal(shared.get(white.id).moves, 'e4')
  assert.equal(opened[0].address, white.theirs)
  opened[0].send(gameMessage(play(black, 'e5')))
  await settle()
  assert.equal(mine.get(white.id).moves, 'e4 e5')
  assert.equal(shared.get(white.id).moves, 'e4 e5')
  assert.equal(games.live.reaches(mine.get(white.id)), true)
})

test('the copy of the opponent cannot move for us, or be another game', async () => {
  const { games, mine, opened, white, black } = await started()
  const skipped = play({ ...play(black, 'e5'), me: null }, 'Nf3')
  for (const message of [{ ...gameMessage(skipped), to: 'white' }, { ...gameMessage(play(black, 'e5')), id: 'another-game' }, 'text', null]) {
    opened[0].send(message)
    await settle()
    assert.equal(mine.get(white.id).moves, 'e4')
    assert.match(games.live.describe(mine.get(white.id)).text, /game/)
  }
})

test('a move that arrives before our own from another device is kept until then', async () => {
  const { mine, opened, otherDevice, white, black } = await started()
  const later = play(play({ ...play(black, 'e5'), me: null }, 'Nf3'), 'Nc6')
  opened[0].send(gameMessage({ ...later, me: 'black' }))
  await settle()
  assert.equal(mine.get(white.id).moves, 'e4')
  mine.set(white.id, { ...mine.get(white.id), moves: 'e4 e5 Nf3' })
  otherDevice()
  await settle()
  assert.equal(mine.get(white.id).moves, 'e4 e5 Nf3 Nc6')
})

test('storage that cannot share still follows, and needs links for our moves', async () => {
  const { games, mine, shared, opened, white, black } = await started({ ok: false })
  opened[0].send(gameMessage(play(black, 'e5')))
  await settle()
  const game = mine.get(white.id)
  assert.equal(game.moves, 'e4 e5')
  assert.equal(shared.size, 0)
  assert.equal(games.live.addressOf(game), undefined)
  assert.equal(games.live.reaches(game), false)
  assert.match(games.live.describe(game).text, /Send yours as links/)
})

test('a copy that failed is made later, and never replaces a newer one', async () => {
  const { games, mine, shared, state, events, white } = await started()
  const next = { ...play({ ...white, moves: 'e4 e5' }, 'Nf3') }
  state.failing = true
  await assert.rejects(games.save(next), /Send them the link/)
  assert.equal(mine.get(white.id).moves, 'e4 e5 Nf3')
  assert.equal(games.live.addressOf(next), undefined)
  state.failing = false
  games.live.watch([next], next.id)
  await settle()
  assert.equal(shared.get(white.id).moves, 'e4 e5 Nf3')

  mine.set(white.id, { ...next, moves: 'e4' })
  events.connected()
  games.live.watch([next], next.id)
  await settle()
  assert.equal(shared.get(white.id).moves, 'e4 e5 Nf3')
})

test('storage of the opponent that does not answer is mentioned until it does', async () => {
  const { games, mine, opened, white } = await started()
  const text = () => games.live.describe(mine.get(white.id)).text
  opened[0].options.onError(new Error('offline'))
  assert.match(text(), /does not answer/)
  opened[0].options.onSuccess()
  assert.doesNotMatch(text(), /does not answer/)
  assert.equal(opened.length, 1)
})

test('turning it off, or deleting the game, removes our copy and stops reading', async () => {
  const { games, mine, shared, opened, white } = await started()
  await games.live.turn(false, white.id)
  games.live.watch(await games.list(), white.id)
  assert.equal(shared.size, 0)
  assert.equal(opened[0].stopped, true)
  await games.live.turn(true, white.id)
  assert.equal(shared.size, 1)
  await games.remove(white.id)
  assert.equal(shared.size + mine.size, 0)
})
