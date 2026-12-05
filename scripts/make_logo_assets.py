from PIL import Image
from pathlib import Path

src = Image.open(
    r"C:\Users\sedki\.dsh\attachments\v1\objects\bd\bde496ebc611f3cf25eb0de0c4866af36b64f934603dde6240b605533b870df9"
).convert("RGBA")
out = Path(r"C:\Users\sedki\Desktop\acadience\public\brand")
out.mkdir(parents=True, exist_ok=True)

crop = src.crop((670, 100, 830, 260)).convert("RGBA")
px = crop.load()
w, h = crop.size
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        if r > 215 and g > 215 and b > 215 and max(r, g, b) - min(r, g, b) < 30:
            px[x, y] = (r, g, b, 0)
        elif max(r, g, b) - min(r, g, b) < 30 and r > 180:
            px[x, y] = (r, g, b, 0)

bbox = crop.getbbox()
crop = crop.crop(bbox)
side = max(crop.size)
square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
square.paste(crop, ((side - crop.width) // 2, (side - crop.height) // 2), crop)
square = square.resize((256, 256), Image.LANCZOS)
square.save(out / "acadience-mark-navy.png")

white = square.copy()
wp = white.load()
for y in range(white.height):
    for x in range(white.width):
        r, g, b, a = wp[x, y]
        if a == 0:
            continue
        if g > r + 35 and g > b - 20 and g > 120:
            wp[x, y] = (43, 224, 178, a)
        else:
            wp[x, y] = (245, 248, 255, a)
white.save(out / "acadience-mark-white.png")

icon = Image.new("RGBA", (256, 256), (14, 27, 46, 255))
mark = white.resize((188, 188), Image.LANCZOS)
icon.alpha_composite(mark, (34, 34))
icon.resize((64, 64), Image.LANCZOS).save(out / "acadience-icon.png")
print("created", crop.size, square.size)
