# Cruising

A 3D driving game in the browser: a car or a bike on a four-lane cliff road, either in one of four races against rivals and the clock (or one of the other kinds of drive, see "Events")
(45 seconds, +10 per gate, with the ghost of your best run beside you) or cruising endlessly (no clock, no gates, no rivals, a road that never ends, a timer
counting up, and a night that turns into morning). The roads are open, at the user's wish: everyday traffic is a choice in the garage, above the races and in the pause menu, and must stay off by default until they say otherwise.
Every control does exactly what it says, and the bends are driven by simple physics; drifts, nitro and jumps are there for whoever wants them.
Vite, TypeScript and Three.js, and nothing behind it: the game is a page. The road, city, textures and effects
are generated in code. The car, bike, helmet, traffic, engine recordings and music are free works by other people (`CREDITS.md`);
the landing page's photographs are taken inside the game.

**Everything must stay free**: assets, tools and hosting. Only use work whose licence allows a commercial game, credit it
in `CREDITS.md` and under Credits on the page, and take every logo and brand name off it.

## Run it

```
cd frontend
bun install
bun run dev      # http://localhost:5174
bun run build    # typecheck and bundle; use this to verify, not tsc alone
bun test         # roads, controls, handling, traffic, steering on screen, race rules, difficulty of both rides in every race
node scripts/photos.mjs [names] [--draft]   # retake the landing photographs; needs the dev server and Chrome
node scripts/firstdrive.mjs [url]   # a newcomer's first drive on two phones and a laptop: does every control answer? Run it after a change to #wait, #touch or ui/input.ts, and on the live site
```

Nobody is asked for a name and nothing about a player is stored or sent (removed on 2026-12-28, at the user's wish, before hosting: the game
is meant for young players too). Records, settings and the number plate's text live in the player's own browser. `backend/` is now only
the host: a Cloudflare Worker with no code that serves `frontend/dist`. The old name service is in the Trash as `cruising-name-service-2026-12-28`.
The one thing counted is visits (2026-12-29, at the user's wish): Cloudflare Web Analytics, free, no cookies, nobody followed, and the page's last line says so. Its script stands at the end of `index.html` and loads at the live address
only, after everything else. It counts page openings, not drives (`spa: false`: every drive is a `#` link), and not whoever blocks it, as Brave does. The numbers: dash.cloudflare.com, Observability, Analytics, Web analytics.

It is online, for free, at https://play.cruising-game.workers.dev (the user's own Cloudflare account, a Worker called `play`). To put a new version there: `cd backend && bun run deploy`; on another computer `bun install && bunx wrangler login` first. Nothing on that account may ever cost anything.

No React on purpose: the UI is one page and a few overlays, and what changes does so every frame.

## How it fits together

- `src/game/` is pure logic with no Three.js, so it runs headless in tests.
  - `route.ts` holds the roads as `[length, turn]` pairs: `ENDLESS`, and the three races in `COURSES` (`coast`, `pass`, `storm`), each with its gates, finish,
    tunnels, jumps, towns (the stretches that run through city streets), hours of the day, rain, and the seconds left that earn its third star (`gold`).
    The landing page's film is shot on `coast`. A new race is one more entry there, a card in `index.html` and a photograph; the tests play it by themselves.
  - `track.ts` integrates a route into a centre line; `useRoad(ROADS[id])` picks the one in use, with
    its own width, rail, banking, gates, finish and jumps. Everything else works in track coordinates: `s` metres along the road, `d` metres to
    the right (the sea side). `lift(c, d)` is the height that banking adds.
  - `rides.ts` is the car's and the bike's numbers. `vehicle.ts` steps either ride from them. See "Driving" below.
  - `traffic.ts` is everyone else: everyday traffic (`CROWDS`: off, light or heavy, `cruising.traffic`, set by `keepCrowd()`; its models load only when it is switched on), the rivals, nitro cells, and what happens when you meet them.
  - `autopilot.ts` has `paceNotes()`, the fastest sensible speed at every metre, and a driver who follows them. The
    driver does the run-out after the finish, drives the rivals and is the "player" in the tests; the road's warning
    lights read the notes.
- `src/scene/` builds the world. Most geometry is `sweep()` (a cross-section pulled along the road) or
  `scatter()` (instances along it), both in `shared.ts`. `parts.ts` has the modelling tools, materials and
  chassis that `car-model.ts` and `bike-model.ts` share.
- `src/main.ts` owns the state machine (`landing`, `countdown`, `race`, `finished`, `over`) and the frame
  loop. CSS shows the right screen from `body[data-state]`.
- **The rides and the traffic** are `src/assets/{car,bike,helmet,sedan,suv,van,truck}.glb`, made from the originals by
  `scripts/models/prepare.mjs`, which slims them, takes the branding off and names every material by its finish (`paint`, `glass`, `rubber`…). `load.ts` reads
  them, and `car-model.ts` and `bike-model.ts` add our own materials, lamps and moving parts. The page is up before they
  arrive; `main.ts` awaits them, `.lost` shows if they never come.
- **While a ride is on its way `#wait` shows** (`brief()` in `main.ts`): a photograph the page already has, what the drive is about, and how to drive it, with the player's own keys (`[data-keys]`,
  drawn in `ui/binds.ts`) or the thumbs' buttons. A tester (2026-12-29) had met a black screen there. Before the very first drive it comes up at once, with no black in between, and stays until Drive or the gas key is pressed (`read()`, tip `brief`), or a fast computer
  would show it for a blink; after that it goes as soon as the road is ready, and shows only where that takes more than 0.6 s. Nothing in it may wait for the 3D, and what moves there moves by `transform` alone, so that it runs while the game is busy.
- **The engines** are loops at five pitches per ride, cut from recordings by `scripts/engines.ts`, which also writes
  `src/ui/engines.ts`. `audio.ts` crossfades the two nearest and bends them to the revs. `ride.note` in `rides.ts` is the
  pitch range. `ui/tracks.ts` lists the songs.
- **Music is shuffled**: every song once, then shuffled again. A visit opens with the well-known ones (`HITS`). N or the note button plays another; the pause menu has the
  on/off switch and "My own songs", which plays the player's files from their disk and sends them nowhere. Spotify is not
  an option: its developer policy forbids games. To add a song: CC0 or CC BY only, and check the licence inside the file's
  own tags as well as on the page, since sites contradict each other (two well-known tracks were dropped for that). Encode at 112 kbps
  and about -15.5 LUFS like the rest, list it in `tracks.ts`, `CREDITS.md` and the page's Credits; a test compares them.
  Popular songs that look free and are not, checked 2026-12-24: TheFatRat (terms forbid games), NEFFEX (YouTubers only, and
  swearing), Tobu, MDK, Panda Eyes, "Resonance" and "Masked Heroes" (rights reserved), "Ping!" (pages disagree). Argofox's
  "Adventures", "Frontier" and "Light Me Up" are CC BY on SoundCloud, but on YouTube the label asks game makers to message it first.
  Creo's "Dimension" file has an old NC tag; both of Creo's own pages say CC BY 4.0.
- The address picks the screen: `#car` and `#bike` start the coast race, `#car-pass` and `#car-storm` the others, `#car-endless` an endless drive, the same for the bike
  (`body[data-mode]` tells CSS which; the pattern is in `main.ts` and, for the first paint, in `index.html`). Anything else is the landing page, scrolled to that section (`#ride`,
  `#experience`, `#garage`, `#races`, `#about`). So every button is a plain link and the back button works.
- The landing page is opaque sections over the fixed game canvas. Sections with `data-reel` (hero, banner, last call)
  are transparent windows onto live footage: `ui/landing.ts` says which one is on screen, `scene/film.ts` holds the
  shots, and `roll()` in `main.ts` draws them. With no window on screen nothing is rendered.
- Film shots run on rails, with no physics. Each has a wide framing (headline on the left half, ride on the right) and
  a `tall` one for upright windows. `landing.css` switches its hero layout at the same 9:10 ratio.
- `scripts/shots.mjs` lists the photographs, `scripts/photos.mjs` develops them by averaging dozens of exposures, which
  gives real motion blur and depth of field. Retake them after changing a model, the road or the light. `hero` and
  `hero-tall` copy the film's first frame, so change them together with it.
- **The look is a neon city by the sea, crisp: light stays on whatever gives it.** The user called an earlier look "too vague" with "colors spilled at
  multiple places". The causes were neon painted into the road, rail light climbing the cliffs, violet light on everything, a glow under the car all the time,
  wide bloom, extra saturation and a blur over half the picture. So: the road mirrors only what stands beside it (`WET` in `road.ts` asks `uLots` for the
  buildings' real heights), bloom belongs to the lamps themselves, and the blur is in the far corners only. Don't bring any of it back. `scene/district.ts` builds the towns on lots of 24 m: façades, shops, signs,
  palms, arches. The colour of a lot comes from one function, `neonAt(s, side)`: the façades, the street light on the
  cars and the reflections in the wet road (worked out per pixel, no mirror pass) all ask it, so they
  agree. The guardrails carry a strip of light, blue on the sea side and pink on the land side (`railGlow`).
- **A town's lots** (`Block` in `district.ts`) each have a seed, and shader and code read the same one: the façade shader draws the bays, `dress()` puts real cornices,
  balconies, awnings, cooling units and roof boxes on them, so by day a town has depth and shadows. By day the neon is nearly out (`nightly(color, day)`), arches are plain steel, and a sign seen from behind shows its back.
- **Storm Bay starts in a harbour** (`scene/harbour.ts`, only on a road with `docks` in `route.ts`): containers, cranes over the road, sheds, a ship, a lighthouse with turning beams.
  The town and its street light leave those metres free (`docked()`, `uDocks`). `WET` in `road.ts` mirrors sheds, stacks and floodlights, with the same gaps for ship and lighthouse written there again: change both together.
  Its two textures are made once and kept, since a road that is left frees only what is a material's `map`.
- The garage's choice is kept in `localStorage` (`cruising.ride`) and is what "Let's cruise" starts. It also shows the best
  finish and the longest endless drive with each ride (`cruising.best`, `cruising.longest.*`), kept in this browser only. The
  longest drive is never mentioned on the road, where nothing should be a goal.
- **The day** (`game/weather.ts`, `scene/daylight.ts`). An endless drive starts at night, the sun rises after 3:45, sets after 8:20, and a round takes 13
  minutes (`DAY`). The landing page and two of the races are always at night; Sunset Pass has its own `hours`, so the sun goes down while you drive it. `daylight.ts` sets the sky, the fog and the lights from a small table (`HOURS`); `U.uNight` (1 to 0)
  tells every shader. Whatever glows must fade by day: `nightly(color)` for a plain material, `* uNight` in a shader. By day one light casts shadows, of what is on
  layer `SUN` (`castSun`, `castBoth`); the headlight sees layer `BEAM`. `reflections()` redraws what the paint mirrors as the light changes. `body.day` darkens the shadow behind the
  numbers. In dev, `game.trip.seconds = 236` is sunrise, 350 noon, 488 sunset.
- **Five cameras** (`VIEWS` in `camera.ts`, C or the camera button, kept as `cruising.view`): chase, close, low, nose and driver. From the driver's seat `model.aboard(true)` shows the
  cockpit (`scene/cockpit.ts`): the car's own dash cover, live screen and steering wheel with gloved hands, or hands on the bike's real bars. The wheel the car's file came with is cut
  out (`withoutWheel`). The wheel turns at most 1.15, or a hand hides the screen. Only the player's own rides have a cockpit (`mine`).
- **Paint** (`game/paints.ts`): eight colours for either ride, and three that race stars open (Molten gold 3, Chameleon 9, Aurora 18), which change colour with the angle (`flip`). Kept as
  `cruising.paint.*`. `model.wear(coat)` changes it. The garage's pictures are live:
  `scene/studio.ts` is a dark room with its own copies of the rides, drawn on the game's canvas and copied onto each card (`develop()` in `main.ts`), one a frame, the chosen
  one turning. The photographs show until then, and where there is no 3D. Whatever a card has to say, about a body or a locked colour, goes to one line with room kept for it (`say()` in `ui/landing.ts`), so nothing under it moves.
- **The ghost** (`game/ghost.ts`, `scene/ghost.ts`): a race is written down ten times a second; the best finish with each ride is kept as text of about 20 KB (`cruising.ghost.*`), in this
  browser only, and drives beside you next time, with your lead called out at every gate. A replay to watch was left out on purpose: the user doesn't want drives stored for now.
- **Weather** is `game/weather.ts` too: showers on an endless drive, by night only, the first clearing into the sunrise. Storm Bay is always wet, the other races are dry. `U.uRain` (0 to 1) drives the streaks (`buildRain`), the clouds, the stars and the sound; lightning (`strike()`: a fork from `buildBolt()`, `uFlash` in the clouds, thunder after it) comes now and then, and once at GO on Storm Bay. In rain at night sky and fog turn grey together, or the far hills stay violet.
  It is only for the eyes and ears: the ride handles the same, so the difficulty tests need not know. In dev, set
  `game.trip.seconds = 130` on an endless drive to see it.
- **Stars** (`game/score.ts`): finish, come first, have `gold` seconds left. Kept for each ride and race (`cruising.stars.*`), never taken away, in this browser only. All races and the
  eight colours are open from the start; stars open the three special paints and nothing else. An endless drive earns nothing and asks for nothing.
- **Lost?** `backwards()` in `score.ts` sees a ride facing back along the road. After 0.7 s (`LOST`) "Wrong way" shows; Backspace works at once, and a tap on it does the same (`turnRound()`).
- **An endless drive starts rolling**, with no countdown: "Start your journey" should be a journey at once. Nothing moves until the fade is over (`lit`).
- **Crossing the line first is a party**: `buildFireworks()`, a camera that sweeps round the ride and keeps it clear of the card (`orbit()`), a chord, and the gap to your best. Others who finish get three shells. None of it with reduced motion.
- **The numbers on the road**: your place top left (gold while you lead), the clock with the way to the next checkpoint under it, the map bottom left on a dark edge so that shop windows don't swallow it,
  speed, gear and revs as one block bottom right (`.speed`). From the driver's seat that block is hidden, since the dashboard shows the same, and the nitro moves out of the steering wheel's way. On a phone the block is
  top left with the nitro under it, and your place is under the clock.
- **Settings are rows of plates** (`.choice`): every value in sight, the one in force marked by `press(what, value)` in `hud.ts`; `onPress(what, act)` in `main.ts` wires all buttons marked `data-<what>`, wherever they are.
  Those on the landing page are kept and shown at the top of `main.ts`, before `await wanted`; further down stands only what each does to the road.
- **What the road says** has three lines under the clock, placed by `--say`, which keeps clear of the clock's own block: the cheer (`#call`), what is going on, counting up (`#live`), and advice (`#tip`). Tips (`ui/tips.ts`, `advise()` in
  `main.ts`) appear when they are of use, and never again once the thing has been done (`cruising.tips`). `data-hint` on the body makes the touch button they are about pulse.
- **Rivals can be told apart**: each has a livery (`paint`, `mark` in `traffic.ts`), its name on the plate and over the roof for the next two ahead, and an arrow at the bottom for one close behind
  (`ui/tags.ts`; the nearest keeps its name over its roof, the next one's goes above it, and none climbs onto the words under the clock). The player's plate carries the name from the form, or CRUISING.
- **On a phone a stop is kept** (`body.parked`, in `input.ts`): the gas is automatic, so once braked to a standstill it stays there, and Reverse and
  Go take the places of Drift and Nitro until Go is pressed.
- **On a phone** (`body.touch`) the gas is automatic, the thumbs' buttons are `#touch`, and `input.ts` follows fingers, not
  buttons, so a thumb can slide from one to the next. `--key` is the buttons' height; the song, the map and the lean gauge
  are placed from it. Under 480px wide or 520px high the brake sits above the drift, or it would cover the ride. Android goes
  full screen for a drive, since its bars take a third of the height sideways; an iPhone has no such thing to ask for.
- **The hands decide which it is** (`input.ts`): a finger on the road brings `body.touch`, a driving key takes it away. On a laptop with a touch screen one tap anywhere once brought it for good, and
  its automatic gas drove on under the keys: a tester reported that the car would not stop, not even in reverse. Playwright's `hasTouch` makes the whole device a phone; to try such a laptop send raw touches over CDP without it.
- **Tilt steering, phones only** (`ui/tilt.ts`): the angle of the line between the two hands steers, so sitting up or lying back
  makes no difference. It is on by default for a phone and the pause menu switches it (`cruising.tilt`). `body.tilt` hides the arrows,
  and only once the sensor has answered; a phone that never answers keeps its buttons. Browsers give the sensor to secure (https) pages
  only, and an iPhone asks first (Chrome too, by now), which must come from a tap, so the tap on a drive link asks. That is wired above `await wanted`: below it, the first drive was never asked for. `REST` and `FULL` are the numbers to
  tune on a real phone; it has only met a simulated sensor so far. A tilting thumb touches nothing, so the screen is kept awake (`stayAwake`).
  Inside a claude.ai artifact the sensor is blocked until the artifact declares `motion` (ours does) and the visitor agrees. Its packed page
  has a small script for that, which the source does not: on a phone with tilt on, `claude.use('permissions')`, and if `state('motion')` is
  `prompt`, `request(['motion'])` as the page opens, because a yes reloads the page. In the Claude apps it never works, and the buttons steer.
- **Far scenery is not drawn.** `worlds.follow()` hides whatever is more than 1.2 km away except the `hills`, the only part
  that can be seen from there. That halves the triangles, and the picture stays the same. `start()` shows it all once, behind the
  fade, so it is ready before it is needed. Anything new that must be seen from afar needs that name too.
- **Battery.** Nothing is drawn while the picture stands still: paused, and on the film and end
  screens once the window is behind another or nobody has touched it for two minutes. Set `stale` when something a still
  picture shows has changed. The battery saver (at most 60 frames a second, 30 for film and end
  screens, and no multisampling, but every pixel of the screen) follows the plug where the browser tells (Chrome and its relatives), starts on for phones, and the pause menu's
  choice is kept in `localStorage` (`cruising.saver`).
- **The picture** is made in `scene/picture.ts`: the scene, a glow worked out on a small copy, then one pass for tone, sharpening and grain, and FXAA. It is drawn at every
  pixel the screen has (up to 6 million, 1.6 on a phone); a dense screen needs no multisampling on top. `scene/shops.ts` paints the shops and rooms behind the windows onto one sheet at the start,
  and the façades and the wet road both read it, so a puddle shows the shop that is there.
- `scene/quality.ts` fits the picture to the computer, see "It must run well at 30" below. Seconds in which the page or a road is still loading don't count (`fair` in `main.ts`).

In dev, `window.game` gives the car, race and camera; `game.put(2700, 40)` drops the ride at 2700 m doing 40 m/s.

## Events: what a drive is for

- **A drive is a ride and an event** (`game/event.ts`): a road (`CourseId`) and a kind (`Kind`), or no event for the endless road. Its address says all of it,
  `#bike-pass-mirror-drift`; `driveOf()` and `hashOf()` are the only two that read and write addresses, and `#car` and `#bike-pass` mean what they always did.
- **Four roads, each three ways** (`game/route.ts`): `coast`, `pass`, `storm` and `noon` as built, `-mirror` with every bend turned the other way, `-reverse` with
  the bends in the opposite order. Both are roads of their own, laid from the built one's numbers, with the sea still on the right; `RACES` is the four built ones,
  `ALL` the twelve. Records, ghosts and stars are kept per road, so a variant has its own. A new built road gets its variants by itself; `event.test.ts` checks
  that each has its gates in order, its line on a straight and does not run into itself.
- **Kinds** (`KINDS`): `race` (as it was), `solo` (no rivals, shares the race's best and ghost), `sprint` (ends at the third gate, `Race.finish`), `drift` (counts
  metres slid), `overtake` (brings heavy traffic whatever the player's own choice, counts cars passed: `pass` in `v.news`), `duel` (one rival, hard, the career's last night).
  Only a plain race gives stars. What the others count is in `hud.update`'s `tally`, top left, and their best in `cruising.score.*` (`ui/progress.ts`).
- **Rivals** come easy, normal or hard (`LEVELS` in `traffic.ts`, `cruising.rivals`): their pace, and how far ahead they mean to be.
- **The daily drive** is `daily(day)`: the same road and kind for everybody on a date, from a hash of it, with no server. `cruising.daily` keeps the last day driven and the run of days.
- **The career** (`CAREER`) is twelve events in order, each with a goal; `careerAfter()` moves it on when the next night's goal is met. `cruising.career` is how many are done.
- **The logbook** (`cruising.log`) adds up every drive: `bank()` in `main.ts` writes what was driven since the last time, on a pause, a finish and on leaving.
- **The garage's extras**: stripes (the bike: the rider's leathers) are `Coat.second`, wheels `Coat.rim` (car only: the bike is one baked picture); two wheel colours open
  with kilometres in the logbook. The number plate is the driver's name unless `cruising.plate` says otherwise.
- **An endless drive** sets out at a chosen hour (`HOURS`, `ahead` in `main.ts`) and with chosen weather. "Rainy nights" rains only in the dark on purpose: under a bright sky
  the puddles mirror it and the road turns to pale blots.
- **Radio**: every song is on exactly one station (`STATIONS` in `ui/tracks.ts`, a test checks); "All" is the shuffle as it was.
- **Photo mode** (`openPhoto()` in `main.ts`, from the pause menu): the drive stands still, `pose()` puts the camera on a sphere round the ride and lights it by `shot.hour`.
  Saving draws once more and reads the canvas in the same task, since the buffer is not kept.
- An M4 in macOS Low Power Mode draws the full picture at about 37 frames a second, nearly all of it the scene's own shaders at 4.9 million pixels.
  `game.quality.pin(level)` in dev holds a rung for measuring.

- **Rivals wait for a slow driver, the back of the grid soonest** (`wait` in `traffic.ts`): each slows its clock by how far it is further ahead than it means to be, the
  last two much more readily and further than the first two. Before, every rival stopped slowing at 86%, which is still faster than a careful driver, so that driver
  sat in 5th for four fifths of a race. Now they are 4th within a kilometre, 3rd by the middle and 2nd at the line; only a good drive beats the leader.
- **A brake lamp lights the road and wears a halo in the dark only** (`uTail` in `road.ts`, the sprites in `parts.ts`, both by `uNight`): by day they were a red cloud behind the ride.
- **Rain is drawn as lines one pixel wide**, whatever the screen: on a sharp picture they need their length and brightness (`buildRain`) to be seen at all.
- **The copy on claude.ai** is made by `scripts/artifact.py` (its head says how). Inside it the photo mode saves through the page's `downloads` capability,
  and hides its button for visitors who are not signed in, who cannot be given a file.

- **Six roads now**: `ridge` (Dawn Ridge, at sunrise) and `express` (Midnight Express, city at night) joined the four. A new one is its entry in `route.ts`, a card in
  `index.html`, a shot in `scripts/shots.mjs`, and a `gold` set from what the test driver has left (`game.test.ts` fails until the race is fair).
- **Any road in any light** (`LIGHTS` in `main.ts`, `cruising.light`): its own, sunrise, day, sunset or night. A wet road is then wet in the dark only, like the endless drive's rainy nights.
- **A relaxed clock** (`cruising.clock`) still counts and still adds ten seconds a gate, but never ends the race, never ticks and never turns red.
- **A first drive is coached** (`coach()` in `main.ts`): "Hold to go", then "steer left and right", each shown until it has been done and then praised. Only for a browser that
  has never been told anything (`ROOKIE` in `ui/tips.ts`), and once. Found by playing as a first-timer: doing nothing left them rolling at 16 km/h with nothing said.
- **The words are friendly**: a wreck is "Ouch! Back in a second", running out of time is "So close", every checkpoint cheers and sends up a rocket. H is a horn.
- **Life beside the road** (`scene/life.ts`): balloons by daylight, a flock of gulls on the sea side, boats with a lamp at the mast. Unlit paint, dimmed by hand with `uNight`;
  whatever is left 1.5 km behind turns up again ahead. None of it can be hit, and none of it is a goal: the endless drive stays free of those.
- **Stickers** (`STICKERS` in `ui/progress.ts`): twelve, each earned once from what the logbook says, announced by `hud.sticker()` and shown as a sheet under the logbook.
- **Three bodies for each ride** (`game/styles.ts`, `cruising.style.*`): Coupé, GT and Track for the car; Superbike, Tourer and Racer for the bike. They are the two loaded
  models with parts built in code and bolted on (`dress()` in `car-model.ts` and `bike-model.ts`: a fixed wing, splitter and skirts; canards, a roof scoop and fins; a top box,
  panniers and a screen; winglets and a seat hump), and a few of the ride's numbers multiplied (`tuned()`), so each drives a little differently. Rivals and the ghost stay stock.
  The garage's bars follow the body chosen. `game.test.ts` holds each to a race a good driver still wins. This was the answer to "more car and bike models":
- **No new loaded models.** Twice now (2026-12-25, 2026-12-28) a search found no free model of the two rides' quality that may be used in a commercial game and
  downloaded without an account. Each ride is also fitted by hand (lamps, cockpit, wheels drawn per model in `car-model.ts` and `bike-model.ts`), so a new one is a day's work, not a file.

- **The music is heard over the engine.** It was not: the song at 0.3 went through the same compressor as an engine and wind at 1, which pressed it flat at speed.
  Now the road's sounds (`world` in `ui/audio.ts`) are pressed together and the music goes round the compressor, and each has its own level
  (`audio.levels()`, the pause menu's Music and Engine & road rows, `cruising.vol.*`). Nobody has listened to the new balance but the user: ask them before retuning it.
- **Every key can be changed** (`ui/input.ts` holds the binds, `ui/binds.ts` the Controls sheet, `cruising.keys`): two keys for each control, one for a hand on the arrows and
  one for a hand on the letters. A key given to one control is taken from whatever had it. The game's own keys (Esc, P, R, M, N, Backspace, Enter, Tab) cannot be given away.
  Nothing may ask for a key by its code any more: use `boundTo(e.code)` to hear one, `keyOf(control)` to name one on screen. The bar of keys at the start of a drive is drawn from the binds.

- **"Blurry" was a flat picture, not a soft one.** At every pixel of the screen the day was still grey haze from kerb to horizon. The grade in `scene/picture.ts` now ends
  with a film curve (darks down, lights up), more colour, a harder sharpen, a deeper vignette, less of FXAA's softening and almost no blur from speed alone; the fog in
  `daylight.ts` is thinner. Check a change to any of these by eye at full size in the user's browser, by day and by night: `game.quality.pin(0)`, then a zoomed screenshot.
- **Picture: Sharp or Smooth** (pause menu, `cruising.picture`): two ladders in `scene/quality.ts`. Sharp gives up the quick beat before the picture goes soft, Smooth holds on to it for longer.
- **By day the two street lamps are not worked out** for each pixel (`litByLamps` in `shared.ts`): they are out, and lit nothing.

- **Depth first, and the sky last** (`scene3d()` in `scene/picture.ts`, `renderOrder` on the sky dome and the sea). Measured in the user's browser: the sky's clouds were
  drawn over the whole screen before anything covered them, and the dear shaders (wet road, rock, shop fronts) shaded pixels that something nearer then hid. Now every
  plainly solid mesh is drawn once without colour, then the scene for real. A frame in the night town went from about 37 ms to 20, the drive from 26-44 frames a second to 45-60.
  **What moves its own vertices must stay out of the depth pass**, or it leaves holes: the pass takes no `ShaderMaterial`, nothing transparent and nothing with `alphaTest`,
  which is also why only leaves may `sway` (`litByLamps`). A new solid material that displaces vertices needs one of those, or a rule of its own there.
- **Quiet nature**: leaves and palm fronds sway (`sway` in `litByLamps`), cloud shadows drift over land and road by day (same place, from `uNoise`), a long jump hangs in the
  air (`slow` in `advance()`), and slowing down brings up the sea and, at night, crickets (`ui/audio.ts`). The sounds were set by numbers and not listened to.

- **Three roads to cruise on** (`CRUISES` in `game/route.ts`, `cruising.cruise`): Coast (the first, still `endless`), Peaks and City, at `#car-endless-peaks` and so on.
  Each is one lap of the same 16,560 m with turns that add up to nothing, its towns clear of the join; the tests in `game.test.ts` hold every one of them to that and drive both rides round each.
- **A way home from the road**: "Main menu" in the pause menu and on both end screens is a plain link to `#top`.

- **It must run well at 30 (the user, 2026-12-29).** People on ordinary phones and laptops found the page and the game "skipping frames"; on the M4 it was made on
  nothing showed. The user: it must not need 60 to 75 frames a second, somebody with 30 to 40 has to be able to use it. What that became:
  - **An even beat, not a high number.** 45 frames on a screen of 60 come now after one refresh and now after two, and that is what was seen. There are two beats and
    nothing between (`every()` in `scene/quality.ts`): quick, 50 to 75 a second, and calm, 25 to 40. `frame()` in `main.ts` draws on the beat only. Each has rungs of
    sharpness (`LADDERS`). `fit()` measures the computer behind the curtain of every drive and picks a rung. `judge()`, once a second, goes down a rung after two seconds with more than 8% of
    the beats missed; if two rungs down the calm ladder win nothing it is not the pixels but another program, and it gives the sharpness back; after twenty good seconds it asks the chip
    (`cost(true)`) whether there is room for the rung above, for a try that fails is seen. Try a change to these rules in `quality.test.ts`, not by eye: another program on the laptop is enough to spoil a measurement.
  - **Safari's clock is ragged** on a busy phone and passed for a screen of 77 a second where there are 60, so no number of frames was enough and the picture went soft for nothing (`refreshOf()`).
  - **No 3D on the landing page without a reason** (`want` in `main.ts`): a drive chosen, a ride painted, or a `strong` chip, whose film is made once the page has loaded. Everyone
    else has photographs (`body.still`, `cruising.stills`). So whatever can be pressed on that page has to be wired above `await wanted`: the day this came in, 21 settings there did nothing until a drive was chosen. Long pieces of work are divided by `await breathe()`. While a road is being built `building` is true, and nothing may be drawn or driven.
  - **A `weak` chip** (by name: a phone, Intel, Iris, Radeon(TM), Mali, Adreno...) has no cast shadows, 850 m of scenery, coarser hills and simpler light (`simple` and `SIMPLE` in `shared.ts`:
    one cheap highlight for each lamp, no drifting cloud shadows, no bumps in the road; about a quarter less work in the night town). Lacquered paint keeps the exact light. Rivals beyond 15 m have a body of 26,000
    triangles instead of 141,000 (`far()` and `thin()`). Side by side with the full picture it is hard to tell.
  - **The number of lights may never change.** It is part of every lit shader, so the gates' own `PointLight`, which came and went with them, had forty shaders made anew at each
    change of screen with the page frozen. Turn a light down to nothing, never add, remove or hide one.
- **Trying a slow computer from this one**: in a headless Brave, answer `getParameter(37446)` with "Intel(R) UHD Graphics 620", slow the processor through CDP (`Emulation.setCPUThrottlingRate`), and let
  `game.picture.draw` draw each picture N times. An M4 is some 8 to 10 times such a chip. That was 30 even frames at 8 and at 14 times (the last at 72% sharpness), and 60 at 4. Raise N or the processor's rate, not both far:
  every repeat costs processor time too, which a real one does not pay. For the amount of work in a shader, `--use-angle=swiftshader` does all sums on the processor. Count triangles by `renderer.info`: the strips along the
  road share one index, and counting that gives three times too many. No real Windows laptop or Android phone has been measured.
- **`?stats` in the address** shows frames a second of those wanted, the worst frame of the last second, the beat, the rung, the size drawn and the chip's name. Ask a tester for a picture of it
  before tuning anything for a device that is not on the desk.

## The endless road

- It is one lap of 16,560 m whose end lies exactly where the next lap's start does: same direction, height and slope.
  It isn't a circle; each lap is `road.lap` further along the coast. `at(s)` works for any `s`.
- The scenery is built in stretches (`stretches()` in `shared.ts`). `worlds.follow()` puts each one on whichever lap is
  nearest the camera, so the road ahead is always there. The city keeps its distance and never gets nearer.
- 100 m into a lap `carryOn()` in `main.ts` moves the ride back one lap, with its trails, skids, particles and the sea's
  pattern. Anything new that stays behind in the world has to move with them.
- **Everything repeated along the road must fit 16,560 m a whole number of times** (dashes 9, lamps 92, lots 24,
  noise 2.3, 46 and 60, stones 1.15, puddles 13.8, repairs 60, drain lids 72, rock 8280 / 753), or a seam shows where the laps meet. A test lists them.
- Each road has its own world, built the first time it is needed, behind the fade.

## Driving

The user's rule: "brake means brake, stop at that place only. Left means just left, right means just right, straight means go
straight. Back arrow means reverse." So each control does one thing, on the car and the bike, and `handling.test.ts` holds it to that:

- **Keys**: Up gas, Down reverse (it slows to a stop first), Left and Right, Space brake, Shift nitro, X drift (on the bike without
  steering, a wheelie). WASD too, with J drift and K nitro for the other hand; the key bar shows the letters of whoever drives that way (`body.wasd`).
  Backspace turns round, only when facing the wrong way. Gamepad: triggers gas and brake, left shoulder or D-pad down reverse, A nitro, X, B or right shoulder drift.
- **The brake** only slows, holds at zero, on a slope as well, and never starts a slide or backs up. Braking or backing ends a slide at once: a sliding tyre brakes at a fifth.
- **Let go and it stops** (`DRAGS.engine`, `DRAGS.back`): from 100 km/h in 4.5 s and 62 m, from full reverse in 0.9 s. With a real engine's braking it rolled for 10 s, and players said that it would not stop.
- **No key: straight on, and a bend pushes it wide.** On a straight it lines itself up with the road. In a bend its weight stays in the bend and it runs
  towards the outer rail, faster the more of its grip the bend needs (`HANDS.wide`), so nobody gets round without steering. Going dead
  straight instead was tried and felt unbalanced: at 275 km/h the road turned away from under it in under a second, people jabbed at the keys, the bike
  flopped from side to side and hit the rails at up to 40 m/s. Steering for the driver was tried too, and felt like not being obeyed. This is the middle.
- **A held key takes the bend.** `asked()` turns the key into a turn rate: the bend's own, plus a gentle move to that side (`HANDS.tuck`) until it settles in
  the inside lane, or on a straight a change of lane (`HANDS.across`). Slides go through it too. The autopilot solves the same function for
  its steering, so rivals and test drivers follow any change by themselves.
- **It leans in once and stays there.** It sees the bend `HANDS.ahead` seconds early, aims more softly in bends, and the bike rolls at most
  `HANDS.flick` rad/s. Reacting late and correcting hard made it rock five times in one bend.
- **Standing still, steering turns the front wheels only.** At a walk it turns in a circle of 7 m, 11 m backing up. Turned right round, it
  drives back the way it came.

Under that, simple physics (`vehicle.ts`, numbers in `rides.ts`):

- **Air** pushes back with the square of speed (`drag()`), and top speed is where the engine runs out against it. Downforce adds grip with the square of speed.
  Braking raises the car's wing, which adds drag. Behind a rival there is less of it.
- **Grip is shared.** Turning takes from the engine's push, hard braking takes from turning, banking gives some back.
- **Too fast for a bend**, sliding or not, it runs wide with the tyres squealing while stability control brakes (`DRAGS.stability`), so a held key gets
  round nearly every bend flat out, slower in the tight ones, and only the tightest want the brake. A slide keeps its speed there.
- **The nose leads into the bend.** The camera must turn after the ride, not before it: it once looked far down the road, turned first, and
  every ride seemed to point out of the bend. In a bend it also stays right behind the ride (`BEND_FOLLOW`).
- **The rail leads it round** (`v.yaw = e.k * u`). With the turning set to nothing on every touch, a ride stuck to the rail for seconds with the key held.
  A rider leaning towards the rail reaches it before the wheels do (`reach()`).

And the fun:

- **Drift**: X while steering. It holds `ride.slide` times what grip can, keeps its speed and fills the nitro.
- **Nitro**: Shift. A second press while the tank is inside the bright band makes a perfect burn. Filled by drifts, jumps,
  wheelies, slipstream and the blue cells. A car with nitro lit knocks others flying; a bike never can.
- **The bike turns because it leans**: the turn follows `lean`, so it falls into the bend first and rolls through upright
  when flicked from side to side.
- **Crests** (`jumps` of a road) leave the ground at speed, with blue arrows on the road before them. `FALL` is 15, so a jump is a moment, not a wait.
- **Calm hands** (`HANDS`, `LEANS`). Colleagues of the user found both rides far too twitchy: a tap threw the bike to 40 degrees and
  letting go whipped it over to the other side. A key is all or nothing, so the game plays the hands: the wheel takes a moment to turn, lets go
  more slowly in a bend, and crosses over quickly. A tap moves it under half a metre, a quarter second about one, leaning under 25 degrees.
  The pause menu's Handling (`FEEL` in `main.ts`, `cruising.handling`) scales it.
- **Rivals stay in the race.** Each has a `hold`, the metres it wants to be ahead of you at the start and at the finish, and
  its clock runs faster or slower (`rush`) to get there, so there is somebody within 80 m nearly all the time. Without traffic
  there is no luck left in a race: these numbers alone decide who wins, and a good drive should.
- **Rivals keep off your doors.** Beside you they stay on their own side with a gap, or drop back where the road leaves none. Leant on, they
  give way (`touch()`) and you keep your line. They once avoided only traffic, so with the roads open they ground along the player for hundreds
  of metres, and every frame of it turned the player.
- **Whatever you hit flies ahead and aside** (`knock()`, `flung`), never up into the view. Rivals and traffic also fade out within
  a few metres of the lens. Before that, wrecks covered the screen for a second at a time.
- A crash costs about 1.5 s, then `recover()` puts you back rolling and untouchable for two seconds.
- **Small touches**: the exhaust pops with a flame on a change up and on lifting off (`flames()`), the car's turbo lets go on a change up, a tunnel echoes, tyres throw up spray in the rain,
  and a car you miss head-on leans on its horn.
- Things to tell the player go into `v.news`; `tell()` in `main.ts` turns them into callouts, sound, shake and rumble.
- **Studs are pace notes** for someone who slides: dark when your speed suits the road, amber when the bend wants a slide,
  red when even a slide isn't enough. The shader compares `aPace` (car, bike) with `uPace`.

`handling.test.ts` holds the controls to their word and the feel to keep: how fast it answers, how little a tap and a press throw it over, letting go in a bend, one steady lean, a flick, slides, nitro, jumps, rails.
`game.test.ts` plays whole races as a person on keys, among rivals: a good one is won, a first try can beat
the clock but not win, a timid one runs out of time.

## Traps

- **Inside a hidden parent say `visibility: inherit`, never `visible`.** A child that is visible by itself stays there for the finger, unseen: the Drive button of the loading page lay over the arrows (and, with tilt, over the
  brake) through everybody's first drive on a phone (2026-12-29). Looking at pictures showed nothing; `scripts/firstdrive.mjs` asks what lies under the thumb.

- **From the bike's nose the headlamp's fog cone is off** (`aimHeadlights(model, 0)`): the camera sits inside it, and where the cone cut the road there was a dark ring.

- **A world that is left is thrown away** (`use()` in `world.ts`), all but the coast's. Whatever is added to one must be freed there too: points of light once were not, since they are no `Mesh`,
  and every change of road left some behind. Watch `game.renderer.info.memory` while switching roads; it must come to rest.
- **`photos.mjs` must use the game's own functions** (`game.at`, `game.place`). Loaded as modules of its own, Vite served them afresh after an edit, with a road of their own, and the photographs showed the sea.
- **Measure speed on a quiet computer,** and against the previous version, turn by turn. With other apps busy the same build fell from 60 to 54 frames a second.

- **Shaders must be built for the buffer the scene is drawn into.** Three builds a different one for the screen, so
  `compileAsync` with no render target set prepared 44 shaders nobody used and the first race began with 7 seconds of black
  and seven freezes. Always go through `warmUp()`. It only shows on a first visit: macOS keeps built shaders, so to test it,
  run a copy of the browser under a new file name. Anything that first appears mid-race must be drawn once behind the fade too.
- **The end screens appear while Space is still held,** and their button has the focus. `stray` in `main.ts` keeps
  that key from pressing Restart; without it a win was never seen.
- **The map shrinks seven kilometres to a hand's height.** Its lines and dots use `non-scaling-stroke`, with widths in
  pixels. Sizes in map units came out one pixel wide.
- **Safari cuts a CSS `filter` off at the element's box,** even with `overflow: visible`. The map has padding for that.
- **Safari ignores a canvas's `filter`.** The ride's soft shadow was a hard slab there. Blur with `shadowBlur` (twice the pixels).
- **Check a phone at 360 x 640, 667 x 331 and 800 x 280 too.** Browsers' bars leave far less than the phone's own size. In real
  iPhone Safari: `xcrun simctl openurl <device> http://localhost:5174`, one simulator at a time, or this Mac chokes and
  WebGL fails with "3D graphics switched off".
- **Browser tests meet the page before a first drive.** Set `localStorage['cruising.tips'] = '{"brief":1}'` before the page loads. While it waits, `body[data-state]` still says `landing`; ask for the classes `waiting` and `ready`.
- **Don't slim the car's outer skin.** Below 80% of its triangles the window and sill edges turn jagged. Slim the cabin
  and wheels instead.
- **Glossy paint blows out to white** under the environment's moon and the lamps. `litByLamps()` caps the lamp shine on
  rides and the moon in `parts.ts` is dimmed for the same reason; check the bike's tail and the car's roof after changes.
- **Only two corner buttons fit beside the clock on a narrow phone,** so music and sound hide there during a race.
- **Tune with key taps, not with the smooth autopilot,** and with clumsy ones: late, too long, sometimes the wrong key. Skilled test players hid how twitchy it was. A car the autopilot drives well can weave from rail to rail
  under a person's on/off keys. `play()` in `game.test.ts` is that person.
- **An upright phone shows only a few metres of road.** The camera stands further back there and `keepInView()` turns it to
  keep the ride in the picture. It must run after the camera's roll, which swings a leaning bike sideways;
  check any camera change at 360 x 800 as well.
- **The chase camera must not follow the ride sideways one for one.** It once did, the car sat still mid-screen and
  the left and right keys looked broken. The camera copies most of the movement (`FOLLOW`) and looks along the road.
  `scene/camera.test.ts` guards it.
- **Arrow keys are claimed only during a race** (`buildInput`'s `racing`), so they still scroll the landing page. A tap
  shorter than a frame is kept until it has been read.
- **Street lamps are not Three lights.** `litByLamps()` patches a material so each fragment evaluates only the
  two lamps either side of its own arc length. New roadside geometry needs an `aS` attribute (`sweep` and
  `scatter` add it) and a `litByLamps` material, or lamps won't touch it.
- **Bump maps finer than a pixel sparkle as white dashes.** `litByLamps()` fades them out with distance.
- **Custom materials need their own `customProgramCacheKey`.** Three caches programs by the source text of
  `onBeforeCompile`, so two materials sharing a hook silently share one shader.
- **Clamp varyings in every shader that glows.** On the antialiased edge of a sliver they run far past 0 to 1. A rail's glow on rock reached 60,000 that way and whitened half the screen. One such pixel in the
  nitro flame bloomed over the whole screen for a frame, which only showed when every frame of a drive was measured.
- **Lights and pickups must fade within a few metres of the camera,** or passing one fills the screen.
- **Headless Chrome 159 closes itself after half a minute.** Give Playwright its own Chromium for anything longer
  (`CHROME=/path node scripts/photos.mjs`).
- **Never `pow()` a value that can go negative in GLSL.** It works on Apple GPUs and is NaN on many phones,
  where it shows as black specks that bloom smears. Use `sq()` or clamp first.
- **Judge the picture as the user has it: a Retina window (dpr 2), battery saver on and off, in their real browser.** They called it "too much blurred" while every test here looked sharp: the saver drew 47%
  of the pixels, the slow-computer guard took loading for slowness and shrank the rest, and the tests ran at dpr 1 with the saver off. A headless browser also hides what showing a
  frame costs. Look at `game.view.width` against `innerWidth * devicePixelRatio` after half a minute of driving. A second tab with the game, or a fanless Mac that has been measured hot, slows everything.
- **Only the scene target is multisampled.** Any full-screen pass on a multisampled target pays for it.
- **What the paint mirrors must be thin lines on dark** (`reflections()` in `parts.ts`). Blocks of colour smear into pastel patches on the bonnet.
- **Bend radius must stay above 25 m, and above 80 m on the driven roads.** Tighter than 25 and the cliff cross-sections fold through each other. A test guards it.
- **Changing the route, the traffic or a ride's numbers changes the difficulty.** The tests in `game.test.ts` say how; move
  the gates in `route.ts` to rebalance.
- **A screen's button can't take focus while its section is `visibility: hidden`,** so sections must become
  visible with no delay or Enter stops working on the end screens.
- **Never clip the element an `IntersectionObserver` watches.** The story's photographs were clipped to nothing on the watched frame itself, so whoever jumped down the page and scrolled back up found black
  holes. The picture inside is clipped instead.
- **The town's cliff is a flat violet wall from high up.** Aim photographs out to sea, not across the bay at it.
- **Don't edit source while photos are being taken.** Vite reloads the page and the run dies quietly. Check that every
  name was printed.
- **Judge the game by playing it, a second at a time, as a demanding kid would.** Stills from an autopilot looked fine while real
  play was dark, empty and blocked by wrecks.
- **Neon washes out fast.** Emissive strength, bloom (.2), exposure and sky were balanced together; raise one and the
  city turns to fog. The headlights are held down on rock and road (`soak`, `glare`) or they burn a white oval into it. Hold them down with a curve, not `min()`, which leaves flat grey plates.
- **`ShaderPass` copies its uniforms,** textures too. Set a texture on `pass.uniforms` after making the pass, or the screen is black.
- **Lines where a noise crosses a value look like worms.** Cracks in road and rock were drawn that way twice, and twice removed.
- **Keep dark fades off the moon.** Veiled, it turns into a flat grey disc. Fade the edges and the headline's side.
