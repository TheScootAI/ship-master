#!/bin/bash
# Makes the crew: src/people/*.bin and the three pictures of cloth and skin in src/textures. It takes about ten minutes.
#   bash tools/people/make.sh          everything
#   bash tools/people/make.sh body     only what is not cloth: belt, collar, cap, weights (15 seconds, after a full run)
# It needs Python 3.11 with bpy 5 (Blender as a module), numpy, scipy, scikit-image and pillow in $PEOPLE/v, and the data of
# MakeHuman (the base mesh, its targets and weights, all CC0, see its LICENSE.ASSETS.md) in $PEOPLE/mhrepo:
#   git clone --filter=blob:none https://github.com/makehumancommunity/makehuman.git $PEOPLE/mhrepo
# Who they are is in characters.py. heads.py sculpts them, paint.py paints one skin for all; man.py is the body in the pose of the
# game, cloth.py drops a tunic and trousers on it, body.py sews the rest; bake.py and bake2.py unwrap it and bake the folds
# into cloth.webp; hand.py is a bare hand. src/scene/people.ts reads the result, and tests/people.html shows it.
set -e
here=$(cd "$(dirname "$0")" && pwd); repo=$here/../..; export PEOPLE=${PEOPLE:-/tmp/people}; py="$PEOPLE/v/bin/python -B -u"; mkdir -p "$PEOPLE/out"; cd "$here"
picture() { $py -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],quality=int(sys.argv[3]),method=6,use_sharp_yuv=True)" "$PEOPLE/out/$1.png" "$repo/src/textures/$2.webp" $3; }
if [ "$1" != body ]; then
  $py paint.py; $py export_head.py; picture face_paint face-paint 88; picture face_normal face-normal 92; cp "$PEOPLE/out/head.bin" "$repo/src/people/"
  $py cloth.py 2; $py bake.py; $py bake2.py; $py hand.py; cp "$PEOPLE/out/hand.bin" "$repo/src/people/"; picture cloth cloth 80
fi
$py export_body.py; cp "$PEOPLE/out/body.bin" "$repo/src/people/"
