import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canMove, gameLink, newGame, play, position, readLink, receive, resign, status, undo } from '../lib/game.js'

const BASE = 'https://chess.example/'
const send = (from, to) => receive(to, readLink(gameLink(from, BASE)))
const link = message => BASE + '#game=' + Buffer.from(JSON.stringify(message)).toString('base64url')

test('two players finish a game with links', () => {
  let white = play(newGame({ me: 'white', white: 'Zoë', name: 'Friday' }), 'f3')
  let black = send(white)
  assert.equal(black.me, 'black')
  assert.equal(black.white, 'Zoë')
  assert.equal(black.name, 'Friday')
  black = play(black, 'e5')
  white = play(send(black, white), 'g4')
  black = play(send(white, black), { from: 'd8', to: 'h4', promotion: 'q' })
  white = send(black, white)
  assert.equal(white.moves, 'f3 e5 g4 Qh4#')
  assert.equal(white.result, '0-1')
  assert.equal(status(white), 'Checkmate, Black wins')
  assert.equal(canMove(white), false)
})

test('Black can start a game', () => {
  const black = newGame({ me: 'black', black: 'Ann' })
  const white = play(send(black), 'e4')
  assert.equal(send(white, black).moves, 'e4')
})

test('the same link twice, or an older one, changes nothing', () => {
  const white = play(newGame({ me: 'white' }), 'e4')
  const black = play(send(white), 'e5')
  assert.equal(send(white, black), black)
  const later = send(black, white)
  assert.equal(send(black, later), later)
})

test('a link cannot move for us, change the past or skip ahead', () => {
  const white = play(newGame({ me: 'white' }), 'e4')
  const { id } = white
  const message = { v: 1, id, to: 'white', name: '', white: '', black: '', start: '', moves: '', result: '*' }
  for (const moves of ['d4 d5', 'e4 e5 Nf3', 'e4 e5 Nf3 Nc6']) {
    assert.throws(() => receive(white, readLink(link({ ...message, moves }))), /does not fit/)
  }
  const mine = newGame({ me: 'white' })
  assert.throws(() => receive(mine, readLink(link({ ...message, id: mine.id, moves: 'e4' }))), /does not fit/)
})

test('our own link is refused', () => {
  const white = play(newGame({ me: 'white' }), 'e4')
  assert.throws(() => send(white, white), /your own link/)
})

test('resigning reaches the opponent, also when they moved meanwhile', () => {
  const white = play(newGame({ me: 'white' }), 'e4')
  const black = send(white)
  const resigned = resign(black)
  assert.equal(status(send(resigned, white)), 'Black resigned, White wins')
  const answered = play(black, 'e5')
  const ahead = play(send(answered, white), 'Nf3')
  assert.equal(send(resign(answered), ahead).result, '1-0')
  assert.throws(() => play(resigned, 'e5'), /over/)
})

test('a sender cannot claim a win', () => {
  const claim = { v: 1, id: 'abcdefgh', to: 'black', name: '', white: '', black: '', start: '', moves: 'e4', result: '1-0' }
  assert.throws(() => readLink(link(claim)), /not complete/)
})

test('broken links are refused', () => {
  assert.equal(readLink('https://example.com/'), undefined)
  for (const broken of ['#game=', '#game=%%%', '#game=e30', '#game=' + 'A'.repeat(30_000)]) {
    assert.throws(() => readLink(broken), /not complete/)
  }
  const base = { v: 1, id: 'abcdefgh', to: 'black', name: '', white: '', black: '', start: '', moves: 'e5', result: '*' }
  assert.throws(() => readLink(link(base)), /not possible/)
  assert.throws(() => readLink(link({ ...base, id: '../../secrets' })), /not complete/)
  assert.throws(() => readLink(link({ ...base, moves: '', start: 'nonsense' })), /not possible/)
})

test('one person can play both sides and take moves back', () => {
  let game = newGame()
  for (const move of ['e4', 'e5', 'Nf3']) game = play(game, move)
  assert.equal(undo(game).moves, 'e4 e5')
  assert.throws(() => undo(play(newGame({ me: 'white' }), 'e4')), /cannot be taken back/)
})

test('a typed move can promote to another piece than a queen', () => {
  const game = play(newGame({ start: '7k/P7/8/8/8/8/8/K7 w - - 0 1' }), 'a8=N')
  assert.equal(position(game).get('a8').type, 'n')
})
