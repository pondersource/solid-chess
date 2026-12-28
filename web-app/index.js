import './jquery-global.js'
import 'bootstrap/js/dist/util'
import 'bootstrap/js/dist/modal'
import '../lib/chessboard.js'
import 'bootstrap/dist/css/bootstrap.min.css'
import './css/chessboard-0.3.0.min.css'
import './css/main.css'
import RemoteStorage from 'remotestoragejs'
import Widget from 'remotestorage-widget'
import { chessModule } from '../lib/storage.js'
import {
  canMove, gameLink, newGame, play, position, readLink, receive, resign, status, title, turn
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
// Public ids of the Ponder Source apps, no secrets. Each provider has to know
// the address of this app before its login works.
remoteStorage.setApiKeys({
  googledrive: '682507954614-erhifm4fj4dt7ft6duto0smcp54fmi6i.apps.googleusercontent.com',
  dropbox: 'gaezgoax9khjilj',
  onedrive: '580dcb92-f05e-4ec9-ac33-48f005b8bd01'
})
const games = remoteStorage.chess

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
      attempt(() => saveMove(before))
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
      before = stored ?? before
      throw new Error('This game changed meanwhile. Look at the board again.')
    }
    await games.save(game)
  } catch (error) {
    game = before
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
  $('#share-url').val(news ? gameLink(game, location.origin + location.pathname) : '')
  $('#copy-btn').text('Copy')
}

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
  await saveMove(before)
})
onClick('stop-playing', () => {
  game = undefined
  showOnly('game-options')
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

async function openLink(link) {
  const message = readLink(link)
  if (!message) throw new Error('This is not a link to a game.')
  const stored = await games.get(message.id)
  const next = receive(stored, message)
  if (!stored) next[next.me] = $('#join-name').val().trim() || next[next.me]
  if (next !== stored) await games.save(next)
  openGame(next)
}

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

// --- start ---

remoteStorage.on('ready', () => {
  // A move we made on another device, or in another tab or app.
  games.onChange(() => attempt(async () => {
    if (!$('#continue-game-options').hasClass('hidden')) await listGames()
    const stored = game && await games.get(game.id)
    if (!stored || !game || stored.id !== game.id || stored.updatedAt <= game.updatedAt) return
    game = stored
    board.position(position(game).fen())
    updateStatus()
  }))
  if (openedWith.startsWith('#game=')) attempt(() => openLink(openedWith))
})
window.addEventListener('hashchange', () => {
  const link = location.hash
  if (!link.startsWith('#game=')) return
  history.replaceState(null, '', location.pathname + location.search)
  attempt(() => openLink(link))
})
