"""Draws the app icons: a large white bell on blue. Needs cairocffi.
Give the files a new name when the design changes, so installed copies notice."""
import math, pathlib, cairocffi as c
OUT = pathlib.Path(__file__).parent.parent / 'site' / 'icons'
def icon(name, size, height):  # height = the bell's height as a share of the icon
    s = c.ImageSurface(c.FORMAT_RGB24, size, size); x = c.Context(s)
    g = c.LinearGradient(0, 0, 0, size); g.add_color_stop_rgb(0, .13, .56, 1); g.add_color_stop_rgb(1, 0, .40, .87)
    x.set_source(g); x.paint(); x.set_source_rgb(1, 1, 1)
    k = size * height / 100  # the bell is drawn in a box 100 units high, centred on x = 0
    x.translate(size / 2, size * (1 - height) / 2); x.scale(k, k)
    x.arc(0, 8, 8, 0, 2 * math.pi); x.fill()                      # loop
    x.move_to(0, 7)                                               # body
    x.curve_to(19, 7, 31, 21, 31, 40); x.curve_to(31, 58, 35, 63, 42, 70)
    x.curve_to(46, 74.5, 43.5, 80, 38, 80); x.line_to(-38, 80)
    x.curve_to(-43.5, 80, -46, 74.5, -42, 70); x.curve_to(-35, 63, -31, 58, -31, 40)
    x.curve_to(-31, 21, -19, 7, 0, 7); x.close_path(); x.fill()
    x.arc(0, 86, 14, 0, math.pi); x.close_path(); x.fill()        # clapper
    s.write_to_png(str(OUT / name))
icon('bell-192.png', 192, .70); icon('bell-512.png', 512, .70)
icon('bell-maskable-512.png', 512, .60)  # inside the 80% safe circle
icon('bell-apple-180.png', 180, .70); icon('bell-48.png', 48, .80)
