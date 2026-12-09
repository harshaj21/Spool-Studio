"""Convert transparent Cycles frames to web assets (Pillow, ffmpeg with libvpx-vp9).

    python finish_recorder.py /your/output/directory

The contact shadow is laid behind the transparent render so the same deck can
sit on any paper-colored canvas. For animation, pass --animate to Blender first.
"""
from PIL import Image,ImageDraw,ImageFilter
import sys,subprocess,json,math
from pathlib import Path
root=Path(sys.argv[1]);poster=Image.open(root/'recorder.png').convert('RGBA');sw,sh=poster.size
def shadow():
    # Diffuse shadow follows the physical footprint in this orthographic view.
    mask=Image.new('L',(sw,sh));d=ImageDraw.Draw(mask)
    d.polygon([(96,562),(221,530),(724,623),(635,652),(563,676)],fill=72)
    mask=mask.filter(ImageFilter.GaussianBlur(18))
    m2=Image.new('L',(sw,sh));d=ImageDraw.Draw(m2)
    d.polygon([(110,560),(219,554),(711,624),(625,658),(578,663)],fill=42)
    m2=m2.filter(ImageFilter.GaussianBlur(5))
    s=Image.new('RGBA',(sw,sh),(35,28,19,0));s.putalpha(mask)
    s2=Image.new('RGBA',(sw,sh),(36,29,20,0));s2.putalpha(m2);s.alpha_composite(s2);return s
s=shadow()
def frame(img):
    f=s.copy();f.alpha_composite(img);return f.crop((32,20,776,700))
frame(poster).save(root/'recorder.webp',quality=91,method=6)
raw=sorted((root/'motion-frames').glob('*.png'))
if raw:
    # Feathered physical annuli leave the unmoving hub, rim and enclosure perfectly still.
    coords=json.loads((root/'projection.json').read_text())
    ring=Image.new('L',poster.size)
    draw=ImageDraw.Draw(ring)
    for center,u,v in coords:
        def ellipse(r):
            poly=[]
            for i in range(144):
                a=2*math.pi*i/144
                poly.append(tuple(center[k]+r*((u[k]-center[k])*math.cos(a)+(v[k]-center[k])*math.sin(a)) for k in (0,1)))
            return poly
        draw.polygon(ellipse(.983),fill=255);draw.polygon(ellipse(.221),fill=0)
    ring=ring.filter(ImageFilter.GaussianBlur(1.3))
    # The VP9 encoder expects even dimensions when producing 4:2:0 frames.
    cmd=['ffmpeg','-v','error','-y','-framerate','15','-f','image2pipe','-i','-',
         '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=black@0','-an','-c:v','libvpx-vp9',
         '-pix_fmt','yuva420p','-b:v','0','-crf','29','-row-mt','1','-threads','3',
         '-auto-alt-ref','0',str(root/'recorder.webm')]
    frames=[]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as p:
        for src in raw:
            animated=Image.composite(Image.open(src).convert('RGBA'),poster,ring)
            f=frame(animated);f.save(p.stdin,format='PNG');frames.append(f)
        p.stdin.close()
        if p.wait():raise RuntimeError('ffmpeg failed')
    frames[0].save(root/'recorder-motion.webp',save_all=True,append_images=frames[1:],duration=[67,67,66]*10,loop=0,quality=85,method=4)
