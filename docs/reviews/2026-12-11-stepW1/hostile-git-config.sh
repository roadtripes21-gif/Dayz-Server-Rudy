#!/bin/bash
# Needs the build branch. Shows that the app's own git calls (not only the test helper's) read the machine's global Git config.
# Normal run: 215 passed. With a global ignore file that lists *.json and *.xml: 31 failed (git add refuses ignored paths).
printf '[core]\n\texcludesFile = /tmp/hostile-ignore\n' > /tmp/hostile.gitconfig; printf '*.json\n*.xml\n' > /tmp/hostile-ignore
npx vitest run packages/service 2>&1 | grep -aE "Tests "
GIT_CONFIG_GLOBAL=/tmp/hostile.gitconfig npx vitest run packages/service 2>&1 | grep -aE "Tests "
