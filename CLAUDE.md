# Secured Vote
Owner is the CEO; answer in plain, simple English.
- Node 18+, no packages. Logic in `src/lib/*.js`, passed-in clock, store and mail. `npm test`.
- Secrets only in `/etc/secured-vote/env` inside the VM. Never read, print or commit them. Voting links are secrets too.
- Real ballots (names, emails) never go to git.
- GET must never record a vote. A button turns solid only after the vote is on disk.
- Keep separate from Buyee Watch: own VM, repo and keys.
- Every change: new version, one changelog line, tests pass. Work on branch `test`, merge to `main` after the CEO tests it.
