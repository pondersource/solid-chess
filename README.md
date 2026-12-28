# Solid Chess

Chess with your games in your own storage, and without a chess server.

This is a [Ponder Source](https://github.com/pondersource) fork of
[Solid Chess](https://github.com/pheyvaer/solid-chess) by
[Pieter Heyvaert](https://pieterheyvaert.com), who last changed it in 2019.

You and your opponent send each other a link after every move. A link holds the
whole game, in the part after the `#` that a browser does not send to our
server. Your games are in your browser, until you connect a storage:
remoteStorage, Solid, Dropbox, Google Drive, OneDrive, Linked Web Storage,
NextGraph or Atomic.

With remoteStorage or Solid you can also turn on "Moves that arrive by
themselves" in a game. After one link each way, both apps read each other's copy
of the game from a secret address. Whoever has that address can read the copy,
and your opponent's storage provider sees your IP address. We tested this with a
local remoteStorage server, not yet with a real Solid pod.

It saves games in the same place and format as
[our other chess app](https://github.com/pondersource/chess). With the same
storage you see the same games in both, and your opponent can use either one.

## Differences from the original

- Logging in and saving go through remoteStorage.js, so it is no longer only for
  Solid. It does not read the RDF games that the original saved on a pod.
- Links replace the invitations and moves that went to the inbox of the
  opponent's pod.
- Real-time games and the version for the terminal are gone. Both needed that
  inbox or the old Solid login. The code is in the history before version 0.3.0.

## Credits

- [Freevector Chess Pieces Set](https://www.freevector.com/chess-pieces-set) ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), no changes were made)
- [Font Awesome chess-rook icon](https://fontawesome.com/icons/chess-rook) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), no changes were made)
- [chessboard.js](https://github.com/oakmac/chessboardjs/) (MIT) and [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause)

## License

© 2018 [Pieter Heyvaert](https://pieterheyvaert.com), [MIT License](LICENSE.md)
