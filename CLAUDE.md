# Secured Vote
Owner is the CEO; answer in plain, simple English.
Two parts: **Vote Watch** (`src/watch.js`, always on, on the CEO's Windows PC in `D:\vote-watch`, port 1881) and the **vote page** (`src/server.js`, in its own VM).
- Node 18+, no packages. Logic in `src/lib/*.js`, passed-in clock, store, mail and AI. `npm test`; `test/windows.ps1` runs on GitHub's Windows after each push.
- Secrets: in the VM only in `/etc/secured-vote/env`; on the PC only in Windows Credential Manager (`windows/keys.ps1`), never in a file. Never read, print or commit them. Voting links are secrets too.
- Real ballots and vote files (names, emails) never go to git.
- GET must never record a vote. A button turns solid only after the vote is on disk.
- Code decides who voted and for what. Ollama only writes one line about a written reply.
- Vote Watch may only search, open and send email. Never add code that deletes, moves or labels email.
- Windows scripts: plain ASCII, PowerShell 5.1. Never stop programs by name: Buyee Watch runs on node.exe too.
- Alert emails: Thai first, then English. The word in `search` must not be in an alert subject.
- Every button blinks at once and shows a tick only after the app said yes.
- Keep separate from Buyee Watch: own folder or VM, repo and Gmail sign-in (token). One exception (CEO, 25 Dec 2026: no new Google Cloud project): Vote Watch on the PC signs in with the Google key Buyee Watch already has. `connect-gmail.cmd` asks first, reads only its two key lines, and changes nothing in `D:\buyee-watch`.
- Never open or ask for a Google Cloud page unless the CEO asks for it.
- Every change: new version, one changelog line, tests pass. Work on branch `test`, merge to `main` after the CEO tests it.
