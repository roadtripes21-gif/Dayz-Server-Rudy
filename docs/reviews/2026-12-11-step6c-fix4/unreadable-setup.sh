#!/bin/bash
# Needs root and setpriv (Linux). Build the two folders, then run unreadable.ts as an ordinary user (root ignores permissions).
rm -rf /tmp/f4-unreadable && mkdir -p /tmp/f4-unreadable/m/@A/addons /tmp/f4-unreadable/m2/@B/addons
echo 'class CfgVehicles { class A { scope = 2; }; };' | tee /tmp/f4-unreadable/m/@A/addons/config.cpp > /tmp/f4-unreadable/m2/@B/addons/config.cpp
chmod -R a+rX /tmp/f4-unreadable; chmod 311 /tmp/f4-unreadable/m; chmod 444 /tmp/f4-unreadable/m2/@B/addons
# then, from packages/service on the 6c-fix4 branch (repo folder must be readable by user 65534):
# setpriv --reuid=65534 --regid=65534 --clear-groups node --import tsx ../../docs/reviews/2026-12-11-step6c-fix4/unreadable.ts
