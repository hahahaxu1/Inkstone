from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ICON_DIR = ROOT / 'src-tauri' / 'icons'
ICON_DIR.mkdir(parents=True, exist_ok=True)

SIZE = 1024
image = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)
paper = (247, 244, 237, 255)
ink = (35, 34, 31, 255)
accent = (88, 111, 99, 255)
line = (215, 209, 196, 255)

draw.rounded_rectangle((42, 42, SIZE - 42, SIZE - 42), radius=196, fill=paper, outline=line, width=12)
# Outer geometric mark
mark = [(292, 262), (682, 226), (726, 706), (338, 758)]
draw.line(mark + [mark[0]], fill=ink, width=46, joint='curve')
# Inner paper fold / stone basin
draw.line([(382, 326), (382, 654), (628, 630), (628, 300)], fill=ink, width=32, joint='curve')
draw.line([(382, 654), (628, 300)], fill=accent, width=30)
draw.ellipse((648, 246, 706, 304), fill=accent)
# A quiet baseline
draw.line((214, 820, 810, 820), fill=(154, 126, 81, 255), width=22)

image.save(ICON_DIR / 'icon.png')
for size, name in [(32, '32x32.png'), (128, '128x128.png'), (256, '128x128@2x.png')]:
    image.resize((size, size), Image.Resampling.LANCZOS).save(ICON_DIR / name)
image.resize((256, 256), Image.Resampling.LANCZOS).save(
    ICON_DIR / 'icon.ico',
    format='ICO',
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
)

# Original SVG source
svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <rect x="42" y="42" width="940" height="940" rx="196" fill="#F7F4ED" stroke="#D7D1C4" stroke-width="12"/>
  <path d="M292 262 682 226 726 706 338 758Z" fill="none" stroke="#23221F" stroke-width="46" stroke-linejoin="round"/>
  <path d="M382 326v328l246-24V300" fill="none" stroke="#23221F" stroke-width="32" stroke-linejoin="round"/>
  <path d="m382 654 246-354" fill="none" stroke="#586F63" stroke-width="30" stroke-linecap="round"/>
  <circle cx="677" cy="275" r="29" fill="#586F63"/>
  <path d="M214 820h596" stroke="#9A7E51" stroke-width="22" stroke-linecap="round"/>
</svg>
'''
(ICON_DIR / 'icon.svg').write_text(svg, encoding='utf-8')
print('icons generated')
