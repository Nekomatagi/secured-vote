# Secured Vote (v0.1.4)

Each voter gets their own signed link by email. They press an answer once, and the vote arrives in your mailbox as JSON.
Private repo. Runs in its own small VM, separate from Buyee Watch.

## How it works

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
   - the four `GMAIL_` lines (same kind of keys as Buyee Watch)
6. Check, then send:
   ```
   vote restart
   vote invite VPD-2026-12-25          (makes previews, sends nothing)
   vote invite VPD-2026-12-25 --send   (emails the links)
   ```

**Serve or Funnel?** `tailscale serve` works only for people inside your tailnet. Voters who don't use Tailscale need `tailscale funnel`.

## Every day

| Do | Command in the VM |
|---|---|
| See the result | `vote tally VPD-2026-12-25` |
| See the log | `vote log` |
| Take the page offline | `sudo tailscale funnel --https=443 --set-path=/v off` |
| Snapshot (from Windows) | `multipass stop secured-vote`, `multipass snapshot secured-vote`, `multipass start secured-vote` |

New vote: copy `ballots/example.json`, change it, put it in `/etc/secured-vote/ballots`, then `vote restart`.
Real ballots hold names and emails, so git ignores them.

## How safe is it?

- A link is signed for one person. Changing it breaks it. Votes stop at the closing time.
- The vote file is add-only. Each line holds the fingerprint of the line before it, so `tally` finds an edited line. The JSON emails are a second copy.
- **Not proven:** that the right person pressed the button. Anyone who has the link can vote. Good for a few people who trust each other, not for elections or legal votes.
- The owner of the VM can see every vote.

## Not tested yet

Multipass on the real PC, Tailscale Funnel to this VM, and real Gmail sending. The code is tested with a pretend Gmail.

## Parking lot

- Prove who voted (ThaiD or another sign-in)
- Show the result to every voter after closing
- Delete old votes by itself after a set time

## License

All rights reserved. See `LICENSE`.
