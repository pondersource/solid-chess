// The app with a stand-in for rs.js, so without a storage server. The stand-in
// cannot share documents, which the page asks about in a game against someone
// else. So these games have one player, and web.spec.js has the other ones.
import { expect, test as base } from '@playwright/test'
import kit from './rs-stub/playwright.cjs'

const test = base.extend(kit.fixtures)
test.use({
  baseURL: 'http://127.0.0.1:8315',
  serviceWorkers: 'block',
  // No request can leave this computer.
  launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] }
})

const button = (page, name) => page.getByRole('button', { name, exact: true })
const statusOf = page => page.getByRole('status')
const pieceOn = (page, square) => page.locator(`.square-${square} img`)
const rowOf = (page, name) => page.getByRole('row').filter({ hasText: name })
const saved = storage => storage.paths('/chess/').map(path => storage.json(path))

async function newGame(page, name, position) {
  await button(page, 'New game').click()
  await page.getByLabel('Game name').fill(name)
  await page.getByLabel('Your name').first().fill('Ann')
  await page.getByLabel('You play').selectOption({ label: 'Both sides, on this board' })
  if (position) {
    await page.getByText('Custom start position').click()
    await page.getByLabel('Position', { exact: true }).fill(position)
  }
  await button(page, 'Start!').click()
  await expect(statusOf(page)).toBeVisible()
}

async function drag(page, from, to) {
  await page.locator('.square-' + from).dragTo(page.locator('.square-' + to))
  await expect(pieceOn(page, to)).toBeVisible()
  await expect(pieceOn(page, from)).toHaveCount(0)
}

async function continueGame(page, name) {
  await button(page, 'Continue game').click()
  await button(page, name).click()
}

/** A game as this app saves it, for a test that starts with one in the storage. */
const storedGame = values => ({
  id: 'a1b2c3d4e5f6', me: null, name: 'Sunday', white: 'Ann', black: 'Bob', start: '', moves: 'e4',
  result: '*', createdAt: 1000, updatedAt: 1000, ...values
})
const path = '/chess/games/a1b2c3d4e5f6'

test('a game is saved after every move, until someone resigns', async ({ page, storage }) => {
  await page.goto('/')
  await newGame(page, 'Friday')
  await drag(page, 'e2', 'e4')
  await expect(statusOf(page)).toHaveText('Black to move')
  await drag(page, 'e7', 'e5')
  await expect.poll(() => saved(storage)).toEqual([
    expect.objectContaining({ name: 'Friday', me: null, white: 'Ann', start: '', moves: 'e4 e5', result: '*' })
  ])
  const [{ id }] = saved(storage)
  expect(storage.paths()).toEqual(['/chess/games/' + id])

  await button(page, 'Resign').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Resign', exact: true }).click()
  await expect(statusOf(page)).toHaveText('White resigned, Black wins')
  await expect.poll(() => saved(storage).map(game => game.result)).toEqual(['0-1'])
})

test('a game from a custom position continues after a reload', async ({ page, storage }) => {
  const position = '7k/P7/8/8/8/8/8/K7 w - - 0 1'
  await page.goto('/')
  await newGame(page, 'Endgame', position)
  await drag(page, 'a7', 'a8')
  await expect.poll(() => saved(storage)).toEqual([expect.objectContaining({ start: position, moves: 'a8=Q+' })])
  await page.reload()
  await continueGame(page, 'Endgame')
  await expect(statusOf(page)).toHaveText('Check, Black to move')
  await expect(pieceOn(page, 'a8')).toHaveAttribute('src', /wQ\.png$/)
})

test('a game continues on another device, and moves there come back', async ({ page, newDevice }) => {
  await page.goto('/')
  await newGame(page, 'Friday')
  await drag(page, 'd2', 'd4')

  const other = await newDevice()
  await other.goto('/')
  await continueGame(other, 'Friday')
  await expect(pieceOn(other, 'd4')).toBeVisible()
  await drag(other, 'd7', 'd5')
  await expect(pieceOn(page, 'd5')).toBeVisible()
  await expect(statusOf(page)).toHaveText('White to move')
})

test('changes by another app appear, also when a game cannot be read', async ({ page, storage }) => {
  await storage.write(path, storedGame())
  await page.goto('/')
  await button(page, 'Continue game').click()
  await expect(rowOf(page, 'Sunday')).toContainText('Black to move')

  await storage.write(path, storedGame({ moves: 'e4 e4', updatedAt: 2000 }))
  await expect(rowOf(page, 'Sunday')).toContainText('This game cannot be read.')
  await expect(button(page, 'Sunday')).toHaveCount(0)

  await storage.write(path, storedGame({ moves: 'f3 e5 g4', updatedAt: 3000 }))
  await button(page, 'Sunday').click()
  await storage.write(path, storedGame({ moves: 'f3 e5 g4 Qh4#', result: '0-1', updatedAt: 4000 }))
  await expect(statusOf(page)).toHaveText('Checkmate, Black wins')
  await expect(pieceOn(page, 'h4')).toBeVisible()

  await button(page, 'Stop').click()
  await button(page, 'Continue game').click()
  await storage.remove(path)
  await expect(page.getByText('You have no games yet.')).toBeVisible()
})

test('moves made offline are saved when the connection is back', async ({ page, storage }) => {
  await page.goto('/')
  await newGame(page, 'Friday')
  await expect.poll(() => saved(storage)).toHaveLength(1)
  storage.offline = true
  await drag(page, 'g1', 'f3')
  await expect(statusOf(page)).toHaveText('Black to move')
  await page.reload()
  await continueGame(page, 'Friday')
  await expect(pieceOn(page, 'f3')).toBeVisible()
  expect(saved(storage).map(game => game.moves)).toEqual([''])

  storage.offline = false
  await storage.notify()
  await expect.poll(() => saved(storage).map(game => game.moves)).toEqual(['Nf3'])
})

test.describe('without a connection', () => {
  test.use({ connected: false })

  test('a game started before connecting moves to the storage', async ({ page, storage }) => {
    await storage.write(path, storedGame())
    await page.goto('/')
    await newGame(page, 'Friday')
    await drag(page, 'c2', 'c4')
    await expect(statusOf(page)).toHaveText('Black to move')
    await page.reload()
    await button(page, 'Continue game').click()
    await expect(button(page, 'Friday')).toBeVisible()
    expect(storage.paths()).toEqual([path])

    await page.locator('.rs-box-initial').click()
    await page.locator('button.rs-choose-rs').click()
    await page.locator('input[name="rs-user-address"]').fill(storage.userAddress)
    await page.locator('button.rs-connect').click()
    await expect(page.locator('.rs-widget')).toHaveClass(/rs-state-connected/)
    await expect(button(page, 'Sunday')).toBeVisible()
    await expect.poll(() => saved(storage).map(game => game.moves).sort()).toEqual(['c4', 'e4'])
  })
})
