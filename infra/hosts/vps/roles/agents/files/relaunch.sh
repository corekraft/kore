#!/usr/bin/env bash
set -euo pipefail
lane="${1:?usage: relaunch.sh <lane>}"
goal=~/lanes/goals/"$lane".txt
[[ -f "$goal" ]] || { echo "relaunch.sh: no goal $goal; lanes: $(ls ~/lanes/goals | sed 's/\.txt$//' | tr '\n' ' ')" >&2; exit 1; }
space_file=~/lanes/spaces/"$lane"
[[ -s "$space_file" ]] || { echo "relaunch.sh: no Herdr space saved for $lane: make one from the Mac (herdr-app do space.new --machine kore-agents) and write its id to $space_file" >&2; exit 1; }
space="$(cat "$space_file")"
cd ~/development/corekraft/kore
env -u HC_TERMINAL_ID hc run --bg --outlive-parent --name "$lane" --label "herdr.space=$space" \
  --cwd /home/agent/development/corekraft/kore \
  claude --model claude-sonnet-5-5 --effort high "$(cat "$goal")"
