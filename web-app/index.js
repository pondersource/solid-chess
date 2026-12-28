import './jquery-global.js'
import 'bootstrap/js/dist/util'
import 'bootstrap/js/dist/modal'
import '../lib/chessboard.js'
import 'bootstrap/dist/css/bootstrap.min.css'
import './css/chessboard-0.3.0.min.css'
import './css/main.css'
import RemoteStorage from 'remotestoragejs'
import Widget from 'remotestorage-widget'
import { liveGames } from '../lib/live.js'
import { chessModule } from '../lib/storage.js'
import {
  canMove, connect, gameLink, newGame, play, position, readLink, receive, resign, status, title, turn
} from '../lib/game.js'

const possibleThemes = {
  default: {
    name: 'Classic',
    pieceTheme: 'img/chesspieces/wikipedia/{piece}.png',
    color: { black: '#b58863', white: '#f0d9b5' }
  },
  modern: {
    name: 'Modern',
    pieceTheme: 'img/chesspieces/freevector/{piece}.png',
    color: { black: 'deepskyblue', white: 'lightskyblue' }
  }
}
let selectedTheme = 'default'
let game
let board

// The build of our Pages workflow has Atomic's SDK next to the app.
RemoteStorage.Atomic.loadSDK = () => import(new URL('atomic-sdk/index.mjs', document.baseURI).href)
const remoteStorage = new RemoteStorage({ modules: [chessModule] })
remoteStorage.access.claim('chess', 'rw')
remoteStorage.caching.enable('/chess/')
remoteStorage.caching.enable('/public/chess/')
// Public ids of the Ponder Source apps, no secrets. Each provider has to know
// the address of this app before its login works.
remoteStorage.setApiKeys({
  googledrive: '682507954614-erhifm4fj4dt7ft6duto0smcp54fmi6i.apps.googleusercontent.com',
  dropbox: 'gaezgoax9khjilj',
  onedrive: '580dcb92-f05e-4ec9-ac33-48f005b8bd01'
})
const games = liveGames(remoteStorage, RemoteStorage.openShared)

// Take a game out of the address before a login redirect copies the address.
const openedWith = location.hash
if (openedWith.startsWith('#game=')) history.replaceState(null, '', location.pathname + location.search)
new Widget(remoteStorage, { solidProviders: { allowAnyProvider: true } }).attach('storage')

/** Shows one part of the page: the menu, one of its forms, or the board. */
function showOnly(id) {
  $('#content > div').addClass('hidden')
  $('#' + id).removeClass('hidden')
  $('#how-it-works').toggleClass('hidden', id !== 'game-options')
  say()
}

function say(message = '') {
  $('#message').text(message).toggleClass('hidden', !message)
}

/** Runs what a button does, and shows what went wrong. */
async function attempt(action) {
  say()
  try {
    await action()
  } catch (error) {
    say(error.message)
  }
}

const onClick = (id, action) => $('#' + id).on('click', () => attempt(action))

// --- the board ---

function openGame(next) {
  game = next
  showOnly('game')
  drawBoard()
  watch()
}

/** Follows the opponents of all games, and the one of the open game closely. */
async function watch() {
  games.live.watch((await games.list()).filter(isReadable), game?.id)
}

function isReadable(entry) {
  try {
    return Boolean(position(entry))
  } catch {
    return false
  }
}

function drawBoard() {
  const { pieceTheme, color } = possibleThemes[selectedTheme]
  board = window.Chessboard('board', {
    draggable: true,
    onDragStart: (source, piece) => {
      const chess = position(game)
      return canMove(game, chess) && piece[0] === chess.turn()
    },
    onDrop: (from, to) => {
      const before = game
      try {
        game = play(game, { from, to, promotion: 'q' })
      } catch {
        return 'snapback'
      }
      attempt(() => games.live.exclusive(() => saveMove(before)))
    },
    // After the piece snapped: castling, en passant and promotion.
    onSnapEnd: () => board.position(position(game).fen()),
    position: position(game).fen(),
    orientation: game.me ?? 'white',
    pieceTheme
  })
  $('.black-3c85d').css('background-color', color.black)
  $('.white-1e1d7').css('background-color', color.white)
  updateStatus()
}

/** Saves the game after our own action, unless another device was first. */
async function saveMove(before) {
  try {
    const stored = await games.get(game.id)
    if (stored?.moves !== before.moves || stored.result !== before.result) {
      throw new Error('This game changed meanwhile. Look at the board again.')
    }
    const { moves, result, updatedAt } = game
    game = { ...stored, moves, result, updatedAt }
    await games.save(game)
  } catch (error) {
    // It can be saved when only the opponent's copy failed.
    game = await games.get(game.id) ?? before
    throw error
  } finally {
    board.position(position(game).fen())
    updateStatus()
  }
}

function updateStatus() {
  const chess = position(game)
  $('#name-of-the-game').text(title(game))
  $('#status').text(status(game))
  $('#opponent-name').text((game.me === 'black' ? game.white : game.black) || 'not known yet')
  $('#opponent').toggleClass('hidden', !game.me)
  $('#resign-btn').toggleClass('hidden', game.result !== '*')
  // The opponent needs a link when the last thing that happened was ours.
  const resignedByMe = game.result === (game.me === 'white' ? '0-1' : '1-0') && !chess.isGameOver()
  const ended = game.result !== '*' && !chess.isGameOver()
  const news = Boolean(game.me) && (ended ? resignedByMe : turn(chess) !== game.me)
  $('#share').toggleClass('hidden', !news)
  $('#share-url').val(news ? gameLink(game, location.origin + location.pathname, games.live.addressOf(game)) : '')
  $('#share-label').text(games.live.reaches(game)
    ? 'Your opponent gets this by itself. Send this link only if it does not arrive'
    : 'Send this link to your opponent')
  updateLive()
  $('#copy-btn').text('Copy')
}

function updateLive() {
  const shown = Boolean(game.me) && (game.live || game.result === '*')
  $('#live').toggleClass('hidden', !shown)
  if (!shown) return
  const { text, turnsOn } = games.live.describe(game)
  $('#live-text').text(text)
  $('#live-btn').toggleClass('hidden', turnsOn === undefined).text(turnsOn ? 'Turn on' : 'Turn off')
}

onClick('live-btn', async () => {
  const { id, live } = game
  try {
    await games.live.exclusive(() => games.live.turn(!live, id))
  } finally {
    await refresh()
    await watch()
  }
})
onClick('copy-btn', async () => {
  $('#share-url').trigger('select')
  const copied = document.execCommand('copy')
  $('#copy-btn').text(copied ? 'Copied' : 'Press Ctrl+C')
})
onClick('resign-btn', () => $('#resign').modal('show'))
onClick('yes-resign-btn', async () => {
  $('#resign').modal('hide')
  const before = game
  game = resign(game)
  await games.live.exclusive(() => saveMove(before))
})
onClick('stop-playing', () => {
  game = undefined
  showOnly('game-options')
  watch()
})
$('.btn-cancel').on('click', () => showOnly('game-options'))

// --- a new game ---

onClick('new-btn', () => showOnly('new-game-options'))
$('#custom-position-chk').on('change', event => $('#custom-position').toggleClass('hidden', !event.target.checked))
onClick('start-new-game-btn', async () => {
  const me = $('#side').val()
  let next
  try {
    next = newGame({
      me: me || null,
      name: $('#game-name').val(),
      [me || 'white']: $('#player-name').val(),
      start: $('#custom-position-chk').prop('checked') ? $('#fen').val() : ''
    })
  } catch {
    throw new Error('This start position is not a valid FEN.')
  }
  await games.save(next)
  openGame(next)
})

// --- a link from the opponent ---

const openLink = link => games.live.exclusive(async () => {
  const message = readLink(link)
  if (!message) throw new Error('This is not a link to a game.')
  const stored = await games.get(message.id)
  const next = connect(receive(stored, message), message)
  if (!stored) next[next.me] = $('#join-name').val().trim() || next[next.me]
  if (next !== stored) await games.save(next)
  openGame(next)
})

onClick('join-btn', () => showOnly('join-game-options'))
onClick('join-game-btn', async () => {
  await openLink($('#join-link').val())
  $('#join-link').val('')
})

// --- the games in the storage ---

async function listGames() {
  const all = (await games.list()).sort((a, b) => b.updatedAt - a.updatedAt)
  const $rows = all.map(entry => {
    const $row = $('<tr>')
    try {
      const $open = $('<button type="button" class="btn btn-link">').text(title(entry)).on('click', () => openGame(entry))
      $row.append($('<td>').append($open), $('<td>').text(status(entry)))
    } catch {
      $row.append($('<td>').text(title(entry)), $('<td>').text('This game cannot be read.'))
    }
    return $row
  })
  $('#continue-game-table tbody').empty().append($rows)
  $('#continue-game-table').toggleClass('hidden', !all.length)
  $('#no-continue').toggleClass('hidden', all.length > 0)
}

onClick('continue-btn', async () => {
  showOnly('continue-game-options')
  await listGames()
})

// --- themes ---

onClick('theme-btn', () => {
  $('#theme-selector .modal-body').empty().append(Object.entries(possibleThemes).map(([key, theme]) => $(`<div class="form-check">
      <input type="radio" class="form-check-input" name="theme" id="${key}-theme" value="${key}" ${key === selectedTheme ? 'checked' : ''}>
      <label class="form-check-label" for="${key}-theme">${theme.name}</label>
    </div>`)))
  $('#theme-selector').modal('show')
})
onClick('save-theme-btn', () => {
  selectedTheme = $('input[name="theme"]:checked').val()
  if (game) drawBoard()
  $('#theme-selector').modal('hide')
})

/** Shows what changed in the storage: by another device, or by the opponent. */
async function refresh() {
  if (!$('#continue-game-options').hasClass('hidden')) await listGames()
  const stored = game && await games.get(game.id)
  // An older one: our own move is still being saved.
  if (!stored || !game || stored.id !== game.id || stored.updatedAt < game.updatedAt) return
  const moved = stored.moves !== game.moves
  game = stored
  if (moved) board.position(position(game).fen())
  updateStatus()
}

// --- start ---

remoteStorage.on('ready', () => {
  games.onChange(() => refresh().then(watch).catch(error => say(error.message)))
  watch()
  if (openedWith.startsWith('#game=')) attempt(() => openLink(openedWith))
})
window.addEventListener('hashchange', () => {
  const link = location.hash
  if (!link.startsWith('#game=')) return
  history.replaceState(null, '', location.pathname + location.search)
  attempt(() => openLink(link))
})
