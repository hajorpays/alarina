"""Turns the rendered frames into the app's pictures: python assemble.py <frames folder> <output folder> [Obi|Phebe]

`peek` is a 36-frame loop and `wave` a 9-frame one, both at 12 frames a second. Frames that weren't
rendered are blended from their neighbours: the breathing between them is a pixel or so.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
MS = 83


def load(p):
    a = np.asarray(Image.open(p).convert('RGBA')).astype(np.float32) / 255
    a = a.copy()
    a[..., :3] *= a[..., 3:]  # blend with the transparency already in the colour, or edges go dark
    return a


def picture(a):
    a = a.copy()
    k = np.maximum(a[..., 3:], 1e-4)
    a[..., :3] = np.where(a[..., 3:] > 0, a[..., :3] / k, 0)
    return Image.fromarray((a.clip(0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


for who, turn in (('Obi', {'wave': 0, 'peek': 0}), ('Phebe', {'wave': 4, 'peek': 20})):
    if len(sys.argv) > 3 and who != sys.argv[3]:
        continue
    low = who.lower()
    for pose, n in (('peek', 36), ('wave', 9)):
        have = {i: load(p) for i in range(n) if (p := src / f'{who}-{pose}-{i:03d}.png').exists()}
        frames = []
        for i in range(n):
            if i not in have:
                a = max(j for j in have if j < i)
                b = min((j for j in have if j > i), default=n)
                t = (i - a) / (b - a)
                frames.append(have[a] * (1 - t) + have[b % n] * t)
            else:
                frames.append(have[i])
        # The two never move in step.
        s = turn[pose]
        pics = [picture(f) for f in frames[s:] + frames[:s]]
        pics[0].save(out / f'{low}-{pose}.webp', save_all=True, append_images=pics[1:], duration=MS, loop=0, quality=80, method=3)
        picture(have[0]).save(out / f'{low}-{pose}-still.webp', quality=86, method=4)
        print(low, pose, len(have), 'rendered of', n)
    stand = Image.open(src / f'{who}-stand-000.png').convert('RGBA')
    stand.save(out / f'{low}-stand.webp', quality=86, method=4)
    # Cropped tight for small sizes, so there's no empty margin and nothing is cut off.
    x0, y0, x1, y1 = stand.getbbox()
    w = max(x1 - x0, y1 - y0) + 4
    x, y = (x0 + x1 - w) // 2, (y0 + y1 - w) // 2
    stand.crop((x, y, x + w, y + w)).resize((240, 240), Image.LANCZOS).save(out / f'{low}-face.webp', quality=86, method=4)
