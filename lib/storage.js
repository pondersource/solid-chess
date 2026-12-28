// Games in the storage a person connects with remoteStorage.js, or in this
// browser as long as nothing is connected. Each game is one private document,
// /chess/games/<id>, in the format of game.js.
//
// This file is the same in pondersource/chess and pondersource/solid-chess.

const text = { type: 'string' }

export const chessModule = {
  name: 'chess',
  builder(privateClient) {
    privateClient.declareType('game', {
      type: 'object',
      properties: {
        id: text, name: text, white: text, black: text, start: text, moves: text,
        me: { enum: ['white', 'black', null] },
        result: { enum: ['*', '1-0', '0-1', '1/2-1/2'] },
        createdAt: { type: 'number' }, updatedAt: { type: 'number' }
      },
      required: ['id', 'moves', 'result', 'createdAt', 'updatedAt']
    })
    const path = id => 'games/' + id
    return {
      exports: {
        async list() {
          const games = await privateClient.getAll('games/')
          return Object.values(games).filter(game => typeof game?.moves === 'string').map(({ '@context': _, ...game }) => game)
        },
        async get(id) {
          const game = await privateClient.getObject(path(id))
          if (!game) return
          const { '@context': _, ...values } = game
          return values
        },
        save: game => privateClient.storeObject('game', path(game.id), game),
        remove: id => privateClient.remove(path(id)),
        /** Calls back when another device, or another tab, changed a game. */
        onChange: handler => privateClient.on('change', event => { if (event.origin !== 'window') handler() })
      }
    }
  }
}
