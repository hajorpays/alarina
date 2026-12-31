"""Turns the rendered key poses into the app's pictures: python assemble.py <renders folder> <output folder>

The app makes all the movement itself (apps/mobile/src/ui/mascot.tsx), so these are single pictures.
"""
import sys
from pathlib import Path
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for p in sorted(src.glob('*.png')):
    who, pose, name = p.stem.lower().split('-')
    im = Image.open(p).convert('RGBA')
    file = f'{who}-{pose}' if pose in ('arm', 'stand') else f'{who}-{pose}-{name}'
    im.save(out / f'{file}.webp', quality=88, method=4)
    if pose == 'stand':
        # Cropped tight for small sizes, so there's no empty margin and nothing is cut off.
        x0, y0, x1, y1 = im.getbbox()
        w = max(x1 - x0, y1 - y0) + 4
        x, y = (x0 + x1 - w) // 2, (y0 + y1 - w) // 2
        im.crop((x, y, x + w, y + w)).resize((240, 240), Image.LANCZOS).save(out / f'{who}-face.webp', quality=88, method=4)
