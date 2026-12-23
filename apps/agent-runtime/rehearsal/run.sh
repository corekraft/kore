#!/usr/bin/env bash
here=$(dirname "$(readlink -f "$0")")
claude=$(readlink -f "$(command -v claude)")
python=$(mise where python@3.13.5)
for rules in none list; do
  docker run --rm --network none --user 1000:1000 \
    -v "$claude:/opt/claude:ro" -v "$python:/opt/python:ro" -v "$here/permissions.py:/opt/rehearsal.py:ro" -v "$here/../permissions.md:/opt/permissions.md:ro" \
    debian@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 \
    /opt/python/bin/python3 -B /opt/rehearsal.py "$rules"
done
