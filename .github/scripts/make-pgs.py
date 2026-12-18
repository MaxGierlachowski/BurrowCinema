"""Writes a PGS subtitle stream (.sup, the image subtitles of Blu-rays) for the test media: one cue, a light bar with a
dark frame at the bottom of the picture, shown from FROM to UNTIL seconds. ffmpeg decodes PGS but cannot encode it.
Format: segments PCS, WDS, PDS, ODS, END per display set (US patent 2009/0185789 / ffmpeg libavcodec/pgssubdec.c).

  python3 make-pgs.py out.sup [video width] [video height]
"""
import struct
import sys

FROM, UNTIL = 1.0, 58.0
PCS, WDS, PDS, ODS, END = 0x16, 0x17, 0x14, 0x15, 0x80


def segment(kind, pts, payload=b''):
    ticks = round(pts * 90_000)  # 90 kHz clock
    return b'PG' + struct.pack('>IIBH', ticks, 0, kind, len(payload)) + payload


def rle_line(runs):
    """runs: (palette index, length) pairs of one line, PGS run-length coded."""
    out = bytearray()
    for color, length in runs:
        if color != 0 and length == 1:
            out.append(color)
            continue
        if length < 64:
            out += bytes([0x00, (0x80 if color else 0x00) | length])
        else:
            out += bytes([0x00, (0xC0 if color else 0x40) | (length >> 8), length & 0xFF])
        if color:
            out.append(color)
    return bytes(out) + b'\x00\x00'  # end of line


def display_set(pts, width, height, box):
    x, y, w, h = box
    state = 0x80  # epoch start
    composition = struct.pack('>HHBHBBBB', width, height, 0x10, 0, state, 0, 0, 1) + struct.pack('>HBBHH', 0, 0, 0, x, y)
    window = struct.pack('>BBHHHH', 1, 0, x, y, w, h)
    # Palette entries: index, Y, Cr, Cb, alpha. 1 = light, 2 = dark frame.
    palette = struct.pack('>BB', 0, 0) + bytes([1, 235, 128, 128, 255, 2, 16, 128, 128, 255])
    frame = 4
    lines = []
    for row in range(h):
        if row < frame or row >= h - frame:
            lines.append(rle_line([(2, w)]))
        else:
            lines.append(rle_line([(2, frame), (1, w - 2 * frame), (2, frame)]))
    data = b''.join(lines)
    obj = struct.pack('>HBB', 0, 0, 0xC0) + (len(data) + 4).to_bytes(3, 'big') + struct.pack('>HH', w, h) + data
    return segment(PCS, pts, composition) + segment(WDS, pts, window) + segment(PDS, pts, palette) + segment(ODS, pts, obj) + segment(END, pts)


def clear_set(pts, width, height, box):
    x, y, w, h = box
    composition = struct.pack('>HHBHBBBB', width, height, 0x10, 1, 0x00, 0, 0, 0)
    return segment(PCS, pts, composition) + segment(WDS, pts, struct.pack('>BBHHHH', 1, 0, x, y, w, h)) + segment(END, pts)


def main():
    out = sys.argv[1]
    width = int(sys.argv[2]) if len(sys.argv) > 2 else 640
    height = int(sys.argv[3]) if len(sys.argv) > 3 else 360
    box = (width // 4, height - height // 5, width // 2, height // 8)
    with open(out, 'wb') as file:
        file.write(display_set(FROM, width, height, box) + clear_set(UNTIL, width, height, box))


main()
