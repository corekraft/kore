#!/usr/bin/env bash
set -euo pipefail
rules=${1:?usage: published-ports-netns.sh <rendered firewall file>}
host_net=$(readlink /proc/1/ns/net) || host_net=
if [ -z "$host_net" ] || [ "$(readlink /proc/self/ns/net)" = "$host_net" ]; then
  echo "refused: not in a new network namespace. Run: sudo unshare -nm bash $0 <rendered firewall file>" >&2
  exit 1
fi
PATH=$PATH:/usr/sbin
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
ip link set lo up
unshare -n sleep 120 & tailnet=$!
unshare -n sleep 120 & pod=$!
unshare -n sleep 120 & public=$!
sleep 1
link() {
  ip link add "$1" type veth peer name eth0 netns "$2"
  ip addr add "$3.1/24" dev "$1"
  ip link set "$1" up
  nsenter -t "$2" -n sh -c "ip addr add $3.2/24 dev eth0; ip link set eth0 up; ip link set lo up; ip route add default via $3.1"
}
link tailscale0 "$tailnet" 10.9.0
link cni0 "$pod" 10.8.0
link pub0 "$public" 10.7.0
echo 1 >/proc/sys/net/ipv4/ip_forward

nsenter -t "$pod" -n timeout 100 python3 -I -c '
import socket, threading, time
def tcp(p):
    s = socket.socket(); s.bind(("0.0.0.0", p)); s.listen(20)
    while True:
        c, _ = s.accept(); c.sendall(b"pod:%d" % p); c.close()
def udp(p):
    u = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); u.bind(("0.0.0.0", p))
    while True:
        _, a = u.recvfrom(100); u.sendto(b"pod:%d" % p, a)
for p in (8443, 8444, 8080, 8053):
    threading.Thread(target=tcp, args=(p,), daemon=True).start()
threading.Thread(target=udp, args=(8053,), daemon=True).start()
time.sleep(90)
' &
sleep 1

nft -f - <<'NFT'
table ip nat {
  chain PREROUTING { type nat hook prerouting priority dstnat; policy accept;
    tcp dport 30443 dnat to 10.8.0.2:8443
    tcp dport 30444 dnat to 10.8.0.2:8444
    tcp dport 30080 dnat to 10.8.0.2:8080
    tcp dport 31053 dnat to 10.8.0.2:8053
    udp dport 31053 dnat to 10.8.0.2:8053
  }
  chain POSTROUTING { type nat hook postrouting priority srcnat; policy accept;
    oifname "cni0" masquerade
  }
}
NFT
nft -f "$rules"
nft -f "$rules"

failed=0
expect() {
  got=$(nsenter -t "$1" -n timeout 8 python3 -I -c '
import socket, sys
proto, ip, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM if proto == "tcp" else socket.SOCK_DGRAM)
s.settimeout(2)
try:
    s.connect((ip, port))
    if proto == "udp":
        s.send(b"x")
    print(s.recv(40).decode())
except OSError:
    print("none")
' "$2" "$3" "$4")
  if [ "$got" = "$5" ]; then
    echo "ok   $2 $3:$4 -> $got"
  else
    echo "FAIL $2 $3:$4 -> $got, expected $5"
    failed=1
  fi
}
echo "tailnet client"
expect "$tailnet" tcp 10.9.0.1 443 pod:8443
expect "$tailnet" tcp 10.9.0.1 30443 pod:8443
expect "$tailnet" udp 10.9.0.1 53 pod:8053
expect "$tailnet" tcp 10.9.0.1 53 pod:8053
echo "public client"
expect "$public" tcp 10.7.0.1 443 pod:8444
expect "$public" tcp 10.7.0.1 80 pod:8080
expect "$public" tcp 10.7.0.1 30443 none
expect "$public" tcp 10.9.0.1 443 none
expect "$public" tcp 10.9.0.1 30443 none
expect "$public" udp 10.9.0.1 53 none
echo "pod client"
expect "$pod" tcp 10.9.0.1 443 pod:8443
expect "$pod" udp 10.9.0.1 53 pod:8053
expect "$pod" tcp 10.9.0.1 30443 none
exit "$failed"
