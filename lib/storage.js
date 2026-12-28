// Games in the storage a person connects with remoteStorage.js, or in this
// browser as long as nothing is connected. Each game is one private document,
// /chess/games/<id>, in the format of game.js. When moves should arrive by
// themselves, the opponent reads a copy in /public/chess/games/<id>. Only who
// knows the id, which is random, can find it.
//
// This file is the same in pondersource/chess and pondersource/solid-chess.

const text = { type: 'string' }

export const chessModule = {
  name: 'chess',
  builder(privateClient, publicClient) {
    privateClient.declareType('game', {
      type: 'object',
      properties: {
        id: text, name: text, white: text, black: text, start: text, moves: text,
        me: { enum: ['white', 'black', null] },
        result: { enum: ['*', '1-0', '0-1', '1/2-1/2'] },
        createdAt: { type: 'number' }, updatedAt: { type: 'number' },
        live: { type: 'boolean' }, theirs: text, followed: { type: 'boolean' }
      },
      required: ['id', 'moves', 'result', 'createdAt', 'updatedAt']
    })
    publicClient.declareType('shared-game', {
      type: 'object',
      properties: { v: { enum: [1] }, id: text, to: { enum: ['white', 'black'] }, moves: text, result: text },
      required: ['v', 'id', 'to', 'moves', 'result']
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
        /** The copy for the opponent, a message of game.js. */
        getShared: id => publicClient.getObject(path(id)),
        saveShared: message => publicClient.storeObject('shared-game', path(message.id), message),
        removeShared: id => publicClient.remove(path(id)),
        /** The address of that copy, the same after every change. */
        share: id => publicClient.share(path(id)),
        /** Calls back when another device, or another tab, changed a game. */
        onChange: handler => privateClient.on('change', event => { if (event.origin !== 'window') handler() })
      }
    }
  }
}
