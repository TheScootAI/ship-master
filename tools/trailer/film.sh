#!/bin/bash
# film.sh file : films every line of a list, a few at a time, and keeps what is already there
grep -v '^#' $1 | grep . | while read -r l; do n=$(echo "$l" | grep -o '"name":"[^"]*' | cut -d'"' -f4); [ -f /home/user/film/clips/$n.json ] || echo "$l"; done | tr '\n' '\0' | xargs -0 -P${2:-3} -n1 bash -c 'n=$(echo "$0" | grep -o "\"name\":\"[^\"]*" | cut -d"\"" -f4); node rec.mjs "$0" > /home/user/film/clips/$n.log 2>&1 || echo FAIL $n'
