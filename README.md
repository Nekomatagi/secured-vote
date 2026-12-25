# Secured Vote (v0.2.3)

Two parts. Each one works alone.

| Part | What it does | Where it runs |
|---|---|---|
| **Vote Watch** | Watches your Gmail for votes and tells you at once | Your Windows PC, always on |
| **Vote page** | Each voter gets a signed link and presses once | Its own small VM (not installed yet) |

# Vote Watch

You send a question by email with buttons A and B. A press makes an email to you. Vote Watch finds it, saves it, and sends you an alert within a minute.

Built the Buyee Watch way: plain Node, no extra packages, Ollama for reading text, runs on your own PC, comes back by itself. It has its own folder, sign-in and port. It uses the Google key Buyee Watch already has, so there is no new Google Cloud project. Nothing in Buyee Watch is changed.

## Set up (once, about 5 minutes)

1. Unzip, so you have `D:\vote-watch`.
2. Double-click **`connect-gmail.cmd`**, press Enter to use the key Buyee Watch already has, and sign in at Google.
3. Double-click **`always-on.cmd`**, then Yes.
4. On the page that opens, press **Send a test alert** and look at your phone.

## Every day

| Do | Double-click |
|---|---|
| See the votes | `Open Vote Watch` (http://127.0.0.1:1881) |
| Restart, stop | `restart.cmd`, `stop.cmd` |
| Install an update | put the new zip's folder in `update`, then `install-update.cmd` |
| Go back a version | `rollback.cmd` |
| Remove it | `always-on-undo.cmd`, then delete the folder |

New vote: copy `votes\example.json`, change it, save it in `votes`. It is picked up by itself.

## What counts as a vote

- A button press, or a reply of just "A" or "ตกลงครับ".
- The latest answer of each person counts.
- Longer replies are shown to you with one AI line. They are never counted.
- Not counted until you say so: an address that is not on the list, or a sender Google cannot confirm.
- Your own press is a test. It is not counted.

## Safe?

- The Google key is in Windows Credential Manager, in no file.
- It can read and send email. There is no code to delete or move email. It opens only emails about the vote.
- The page opens only on this PC. The AI runs only on this PC.
- Votes are in `data\watch.jsonl`. Each line holds the fingerprint of the line before it, so an edited line is found.
- It starts when you sign in to Windows, not before: the key opens only then. Votes wait in Gmail, so none are lost.
- Good for a few people who trust each other. Not for elections or legal votes.

# Vote page (VM)

Each voter gets their own signed link by email. They press an answer once, and the vote arrives in your mailbox as JSON.

1. The VM emails each voter a button with their own link.
2. The page opens over Tailscale HTTPS. Opening it never votes, because mail scanners open links too.
3. One press: the button blinks, the vote is saved on disk, then the button turns solid.
4. The VM emails you the JSON. If email is down, the vote is kept and sent later.

## Setup (about 30 minutes, at the PC)

Rule: one change at a time. After step 1, restart and check that Buyee Watch and AiUpScale still run.

1. Install **Multipass** (https://multipass.run). Restart, then do the check above.
2. Unzip this folder on the PC and double-click **`vm\create-vm.cmd`**. It makes the VM (1 CPU, 1 GB memory, 8 GB disk) and installs the service.
3. Open the VM: `multipass shell secured-vote`
4. Put it on your tailnet:
   ```
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up
   sudo tailscale funnel --bg --set-path=/v http://127.0.0.1:8787/v
   ```
   The last line shows the address, like `https://secured-vote.your-net.ts.net`. Only `/v` is online.
5. Fill in the keys yourself: `sudo nano /etc/secured-vote/env`
   - `PUBLIC_URL` = the address from step 4, without `/v`
   - `VOTE_INBOX` = the mailbox for the JSON
   - the four `GMAIL_` lines
6. Check, then send:
   ```
   vote restart
   vote invite VPD-2026-12-25          (makes previews, sends nothing)
   vote invite VPD-2026-12-25 --send   (emails the links)
   ```

**Serve or Funnel?** `tailscale serve` works only for people inside your tailnet. Voters who don't use Tailscale need `tailscale funnel`.

| Do | Command in the VM |
|---|---|
| See the result | `vote tally VPD-2026-12-25` |
| See the log | `vote log` |
| Take the page offline | `sudo tailscale funnel --https=443 --set-path=/v off` |
| Snapshot (from Windows) | `multipass stop secured-vote`, `multipass snapshot secured-vote`, `multipass start secured-vote` |

New vote: copy `ballots/example.json`, change it, put it in `/etc/secured-vote/ballots`, then `vote restart`.

- A link is signed for one person. Changing it breaks it. Votes stop at the closing time.
- **Not proven:** that the right person pressed the button. Anyone who has the link can vote.
- Not tested yet: Multipass on the real PC, Tailscale Funnel to this VM, and real Gmail sending from the VM.

# For the builder

- `npm test` runs everything with a pretend Gmail. GitHub also runs the Windows scripts on a real Windows after each push.
- `npm run pack` makes the zip for the PC.
- Real votes and ballots hold names and emails, so git ignores them.

## Parking lot

- Prove who voted (ThaiD or another sign-in)
- Show the result to every voter after closing
- Delete old votes by itself after a set time
- A pop-up on the PC when a vote arrives

## License

All rights reserved. See `LICENSE`.
