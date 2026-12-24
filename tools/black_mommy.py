"""Takes the brown out of the cat's black fur: python3 -I tools/black_mommy.py FROM.webp OUT.webp OUT_half.webp
White fur, pink skin and the inside of her ears stay as they are; only what is nearly black is made neutral."""
import sys
import numpy as np
from PIL import Image

src, out, half = sys.argv[1:4]
im = np.asarray(Image.open(src).convert('RGB')).astype('f4') / 255
lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
lum = lin @ np.array([0.2126, 0.7152, 0.0722], 'f4')
t = np.clip((0.085 - lum) / (0.085 - 0.030), 0, 1)
k = (t * t * (3 - 2 * t))[..., None]                       # 1: black fur, 0: anything lighter
deep = np.minimum(lum, 0.0052 + 0.45 * np.maximum(lum - 0.0052, 0)) + 0.0045  # the flanks were a shade lighter as well as browner
lin = lin * (1 - k) + deep[..., None] * np.array([0.985, 1.0, 1.045], 'f4') * k
srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-9) ** (1 / 2.4) - 0.055)
new = Image.fromarray((np.clip(srgb, 0, 1) * 255 + 0.5).astype('uint8'))
new.save(out, quality=92, method=6)
new.resize((new.width // 2, new.height // 2), Image.LANCZOS).save(half, quality=90, method=6)
print(new.size, 'black share', float((k > 0.5).mean()))
