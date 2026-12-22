# Use OpenBUA with a bot

Open a bot's chat, choose a model that can run workspace commands, and choose where it should browse. You can switch back to the mini-desktop at any time.

## Use a private browser on Windows

On the server PC, install full Playwright Chromium with `pnpm exec playwright-core install chromium` from the BUABot server package. In the OpenBUA checkout, run `npm ci`, `npm run build` and `npm run install:private-browser`. Restart the bot browser after updating OpenBUA.

Stop the current desktop, edit the bot, choose **Mini-Desktop → Private browser**, save and start it. Existing Windows host bots use this mode too. Each bot has its own Chromium profile. Choose **Take Control**, sign in inside the preview, then choose **Hand Back**. **Stop** closes the browser and keeps its profile for next time. This mode runs without WSL and cannot open native Windows apps or reuse your personal browser session.

Use **Files** to choose a file for an upload field. The bot can also find recent files in Downloads, Desktop or its workspace on the server PC. Tell it which file and site to use. It can package an unpacked extension folder as a ZIP in its workspace. Check the destination and contents before publishing. A private browser separates windows and logins, but the bot still has access to local files through its workspace tools.

For a shared Chrome session instead, switch away from Private browser before pairing. Paired Chrome windows can appear on your desktop.

## Use your signed-in Chrome

1. Build [OpenBUA](https://github.com/AliSharjeell/OpenBUA) with `npm ci` and `npm run build`. In `chrome://extensions`, enable Developer mode and load the unpacked `dist` folder. Reload an existing unpacked installation after rebuilding.
2. On the computer running the BUA Bots server, select **Connections → Get pairing code → Copy** in the bot's computer panel.
3. In the extension, open **Settings → MCP**, paste the code and choose **Open bot window**. Open a web page in the new window. The bot panel previews the active page. The pinned OpenBUA tab shows recent tool activity.
4. Repeat with a separate code for each bot. Leave unrelated tabs outside those windows. Choose **Return to mini-desktop** to revoke access or **Replace pairing** to issue a fresh code. Pair again after restarting the server.

The new window uses your current Chrome profile. Your accounts stay signed in without a password or cookie transfer. A bot can read and change information in those accounts. Separate windows share the profile's login state. For stronger separation use the mini-desktop or a separate Chrome profile.

## Use a mini-desktop

Set up agent-gui-terminal with the launcher from this checkout. In the OpenBUA checkout, build the extension as above. Then run `bash scripts/install-desktop.sh` on the Linux x64 host, or `wsl -d Ubuntu -- bash scripts/install-desktop.sh` in PowerShell for Ubuntu in WSL. The installer needs Node 18+, curl, Python 3 and the libraries Chrome uses on Linux.

After updating an older desktop service, restart it when your sessions are idle. Start the bot's Chrome desktop and look for the pinned OpenBUA tab. Each bot reuses its own Chrome profile between starts. First-time sign-in happens inside that bot's browser.

If the desktop is visible but Workflows cannot connect, check the pinned tab. A running desktop may have launched regular Chrome without OpenBUA. Save your work before restarting the desktop. If the service itself is unreachable, check `pnpm run agui:health`. Personal Chrome pairing works independently of that service.

To resume a long task, ask the bot to check its journal and recover the original wording from the linked chat. Verify uncertain actions on the site before repeating them.

- `node openbua.mjs memory find KEYWORD` shows up to eight recent matches from your messages. Use `node openbua.mjs memory get ID` for the original text. If the result includes a numeric `nextOffset`, pass it after the ID for the next part.
- `node openbua.mjs memory log "Reviewed item 7, waiting for confirmation"` adds a checkpoint to the bot's local Markdown journal. Keep secrets out of checkpoints. Use `node openbua.mjs memory read` with an optional keyword to review saved progress.
- `node openbua.mjs memory clear` deletes this bot's journal. It leaves the linked chat searchable. Deleting the bot also removes its journal.

From the bot's workspace, `node openbua.mjs start` and `node openbua.mjs stop` control its mini-desktop. Use `node openbua.mjs catalog` to see browser tools, `node openbua.mjs list_browser_tabs` to check the connection, or `node openbua.mjs --mcp` for a stdio MCP client.

## Check what the bot can see

Run these commands in the bot's workspace. The bot uses the same commands from chat.

- `node openbua.mjs state` lists current controls, prioritizing open menus and dialogs. `node openbua.mjs find "Connect"` searches beyond the first page of controls.
- Use `node openbua.mjs fill REF "your text"` with a current field reference. This requests no Enter key. For multiline content, pass `-` as the text and supply UTF-8 on standard input. Sites may autosave edits.
- `node openbua.mjs shot 480` saves a JPEG in a temporary folder and prints its path. Use `720` for small text. The image covers the mini-desktop or the active tab of the paired Chrome window. The MCP `snapshot` tool returns the image directly. Capture only when needed and remove local files after use.

If a click loses its response, inspect the page before taking another action. Check the actual recipient or post and look for confirmation before marking it complete. A screenshot alone cannot guarantee that a scheduled action ran once.

## Teach a task

Choose **Workflows → Record workflow**. Add an optional goal or repeat rule first. Demonstrate the steps in the chosen browser window. You can switch tabs. Only enable clipboard excerpts for non-sensitive examples. The recorder captures accessible labels, nearby visible controls and time between actions. **Mark wait** explains a delay. Sign in and complete CAPTCHAs yourself. **Save frame** keeps a screenshot for review.

Choose **Stop and save** and review the result before choosing **Run with this bot**. The model gets text steps, uses current page controls and may ask for help. Screenshots are for review. Saving replaces the last example for that bot in this browser profile. Discard cancels a recording. Delete removes the saved example. Previously submitted chat messages remain in chat.

## Ask through WhatsApp

In **Connections**, enter a unique WhatsApp Agent Platform key and choose **Pair WhatsApp**. Send the displayed code to your own agent in WhatsApp and wait for **Connected**. Send a text request such as “Use my saved workflow to check my maths attendance.” The request runs with the permissions of this bot's chat, and the answer goes back to the paired sender.

Use a separate key for each bot and for standalone OpenBUA. Only one listener can use a key at a time. **Disconnect WhatsApp** stops new requests. Pair again after a server restart. Check the bot chat for work already in progress.
