#!/bin/bash
# Runs INSIDE the VM: sudo bash vm/setup.sh   (safe to run again for updates; keeps your keys, ballots and votes)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
SRC="$(cd "$(dirname "$0")/.." && pwd)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q nodejs openssl unattended-upgrades
node -e 'if (+process.versions.node.split(".")[0] < 18) { console.error("Node 18 or newer is needed"); process.exit(1) }'
id vote >/dev/null 2>&1 || useradd --system --home-dir /var/lib/secured-vote --shell /usr/sbin/nologin vote
install -d -o vote -g vote -m 700 /var/lib/secured-vote
install -d -o root -g vote -m 750 /etc/secured-vote /etc/secured-vote/ballots
install -d -m 755 /opt/secured-vote
rm -rf /opt/secured-vote/src /opt/secured-vote/tools
cp -R "$SRC/src" "$SRC/tools" "$SRC/package.json" /opt/secured-vote/
chown -R root:root /opt/secured-vote
chmod -R u=rwX,go=rX /opt/secured-vote
if [ ! -f /etc/secured-vote/env ]; then
  umask 077
  { echo "VOTE_SECRET=$(openssl rand -hex 32)"; echo "PUBLIC_URL="; echo "VOTE_INBOX="; echo "GMAIL_ADDRESS="; echo "GMAIL_CLIENT_ID="; echo "GMAIL_CLIENT_SECRET="; echo "GMAIL_REFRESH_TOKEN="; echo "PORT=8787"; echo "DATA_DIR=/var/lib/secured-vote"; echo "BALLOT_DIR=/etc/secured-vote/ballots"; } > /etc/secured-vote/env
  umask 022
fi
chown root:vote /etc/secured-vote/env; chmod 640 /etc/secured-vote/env
for f in "$SRC"/ballots/*.json; do
  n="$(basename "$f")"
  [ -f "/etc/secured-vote/ballots/$n" ] || install -o root -g vote -m 640 "$f" "/etc/secured-vote/ballots/$n"
done
install -m 755 "$SRC/vm/vote" /usr/local/bin/vote
install -m 644 "$SRC/vm/secured-vote.service" /etc/systemd/system/secured-vote.service
systemctl daemon-reload
systemctl enable secured-vote
systemctl restart secured-vote
sleep 2
node -e 'fetch("http://127.0.0.1:8787/v/health").then(r=>r.json()).then(j=>{if(!j.ok)throw 0;console.log("OK: the vote service is running.")}).catch(()=>{console.error("The service did not answer. Run: vote log");process.exit(1)})'
