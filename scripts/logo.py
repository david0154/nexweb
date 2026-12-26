from PIL import Image, ImageDraw, ImageFont
F='/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'
def mark(s=1024):
    im=Image.new('RGBA',(s,s));d=ImageDraw.Draw(im);u=s/1024
    d.rounded_rectangle([0,0,s,s],int(220*u),fill='#123C35')
    p=[(290*u,730*u),(290*u,294*u),(734*u,730*u),(734*u,294*u)]
    d.line(p,fill='#F4FBF8',width=int(96*u),joint='curve')
    for i,(x,y) in enumerate(p):
        r=(86 if i==3 else 48)*u
        d.ellipse([x-r,y-r,x+r,y+r],fill='#FFB000' if i==3 else '#F4FBF8')
    return im
c=Image.new('RGBA',(1200,360));c.alpha_composite(mark(280),(30,40));d=ImageDraw.Draw(c)
d.text((350,70),'NexWeb',font=ImageFont.truetype(F%'-Bold',150),fill='#123C35')
d.text((358,252),'Developed by Nexuzy Lab',font=ImageFont.truetype(F%'',48),fill='#4A6B64')
c.save('apps/search-web/public/logo.png')
mark().save('apps/search-web/public/logo.ico',sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
