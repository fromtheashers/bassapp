# Bassline

A private website for learning songs on bass guitar. Paste a YouTube link or choose a song file, and it works out the bass notes, chords, beats and sections, so you can practise with the bass left in, taken out or on its own.

It has three parts:

- **The website**, on Cloudflare's free plan. One passcode opens it. It stores your song list, charts and notes, and each song's sound in private storage (Cloudflare R2). The app stops saving before the free 10 GB is used up, so storage costs nothing.
- **The home helper**, a program on your own computer. It gets the audio and separates the bass. It must be running to add a song, and the first time each song is opened. After that the song plays without it.
- **Spotify search** (optional), which fills in titles, artists and artwork.

Use it for your own private practice. Don't put songs, audio files, passwords or keys into this repository: it is public.

## 1. Put the website online

You do this once, on your own computer.

### What to install first

1. Go to [nodejs.org](https://nodejs.org), download the **LTS** version and install it, accepting the defaults.
2. Open the project's page on GitHub, click the green **Code** button, then **Download ZIP**.
3. Unzip it (Windows: right-click the file, **Extract All**. Mac: double-click it). You should get a folder called `bassapp-main`.
4. Open a terminal in that folder:
   - **Windows:** open the `bassapp-main` folder, click the address bar, type `powershell` and press **Enter**.
   - **Mac:** open **Terminal** (Command and Space, type `Terminal`, press **Return**), type `cd ` with a space, drag the `bassapp-main` folder onto the window and press **Return**.
5. Type `npm install` and press **Enter**. It takes a minute or two and ends with a line such as `added 300 packages`.

### Make a Cloudflare account

1. Go to [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up), enter your email and a password, and sign up.
2. Open the email Cloudflare sends you and click the link to confirm your address.

### Deploy

1. In the terminal, run `npx wrangler login`. Your browser opens. Click **Allow**. The terminal should say `Successfully logged in`.
2. Run `npm run deploy`. It builds the site, uploads it and sets up its database. Along the way it may ask:
   - to register a `workers.dev` subdomain: answer `y` and choose a name. It becomes part of your site's address.
   - `About to apply 1 migration(s) ... continue?`: answer `y`.
3. Near the middle of the output is your site's address, like `https://bassline.your-name.workers.dev`. Write it down.

**Your own copy?** Before step 2, delete the `"database_id": "…",` part of `wrangler.jsonc`. It belongs to the original site. The first deploy creates your own database and adds its ID there. Also turn on **R2** in the Cloudflare dashboard, then run `npx wrangler r2 bucket create bassline-sounds` before the first deploy.

Open the address. It says the site isn't set up yet, because it has no passcode. A brand new `workers.dev` address can take a few minutes to start working.

### Set the passwords

Run these after the first deploy (the site has to exist first). Each one asks you to paste or type a value, which is not shown as you type, then press **Enter**. It should answer `Success!`.

1. `npx wrangler secret put SITE_PASSCODE` — the passcode you type to open the site. Choose something long that others can't guess, such as four unrelated words.
2. `npx wrangler secret put SESSION_SECRET` — optional. A long random string that protects the sign-in. To make one, run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and paste the result.

The third password, `HELPER_TOKEN`, is made for you when you set up the helper (next section).

Now open your site, type the passcode and click **Sign in**. You should see **Songs** with **No songs yet**.

To change a password later, run the same command again. Changing the passcode signs everyone out.

## 2. Set up the home helper

Follow [helper/README.md](helper/README.md) from start to finish, giving it your site's address. It ends by having you add `HELPER_TOKEN` to the site.

When it works, the note "Your home computer's helper is off" disappears from the site. Then click **Add song**, paste a YouTube link and click **Prepare song**. You should see each step with its progress, and then the song opens. The first one can take longer.

## 3. Spotify search (optional)

Follow [docs/spotify-setup.md](docs/spotify-setup.md). Without it, everything else still works.

## 4. Update and back up

### Automatic updates

The live site is connected to GitHub: every push to `main` builds and deploys it. In Cloudflare, open the **bassline** Worker, then **Settings**, then **Build** to see the settings: branch `main`, build command `npm run build`, deploy command `npx wrangler deploy`.

This doesn't change the database. When a push adds a file to `migrations/`, first run `npx wrangler d1 migrations apply DB --remote` in the project folder.

### Update the site by hand

1. Download the project again (section 1, "What to install first", steps 2 to 4).
2. Run `npm install`, then `npm run deploy`. If it says you are not logged in, run `npx wrangler login` first.

Your songs and passwords stay as they are. Update the helper too, as its guide describes.

### Back up your songs

In the project folder, run:

```
npx wrangler d1 export DB --remote --table=songs --no-schema --output=../bass-songs-backup.sql
```

The file `bass-songs-backup.sql` appears next to the project folder. It holds titles, charts and notes, not audio. Keep it somewhere private, and use a new name each time if you want to keep older copies.

To put songs back into an empty song list, run:

```
npx wrangler d1 execute DB --remote --file=../bass-songs-backup.sql
```

A song that is still in the list makes this stop with a `UNIQUE constraint` error.

A song added from a file remembers only a fingerprint of that file. Keep your song files: the helper asks for them again after it restarts.

## 5. Run it on your own computer

This is for trying changes before deploying them. It uses a separate, empty song list.

1. In the project folder, run `npm install`.
2. Copy `.dev.vars.example` to a new file called `.dev.vars` (Mac: `cp .dev.vars.example .dev.vars`. Windows: `copy .dev.vars.example .dev.vars`).
3. Open `.dev.vars` in a text editor and type a passcode after `SITE_PASSCODE=`. Save.
4. Run `npm run db:local`, and answer `y` if asked.
5. Run `npm run dev` and open the address it prints, usually [localhost:5173](http://localhost:5173).
6. To stop, press **Ctrl** and **C** in the terminal.

Adding songs doesn't work here: the site only accepts a helper with an `https` address, and your helper is set up for the live site.

Checks: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## If something goes wrong

| What you see | What to do |
|---|---|
| `This site isn't set up yet` | Set `SITE_PASSCODE` (section 1). |
| `The database isn't set up yet` | Run `npm run deploy` again and answer `y` to the migration question. |
| `Too many wrong passcodes` | Wait 15 minutes. |
| The helper is off | See [helper/README.md](helper/README.md), "Check it is running". |
| No sound on a phone | Wait until the Play button stops saying "Loading", turn the volume up while the song plays, and check it isn't sent to a Bluetooth speaker. On an iPhone, also try turning silent mode off. |
| A YouTube song won't prepare | Update the helper, or choose a song file instead. |
