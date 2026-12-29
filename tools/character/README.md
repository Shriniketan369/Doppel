# Preparing the character

Needs Node with `@gltf-transform/cli` and `meshoptimizer`, and Python with `numpy` and `scipy`. Work in an empty folder.

1. Download `avatars/mpfb.glb` from `met4citizen/TalkingHead` and the source of `makehumancommunity/makehuman`. Both are CC0 for the assets used.
2. `node strip.mjs mpfb.glb s.glb`
3. `npx gltf-transform optimize s.glb out.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false --join false --flatten false --instance false --palette false --prune-attributes false`
4. `node dump.mjs mpfb.glb out.glb .`
5. `python3 build_shapes.py <makehuman>/makehuman/data . <repo>/public/avatar`
6. Copy `out.glb` to `public/avatar/counterpart.glb`.
