# Chinese Chess

A responsive Angular 22 / TypeScript Xiangqi game packaged for Webxdc. Includes three Wukong
difficulty levels, chat-based 1-on-1 matches, and 2–8-player round-robin tournaments
with standings and spectator boards.

## Run

Requires Node 22.22+ (or 24.13+ / 26+) and `zip`.

```sh
npm install
npm start
npm run dev
npm test
npm run build
npm run test:e2e
```

`npm start` builds the app and opens the Webxdc simulator supplied by
`@webxdc/webxdc-dev`, with isolated player instances and simulated chat updates.
Restart it after editing to rebuild. `npm run dev` starts Angular's live-reload
server for regular browser development without the simulator.

Every `npm run build` first increments the patch version in `package.json` and
`package-lock.json`, without creating a Git commit or tag. The bump is retained
even if compilation fails. Successful builds write the new version to
`build/version.js` and create `dist/cchess-xdc-<version>.xdc`. `npm start` also bumps
the version because it invokes the build.
The game footer displays the version compiled from `package.json`.

The build creates `build/` and the versioned `.xdc` archive in `dist/`. Attach the `.xdc` file to a
normal Delta Chat chat, open it, create a network room, and have another chat
member join. The creator starts the room after everyone has joined. Tournaments
schedule one game per pair; participants can play their games concurrently.
Win: 1 point, draw: ½ point, loss: 0. Ties share the same score; no tiebreaker.
Game settings and match options (including the move record and rules) open in dialogs. During a network match,
use **Rooms & matches** to return to the lobby or choose another match.

Move sounds are synthesized locally with Web Audio: a short knock for a move
and a double knock for a capture. **Game settings → Sound on/off** saves
your mute preference on this device. Sounds begin after a user interaction;
restored history, hints, takebacks, and switching matches stay silent.
Computer replies and newly confirmed moves in the currently viewed network
match play sounds. No external audio files or network requests are needed.
Game settings is available in every mode; opponent difficulty and side choices
are shown only when playing against the computer.

Browser tests use Google Chrome at `/usr/bin/google-chrome` by default; set
`CHROME_PATH` to another Chromium executable. They serve the production build
using Python 3, so run `npm run build` first.

## Organization

`src/app/core/` contains framework-independent game rules, the Wukong worker,
and Webxdc event synchronization. `src/app/app.component.*` coordinates state
and mode changes. Each standalone UI component has its own folder, template,
typed signal inputs/outputs, and colocated unit tests in
`src/app/components/`: `computer-setup`, `network-lobby`, `game-screen`, `board`,
`match-panel`, and `chess-piece`. UI components do not access storage, networking, or workers.
`npm test` uses Angular's Vitest builder to compile and exercise both component
and core tests. `e2e/` verifies the production app in Chrome.

The board and `chess-piece` component use original SVG/CSS artwork inspired by
traditional Xiangqi presentation: double-ring wooden discs, red/black glyphs,
palace diagonals, cannon/pawn position marks, river lettering, and coordinates
on all four edges. No Xiangqi.com images or proprietary assets are bundled.

In a regular browser, computer play works normally. Networking is explicitly a
**same-origin, same-browser tab demo**, using BroadcastChannel; it is not an
internet multiplayer server. Open a second tab to join a room. Demo history is
stored in localStorage; computer games also survive reloads. The Webxdc host
provides `webxdc.js` (a missing-script warning in browser preview is expected).
All application assets and the engine are bundled locally; no CDN is needed.

## Engine and rules

Uses [Wukong Xiangqi](https://github.com/maksimKorzh/wukong-xiangqi), MIT licensed,
by Code Monkey King, pinned to commit
`9ef8db735e78ec640a64d50240698087b44c5294`. The official engine is JavaScript,
**not WebAssembly**; this project uses the agreed JavaScript integration.
Search runs in a cancellable Web Worker: beginner depth 1 / 0.3 seconds,
intermediate depth 3 / 1.2 seconds, advanced depth 6 / 3.5 seconds.
Time limits are approximate, subject to engine polling and device speed.

In versus-computer mode, **Move hint** always asks Wukong for an **Advanced**
suggestion (depth 6, up to 3.5 seconds), regardless of the opponent's selected
difficulty. Computer moves still use the selected difficulty. Both squares are highlighted in blue, and the source
is selected so you can click the destination to play it. Hints never play moves
automatically; they are available only on your turn and clear after a move,
takeback, difficulty change, new game, or mode change.

Hints exclude checking moves that return to a previously seen position when
every intervening move by that player was also a check. Wukong searches the
remaining moves at Advanced difficulty, so a hint breaks a known perpetual-check
cycle before it causes a loss. If no safe hint exists, the game explains why
instead of suggesting a cycle-continuing move. This does not predict every
possible future perpetual check or change the opponent's selected difficulty.

The board shows each player's latest move as an arrow beneath the pieces:
solid red for Red, dashed dark for Black. Paths follow board rotation and
refresh from the move history, including after takebacks or reopening a game.
Captured pieces appear beside each player's edge of the board: Red displays
captured black pieces, and Black displays captured red pieces. The trays rotate
with the board and update after takebacks, replays, or starting a new game.
Checkmate displays a prominent banner across the river naming the winner and
outlines the defeated general. It follows board rotation and restored history,
and clears after a takeback or new game. Other endings are not labeled checkmate.

Wukong validates moves, including checks, palace boundaries, facing generals,
horse blocking, elephant eyes, river restrictions, and cannon screens.
Stalemate is a loss. On the third occurrence of a position (including the side
to move), a player who gave check on every one of their moves between the last
three occurrences loses for perpetual check, provided the other player did not
also check perpetually. Other repetitions draw, including mutual perpetual
check. Three consecutive checks alone are not a loss. This rule applies in all
game modes and when replaying saved games.
House rules also draw after 120 plies without a capture or pawn move;
perpetual-check losses take precedence. Full tournament adjudication of
perpetual chase and mixed check/chase is not implemented.
Takebacks are available only against the computer.

Vendored changes: ES module export, instance-local `hashKey` (upstream used an
accidental global), and optional hash-table size. Rules-only instances allocate
no search table; the worker allocates 4 MiB of nominal search entries. The full
upstream license is in `vendor/LICENSE.wukong`.
The quiet-ply counter also resets on pawn moves to implement the house rule
consistently in both game adjudication and engine search.
The engine also accepts a root-move allowlist so hint search can exclude
perpetual-check continuations without altering normal computer searches.

## Network behavior

Webxdc updates replay from serial 0 on launch. Immutable events carry Lamport
clocks; every peer sorts by clock and event ID. Moves reference a parent event,
and replay checks membership, turn, and legality. Concurrent moves from the same
position resolve deterministically; stale branches are rejected. A delayed
competing event can change the chosen branch, so standings are eventually
consistent rather than server-final. Host updates are confirmed before the UI
advances, and sending respects the host's rate limit (default 10 seconds).
Unconfirmed sends display an error after 30 seconds but may still arrive later.

Rooms and match rosters lock when started. This is a casual, trusted-chat game:
Webxdc does not supply authenticated sender metadata for payloads, so player IDs
are self-declared, not cheat-proof identities. There are no enforced clocks,
rankings, accounts, or disconnect forfeits. Broadcast apps are unsupported.
