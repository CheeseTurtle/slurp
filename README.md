# Slurp!

A small party game for the browser. Everyone has a vacuum nozzle, three colour tubes and a cannon.
Suck balls out of the shared pool; fill a tube with balls of its colour to score.
Caged balls are ammunition: fire them at other players to knock their balls loose, and raise your shield to block what comes back.

It is one static page (`index.html`). There is no server to run.

## Two feels, one switch

The lobby has **Try: new feel / old feel**, and under new feel **Game: Quick / Simple / Everything**. The choice is remembered on the device.

- **new feel, Simple** (the default): press on a ball with one finger and hold; it pops into your tube. Tubes hold 4; a full tube scores a star and empties back into the pool, and three stars win. Caged balls are ammo for the cannon. SHIELD is one button and turns to face the shot by itself. No cards, no power balls, no mirror. A new table opens with two bots.
- **new feel, Quick**: the same simple game, but the first full tube wins.
- **new feel, Everything**: the same controls with cards, power balls, the mirror and five-ball tubes back on.
- **old feel**: the full game exactly as it was (SUCK button, aimed shield, cards and powers from the start). "How to play" below describes this one.

In a hosted game the host's choice sets the rules for everyone; each guest keeps their own controls. Everything the switch changes is one table, `FEELS`, in `source/src/sim.js`. `PLAYABILITY.md` explains why.

## How to play

- **Vacuum:** press anywhere outside your own tray and the nozzle follows your finger. Over a ball, hold **SUCK** with your other thumb. If someone else wants the same ball it is a tug of war: get closer, or wiggle.
- **Cannon:** pull back anywhere on your own tray, aim at a player, let go.
- **Shield:** hold **SHIELD** and point it at the incoming shot. Being shot at charges a mirror that sends shots back.
- **Cards:** press and slide on the little fan of cards by the shield button; let go to play one.
- Desktop: the mouse drags, Space sucks, Shift shields, 1–5 play cards, D draws, Esc cancels, P pauses.

Up to 8 players sit at a table, people and bots together.

## Playing alone

Open the page and press **Play alone**. Add or remove bots first if you like. Nothing is downloaded beyond the page and its renderer.

## Playing together

Everyone should be on the same Wi-Fi, each on their own phone or computer.

1. One person presses **Host a game**. Their screen shows a QR code, a 5-character code and a link.
2. Everyone else scans the QR code (or opens the link, or presses **Join a game** and types the code), types a name and presses **Join**.
3. The host presses **Start game**.

Good to know:

- The game runs on the host's device. The host should keep the page open and the screen on; if the host closes the page, the game ends for everyone.
- Joining while a round is running, or when every seat is taken by a person, puts you in line; you watch until a seat frees up. You can also choose just to watch.
- After each round everyone has 15 seconds to choose **Play again** or **Give up my spot**. No answer means you only watch. Free seats go to the line first, then to bots.
- If your connection drops or you refresh, a bot minds your seat; come back during the same round and it is yours again.
- Each phone plays mainly its own player's sounds. "Others' sounds" in the options turns everyone's back on.
- Devices connect directly to each other. Some networks (guest, hotel, school Wi-Fi) do not allow that; if joining fails with "Couldn't connect to the host", try another Wi-Fi or a phone hotspot. There is no relay server.
- A small public matchmaking service (the PeerJS cloud broker) introduces the devices to each other, so everyone needs internet access for a moment when hosting or joining. Game traffic does not pass through it.

## Hosting the page

Put `index.html` on any static web host that serves HTTPS, for example GitHub Pages. Invite links look like `https://your-site/path/?join=CODE`.

## Building

The page is built from the files in `source/src`:

    cd source
    node build.js        # writes ../index.html

`build.js` stamps a short hash of the source into the page. Two devices can only play together when their hashes match, so after an update everyone should refresh.

Settings live in `CONFIG` at the top of `source/src/sim.js`, including the multiplayer ones: snapshot rate, time-outs, the room-code alphabet, the ICE (STUN/TURN) server list, the broker address and the PeerJS download addresses.

## Tests

    node simtest.js      # bot-only rounds and the lobby rules, no browser
    node nettest.js      # multiplayer protocol and host rules, no browser
    node qrtest.js       # the QR code maker against a reference library
    node flow.js         # single-player flow in a headless browser
    node desk.js         # desktop controls in a headless browser
    node netplay.js      # several browser contexts playing one hosted game over WebRTC
    node zones.js        # touch zones on four screen shapes in a headless browser

Every test takes `FEEL=old`, `FEEL=new` (Simple, the default for the browser tests) or `FEEL=newfull` in front, for example `FEEL=old node zones.js`. Without it, `simtest.js` and `nettest.js` run the old rules.

The browser tests need Playwright with Chromium, a local copy of `pixi.min.js` (see `qaenv.js`), and for the multiplayer ones the npm packages `peer`, `peerjs` and `qrcode-generator` (see `netenv.js`). They start their own local PeerJS broker; nothing leaves the machine.

## Third-party code

Nothing third-party is bundled into `index.html`. Two libraries are downloaded by the browser when needed, at pinned versions:

| Library | Version | Licence | When |
| --- | --- | --- | --- |
| [PixiJS](https://pixijs.com) | 7.4.2 | MIT | always (drawing) |
| [PeerJS](https://peerjs.com) | 1.5.5 | MIT | only when hosting or joining (checked against a fixed hash) |

The QR code maker, the sounds and all artwork are part of this project and are generated in the page.
The test scripts additionally use Playwright (Apache-2.0), `peer` (MIT) and `qrcode-generator` (MIT); these are not shipped.
