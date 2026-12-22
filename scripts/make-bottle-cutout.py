#!/usr/bin/env python3
"""Cutout the Mishkat bottle + gold logo mark from the source photos.

Inputs (public/images/):
  mishkat-photo.jpg  red bottle with black/gold cap on a marble pedestal
  logo-source.jpg    gold meem symbol + 3MEEM lettering on white

Outputs (transparent PNGs):
  mishkat-cutout.png  full bottle + cap + pedestal
  mishkat-cap.png     top slice (black cap) - drops on in state 6
  mishkat-body.png    bottom slice (red body + pedestal)
  logo-meem.png       gold meem symbol only (nav brand mark / favicon)

Both bottle slices share the full canvas width so they assemble exactly.
Method: colour segmentation (dark+gold for the cap, warm-red + hole
filling for the body, gold for the logo) and the pedestal's own
flattened-ellipse silhouette (its marble is near-white, so it cannot
be colour-keyed). Requires: pillow, numpy, scipy.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/images"
SLICE_Y = 362  # just below the cap's gold collar, at the red shoulder


def largest(mask: np.ndarray) -> np.ndarray:
    lab, n = ndimage.label(mask)
    if n == 0:
        return mask
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    return lab == (int(np.argmax(sizes)) + 1)


def feathered_rgba(im: Image.Image, mask: np.ndarray) -> Image.Image:
    alpha = np.clip(ndimage.distance_transform_edt(mask) / 2.5, 0, 1)
    ys, xs = np.where(mask)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    rgba = np.dstack([np.asarray(im), (alpha * 255).astype(np.uint8)])
    return Image.fromarray(rgba[y0 : y1 + 1, x0 : x1 + 1], "RGBA")


def make_bottle() -> None:
    im = Image.open(OUT / "mishkat-photo.jpg").convert("RGB")
    a = np.asarray(im).astype(np.int16)
    h, w, _ = a.shape
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    mx = a.max(axis=2)

    # Black cap with gold trim (searched in its own neighbourhood)
    cap = np.zeros((h, w), bool)
    dark = mx < 80
    gold = (r > 110) & ((r - b) > 45)
    cap[100:368, 415:665] = (dark | gold)[100:368, 415:665]
    cap = ndimage.binary_fill_holes(largest(cap))
    cap = ndimage.binary_closing(cap, structure=np.ones((3, 3)))
    cap = ndimage.binary_fill_holes(cap)

    # Red body (warm saturated pixels; gold Arabic lettering becomes
    # interior holes and is filled, keeping its original colours)
    body = np.zeros((h, w), bool)
    warm = (r > 85) & ((r - b) > 32) & (mx < 250)
    body[360:1232, 230:860] = warm[360:1232, 230:860]
    body = largest(body)
    body = ndimage.binary_closing(body, structure=np.ones((9, 9)))
    body = ndimage.binary_fill_holes(body)
    # Clip stray background shapes (gold ring arc) touching the body sides
    body[:, :248] = False
    body[:, 838:] = False

    # Marble pedestal: flattened ellipse silhouette
    ped_img = Image.new("L", (w, h), 0)
    ImageDraw.Draw(ped_img).ellipse([44, 1206, 1036, 1402], fill=255)
    pedestal = np.asarray(ped_img) > 0

    cutout = feathered_rgba(im, cap | body | pedestal)
    cutout.save(OUT / "mishkat-cutout.png")
    cutout.crop((0, 0, cutout.size[0], SLICE_Y - 122)).save(OUT / "mishkat-cap.png")
    # (crop origin y0 is recomputed below from the mask instead)
    print("bottle cutout", cutout.size)


def make_bottle_slices() -> None:
    """Re-slice using the actual crop origin of mishkat-cutout.png."""
    cutout = Image.open(OUT / "mishkat-cutout.png").convert("RGBA")
    # The full-size RGBA used for the crop shares the source photo's
    # coordinate origin offset by the mask bbox; recompute it here by
    # rebuilding the mask quickly is overkill — instead slice at the
    # row where cap colours end, found from the source photo scan:
    # cap gold collar bottom ~y335, neck shadow to ~360, shoulder 365.
    # The cutout top is the cap top (~y118 in the source).
    im = Image.open(OUT / "mishkat-photo.jpg").convert("RGB")
    a = np.asarray(im).astype(np.int16)
    r, b = a[:, :, 0], a[:, :, 2]
    mx = a.max(axis=2)
    cap_like = (mx < 80) | ((r > 110) & ((r - b) > 45))
    rows = np.where(cap_like[:, 540].any(axis=1) if False else cap_like[:, 543])[0]
    top = int(rows.min())
    slice_in_cutout = SLICE_Y - top
    cutout.crop((0, 0, cutout.size[0], slice_in_cutout)).save(OUT / "mishkat-cap.png")
    cutout.crop((0, slice_in_cutout, cutout.size[0], cutout.size[1])).save(
        OUT / "mishkat-body.png"
    )
    print("cap slice at", slice_in_cutout, "of", cutout.size)


def make_logo() -> None:
    im = Image.open(OUT / "logo-source.jpg").convert("RGB")
    a = np.asarray(im).astype(np.int16)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    gold = (r > 140) & ((r - b) > 55) & ((g - b) > 15)
    # Restrict to the symbol area (above the 3MEEM lettering band),
    # then keep the largest component = the meem symbol.
    h = a.shape[0]
    upper = np.zeros_like(gold)
    upper[: int(h * 0.79), :] = gold[: int(h * 0.79), :]
    symbol = ndimage.binary_fill_holes(largest(upper))
    symbol = ndimage.binary_closing(symbol, structure=np.ones((3, 3)))
    symbol = ndimage.binary_fill_holes(symbol)
    out = feathered_rgba(im, symbol)
    out.save(OUT / "logo-meem.png")
    print("logo-meem", out.size)


if __name__ == "__main__":
    make_bottle()
    make_bottle_slices()
    make_logo()
