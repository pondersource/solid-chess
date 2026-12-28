// The rules of a game between two people who each keep their own copy.
//
// A game is a plain object, so any storage can hold it:
//   id, name, white, black   text; the last two are the players' names
//   me                       'white', 'black', or null to play both sides
//   start                    FEN of a start position that is not the usual one, or ''
//   moves                    'e4 e5 Nf3', which is valid PGN movetext
//   result                   '*', '1-0', '0-1' or '1/2-1/2', as in PGN
//   createdAt, updatedAt     milliseconds
//   live                     true when moves should arrive by themselves (live.js)
//   theirs                   address of the opponent's copy, when they gave one
//   followed                 true when the opponent said they read our copy
//
// This file is the same in pondersource/chess and pondersource/solid-chess.
import { Chess } from 'chess.js'

const HASH = '#game='
const MAX_LINK = 20_000
const opposite = color => (color === 'white' ? 'black' : 'white')
const text = value => (typeof value === 'string' ? value.trim().slice(0, 100) : '')

/** The chess.js position after all moves. Throws when a move is not legal. */
export function position({ start, moves }) {
  const chess = start ? new Chess(start) : new Chess()
  for (const san of moves.split(' ').filter(Boolean)) chess.move(san)
  return chess
}

export const turn = chess => (chess.turn() === 'w' ? 'white' : 'black')

/** What the board itself says, without anyone resigning. */
function boardResult(chess) {
  if (chess.isCheckmate()) return turn(chess) === 'white' ? '0-1' : '1-0'
  return chess.isGameOver() ? '1/2-1/2' : '*'
}

const lossFor = color => (color === 'white' ? '0-1' : '1-0')

/** Not crypto.randomUUID(), which a frame without a secure context lacks. */
function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function newGame({ me = null, name, white, black, start } = {}) {
  const now = Date.now()
  const game = {
    id: randomId(), me, name: text(name), white: text(white), black: text(black),
    start: (start || '').trim(), moves: '', result: '*', createdAt: now, updatedAt: now
  }
  game.result = boardResult(position(game))
  return game
}

export function canMove(game, chess = position(game)) {
  return game.result === '*' && (!game.me || game.me === turn(chess))
}

/** `move` is SAN such as 'Nf3', or { from, to, promotion }. */
export function play(game, move) {
  const chess = position(game)
  if (!canMove(game, chess)) throw new Error(game.result === '*' ? 'It is not your turn.' : 'This game is over.')
  try {
    chess.move(move)
  } catch {
    throw new Error('That move is not possible.')
  }
  return { ...game, moves: chess.history().join(' '), result: boardResult(chess), updatedAt: Date.now() }
}

/** Takes back the last move. Only for a game where one person has both sides. */
export function undo(game) {
  if (game.me) throw new Error('A move that was sent cannot be taken back.')
  const moves = game.moves.split(' ').slice(0, -1).join(' ')
  return { ...game, moves, result: boardResult(position({ ...game, moves })), updatedAt: Date.now() }
}

export function resign(game) {
  if (game.result !== '*') throw new Error('This game is over.')
  return { ...game, result: lossFor(game.me ?? turn(position(game))), updatedAt: Date.now() }
}

export function status(game) {
  const chess = position(game)
  const side = turn(chess) === 'white' ? 'White' : 'Black'
  if (chess.isCheckmate()) return `Checkmate, ${side === 'White' ? 'Black' : 'White'} wins`
  if (chess.isStalemate()) return 'Draw by stalemate'
  if (chess.isInsufficientMaterial()) return 'Draw, not enough pieces left'
  if (chess.isThreefoldRepetition()) return 'Draw by repetition'
  if (chess.isGameOver()) return 'Draw'
  if (game.result === '1-0') return 'Black resigned, White wins'
  if (game.result === '0-1') return 'White resigned, Black wins'
  const whose = game.me ? (canMove(game, chess) ? ' (you)' : ' (your opponent)') : ''
  return `${chess.inCheck() ? 'Check, ' : ''}${side} to move${whose}`
}

export function title(game) {
  return game.name || `${game.white || 'White'} – ${game.black || 'Black'}`
}

// --- links ---

function toBase64Url(value) {
  const bytes = new TextEncoder().encode(value)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)))
}

/**
 * What the opponent gets to see, in a link or in the shared copy. `address` is
 * where they can read our copy from now on, if there is such a place.
 */
export function gameMessage(game, address) {
  const { id, name, white, black, start, moves, result } = game
  const message = { v: 1, id, to: opposite(game.me), name, white, black, start, moves, result }
  if (address) message.at = address
  if (game.live && game.theirs) message.follows = true
  return message
}

/**
 * A link that gives the opponent the whole game. The game is after the `#`,
 * so a browser does not send it to the server that hosts the app.
 */
export function gameLink(game, base, address) {
  return base + HASH + toBase64Url(JSON.stringify(gameMessage(game, address)))
}

/** The message in a link, or undefined when it is not a link to a game. */
export function readLink(link) {
  const at = link.indexOf(HASH)
  if (at < 0) return
  const code = link.slice(at + HASH.length).trim()
  let json
  try {
    json = code.length > MAX_LINK ? '' : fromBase64Url(code)
  } catch {
    json = ''
  }
  return parseMessage(json, 'This link is not complete. Copy all of it and try again.')
}

/** Checks a message, which someone else wrote. Throws when it is not valid. */
export function parseMessage(json, complaint = 'This is not a game.') {
  const broken = new Error(complaint)
  let data
  try {
    data = JSON.parse(json)
  } catch {
    throw broken
  }
  if (data?.v !== 1 || !/^[\w-]{8,64}$/.test(data.id) || !['white', 'black'].includes(data.to) ||
      typeof data.moves !== 'string' || typeof data.start !== 'string') throw broken
  const message = {
    id: data.id, to: data.to, name: text(data.name), white: text(data.white), black: text(data.black),
    start: data.start, moves: data.moves.split(' ').filter(Boolean).join(' '), result: data.result,
    at: typeof data.at === 'string' && data.at.length <= 2000 && /^https?:\/\//.test(data.at) ? data.at : '',
    follows: data.follows === true
  }
  let chess
  try {
    chess = position(message)
  } catch {
    throw new Error('This game has a position or a move that is not possible.')
  }
  const ended = boardResult(chess)
  // The sender can end the game by resigning, not by declaring a win.
  if (message.result !== ended && !(ended === '*' && message.result === lossFor(opposite(message.to)))) throw broken
  return message
}

/** The game with what `message` says about reading each other's copy. */
export function connect(game, { at, follows }) {
  const theirs = at || game.theirs || ''
  if (theirs === (game.theirs || '') && follows === Boolean(game.followed)) return game
  return { ...game, theirs, followed: follows }
}

/**
 * The game after `message` from the opponent. `game` is our copy, or undefined
 * for an invitation. Gives `game` itself when there is nothing new. A link can
 * add one move of the opponent; it can never move for us or change the past.
 */
export function receive(game, message) {
  const { to, at, follows, ...received } = message
  const now = Date.now()
  if (!game) return { ...received, me: to, createdAt: now, updatedAt: now }
  if (game.me !== to) throw new Error('This is your own link. Send it to your opponent.')

  const ours = game.moves.split(' ').filter(Boolean)
  const theirs = message.moves.split(' ').filter(Boolean)
  const common = Math.min(ours.length, theirs.length)
  const added = theirs.length - ours.length
  if (game.start !== message.start || ours.slice(0, common).join(' ') !== theirs.slice(0, common).join(' ') ||
      added > 1 || (added === 1 && canMove(game))) {
    throw new Error('This does not fit your copy of the game.')
  }
  const resigned = message.result === lossFor(opposite(to)) && game.result === '*'
  if (added < 1 && !resigned) return game
  if (added === 1 && game.result !== '*') throw new Error('This game is over.')

  const theirName = opposite(to)
  return {
    ...game,
    moves: added === 1 ? message.moves : game.moves,
    result: message.result,
    [theirName]: message[theirName] || game[theirName],
    updatedAt: now
  }
}
