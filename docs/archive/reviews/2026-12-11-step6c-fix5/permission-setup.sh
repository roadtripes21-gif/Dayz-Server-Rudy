#!/bin/bash
# Builds the four folder layouts used by permission-scenarios.ts under /tmp/f5-perm. Needs root. Folders must be reachable by user 65534.
rm -rf /tmp/f5-perm && mkdir -p /tmp/f5-perm && cd /tmp/f5-perm
mk(){ mkdir -p $1/addons; echo 'class CfgVehicles { class A { scope = 2; }; };' > $1/addons/config.cpp; }
mk a/@A; mk a/@B; echo hi > a/plain.txt                                   # 1: plain file in a mods folder with no x bit
mk b; echo hi > b/readme.txt; echo 'class CfgVehicles {};' > b/config.cpp  # 2: the mod folder itself with no x bit
mk c/mods/@A                                                              # 3: parent of the mods folder with no x bit
mk d/top/grp/@G1; mk d/top/grp/@G2; mk d/top/grp/@G3                      # 4: group folder with x only (311)
chmod -R a+rX /tmp/f5-perm; chmod 444 a b c; chmod 311 d/top/grp
