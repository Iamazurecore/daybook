"""Draws the app icons: a large white progress ring on blue. Needs cairocffi."""
import math, pathlib, cairocffi as c
OUT = pathlib.Path(__file__).parent.parent / 'site' / 'icons'
def icon(name, size, ring):  # ring = outer diameter as a share of the icon
    s = c.ImageSurface(c.FORMAT_RGB24, size, size); x = c.Context(s)
    g = c.LinearGradient(0, 0, 0, size); g.add_color_stop_rgb(0, .13, .56, 1); g.add_color_stop_rgb(1, 0, .40, .87)
    x.set_source(g); x.paint()
    w = size * ring * .2; r = size * ring / 2 - w / 2
    x.set_line_width(w); x.set_line_cap(c.LINE_CAP_ROUND)
    x.set_source_rgba(1, 1, 1, .3); x.arc(size/2, size/2, r, 0, 2*math.pi); x.stroke()
    x.set_source_rgb(1, 1, 1); x.arc(size/2, size/2, r, -math.pi/2, math.pi); x.stroke()
    s.write_to_png(str(OUT / name))
icon('icon-192.png', 192, .80); icon('icon-512.png', 512, .80)
icon('maskable-512.png', 512, .74)  # inside the 80% safe circle
icon('apple-touch-icon.png', 180, .80); icon('favicon-48.png', 48, .86)
