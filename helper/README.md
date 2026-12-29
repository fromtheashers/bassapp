# Home helper

This program runs on your home computer and does what the website can't: it fetches a song's audio, separates the bass, finds the bass notes and sends everything to your browser.

The helper holds audio in memory only and never saves it on this computer; the site keeps each song's finished sound in its own private storage. The 3 most recent songs stay ready; older ones are dropped, and so are all of them when the helper restarts.

It can run on the same computer as guitar-app's helper. It has its own folder, start-up entry and password, and doesn't touch guitar-app's.

## Before you start

- **Your site's address**, such as `https://bassline.your-name.workers.dev`.
- **A Windows computer, or a Mac with an Apple chip (M1 or newer).** An NVIDIA graphics card makes preparing a song much faster, but isn't needed. Cards older than the RTX and GTX 16 series aren't supported, so those computers use the processor.
- **About 10 GB of free disk space** and a good internet connection. Set-up can take half an hour, mostly downloads.

## Set up on Windows

1. Open the project's page on GitHub, click the green **Code** button, then **Download ZIP**.
2. Open your Downloads folder, right-click the ZIP file and choose **Extract All**, then **Extract**.
3. In the folder that opens, go into `bassapp-main` and then `helper`. You should see `setup.ps1` and `helper.mjs`.
4. Click the address bar at the top of that window, type `powershell` and press **Enter**. A blue or black window opens.
5. Type this with your own site's address, then press **Enter**:

   ```
   powershell -ExecutionPolicy Bypass -File setup.ps1 -Site https://bassline.your-name.workers.dev
   ```

6. Wait. It counts from "1 of 7" to "7 of 7". If Windows asks whether to allow Node.js or Python to install, click **Yes**.
7. At the end you should see **Done. The helper is installed and running**, and Notepad opens with a password under the word `HELPER_TOKEN`.
8. A second window stays open: that is the helper. Minimise it. Closing it stops the helper.
9. Carry on with "Give the site the password" below.

## Set up on a Mac

1. Open the project's page on GitHub, click the green **Code** button, then **Download ZIP**.
2. Open your Downloads folder. If you see a ZIP file rather than a folder called `bassapp-main`, double-click it.
3. Open the **Terminal** app (press Command and Space, type `Terminal`, press **Return**).
4. Type `cd ` (with a space after it), drag the `helper` folder from inside `bassapp-main` onto the Terminal window, then press **Return**.
5. Type this with your own site's address, then press **Return**:

   ```
   bash setup.sh https://bassline.your-name.workers.dev
   ```

6. Wait. It counts from "1 of 7" to "7 of 7".
7. At the end you should see **Done. The helper is installed and running**, and TextEdit opens with a password under the word `HELPER_TOKEN`. macOS may also say that a background item was added; that is the helper.
8. Carry on with "Give the site the password" below.

## Give the site the password

You only do this once.

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com), open **Workers & Pages** and click the bass app.
2. Open **Settings**, find **Variables and Secrets** and click **Add**.
3. Choose the type **Secret**. For the name, type `HELPER_TOKEN`. For the value, paste the long password from the text file (only the password, not the word above it).
4. Click **Deploy** or **Save**.
5. Within a minute or two, the site should show that the helper is connected.

Keep the password to yourself. Anyone who has it can use your helper.

## Check it is running

Open [http://127.0.0.1:47331](http://127.0.0.1:47331) in a browser on the helper's computer. The page should say `ok`.

If it says `ok` but the site can't see the helper, read the helper's messages: in its window on Windows, or in `helper.log` on a Mac (in Finder choose **Go**, **Go to Folder**, and enter `~/Library/Application Support/BassAppHelper`).

| Message | What to do |
|---|---|
| The site rejected the helper password | Repeat "Give the site the password". |
| Can't reach the site, will try again | Check the internet connection, and that you gave set-up the right address. To correct it, run set-up again. |
| The tunnel stopped | Nothing: it starts again by itself, with a new address. |
| The helper is already running | Nothing: another copy is already doing the work. |

If the page doesn't open, start the helper:

- **Windows:** open the Start menu, type `powershell`, press **Enter**, then run `Start-ScheduledTask -TaskName BassAppHelper`
- **Mac:** in Terminal, run `launchctl kickstart gui/$(id -u)/com.bassapp.helper`

The computer must be on, awake and signed in for the site to play songs.

## Update it

Do this when songs from YouTube stop working: YouTube changes often, and an update usually fixes it.

Download the project again and repeat the set-up steps for your computer. The password stays the same, so there is nothing to change on the site.

## Stop it

- **Windows:** in PowerShell, run `Stop-ScheduledTask -TaskName BassAppHelper`. It starts again when you next sign in. To prevent that, run `Disable-ScheduledTask -TaskName BassAppHelper` (and `Enable-ScheduledTask` to undo it).
- **Mac:** in Terminal, run `launchctl bootout gui/$(id -u)/com.bassapp.helper`. It starts again when you next sign in.

## Remove it

**Windows:** in PowerShell, run these lines one at a time. The last one deletes the helper's folder.

```
Stop-ScheduledTask -TaskName BassAppHelper
Unregister-ScheduledTask -TaskName BassAppHelper -Confirm:$false
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\BassAppHelper"
```

If it says a file is in use, wait a minute and run the last line again.

**Mac:** in Terminal, run these lines one at a time.

```
launchctl bootout gui/$(id -u)/com.bassapp.helper
rm ~/Library/LaunchAgents/com.bassapp.helper.plist
rm -rf ~/Library/"Application Support"/BassAppHelper
```

Then delete `HELPER_TOKEN` from the site's settings in Cloudflare. Node.js and Python stay installed on Windows, because other programs may use them.

## For developers

- `helper.mjs`: the server, passes, queue, yt-dlp, video details and tunnel. No npm packages.
- `bassworker/`: `decode.py` (PyAV, from memory), `separate.py` (Demucs), `tracks.py` (output files), `notes.py` (note detection).
- Settings in `config.json` next to `helper.mjs`: `site` and `token`, plus optional `port`, `publicUrl`, `python`, `cloudflared`, `ytdlp` and `models`.
- Tests, from the project's top folder: `node --test helper/test/` and `helper/.venv/bin/python -m pytest helper`. Add `-m real` to the second to run real separation; it needs the models, which `python -m bassworker download-models` fetches (about 400 MB).
- When changing the torch version, check the CUDA build in `setup.ps1` against the table in [pytorch/RELEASE.md](https://github.com/pytorch/pytorch/blob/main/RELEASE.md).
