"""
Headless video / still capture for sorry-teddy (the original sorry_teddy.py is not changed).

pygame normally draws into a window in real time. Here the window is replaced by SDL's dummy
driver, pygame's clock is replaced by a frame counter, and every pygame.display.flip() hands the
finished frame to ffmpeg. The result looks exactly like the window, at a perfect 30 fps.

usage:
  python teddy_render.py --out teddy.mp4 [--seconds 14] [--fps 30]
  python teddy_render.py --still 9.0 --still-out teddy.png
"""
import argparse, os, shutil, subprocess, sys

os.environ['SDL_VIDEODRIVER'] = 'dummy'
os.environ['SDL_AUDIODRIVER'] = 'dummy'
os.environ.setdefault('PYGAME_HIDE_SUPPORT_PROMPT', '1')

ap = argparse.ArgumentParser()
ap.add_argument('--project', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sorry-teddy'))
ap.add_argument('--out')
ap.add_argument('--seconds', type=float, default=14.0)
ap.add_argument('--fps', type=int, default=30)
ap.add_argument('--still', type=float)
ap.add_argument('--still-out', default='teddy_still.png')
a = ap.parse_args()

sys.path.insert(0, os.path.abspath(a.project))
import pygame  # noqa: E402
import sorry_teddy  # noqa: E402

state = {'frame': 0}
total = 1 if a.still is not None else int(a.seconds * a.fps)
start_frame = int(round(a.still * a.fps)) if a.still is not None else 0


def ffmpeg_exe():
    exe = shutil.which('ffmpeg')
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


enc = None
if a.still is None:
    if not a.out:
        raise SystemExit('--out or --still is required')
    enc = subprocess.Popen([ffmpeg_exe(), '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                            '-s', f'{sorry_teddy.W}x{sorry_teddy.H}', '-r', str(a.fps), '-i', '-',
                            '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
                            '-movflags', '+faststart', a.out], stdin=subprocess.PIPE)


class Clock:
    def tick(self, *_):
        return 1000 // a.fps


def get_ticks():
    return int((start_frame + state['frame']) * 1000 / a.fps)


real_flip = pygame.display.flip


def flip():
    surf = pygame.display.get_surface()
    if a.still is not None:
        pygame.image.save(surf, a.still_out)
        print('saved still', a.still_out, flush=True)
        raise SystemExit(0)
    enc.stdin.write(pygame.image.tobytes(surf, 'RGB'))
    state['frame'] += 1
    f = state['frame']
    if f % 15 == 0 or f == total:
        print(f'PROGRESS {f}/{total}', flush=True)
    if f >= total:
        raise SystemExit(0)


pygame.time.Clock = Clock
pygame.time.get_ticks = get_ticks
pygame.display.flip = flip

try:
    if a.still is not None:
        # replay from t=0 so the random glow history matches a real run, but only save the requested frame
        target = start_frame
        start_frame = 0

        def flip_until():
            if state['frame'] >= target:
                surf = pygame.display.get_surface()
                pygame.image.save(surf, a.still_out)
                print('saved still', a.still_out, flush=True)
                raise SystemExit(0)
            state['frame'] += 1
        pygame.display.flip = flip_until
    sorry_teddy.main()
except SystemExit:
    pass
finally:
    if enc:
        enc.stdin.close()
        enc.wait()
        print('saved', a.out, flush=True)
    pygame.quit()
