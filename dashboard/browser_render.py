"""
Frame-by-frame MP4 / still renderer for all browser (Three.js / Canvas 2D / React + Vite) projects.

Never modifies original project files. Launches headless Chrome/Chromium with D3D11 hardware GPU
acceleration via Playwright and drives animation time deterministically:

  settime   calls window.setTime(t) per frame (love-heart-td, code-sakura/reel, her-garden)
  clock     installs Playwright's deterministic fake clock and advances 1/fps per frame
  exporter  triggers the page's built-in WebCodecs exporter (particle-rose-bouquet)

Usage:  python browser_render.py job.json
Emits "PROGRESS current/total" lines consumed by the dashboard render queue.
"""
import functools, http.server, json, math, os, shutil, socket, subprocess, sys, threading, time, urllib.request
from datetime import datetime

from playwright.sync_api import sync_playwright

T0 = datetime(2026, 1, 1, 0, 0, 0)


def log(*a):
    print(*a, flush=True)


def ffmpeg_exe():
    exe = shutil.which('ffmpeg')
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def port_open(port):
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(('127.0.0.1', port)) == 0


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_static_server(directory):
    port = free_port()
    handler = functools.partial(QuietHandler, directory=os.path.abspath(directory))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def start_dev_server(cfg):
    """Start `npm run dev` for a Vite project (or reuse if already listening) and wait until ready."""
    port = cfg.get('port') or free_port()
    if port_open(port):
        log(f'reusing running dev server on port {port}')
        return None, port
    vite_js = os.path.join(cfg['cwd'], 'node_modules', 'vite', 'bin', 'vite.js')
    if os.path.exists(vite_js):
        cmd = ['node', vite_js, '--port', str(port), '--strictPort', '--host', '127.0.0.1']
        shell = False
    else:
        cmd = f'npm run dev -- --port {port} --strictPort --host 127.0.0.1'
        shell = True
    log('starting vite server on port', port)
    proc = subprocess.Popen(cmd, cwd=cfg['cwd'], shell=shell, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT,
                            creationflags=getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0))
    for _ in range(240):
        if proc.poll() is not None:
            raise SystemExit(f'Vite server exited early with code {proc.returncode}')
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=1)
            return proc, port
        except Exception:
            time.sleep(0.35)
    kill_tree(proc)
    raise SystemExit('Vite dev server did not start within timeout')


def kill_tree(proc):
    if proc and proc.poll() is None:
        subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)


class Encoder:
    def __init__(self, out, fps, audio=None):
        os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
        cmd = [ffmpeg_exe(), '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', str(fps), '-i', '-']
        if audio and os.path.exists(audio):
            cmd += ['-i', audio, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-shortest']
        cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
                '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-movflags', '+faststart', out]
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    def write(self, jpg):
        self.p.stdin.write(jpg)

    def close(self):
        self.p.stdin.close()
        if self.p.wait() != 0:
            raise SystemExit('ffmpeg encoding failed')


class Actions:
    def __init__(self, page, actions, vw, vh):
        self.page, self.vw, self.vh = page, vw, vh
        self.todo = sorted([dict(a) for a in actions if 't' in a], key=lambda a: a['t'])
        self.continuous = [dict(a) for a in actions if 't' not in a]
        self.pull = None

    def before_frame(self, t):
        pg = self.page
        while self.todo and self.todo[0]['t'] <= t + 1e-6:
            a = self.todo.pop(0)
            kind = a['type']
            try:
                if kind == 'click':
                    pg.evaluate("s => { const el = document.querySelector(s); if (el) el.click(); }", a['selector'])
                elif kind == 'key':
                    pg.keyboard.press(a['key'])
                elif kind == 'eval':
                    pg.evaluate(a['js'])
                elif kind == 'pull':
                    x, y, s = pg.evaluate(
                        "i => { const p = strings[i].points, e = p[p.length - 1]; return [e.x, e.y, S]; }",
                        a['index']
                    )
                    pg.mouse.move(x, y)
                    pg.mouse.down()
                    self.pull = dict(x=x, y=y, s=s, t0=t, hold=a.get('hold', 0.45))
            except Exception as e:
                log('action warning:', kind, e)
        if self.pull:
            p = self.pull
            k = min(1.0, (t - p['t0']) / max(p['hold'], 1e-3))
            pg.mouse.move(p['x'] + 6 * p['s'] * k, p['y'] + 78 * p['s'] * k)
            if k >= 1.0 - 1e-6:
                pg.mouse.up()
                self.pull = None
        for a in self.continuous:
            if a['type'] == 'mouse_sweep' and t >= a.get('from', 0):
                cx, cy = a.get('cx', 0.5), a.get('cy', 0.5)
                rx, ry = a.get('rx', 0.25), a.get('ry', 0.30)
                x = (cx + rx * math.sin(t * 2 * math.pi / a.get('px', 4.5))) * self.vw
                y = (cy + ry * math.sin(t * 2 * math.pi / a.get('py', 3.2) + 0.6)) * self.vh
                pg.mouse.move(x, y)


def launch_browser(p, preferred=None):
    args = [
        '--ignore-gpu-blocklist', '--enable-gpu', '--enable-gpu-rasterization', '--use-angle=d3d11',
        '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ]
    order = []
    if preferred:
        order.append(preferred)
    for ch in (None, 'chrome', 'msedge'):
        if ch not in order:
            order.append(ch)
    for ch in order:
        try:
            b = p.chromium.launch(channel=ch, headless=True, args=args) if ch else p.chromium.launch(headless=True, args=args)
            log('browser:', ch or 'playwright-chromium')
            return b
        except Exception as e:
            log('browser fallback:', ch, str(e).splitlines()[0])
    raise SystemExit('Could not launch Chromium, Chrome, or Edge')


def main():
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    mode = cfg.get('mode', 'clock')
    fps, dur = cfg.get('fps', 30), float(cfg.get('duration', 10))
    vw, vh, dsf = int(cfg.get('width', 540)), int(cfg.get('height', 960)), float(cfg.get('dsf', 2))
    still = cfg.get('still')
    out = cfg.get('out')
    total = 1 if still is not None else max(1, int(round(dur * fps)))

    static_srv = None
    dev_proc = None
    url = cfg['url']

    try:
        if cfg.get('static_dir'):
            static_srv, sport = start_static_server(cfg['static_dir'])
            url = f'http://127.0.0.1:{sport}/{url.lstrip("/")}'
        elif cfg.get('dev_server'):
            dev_proc, dport = start_dev_server(cfg['dev_server'])
            url = url.replace('{port}', str(dport))

        with sync_playwright() as p:
            browser = launch_browser(p, cfg.get('browser'))
            ctx = browser.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=dsf, accept_downloads=True)
            page = ctx.new_page()
            page.set_default_timeout(300000)
            page.on('pageerror', lambda e: log('page error:', e))
            seen = []
            page.on('console', lambda m: (seen.append(m.text), m.type == 'error' and log('console error:', m.text[:300])))

            if mode == 'clock':
                page.clock.install(time=T0)
                page.clock.pause_at(T0)

            if cfg.get('init_js'):
                page.add_init_script(cfg['init_js'])

            log('opening', url)
            page.goto(url, wait_until='load', timeout=300000)
            try:
                page.wait_for_load_state('networkidle', timeout=45000)
            except Exception:
                pass

            if cfg.get('ready'):
                if mode == 'clock':
                    t_wait = time.time()
                    while not page.evaluate(f'Boolean({cfg["ready"]})'):
                        if time.time() - t_wait > 120:
                            raise SystemExit(f'ready condition timed out: {cfg["ready"]}')
                        page.clock.run_for(16)
                        page.wait_for_timeout(120)
                else:
                    page.wait_for_function(cfg['ready'], timeout=300000)
            if cfg.get('ready_console'):
                t_wait = time.time()
                while not any(cfg['ready_console'] in s for s in seen):
                    if time.time() - t_wait > 120:
                        log('warning: ready_console timeout waiting for', cfg['ready_console'])
                        break
                    if mode == 'clock':
                        page.clock.run_for(16)
                    page.wait_for_timeout(150)
            if cfg.get('await'):
                info = page.evaluate(f'(async () => JSON.stringify(await ({cfg["await"]})))()')
                log('ready:', info)

            # Inject any personal photo / image files into <input type="file"> controls
            for fspec in cfg.get('files', []):
                fpath = fspec.get('path')
                if fpath and os.path.exists(fpath):
                    log('injecting file:', fspec['selector'], '<-', os.path.basename(fpath))
                    page.locator(fspec['selector']).set_input_files(fpath)
                    page.wait_for_timeout(450)
                    if mode == 'clock':
                        page.clock.run_for(32)

            page.wait_for_timeout(int(cfg.get('warmup', 0.6) * 1000))
            if cfg.get('eval_before'):
                page.evaluate(cfg['eval_before'])

            try:
                gpu = page.evaluate("""() => {
                    const c = document.createElement('canvas');
                    const g = c.getContext('webgl2') || c.getContext('webgl');
                    if (!g) return '2D canvas / no WebGL';
                    const e = g.getExtension('WEBGL_debug_renderer_info');
                    return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'WebGL';
                }""")
                log('GPU:', gpu)
            except Exception:
                pass

            if cfg.get('hide'):
                page.add_style_tag(content=','.join(cfg['hide']) + '{display:none !important}')
            if cfg.get('css'):
                page.add_style_tag(content=cfg['css'])

            if mode == 'exporter':
                run_exporter(page, cfg, out)
                browser.close()
                return

            acts = Actions(page, cfg.get('actions', []), vw, vh)
            enc = Encoder(out, fps, cfg.get('audio')) if still is None else None
            call = cfg.get('settime', 'window.setTime({t})')
            now_ms = 0
            t_start = time.time()

            if still is not None:
                t_target = float(still)
                if mode == 'clock':
                    tt = 0.0
                    step_s = 1.0 / fps
                    while tt < t_target - 1e-9:
                        acts.before_frame(tt)
                        dt_s = min(step_s, t_target - tt)
                        page.clock.run_for(max(1, int(round(dt_s * 1000))))
                        tt += dt_s
                    acts.before_frame(t_target)
                    page.clock.run_for(16)
                else:
                    acts.before_frame(t_target)
                    page.evaluate(call.replace('{t}', repr(t_target)))
                page.wait_for_timeout(100)
                still_out = cfg['still_out']
                os.makedirs(os.path.dirname(os.path.abspath(still_out)), exist_ok=True)
                img_type = 'png' if still_out.lower().endswith('.png') else 'jpeg'
                kw = {'path': still_out, 'type': img_type}
                if img_type == 'jpeg':
                    kw['quality'] = 92
                page.screenshot(**kw)
                log('PROGRESS 1/1')
                log('saved still', still_out)
            else:
                for i in range(total):
                    t = i / fps
                    if mode == 'clock':
                        acts.before_frame(t)
                        target_ms = int(round(t * 1000))
                        if target_ms > now_ms:
                            page.clock.run_for(target_ms - now_ms)
                            now_ms = target_ms
                        elif i == 0:
                            page.clock.run_for(16)
                            now_ms = 16
                    else:
                        acts.before_frame(t)
                        page.evaluate(call.replace('{t}', repr(float(t))))
                    enc.write(page.screenshot(type='jpeg', quality=93))
                    if i % 15 == 0 or i == total - 1:
                        el = time.time() - t_start
                        log(f'PROGRESS {i + 1}/{total}  ({el:.0f}s)')
                enc.close()
                log('saved', out)
            browser.close()
    finally:
        if static_srv:
            static_srv.shutdown()
        kill_tree(dev_proc)


def run_exporter(page, cfg, out):
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    log('starting built-in exporter:', cfg['exporter_key'])
    holder = {}
    page.on('download', lambda d: holder.setdefault('d', d))
    page.keyboard.press(cfg['exporter_key'])
    t0 = time.time()
    while 'd' not in holder:
        page.wait_for_timeout(1000)
        try:
            k = page.evaluate("""() => {
                const el = document.querySelector('.progress');
                if (!el) return null;
                const m = /scaleX\\(([0-9.]+)\\)/.exec(el.style.transform);
                return m ? parseFloat(m[1]) : null;
            }""")
            if k is not None:
                log(f'PROGRESS {int(k * 1000)}/1000  ({time.time() - t0:.0f}s)')
        except Exception:
            pass
        if time.time() - t0 > 7200:
            raise SystemExit('export timed out')
    d = holder['d']
    tmp = out + '.part'
    d.save_as(tmp)
    if cfg.get('audio') and os.path.exists(cfg['audio']):
        subprocess.run([ffmpeg_exe(), '-y', '-v', 'error', '-i', tmp, '-i', cfg['audio'], '-map', '0:v', '-map', '1:a',
                        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', out], check=True)
        os.remove(tmp)
    else:
        os.replace(tmp, out)
    log('PROGRESS 1000/1000')
    log('saved', out)


if __name__ == '__main__':
    main()
