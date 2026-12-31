# Obi and Phebe in 3D

The companions (ADR 0039) are modelled in code and rendered with [Blender](https://www.blender.org) 4.5 (Cycles). No AI images, no bought models.

- `mascot.py` builds the character (fur, fila or gele, face), lights it and renders key poses.
- `assemble.py` turns them into the WebP pictures in `apps/mobile/assets/images/mascot/`.
- The movement is made in the app at the screen's own frame rate (`apps/mobile/src/ui/mascot.tsx`): hopping, ducking, breathing, waving the separate arm, and switching between the poses to blink and look around.

```bash
B="blender -b --factory-startup --python docs/mascot/mascot.py --"
$B Obi peek open,blink,wink,happy,left1,left2,right1,right2 <renders folder> 640 24
$B Obi body open,blink <renders folder> 640 24
$B Obi arm open <renders folder> 640 24
$B Obi stand open <renders folder> 640 24
# the same for Phebe, then:
python docs/mascot/assemble.py <renders folder> apps/mobile/assets/images/mascot
```

A pose takes two to three minutes on a laptop. In `peek` the body stops at 75% of the picture's height (`LEDGE` in the app) and the paws hang over; the arm turns on the shoulder position the `arm` render prints (`SHOULDER`).
