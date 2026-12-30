#!/bin/bash
# queue.sh list max : films a list, one after another, with at most `max` cameras running on the machine
while read -r l; do [ -z "$l" ] && continue; n=$(echo "$l" | grep -o '"name":"[^"]*' | cut -d'"' -f4); [ -f /home/user/film/clips/$n.json ] && continue
  while [ $(pgrep -fc '^node rec.mjs') -ge ${2:-5} ]; do sleep 2; done; (node rec.mjs "$l" > /home/user/film/clips/$n.log 2>&1 || echo FAIL $n) & sleep 3; done < $1; wait
