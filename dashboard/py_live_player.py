"""
Interactive desktop preview window for offline-rendered Python reels (krishna_beats, krishna_code, wrap2026).
Does not modify the original scripts. Opens an OpenCV HighGUI window with keyboard controls:
  Space = pause / play    R = restart    A / Left = -2s    D / Right = +2s    Esc / Q = quit
"""
import argparse, os, sys, time
import cv2, numpy as np
from PIL import Image, ImageOps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kind', required=True, choices=['krishna-beats', 'krishna-code', 'wrap-of-2026'])
    ap.add_argument('--project-dir', required=True)
    ap.add_argument('--photos')
    ap.add_argument('--face')
    ap.add_argument('--music')
    ap.add_argument('--seconds', type=float, default=18.0)
    a = ap.parse_args()

    sys.path.insert(0, os.path.abspath(a.project_dir))

    if a.kind == 'krishna-beats':
        import krishna_beats as K
        K.init()
        dur = K.DUR
        title = 'Krishna Beats · Live Preview (Space=Pause, R=Restart, A/D=Seek, Esc=Quit)'
        get_bgr = lambda t: K.frame(t)
    elif a.kind == 'krishna-code':
        import krishna_code as K
        K.init()
        dur = K.DUR
        title = 'Krishna.awaken() · Live Preview (Space=Pause, R=Restart, A/D=Seek, Esc=Quit)'
        get_bgr = lambda t: K.frame(t)
    else:
        import wrap2026 as W
        photos = W.load_photos(a.photos)
        face = np.asarray(ImageOps.exif_transpose(Image.open(a.face)).convert('RGB'))
        film = W.Wrap(photos, face, a.music, a.seconds)
        dur = float(a.seconds)
        title = 'Wrap of 2026 · Live Preview (Space=Pause, R=Restart, A/D=Seek, Esc=Quit)'
        get_bgr = lambda t: film.frame(t)[..., ::-1]

    win_w, win_h = 495, 880
    cv2.namedWindow(title, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(title, win_w, win_h)

    t = 0.0
    paused = False
    last = time.perf_counter()

    while True:
        now = time.perf_counter()
        dt = now - last
        last = now
        if not paused:
            t += dt
            if t >= dur:
                t = 0.0

        bgr = get_bgr(min(max(t, 0.0), dur - 0.01))
        disp = cv2.resize(bgr, (win_w, win_h), interpolation=cv2.INTER_AREA)
        bar_w = int(win_w * (t / max(dur, 0.1)))
        cv2.rectangle(disp, (0, win_h - 4), (bar_w, win_h), (80, 200, 255), -1)
        cv2.imshow(title, disp)

        k = cv2.waitKeyEx(1)
        try:
            if cv2.getWindowProperty(title, cv2.WND_PROP_VISIBLE) < 1:
                break
        except cv2.error:
            break
        if k in (27, ord('q'), ord('Q')):
            break
        elif k == ord(' '):
            paused = not paused
            last = time.perf_counter()
        elif k in (ord('r'), ord('R')):
            t = 0.0
            last = time.perf_counter()
        elif k in (ord('a'), ord('A'), 2424832):
            t = max(0.0, t - 2.0)
        elif k in (ord('d'), ord('D'), 2555904):
            t = min(dur - 0.05, t + 2.0)

    cv2.destroyAllWindows()


if __name__ == '__main__':
    main()
