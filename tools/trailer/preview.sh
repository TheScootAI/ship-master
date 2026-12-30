#!/bin/bash
# preview.sh play how to seed level name  -> contact sheet, one picture every half second
O=/home/user/film/pre; mkdir -p $O; N=${6:-$1-$2-$4}
timeout 900 node rec.mjs "{\"name\":\"$N\",\"play\":\"$1\",\"how\":\"$2\",\"from\":${7:-0.1},\"to\":$3,\"seed\":$4,\"level\":\"$5\",\"every\":15,\"ratio\":1,\"sharp\":0.5,\"captions\":true,\"out\":\"$O\"}" > $O/$N.log 2>&1
python3 /home/user/film/sheet.py $N 165 2 12
