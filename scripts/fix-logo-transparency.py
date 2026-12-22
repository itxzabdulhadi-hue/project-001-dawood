"""Punch out enclosed background-white counters in logo-meem.png.

The gold meem symbol was cut from a white-background logo; the loop's
enclosed counter kept opaque white (visible on dark footers). This makes
large, compact, neutral-white enclosed components transparent while
leaving gold specular highlights (small, thin, warm-tinted) untouched.
"""
from PIL import Image
import numpy as np
from scipy import ndimage

SRC = "public/images/logo-meem.png"
im = Image.open(SRC).convert("RGBA")
a = np.array(im).astype(np.float64)
alpha = a[:, :, 3]
rgb = a[:, :, :3]
mn = rgb.min(axis=2); mx = rgb.max(axis=2)

white = (alpha > 200) & (mn > 235) & ((mx - mn) < 25)
lab, n = ndimage.label(white)
counter = np.zeros_like(white)
for i, sl in enumerate(ndimage.find_objects(lab), 1):
    m = lab[sl] == i
    size = int(m.sum())
    h = sl[0].stop - sl[0].start; w = sl[1].stop - sl[1].start
    fill = size / float(w * h)
    if size > 10000 and fill > 0.5:  # counter only; highlights are thin/small
        counter[sl][m] = True
        print(f"counter component {i}: {size}px fill={fill:.2f}")

# Feathered unmix of the light fringe just outside the counter.
ring = ndimage.binary_dilation(counter, iterations=4) & ~counter
fringe = ring & (alpha > 200) & (mn > 180)
aw = np.clip((255.0 - mn - 8.0) / 38.0, 0.0, 1.0)
new_alpha = alpha.copy()
new_rgb = rgb.copy()
aw_full = np.minimum(aw, alpha / 255.0)
new_alpha[fringe] = aw_full[fringe] * 255.0
safe = fringe & (aw_full > 0.05)
new_rgb[safe] = np.clip(255.0 - (255.0 - rgb[safe]) / np.maximum(aw_full[safe][:, None], 0.05), 0, 255)
new_alpha[counter] = 0

out = np.dstack([new_rgb, new_alpha]).round().clip(0, 255).astype(np.uint8)
Image.fromarray(out, "RGBA").save(SRC)
print(f"saved {SRC}: counter px punched={int(counter.sum())}, fringe px={int(fringe.sum())}")
