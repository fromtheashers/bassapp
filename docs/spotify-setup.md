# Spotify setup

Spotify gives the app song search, titles, artists and artwork. It does not give the app any audio: that comes from YouTube, as in guitar-app. This step is optional, because a YouTube link already fills in the title and artist.

Do step 4 after the site is deployed (see the [README](../README.md)).

I couldn't open Spotify's site from the build environment, so these steps come from search results of its official pages. A button may be named slightly differently.

## What you need
- A Spotify **Premium** account. Spotify requires it for the person who owns the app.

## Step 1: Create the Spotify app
1. Open https://developer.spotify.com/dashboard in your browser.
2. Log in with your Premium account.
3. If asked, read and accept the Developer Terms. New terms take effect on 7 January 2027.
4. Click **Create app**.

## Step 2: Fill in the form
1. **App name:** `Bass practice`
2. **App description:** `Personal bass practice app`
3. **Redirect URI:** `http://127.0.0.1:3000/callback`, then click **Add**. Don't use `localhost`: Spotify rejects it. The form asks for this address, but the app won't use it.
4. If asked which APIs you will use, tick **Web API** only.
5. Tick the box to accept the terms, then click **Save**.

## Step 3: Find your two keys
1. Open the app you just made and go to **Settings**.
2. Copy the **Client ID** somewhere safe.
3. Click **View client secret** and copy that too.
4. Treat the secret like a password. Don't paste it into a chat, an email or GitHub.

## Step 4: Add the keys to the site
1. Open https://dash.cloudflare.com and log in.
2. Go to **Workers & Pages** and open the bass app.
3. Open **Settings**, then **Variables and Secrets**.
4. Add a secret named `SPOTIFY_CLIENT_ID` and paste your Client ID.
5. Add a second secret named `SPOTIFY_CLIENT_SECRET` and paste your client secret.
6. Click **Deploy** to save.
7. Open the site and click **Add song**, then **Find the title, artist and artwork on Spotify (optional)**. Type a song you know and click **Search**. Results with artwork mean it works.

If you prefer the terminal, open one in the project folder and run these two lines instead of steps 1 to 6. Paste each key when asked.

```
npx wrangler secret put SPOTIFY_CLIENT_ID
npx wrangler secret put SPOTIFY_CLIENT_SECRET
```

## If it doesn't work
- **"Spotify didn't accept the site's keys":** one of the keys was copied wrongly. Repeat steps 3 and 4.
- **"Spotify search didn't work":** check that Premium is active on the account that owns the Spotify app.
- **Secret leaked:** in the app's Settings on Spotify, create a new client secret, then update the secret in Cloudflare.

## Why Spotify can't supply the audio
- Its [Developer Terms](https://developer.spotify.com/terms) bar apps from making permanent copies of its music.
- Its [Developer Policy](https://developer.spotify.com/policy) bars feeding its content into AI models, which is how bass removal works, and bars syncing its recordings to visuals.
