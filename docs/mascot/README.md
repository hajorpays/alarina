# Obi and Phebe in 3D

The companions (ADR 0039) are modelled in code and rendered with [Blender](https://www.blender.org) 4.5 (Cycles). No AI images, no bought models.

- `mascot.py` builds the character (fur, fila or gele, face), lights it and renders one pose.
- `assemble.py` turns the frames into the WebP pictures in `apps/mobile/assets/images/mascot/`.

```bash
blender -b --factory-startup --python docs/mascot/mascot.py -- Obi peek 0-35 <frames folder> 480 28
blender -b --factory-startup --python docs/mascot/mascot.py -- Obi wave 0-8 <frames folder> 480 28
blender -b --factory-startup --python docs/mascot/mascot.py -- Obi stand 0 <frames folder> 480 28
# the same for Phebe, then:
python docs/mascot/assemble.py <frames folder> apps/mobile/assets/images/mascot
```

A frame takes about a minute on a laptop. Poses: `stand`, `wave`, `cheer` (both arms), `peek` (holding the edge of a sheet: the body stops at 75% of the picture's height, `LEDGE` in `apps/mobile/src/ui/mascot.tsx`, and the paws hang over).
