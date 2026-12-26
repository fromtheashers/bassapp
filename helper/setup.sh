#!/bin/bash
# Sets up (or updates) the bass app's home helper on a Mac with an Apple chip.
# Run in Terminal:  bash setup.sh https://your-site.workers.dev
# Safe to run again: it updates everything and keeps the password.
set -euo pipefail

name="com.bassapp.helper"
dir="$HOME/Library/Application Support/BassAppHelper"
agent="$HOME/Library/LaunchAgents/$name.plist"
here="$(cd "$(dirname "$0")" && pwd)"
site="${1:-}"
site="${site%/}"

stop() { printf '\n%s\n' "$1" >&2; exit 1; }
step() { printf '\n%s\n' "$1"; }
get() { curl --fail --location --silent --show-error --retry 3 --output "$2" "$1"; }

[[ "$site" =~ ^https://[^/[:space:]\"\\]+$ ]] || stop "Add your site's address, like this:  bash setup.sh https://your-site.workers.dev"
[[ "$here" != "$dir" ]] || stop "Run this from the folder you downloaded, not from $dir"
[[ "$(uname -s)" == Darwin ]] || stop "This script is for a Mac. On Windows, use setup.ps1."
[[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" == 1 ]] || stop "This Mac has an Intel chip, and the separation software no longer supports those. Use a Mac with an Apple chip (M1 or newer) or a Windows computer."

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$dir" "$HOME/Library/LaunchAgents"

step "1 of 7: Looking for Node.js and Python 3.13"
new_enough() { [[ -x "$1" ]] && "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; }
node=""
for n in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node "$dir/node/bin/node"; do
  if [[ -n "$n" ]] && new_enough "$n"; then node="$n"; break; fi
done
if [[ -z "$node" ]]; then
  echo "Getting Node.js from nodejs.org..."
  list="https://nodejs.org/dist/latest-v22.x"
  get "$list/SHASUMS256.txt" "$work/sums"
  file="$(awk '/darwin-arm64\.tar\.gz$/ {print $2}' "$work/sums")"
  get "$list/$file" "$work/$file"
  (cd "$work" && grep " $file\$" sums | shasum -a 256 -c - >/dev/null) || stop "The Node.js download was damaged. Run this again."
  rm -rf "$dir/node"
  mkdir -p "$dir/node"
  tar -xzf "$work/$file" -C "$dir/node" --strip-components 1
  node="$dir/node/bin/node"
fi

is_313() { [[ -x "$1" ]] && "$1" -c 'import sys; sys.exit(sys.version_info[:2] != (3, 13))' 2>/dev/null; }
python=""
for p in "$(command -v python3.13 || true)" /opt/homebrew/bin/python3.13 /usr/local/bin/python3.13 /Library/Frameworks/Python.framework/Versions/3.13/bin/python3.13; do
  if [[ -n "$p" ]] && is_313 "$p"; then python="$p"; break; fi
done
if [[ -z "$python" ]]; then
  echo "Getting Python 3.13 with uv..."
  get "https://github.com/astral-sh/uv/releases/latest/download/uv-aarch64-apple-darwin.tar.gz" "$work/uv.tar.gz"
  tar -xzf "$work/uv.tar.gz" -C "$work" --strip-components 1
  export UV_PYTHON_INSTALL_DIR="$dir/python"
  "$work/uv" python install --no-bin 3.13
  python="$("$work/uv" python find --managed-python 3.13)"
fi
echo "Node: $node"
echo "Python: $python"

step "2 of 7: Copying the helper to $dir"
launchctl bootout "gui/$(id -u)/$name" 2>/dev/null || true
cp "$here/helper.mjs" "$here/requirements.txt" "$dir/"
rm -rf "$dir/bassworker"
cp -R "$here/bassworker" "$dir/bassworker"

step "3 of 7: Getting yt-dlp and cloudflared"
get "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos" "$work/yt-dlp"
get "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz" "$work/cloudflared.tgz"
tar -xzf "$work/cloudflared.tgz" -C "$work"
chmod +x "$work/yt-dlp" "$work/cloudflared"
mv -f "$work/yt-dlp" "$work/cloudflared" "$dir/"

step "4 of 7: Installing the audio programs (this takes a few minutes)"
venv="$dir/.venv"
is_313 "$venv/bin/python" || { rm -rf "$venv"; "$python" -m venv "$venv"; }
"$venv/bin/python" -m pip install --quiet --upgrade pip
"$venv/bin/python" -m pip install -r "$dir/requirements.txt"

step "5 of 7: Getting the separation models"
(cd "$dir" && TORCH_HOME="$dir/models" HF_HOME="$dir/models/hf" "$venv/bin/python" -m bassworker download-models)

step "6 of 7: Saving the settings"
# A random password shared with the site. Keep the existing one if set up before.
(umask 077 && "$node" -e '
  const fs = require("node:fs");
  const [dir, site] = process.argv.slice(1);
  const file = `${dir}/config.json`;
  const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  config.site = site;
  config.token ||= require("node:crypto").randomBytes(32).toString("hex");
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
  fs.writeFileSync(`${dir}/HELPER_TOKEN.txt`, `HELPER_TOKEN\n\n${config.token}\n`);
' "$dir" "$site")

step "7 of 7: Starting the helper, now and at every sign-in"
cat > "$agent" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$name</string>
  <key>ProgramArguments</key>
  <array><string>$node</string><string>$dir/helper.mjs</string></array>
  <key>WorkingDirectory</key><string>$dir</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$dir/helper.log</string>
  <key>StandardErrorPath</key><string>$dir/helper.log</string>
</dict>
</plist>
PLIST
# A copy that was just stopped can take a moment to go.
for _ in 1 2 3 4 5; do
  launchctl bootstrap "gui/$(id -u)" "$agent" 2>/dev/null && break
  sleep 2
done

port="$("$node" -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).port ?? 47331' "$dir/config.json")"
running=""
for _ in $(seq 20); do
  sleep 1
  if [[ "$(curl --silent "http://127.0.0.1:$port/" || true)" == ok ]]; then running=1; break; fi
done
open -e "$dir/HELPER_TOKEN.txt"
if [[ -n "$running" ]]; then
  printf '\nDone. The helper is installed and running from %s\n' "$dir"
else
  printf '\nInstalled in %s, but the helper is not answering yet. See "Check it is running" in README.md.\n' "$dir"
fi
