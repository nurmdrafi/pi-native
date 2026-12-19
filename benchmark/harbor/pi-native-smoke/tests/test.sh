#!/bin/sh
set -eu
mkdir -p /logs/verifier
printf "0\n" > /logs/verifier/reward.txt
grep -qx pi-native-harbor /app/probe.txt
printf "1\n" > /logs/verifier/reward.txt
