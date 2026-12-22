set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

rm -f /etc/apt/sources.list /etc/apt/sources.list.d/*
for suite in debian:trixie debian:trixie-updates debian-security:trixie-security; do
  echo "deb http://snapshot.debian.org/archive/${suite%:*}/$KRUN_APT_SNAPSHOT ${suite#*:} main"
done > /etc/apt/sources.list
apt-get -o Acquire::Check-Valid-Until=false update -q
apt-get install -q -y --no-install-recommends libcap-dev libclang-dev libjson-c-dev libseccomp-dev libsystemd-dev pkg-config python3

mkdir -p /build/libkrun /build/crun /build/krunfw
tar -xzf /tmp/krun/src/libkrun.tar.gz -C /build/libkrun --strip-components=1
tar -xzf /tmp/krun/src/crun.tar.gz -C /build/crun --strip-components=1
tar -xzf /tmp/krun/src/libkrunfw.tgz -C /build/krunfw --no-same-owner

cd /build/libkrun
export RUSTFLAGS="-C link-arg=-Wl,-rpath,$KRUN_PREFIX/lib64"
make -j"$KRUN_JOBS" PREFIX="$KRUN_PREFIX" FEATURE_FLAGS=--locked
make install PREFIX="$KRUN_PREFIX"
cp -a /build/krunfw/lib/x86_64-linux-gnu/libkrunfw.so* "$KRUN_PREFIX/lib64/"

cd /build/crun
./configure --prefix="$KRUN_PREFIX" --with-libkrun CPPFLAGS="-I$KRUN_PREFIX/include" \
  LDFLAGS="-L$KRUN_PREFIX/lib64 -Wl,-rpath,$KRUN_PREFIX/lib64"
make -j"$KRUN_JOBS"
install -D -m 0755 crun "$KRUN_PREFIX/bin/crun"
ln -sfn crun "$KRUN_PREFIX/bin/krun"
cp -L "$(ldd "$KRUN_PREFIX/bin/crun" | awk '/libjson-c.so/ {print $3}')" "$KRUN_PREFIX/lib64/"
"$KRUN_PREFIX/bin/krun" --version

find /tmp/krun/out -mindepth 1 -delete
cp -a "$KRUN_PREFIX/." /tmp/krun/out/
