import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const storage = 'http://127.0.0.1:8113'
const password = 'disposable-test-password'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const statusOf = page => page.locator('#status')
const shareLink = page => page.getByLabel('Send this link to your opponent').inputValue()

async function newGame(page, side, fen) {
  await button(page, 'New game').click()
  await page.getByLabel('Game name').fill('Friday')
  await page.getByLabel('Your name').first().fill('Ann')
  await page.getByLabel('You play').selectOption({ label: side })
  if (fen) {
    await page.getByText('Custom start position').click()
    await page.getByLabel('Position', { exact: true }).fill(fen)
  }
  await button(page, 'Start!').click()
}

async function drag(page, from, to) {
  await page.locator('.square-' + from).dragTo(page.locator('.square-' + to))
}

test('two people play with links, each in their own browser', async ({ browser }) => {
  const [white, black] = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()))
  await white.goto('/')
  await newGame(white, 'White, against someone else')
  await drag(white, 'e2', 'e5')
  await expect(statusOf(white)).toHaveText('White to move (you)')
  await drag(white, 'e2', 'e4')
  await expect(statusOf(white)).toHaveText('Black to move (your opponent)')

  await black.goto(await shareLink(white))
  await expect(statusOf(black)).toHaveText('Black to move (you)')
  await expect(black.locator('#name-of-the-game')).toHaveText('Friday')
  await expect(black.locator('#opponent-name')).toHaveText('Ann')
  await drag(black, 'e7', 'e5')
  await expect(statusOf(black)).toHaveText('White to move (your opponent)')

  await button(white, 'Stop').click()
  await button(white, 'Open a link').click()
  await white.getByLabel('Link from your opponent').fill(await shareLink(black))
  await button(white, 'Open').click()
  await expect(statusOf(white)).toHaveText('White to move (you)')
  await expect(white.locator('.square-e5 img')).toBeVisible()

  await button(white, 'Resign').click()
  await white.locator('#yes-resign-btn').click()
  await expect(statusOf(white)).toHaveText('White resigned, Black wins')
  await black.goto(await shareLink(white))
  await expect(statusOf(black)).toHaveText('White resigned, Black wins')
})

test('a custom position, a bad one, and another theme', async ({ page }) => {
  await page.goto('/')
  await newGame(page, 'Both sides, on this board', 'nonsense')
  await expect(page.getByRole('alert')).toHaveText('This start position is not a valid FEN.')
  await page.getByLabel('Position', { exact: true }).fill('7k/P7/8/8/8/8/8/K7 w - - 0 1')
  await button(page, 'Start!').click()
  await drag(page, 'a7', 'a8')
  await expect(statusOf(page)).toHaveText('Check, Black to move')
  await button(page, 'Theme').click()
  await page.getByLabel('Modern').check()
  await button(page, 'Save').click()
  await expect(page.locator('.square-a8 img')).toHaveAttribute('src', 'img/chesspieces/freevector/wQ.png')
})

async function signUp(request) {
  const username = 'chess' + randomUUID().replaceAll('-', '')
  const signup = await request.post(storage + '/signup', { form: { username, password, email: 'chess@example.invalid' } })
  expect(signup.ok()).toBeTruthy()
  return username
}

async function connect(page, username) {
  await page.locator('.rs-box-initial').click()
  await page.locator('button.rs-choose-rs').click()
  await page.locator('input[name="rs-user-address"]').fill(username + '@localhost:8113')
  await page.locator('button.rs-connect').click()
  await page.getByLabel(`Enter the ${username} account's password`).fill(password)
  await page.getByRole('button', { name: 'Allow', exact: true }).click()
  await expect(page.locator('.rs-widget')).toHaveClass(/rs-state-connected/)
}

test('a game in connected storage opens on another device', async ({ browser, request }) => {
  const username = await signUp(request)
  const [first, second] = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()))
  await first.goto('/')
  await newGame(first, 'White, against someone else')
  await drag(first, 'd2', 'd4')
  await expect(statusOf(first)).toHaveText('Black to move (your opponent)')
  await connect(first, username)

  await second.goto('/')
  await connect(second, username)
  await button(second, 'Continue game').click()
  await second.getByRole('button', { name: 'Friday' }).click({ timeout: 30_000 })
  await expect(statusOf(second)).toHaveText('Black to move (your opponent)')
  await expect(second.locator('.square-d4 img')).toBeVisible()
})

test('moves arrive by themselves between two storages, after one link each way', async ({ browser, request }) => {
  const [white, black] = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()))
  for (const page of [white, black]) {
    await page.goto('/')
    await connect(page, await signUp(request))
  }
  await newGame(white, 'White, against someone else')
  await button(white, 'Turn on').click()
  await expect(white.locator('#live-text')).toContainText('Send your link once')
  await drag(white, 'e2', 'e4')
  await expect(statusOf(white)).toHaveText('Black to move (your opponent)')

  const open = async (page, link) => {
    await button(page, 'Open a link').click()
    await page.getByLabel('Link from your opponent').fill(link)
    await button(page, 'Open').click()
  }
  await open(black, await shareLink(white))
  await expect(black.locator('#live-text')).toContainText('which sees your IP address')
  await button(black, 'Turn on').click()
  await drag(black, 'e7', 'e5')
  await expect(statusOf(black)).toHaveText('White to move (your opponent)')
  await button(white, 'Stop').click()
  await open(white, await shareLink(black))
  for (const page of [white, black]) {
    await expect(page.locator('#live-text')).toHaveText("On. You both get each other's moves.", { timeout: 30_000 })
  }

  await drag(white, 'g1', 'f3')
  await expect(black.locator('.square-f3 img')).toBeVisible({ timeout: 30_000 })
  await drag(black, 'b8', 'c6')
  await expect(black.getByLabel('Your opponent gets this by itself')).toBeVisible()
  await expect(white.locator('.square-c6 img')).toBeVisible({ timeout: 30_000 })
  await expect(statusOf(white)).toHaveText('White to move (you)')
})
