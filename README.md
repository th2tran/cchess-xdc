# Chinese Chess

A responsive Angular 22 / TypeScript Xiangqi game packaged for Webxdc. Includes three Wukong
difficulty levels, chat-based 1-on-1 matches, and 2–8-player round-robin tournaments
with standings and spectator boards.

## How To Play

### Board layout
![Game board with Red at the bottom](screenshots/game-board-starting-position.png)

Xiangqi is played on a 9-file by 10-rank board. The horizontal **river** in the
middle separates the two sides, and each 3-by-3 palace is marked with diagonal
lines at the center of its side. Red moves first. Select one of your pieces,
then select a highlighted destination; the move is sent only when it is valid.
Captured pieces are shown in the tray beside each player's side of the board.
The arrow beneath the pieces marks the latest move, and the board can be flipped
so either side faces the bottom.

### Game modes and controls

Choose a mode or open **How to play** on the launchpad when the app opens.

- **Versus computer**: choose Beginner, Intermediate, or Advanced and whether
  you play Red or Black before starting. By default you play Black at the
  bottom, and the computer plays Red's first move after you start. A saved game
  resumes when you choose the same side; changing sides starts a new game.
  Difficulty and side can also be changed later in **Game settings**.
- **Network 1-on-1**: right-click a player in the network lobby and invite them.
  The recipient can accept or decline; accepting starts
  the match. Tap or click a player to open the invitation option on touch and
  keyboard devices.
- **Network tournament**: create a round-robin room for 2–8 players. The lobby
  lists standings and individual matches. When your opponent has moved, the
  match is highlighted with **Your turn — opponent moved** until you respond.
  Once every match has a result, it
  returns players viewing a match to the tournament lobby, displays fireworks
  with celebratory music for 30 seconds, announces the winner,
  and shows final rankings with a trophy beside each
  first-place player. Equal points share a rank; ties for first produce joint
  winners. Opening the tournament tab also asks online room hosts in the same
  app message to announce their open rooms. Discovery requires both peers to
  run a version that supports it; existing chat history remains available.

The header offers **Game settings** and, for network games,
**Rooms & matches**. In Game settings you can change computer difficulty and
side or toggle move sounds on/off.

Select **How to play** in the header or match options for a guided tutorial on
the game board, including hands-on piece movement and four best-move challenges
with optional hints. Select a piece to highlight its legal moves, then choose the
move requested by the exercise. Opening it during an unfinished game asks for confirmation:
continuing ends the computer game or resigns your current network match. Network
resignation must be confirmed by the chat before the tutorial opens. Spectating
a match does not resign it.

During a match:

- **Move hint** asks Wukong for a suggested move and highlights its source and
  destination. It does not play the move automatically.
- **Take back** removes moves played against the computer.
- **Retry engine** retries a computer move while the engine is unavailable or
  unsuccessful.
- **Match options** opens the move record and controls for **Flip board**,
  **Resign**, and (in computer mode) **New game**.

In the tournament lobby, **Create tournament**, **Join room**, and **Start**
manage the room; once started, choose a match to play or watch it. Players also
can switch among available rooms and matches from **Rooms & matches**.
The **Connected peers** panel is available in every mode. Right-click a player
(or open their name on a touchscreen) to invite them to a 1-on-1 match.
Availability is announced automatically at startup. The panel shows recently
seen peers using the Webxdc realtime channel when available, or chat updates
otherwise; disconnected players may remain visible briefly.
Match invitations appear as dismissible toast notifications. Dismissed incoming
invitations can be reopened using **Review invitations** in the peer panel.

### Pieces and moves

- **General**: moves one square horizontally or vertically, but only inside its
  palace. Generals cannot face each other along an open file.
- **Advisor**: moves one square diagonally, but only inside its palace.
- **Elephant**: moves exactly two squares diagonally. It cannot cross the river,
  and the middle square must be empty.
- **Horse**: moves one square horizontally or vertically, then one square
  diagonally. It cannot jump over the piece blocking the first part of the move.
- **Chariot**: moves any number of empty squares horizontally or vertically.
- **Cannon**: moves like a chariot when not capturing. To capture, it jumps
  across exactly one piece, of either side, and lands on the target piece.
- **Soldier**: moves one square forward before crossing the river. After
  crossing, it may also move one square left or right. It cannot move backward.

### Rules and winning

Red moves first, then players alternate. A piece captures by moving onto an
opponent's square. The objective is to checkmate or stalemate the opposing
general: if a player has no legal move, that player loses. A position where
the king is in check must be answered by escape, capture, or blocking.

The default house rules draw on a threefold repetition or after 120 plies
without a capture or pawn (soldier) move. Perpetual check is lost when the
required repetition/check pattern is detected. In tournament scoring, a win
counts as 1 point, a draw as ½, and a loss as 0.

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

To publish the current build, install and authenticate the GitHub CLI (`gh`),
commit and push the source and version changes used for the build, then run
`npm run release`. It publishes `dist/cchess-xdc-<version>.xdc` as release
`v<version>` with generated notes, targeting the current commit. It does not
rebuild. If the tag already exists, GitHub uses its existing target instead;
ensure it points to the intended commit before publishing.

The build creates `build/` and the versioned `.xdc` archive in `dist/`. Attach the `.xdc` file to a
normal Delta Chat chat and open it. For 1-on-1 games, one player invites another.
For tournaments, create a room and have
other chat members join; the creator starts it after everyone has joined. Tournaments
schedule one game per pair; participants can play their games concurrently.
Win: 1 point, draw: ½ point, loss: 0. Ties share the same score; no tiebreaker.
Game settings and match options (including the move record and rules) open in dialogs. During a network match,
use **Rooms & matches** to return to the lobby or choose another match.
In a tournament match, **Tournament lobby** returns directly to the full room view
without ending the match.

Move sounds are synthesized locally with Web Audio: a short knock for a move
and a double knock for a capture. **Game settings → Sound on/off** saves
your mute preference and the **Move sound volume** slider saves its level on
this device. Sounds begin after a user interaction;
restored history, hints, takebacks, and switching matches stay silent.
Computer replies and newly confirmed moves in the currently viewed network
match play sounds. No external audio files or network requests are needed.
Game settings is available in every mode; opponent difficulty and side choices
are shown only when playing against the computer.

The eight bundled background tracks play in shuffled cycles, without immediate repeats,
and only during an active match. **Game settings → Music on/off** controls it
independently of move sounds; the **Background music volume** slider and music
preference are saved on this device. The tracks are packaged with the app and
do not require a network connection. During tournament fireworks, victory music
temporarily replaces the background playlist and respects the same music setting.

**Game settings → Diagnostic log** records app, game, network, and audio
events to help troubleshoot problems. Each logging level can be enabled or
disabled independently and the selections are saved on this device. Entries
at disabled levels are not recorded; existing entries at those levels are
hidden until re-enabled. Entries stay in memory only, can be selected or
cleared, and disappear when the app closes. Review the log before sharing it.
For tournament creation problems, enable **info**, **warning**, and **error**
and capture the log after clicking **Create tournament**. Traces distinguish
button or keyboard actions, input validation failures, and network
dispatch without recording the room name.
For 1-on-1 problems, enable the **info** level on both devices and capture the
logs after reproducing the issue. Event traces include random event IDs,
delivery sources, host update serials, and confirmation outcomes; they omit peer
names and addresses. Other host error messages may contain additional details.

Unit tests run in headless Chromium via Vitest and Playwright. Install its browser
with `npx playwright install chromium`, or set `CHROME_BIN` to an existing
Chromium executable when running `npm test`.

End-to-end tests use Google Chrome at `/usr/bin/google-chrome` by default; set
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
Each hint randomly selects from searched moves evaluated within half a pawn of
the best searched move at the last completed search depth. Forced mates are
only mixed with moves having the same mate score.

For the first four moves per side, hints search matching continuations from a
small sample of Wukong's opening book (including reflected lines). If the game
leaves this sample, hints search all legal, safe moves as usual. Computer moves
do not use the opening book.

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
perpetual-check continuations, and can score near-best root moves for varied
hints without altering normal computer searches.

## Network behavior

Webxdc updates replay from serial 0 on launch. Immutable events carry Lamport
clocks; every peer sorts by clock and event ID. Moves reference a parent event,
and replay checks membership, turn, and legality. Concurrent moves from the same
position resolve deterministically; stale branches are rejected. A delayed
competing event can change the chosen branch, so standings are eventually
consistent rather than server-final. Outgoing events are applied locally once
the host's send call returns or its promise resolves, without requiring an
echo. This means acceptance by the API is not a guarantee of persistence.
The app does not impose a delay between player actions; hosts may still limit
or reject updates. Pending sends display an error after 30 seconds but may
still arrive later. Realtime announcements do not use the chat update channel;
fallback announcements on hosts without realtime support are spaced out.
Game events also use realtime delivery where available; later host updates are
deduplicated and persistent history is replayed on reopening.

Rooms and match rosters lock when started. This is a casual, trusted-chat game:
Webxdc does not supply authenticated sender metadata for payloads, so player IDs
are self-declared, not cheat-proof identities. There are no enforced clocks,
rankings, accounts, or disconnect forfeits. Broadcast apps are unsupported.
