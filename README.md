# SocialGames

A multiplayer game library for friends and teams. Pick a game to host, or join a room using its six-character code.

## Cloudflare deployment (public playtest)

Public game lobby: [SocialGames](https://socialgames.playclub.workers.dev/).
To smoke-test this deployment with two temporary players per game, run
`npm run test:cloud -- https://socialgames.playclub.workers.dev` using Node.js 22.

Use a Workers Free account and Node.js 22. From this directory:

```bash
npx wrangler@4.173.1 dev --local
```

Open <http://localhost:8787>. With this server running, use `npm run test:cloud` in another terminal to exercise every game with two players.

To publish, select your own Free account during authorization, then deploy:

```bash
npx wrangler@4.173.1 login
npx wrangler@4.173.1 deploy
```

If prompted, choose your workers.dev subdomain. Share the HTTPS URL printed by Wrangler. No custom domain, separate database, or always-on server is required. Each room is a SQLite-backed Durable Object using hibernatable WebSockets. Room deadlines use alarms; finished rooms expire after about an hour. Keep the account on Free and monitor both Workers and Durable Objects quotas: exhausted free quotas can interrupt games.

In this version of Block Relay the browser handles movement and gravity. When a piece locks, it sends one batch of timed inputs over the existing socket. The room replays the inputs, calculates the score and synchronizes the standings. Gifts and blinds are separate messages. After a disconnect, unsubmitted moves are not guaranteed to survive.

## Run locally

Requires Node.js 18 or newer:

```bash
npm start
```

Open <http://localhost:3000>. Use a second browser window and join with the same room code to test multiplayer.

## Tests

```bash
npm run check
npm test
```

## Game rules and settings

- Rooms support 12 players by default. The host can choose between 2 and 20 players before starting.
- Diff Party and Sketch Club default to 10 rounds of 30 seconds each. Their round times range from 10 to 120 seconds. Block Relay defaults to one five-minute round.
- In Diff Party, each difference is worth one point per player. Each player may blind one opponent for five seconds per round.
- Sketch Club requires at least two players. Each correct guess earns one point per round. The artist rotates when the timer runs out.
- Settings lock once the game begins.
- [Memory Rush](https://socialgames.playclub.workers.dev/?game=memory) defaults to one two-minute round. Choose Animals, Fruit, Flags, Food or Faces on a 4×4, 6×6 (default) or 8×8 board. Find pairs for 100 points each. Everyone plays independently through the same sequence of shuffled boards until time runs out.
- Each Memory Rush power is available once per player per round. Peek reveals your cards for two seconds; Double Score lasts ten seconds. Target a rival with Blind (five seconds), Freeze (three seconds) or Shuffle (swaps four unmatched cards).
- Sweet Swap defaults to one five-minute round. The host chooses Candy or Fruit before play. Everyone receives the same 8×8 starting board and refill sequence, but plays independently. Swap adjacent ordinary tiles to make lines of three or more; unsuccessful swaps leave the board unchanged. A line of length N earns 3 × (N − 2) points. Crossing lines score separately, shared tiles disappear once, and gravity can trigger more scoring waves.
- Tap a bomb to clear its 3×3 neighborhood (one point per surrounding tile, no points for the bomb). Tap a wildcard (?) and pick any ordinary type; it stays that type even if it does not immediately score. A dead board receives a rescue bomb without consuming a refill.
- In Sweet Swap, use **Blind 5s** beside an online opponent once per round. Their board is hidden and tile moves are paused for five seconds. The clock keeps running and everyone sees who blinded whom in Blind activity.
- In Block Relay, players share a shuffled sequence of the seven classic pieces and control separate boards with WASD or arrow keys. Down soft-drops and up rotates. Clearing 1, 2, 3 or 4 rows in one placement awards 100, 300, 700 or 1000 points. Scores carry across timed rounds. A full stack ends that player's turn for the round.
- Blind lasts five seconds, once per round. Gift transfers the falling piece once per player per match. It occupies the recipient's next slot and then their shared sequence resumes. A player with a pending gift cannot receive another until it appears.
- The host can enter 1–24 rounds at creation or change the count in the lobby. The last round ends with final standings.

## Implementation notes

- The optional standalone Node server (`npm start`) uses only built-in modules. It keeps room state in process memory and uses HTTP actions and Server-Sent Events. It does not use the Cloudflare block-input batching described above.
- Click validation happens only on the server; answer coordinates are never included in room updates.
- Diff Party has 24 illustrated pairs with five differences each. Short matches sample the ordered library from easy to expert without repeats.
- `PORT` changes the server port. `ROUND_MS` overrides the default round duration for Diff Party and Sketch Club.
