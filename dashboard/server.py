"""
Creative Code Reels — Centralized Local Web Dashboard Backend (FastAPI).

Features:
- Serves all 20 animations across all 18 folders without modifying original project files
- Non-invasively injects uploaded personal photos into web animations over HTTP
- Protects existing personal assets (e.g. wrap-of-2026/my_photos/ and existing .mp4 renders) read-only
- Live Run / Stop process manager for Python OpenGL/Pygame windows, Vite dev servers, and Web scenes
- Sequential GPU-safe Render Queue with real-time frame progress bars, cancellation, and error logs
"""
import collections, contextlib, datetime, json, mimetypes, os, queue, re, shutil, socket, subprocess, tempfile, threading, time, urllib.request, uuid
from typing import List, Optional

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from projects import (
    DASH_ROOT, PROJECTS, PROJECTS_BY_ID,
    PY_DASH, PY_KRISHNA, PY_TEDDY, PY_VALLEY, PY_WRAP, REPO_ROOT,
)

UPLOADS_DIR = os.path.join(DASH_ROOT, 'uploads')
RENDERS_DIR = os.path.join(DASH_ROOT, 'renders')
PREVIEWS_DIR = os.path.join(DASH_ROOT, 'previews')
LOGS_DIR = os.path.join(DASH_ROOT, 'logs')
STATIC_DIR = os.path.join(DASH_ROOT, 'static')
ASSETS_DIR = os.path.join(DASH_ROOT, 'assets')
VENDOR_THREE = os.path.join(DASH_ROOT, 'vendor', 'node_modules', 'three')
SAMPLE_PORTRAIT = os.path.join(ASSETS_DIR, 'sample_portrait.png')
HISTORY_FILE = os.path.join(RENDERS_DIR, 'history.json')

for _d in (UPLOADS_DIR, RENDERS_DIR, PREVIEWS_DIR, LOGS_DIR, STATIC_DIR, ASSETS_DIR):
    os.makedirs(_d, exist_ok=True)

mimetypes.add_type('application/javascript', '.js')
mimetypes.add_type('application/javascript', '.mjs')
mimetypes.add_type('font/woff2', '.woff2')
mimetypes.add_type('image/webp', '.webp')


def ffmpeg_exe() -> str:
    exe = shutil.which('ffmpeg')
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def free_port(preferred: Optional[int] = None) -> int:
    if preferred:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            with contextlib.suppress(OSError):
                s.bind(('127.0.0.1', preferred))
                return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def kill_process_tree(proc: Optional[subprocess.Popen]):
    if proc is None:
        return
    if proc.poll() is None:
        subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)


def sanitize_filename(name: str) -> str:
    base = os.path.basename(name or 'upload')
    clean = re.sub(r'[^A-Za-z0-9._() -]+', '_', base).strip(' .')
    return clean or f'file_{int(time.time())}'


# ───────────────────────────── Asset Management (Read-Only Protection) ─────────────────────────────
IMAGE_EXTS = ('.jpg', '.jpeg', '.png', '.webp')
AUDIO_EXTS = ('.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac')


def slot_dir(project_id: str, slot: str) -> str:
    p = os.path.join(UPLOADS_DIR, project_id, slot)
    os.makedirs(p, exist_ok=True)
    return p


def list_slot_files(project_id: str, slot: str) -> list:
    d = os.path.join(UPLOADS_DIR, project_id, slot)
    if not os.path.isdir(d):
        return []
    out = []
    for fn in sorted(os.listdir(d)):
        fp = os.path.join(d, fn)
        if os.path.isfile(fp):
            out.append({
                'name': fn,
                'size': os.path.getsize(fp),
                'url': f'/uploads/{project_id}/{slot}/{fn}',
                'path': fp,
                'protected': False,
            })
    return out


def list_protected_photos(proj: dict) -> list:
    pdir = proj.get('protected_photos_dir')
    if not pdir or not os.path.isdir(pdir):
        return []
    out = []
    for fn in sorted(os.listdir(pdir)):
        fp = os.path.join(pdir, fn)
        if os.path.isfile(fp) and fn.lower().endswith(IMAGE_EXTS):
            out.append({
                'name': fn,
                'size': os.path.getsize(fp),
                'url': f'/api/projects/{proj["id"]}/protected-photo/{fn}',
                'path': fp,
                'protected': True,
            })
    return out


def project_asset_state(proj: dict) -> dict:
    pid = proj['id']
    slots = {}
    missing = []
    protected = list_protected_photos(proj)
    for spec in proj.get('assets', []):
        s = spec['slot']
        files = list_slot_files(pid, s)
        total_count = len(files) + (len(protected) if s == 'photos' else 0)
        slots[s] = {
            'spec': spec,
            'files': files,
            'protected_files': protected if s == 'photos' else [],
            'count': total_count,
        }
        if spec.get('required') and total_count == 0:
            missing.append(spec['label'])
    return {
        'ready': len(missing) == 0,
        'missing_required': missing,
        'slots': slots,
    }


def resolve_single_asset(pid: str, slot: str) -> Optional[str]:
    files = list_slot_files(pid, slot)
    return files[-1]['path'] if files else None


# ───────────────────────────── Live Run / Stop Manager ─────────────────────────────
class RunManager:
    def __init__(self):
        self.lock = threading.Lock()
        self.sessions = {}   # project_id -> dict(proc, kind, url, variant, started_at, logs)

    def status_of(self, pid: str) -> dict:
        with self.lock:
            s = self.sessions.get(pid)
            if not s:
                return {'running': False, 'logs_count': 0}
            proc = s.get('proc')
            if proc is not None and proc.poll() is not None:
                s['active'] = False
                s['exit_code'] = proc.returncode
            active = s.get('active', False)
            return {
                'running': active,
                'kind': s['kind'],
                'pid': proc.pid if (proc and active) else None,
                'live_url': s.get('url') if active else None,
                'started_at': s.get('started_at'),
                'exit_code': s.get('exit_code'),
                'logs_count': len(s['logs']),
            }

    def logs_of(self, pid: str) -> list:
        with self.lock:
            s = self.sessions.get(pid)
            return list(s['logs']) if s else []

    def start(self, proj: dict, variant_path: Optional[str] = None, use_fallback: bool = True) -> dict:
        pid = proj['id']
        self.stop(pid)
        kind = proj['run_kind']
        logs = collections.deque(maxlen=400)
        now_iso = datetime.datetime.now().strftime('%H:%M:%S')

        if kind == 'web_static':
            entry = variant_path or proj['entry']
            q = '?fallback=1' if use_fallback else ''
            url = f'/projects/{pid}/{entry}{q}'
            logs.append(f'[{now_iso}] Opened interactive web stage: {url}')
            with self.lock:
                self.sessions[pid] = {
                    'kind': kind, 'proc': None, 'url': url,
                    'active': True, 'started_at': time.time(), 'logs': logs, 'exit_code': None,
                }
            return self.status_of(pid)

        if kind == 'web_vite':
            port = free_port(proj.get('preferred_port'))
            cwd = proj['vite_cwd']
            vite_js = os.path.join(cwd, 'node_modules', 'vite', 'bin', 'vite.js')
            if not os.path.exists(vite_js):
                raise HTTPException(400, f'node_modules missing in {proj["folder"]}; run npm install first.')
            cmd = ['node', vite_js, '--port', str(port), '--strictPort', '--host', '127.0.0.1']
            proc = subprocess.Popen(
                cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding='utf-8', errors='replace',
                creationflags=getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0),
            )
            entry = variant_path or proj.get('vite_entry', '/')
            url = f'http://127.0.0.1:{port}{entry}'
            logs.append(f'[{now_iso}] Starting Vite dev server on port {port}...')
            self._attach_reader(proc, logs)
            ready = False
            for _ in range(120):
                if proc.poll() is not None:
                    raise HTTPException(500, f'Vite dev server exited early (code {proc.returncode}). Check logs.')
                try:
                    urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=0.6)
                    ready = True
                    break
                except Exception:
                    time.sleep(0.25)
            if not ready:
                kill_process_tree(proc)
                raise HTTPException(500, 'Vite dev server timed out starting.')
            logs.append(f'[{datetime.datetime.now().strftime("%H:%M:%S")}] Ready at {url}')
            with self.lock:
                self.sessions[pid] = {
                    'kind': kind, 'proc': proc, 'url': url,
                    'active': True, 'started_at': time.time(), 'logs': logs, 'exit_code': None,
                }
            return self.status_of(pid)

        if kind == 'python_window':
            py_exe = proj['python_exe']
            script = proj['run_script']
            cwd = proj['run_cwd']
            proc = subprocess.Popen(
                [py_exe, script], cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding='utf-8', errors='replace',
                creationflags=getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0),
            )
            logs.append(f'[{now_iso}] Launched desktop window (PID {proc.pid}): {os.path.basename(script)}')
            self._attach_reader(proc, logs)
            with self.lock:
                self.sessions[pid] = {
                    'kind': kind, 'proc': proc, 'url': None,
                    'active': True, 'started_at': time.time(), 'logs': logs, 'exit_code': None,
                }
            return self.status_of(pid)

        if kind == 'python_preview':
            player = os.path.join(DASH_ROOT, 'py_live_player.py')
            if pid in ('krishna-beats', 'krishna-code'):
                py_exe = PY_KRISHNA
                pdir = os.path.join(REPO_ROOT, 'krishna-beats')
                cmd = [py_exe, player, '--kind', pid, '--project-dir', pdir]
            else:
                # wrap-of-2026 live preview window
                py_exe = PY_WRAP
                pdir = os.path.join(REPO_ROOT, 'wrap-of-2026')
                staging, face_path, music_path = prepare_wrap_inputs(proj, use_fallback=use_fallback)
                cmd = [py_exe, player, '--kind', 'wrap-of-2026', '--project-dir', pdir,
                       '--photos', staging, '--face', face_path]
                if music_path:
                    cmd += ['--music', music_path]
            proc = subprocess.Popen(
                cmd, cwd=pdir, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding='utf-8', errors='replace',
                creationflags=getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0),
            )
            logs.append(f'[{now_iso}] Launched live preview window (PID {proc.pid}) for {proj["title"]}')
            self._attach_reader(proc, logs)
            with self.lock:
                self.sessions[pid] = {
                    'kind': kind, 'proc': proc, 'url': None,
                    'active': True, 'started_at': time.time(), 'logs': logs, 'exit_code': None,
                }
            return self.status_of(pid)

        raise HTTPException(400, f'Unsupported run_kind: {kind}')

    def _attach_reader(self, proc: subprocess.Popen, logs: collections.deque):
        def _read():
            try:
                for line in proc.stdout:
                    s = line.rstrip()
                    if s:
                        logs.append(s)
            except Exception:
                pass
            rc = proc.wait()
            logs.append(f'[{datetime.datetime.now().strftime("%H:%M:%S")}] Process exited with code {rc}')
        threading.Thread(target=_read, daemon=True).start()

    def stop(self, pid: str) -> dict:
        with self.lock:
            s = self.sessions.get(pid)
            if not s:
                return {'running': False}
            proc = s.get('proc')
            s['active'] = False
        if proc is not None:
            kill_process_tree(proc)
            s['logs'].append(f'[{datetime.datetime.now().strftime("%H:%M:%S")}] Stopped by user.')
        return {'running': False}

    def stop_all(self):
        with self.lock:
            pids = list(self.sessions.keys())
        for pid in pids:
            self.stop(pid)


def prepare_wrap_inputs(proj: dict, use_fallback: bool = True):
    """Build a read-only temporary photo staging folder combining protected + uploaded photos without touching my_photos/."""
    pid = proj['id']
    uploaded_photos = [f['path'] for f in list_slot_files(pid, 'photos')]
    protected_photos = [f['path'] for f in list_protected_photos(proj)]
    all_photos = protected_photos + uploaded_photos
    if not all_photos:
        if use_fallback and os.path.exists(SAMPLE_PORTRAIT):
            all_photos = [SAMPLE_PORTRAIT]
        else:
            raise HTTPException(400, 'Wrap of 2026 requires photos. Upload photos in the Assets panel first.')

    face_path = resolve_single_asset(pid, 'face')
    if not face_path:
        if use_fallback:
            face_path = all_photos[0]
        else:
            raise HTTPException(400, 'Wrap of 2026 requires a Target Face photo. Upload one in the Assets panel.')

    music_path = resolve_single_asset(pid, 'music')
    staging = os.path.join(UPLOADS_DIR, 'wrap-of-2026', '_staging')
    if os.path.isdir(staging):
        shutil.rmtree(staging, ignore_errors=True)
    os.makedirs(staging, exist_ok=True)
    for idx, src in enumerate(all_photos):
        ext = os.path.splitext(src)[1].lower() or '.png'
        shutil.copy2(src, os.path.join(staging, f'mem_{idx:04d}{ext}'))
    return staging, face_path, music_path


# ───────────────────────────── Sequential GPU-Safe Render Queue ─────────────────────────────
PROGRESS_RE = re.compile(r'PROGRESS\s+(\d+)\s*/\s*(\d+)')
FRAME_SLASH_RE = re.compile(r'(?:frame|part\s+\d+:)\s+(\d+)\s*/\s*(\d+)', re.I)
FRAME_NUM_RE = re.compile(r'^frame\s+(\d+)\b', re.I)


class RenderQueue:
    def __init__(self):
        self.lock = threading.Lock()
        self.jobs = []         # ordered list of job dicts
        self.q = queue.Queue()
        self.current_proc: Optional[subprocess.Popen] = None
        self.current_job_id: Optional[str] = None
        self._load_history()
        self.worker = threading.Thread(target=self._loop, daemon=True)
        self.worker.start()

    def _load_history(self):
        if os.path.exists(HISTORY_FILE):
            try:
                hist = json.load(open(HISTORY_FILE, encoding='utf-8'))
                for j in hist[-40:]:
                    if j.get('status') in ('queued', 'rendering'):
                        j['status'] = 'cancelled'
                    self.jobs.append(j)
            except Exception:
                pass

    def _save_history(self):
        try:
            serializable = []
            for j in self.jobs[-50:]:
                c = dict(j)
                c['logs'] = list(j.get('logs', []))[-120:]
                serializable.append(c)
            with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
                json.dump(serializable, f, indent=2)
        except Exception:
            pass

    def enqueue(self, proj: dict, duration: Optional[float] = None, quality: str = 'high', use_fallback: bool = True) -> dict:
        pid = proj['id']
        st = project_asset_state(proj)
        if not st['ready'] and not use_fallback:
            raise HTTPException(400, f'Missing required assets for {proj["title"]}: {", ".join(st["missing_required"])}')

        dur = float(duration) if duration else float(proj['default_duration'])
        jid = datetime.datetime.now().strftime('%Y%m%d_%H%M%S_') + uuid.uuid4().hex[:6]
        out_name = f'{pid}_{jid}.mp4'
        out_path = os.path.join(RENDERS_DIR, out_name)
        job = {
            'id': jid,
            'project_id': pid,
            'title': proj['title'],
            'status': 'queued',
            'progress': 0.0,
            'frame_text': 'Waiting in queue...',
            'duration': dur,
            'quality': quality,
            'use_fallback': use_fallback,
            'created_at': time.time(),
            'started_at': None,
            'finished_at': None,
            'output_file': out_name,
            'output_url': None,
            'error': None,
            'logs': [],
        }
        with self.lock:
            self.jobs.append(job)
            self._save_history()
        self.q.put((jid, out_path))
        return self._public(job)

    def list_jobs(self) -> list:
        with self.lock:
            return [self._public(j, include_logs=False) for j in reversed(self.jobs)]

    def get_job(self, jid: str) -> Optional[dict]:
        with self.lock:
            for j in self.jobs:
                if j['id'] == jid:
                    return self._public(j, include_logs=True)
        return None

    def latest_render_for(self, pid: str) -> Optional[dict]:
        with self.lock:
            for j in reversed(self.jobs):
                if j['project_id'] == pid and j['status'] == 'completed' and j.get('output_url'):
                    fp = os.path.join(RENDERS_DIR, j['output_file'])
                    if os.path.exists(fp):
                        return {
                            'job_id': j['id'],
                            'url': j['output_url'],
                            'filename': j['output_file'],
                            'size': os.path.getsize(fp),
                            'finished_at': j['finished_at'],
                        }
        return None

    def cancel(self, jid: str) -> dict:
        with self.lock:
            target = next((j for j in self.jobs if j['id'] == jid), None)
            if not target:
                raise HTTPException(404, 'Job not found')
            if target['status'] == 'queued':
                target['status'] = 'cancelled'
                target['frame_text'] = 'Cancelled before start'
                target['finished_at'] = time.time()
                self._save_history()
                return self._public(target)
            if target['status'] == 'rendering':
                target['status'] = 'cancelled'
                target['frame_text'] = 'Cancelling...'
                proc = self.current_proc
            else:
                return self._public(target)
        if proc is not None:
            kill_process_tree(proc)
        return self.get_job(jid)

    def clear_finished(self):
        with self.lock:
            self.jobs = [j for j in self.jobs if j['status'] in ('queued', 'rendering')]
            self._save_history()

    def _public(self, j: dict, include_logs: bool = True) -> dict:
        d = dict(j)
        now = time.time()
        if j.get('started_at'):
            end = j.get('finished_at') or now
            d['elapsed_sec'] = round(max(0.0, end - j['started_at']), 1)
        else:
            d['elapsed_sec'] = 0.0
        if not include_logs:
            d['logs_tail'] = j.get('logs', [])[-3:]
            d.pop('logs', None)
        return d

    def _append_log(self, job: dict, log_fp, line: str):
        ts = datetime.datetime.now().strftime('%H:%M:%S')
        entry = f'[{ts}] {line}'
        with self.lock:
            job['logs'].append(entry)
            if len(job['logs']) > 600:
                job['logs'] = job['logs'][-600:]
        if log_fp:
            log_fp.write(entry + '\n')
            log_fp.flush()

    def _loop(self):
        while True:
            jid, out_path = self.q.get()
            with self.lock:
                job = next((j for j in self.jobs if j['id'] == jid), None)
                if not job or job['status'] == 'cancelled':
                    continue
                job['status'] = 'rendering'
                job['started_at'] = time.time()
                job['progress'] = 1.0
                job['frame_text'] = 'Initializing renderer...'
                self.current_job_id = jid
                self._save_history()

            log_path = os.path.join(LOGS_DIR, f'{jid}.log')
            try:
                with open(log_path, 'w', encoding='utf-8') as log_fp:
                    self._execute_job(job, out_path, log_fp)
                with self.lock:
                    if job['status'] != 'cancelled':
                        if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
                            job['status'] = 'completed'
                            job['progress'] = 100.0
                            job['frame_text'] = 'Completed'
                            job['output_url'] = f'/renders/{job["output_file"]}'
                        else:
                            job['status'] = 'failed'
                            job['error'] = 'Renderer finished without producing an MP4 output file.'
                            job['frame_text'] = 'Failed'
                    job['finished_at'] = time.time()
                    self._save_history()
            except Exception as e:
                with self.lock:
                    if job['status'] != 'cancelled':
                        job['status'] = 'failed'
                        job['error'] = str(e)
                        job['frame_text'] = 'Error'
                        job['logs'].append(f'[ERROR] {e}')
                    job['finished_at'] = time.time()
                    self._save_history()
            finally:
                with self.lock:
                    self.current_proc = None
                    self.current_job_id = None

    def _run_monitored(self, cmd: list, cwd: str, job: dict, log_fp, total_frames_hint: int, scale=(0.0, 100.0)):
        self._append_log(job, log_fp, 'CMD: ' + ' '.join(f'"{c}"' if ' ' in c else c for c in cmd))
        proc = subprocess.Popen(
            cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding='utf-8', errors='replace',
            creationflags=getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0),
        )
        with self.lock:
            if job['status'] == 'cancelled':
                kill_process_tree(proc)
                return
            self.current_proc = proc

        lo_pct, hi_pct = scale
        for raw in proc.stdout:
            line = raw.strip()
            if not line:
                continue
            self._append_log(job, log_fp, line)
            cur, tot = None, None
            m = PROGRESS_RE.search(line) or FRAME_SLASH_RE.search(line)
            if m:
                cur, tot = int(m.group(1)), max(1, int(m.group(2)))
            else:
                m2 = FRAME_NUM_RE.search(line)
                if m2 and total_frames_hint > 0:
                    cur, tot = int(m2.group(1)), total_frames_hint
            if cur is not None and tot:
                frac = min(1.0, max(0.0, cur / tot))
                with self.lock:
                    job['progress'] = round(lo_pct + frac * (hi_pct - lo_pct), 1)
                    job['frame_text'] = f'{cur} / {tot} frames'

        rc = proc.wait()
        with self.lock:
            cancelled = job['status'] == 'cancelled'
        if cancelled:
            return
        if rc != 0:
            raise RuntimeError(f'Process exited with code {rc}. Inspect job logs for details.')

    def _mux_audio(self, video_in: str, audio_in: str, video_out: str, job: dict, log_fp):
        self._append_log(job, log_fp, f'Muxing audio track: {os.path.basename(audio_in)}')
        cmd = [
            ffmpeg_exe(), '-y', '-v', 'error',
            '-i', video_in, '-i', audio_in,
            '-map', '0:v:0', '-map', '1:a:0',
            '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
            '-shortest', '-movflags', '+faststart', video_out,
        ]
        self._run_monitored(cmd, RENDERS_DIR, job, log_fp, 1, scale=(95.0, 99.5))

    def _execute_job(self, job: dict, out_path: str, log_fp):
        pid = job['project_id']
        proj = PROJECTS_BY_ID[pid]
        dur = float(job['duration'])
        fps = 30
        total_frames = max(1, int(round(dur * fps)))
        use_fb = bool(job.get('use_fallback', True))

        # 1. Wrap of 2026
        if pid == 'wrap-of-2026':
            staging, face_path, music_path = prepare_wrap_inputs(proj, use_fallback=use_fb)
            cmd = [
                PY_WRAP, os.path.join(REPO_ROOT, 'wrap-of-2026', 'wrap2026.py'),
                '--photos', staging, '--face', face_path,
                '--seconds', str(dur), '--out', out_path,
            ]
            if music_path:
                cmd += ['--music', music_path]
            self._run_monitored(cmd, os.path.join(REPO_ROOT, 'wrap-of-2026'), job, log_fp, total_frames)
            return

        # 2. Every Light Valley
        if pid == 'every-light-valley':
            audio_path = resolve_single_asset(pid, 'audio')
            raw_out = out_path + '.video.mp4' if audio_path else out_path
            cmd = [
                PY_VALLEY, os.path.join(REPO_ROOT, 'every-light-valley', 'render.py'),
                '--part', '0', str(total_frames), raw_out,
            ]
            self._run_monitored(cmd, os.path.join(REPO_ROOT, 'every-light-valley'), job, log_fp, total_frames,
                                scale=(2.0, 95.0 if audio_path else 99.0))
            if audio_path and job['status'] != 'cancelled':
                self._mux_audio(raw_out, audio_path, out_path, job, log_fp)
                with contextlib.suppress(OSError):
                    os.remove(raw_out)
            return

        # 3. Sorry Teddy
        if pid == 'sorry-teddy':
            audio_path = resolve_single_asset(pid, 'audio')
            raw_out = out_path + '.video.mp4' if audio_path else out_path
            cmd = [
                PY_TEDDY, os.path.join(DASH_ROOT, 'teddy_render.py'),
                '--seconds', str(dur), '--fps', str(fps), '--out', raw_out,
            ]
            self._run_monitored(cmd, os.path.join(REPO_ROOT, 'sorry-teddy'), job, log_fp, total_frames,
                                scale=(2.0, 95.0 if audio_path else 99.0))
            if audio_path and job['status'] != 'cancelled':
                self._mux_audio(raw_out, audio_path, out_path, job, log_fp)
                with contextlib.suppress(OSError):
                    os.remove(raw_out)
            return

        # 4. Krishna Beats
        if pid == 'krishna-beats':
            audio_path = resolve_single_asset(pid, 'audio')
            raw_out = out_path + '.video.mp4' if audio_path else out_path
            cmd = [
                PY_KRISHNA, os.path.join(REPO_ROOT, 'krishna-beats', 'krishna_beats.py'),
                '--render', raw_out,
            ]
            self._run_monitored(cmd, os.path.join(REPO_ROOT, 'krishna-beats'), job, log_fp, int(14.5 * 30),
                                scale=(2.0, 95.0 if audio_path else 99.0))
            if audio_path and job['status'] != 'cancelled':
                self._mux_audio(raw_out, audio_path, out_path, job, log_fp)
                with contextlib.suppress(OSError):
                    os.remove(raw_out)
            return

        # 5. Krishna Code (auto-generates krishna_audio.py WAV unless overridden)
        if pid == 'krishna-code':
            custom_audio = resolve_single_asset(pid, 'audio')
            wav_tmp = None
            if not custom_audio:
                wav_tmp = out_path + '.synth.wav'
                self._append_log(job, log_fp, 'Synthesizing stereo soundtrack via krishna_audio.py...')
                self._run_monitored(
                    [PY_KRISHNA, os.path.join(REPO_ROOT, 'krishna-beats', 'krishna_audio.py'), wav_tmp],
                    os.path.join(REPO_ROOT, 'krishna-beats'), job, log_fp, 1, scale=(1.0, 8.0)
                )
                audio_to_use = wav_tmp
            else:
                audio_to_use = custom_audio
            raw_out = out_path + '.video.mp4'
            cmd = [
                PY_KRISHNA, os.path.join(REPO_ROOT, 'krishna-beats', 'krishna_code.py'),
                '--render', raw_out,
            ]
            self._run_monitored(cmd, os.path.join(REPO_ROOT, 'krishna-beats'), job, log_fp, int(14.0 * 30),
                                scale=(8.0, 95.0))
            if job['status'] != 'cancelled' and audio_to_use and os.path.exists(audio_to_use):
                self._mux_audio(raw_out, audio_to_use, out_path, job, log_fp)
            with contextlib.suppress(OSError):
                if os.path.exists(raw_out):
                    os.remove(raw_out)
                if wav_tmp and os.path.exists(wav_tmp):
                    os.remove(wav_tmp)
            return

        # 6. Web & Vite Projects (via browser_render.py)
        rcfg = dict(proj['render_cfg'])
        rcfg['duration'] = dur
        rcfg['fps'] = fps
        rcfg['out'] = out_path
        if job.get('quality') == 'draft':
            rcfg['dsf'] = 1.0
            if 'url' in rcfg and 'q=high' in rcfg['url']:
                rcfg['url'] = rcfg['url'].replace('q=high', 'q=medium')

        audio_path = resolve_single_asset(pid, 'audio')
        if audio_path:
            rcfg['audio'] = audio_path

        if proj['run_kind'] == 'web_vite':
            rcfg['dev_server'] = {'cwd': proj['vite_cwd']}
        else:
            folder_abs = os.path.join(REPO_ROOT, proj['folder'])
            entry = proj['entry']
            if '/' in entry:
                sub_dir, entry_file = entry.rsplit('/', 1)
                rcfg['static_dir'] = os.path.join(folder_abs, sub_dir)
                rcfg['url'] = '/' + entry_file
            else:
                rcfg['static_dir'] = folder_abs
                rcfg['url'] = '/' + entry

        # Personal photo injection via Playwright set_input_files
        sel = proj.get('auto_file_selector')
        if sel:
            photo_path = resolve_single_asset(pid, 'photo')
            if not photo_path and use_fb and any(a['slot'] == 'photo' and a['required'] for a in proj.get('assets', [])):
                photo_path = SAMPLE_PORTRAIT
            if photo_path and os.path.exists(photo_path):
                rcfg['files'] = [{'selector': sel, 'path': photo_path}]

        job_json = os.path.join(LOGS_DIR, f'{job["id"]}_cfg.json')
        with open(job_json, 'w', encoding='utf-8') as jf:
            json.dump(rcfg, jf, indent=2)
        cmd = [PY_DASH, os.path.join(DASH_ROOT, 'browser_render.py'), job_json]
        self._run_monitored(cmd, DASH_ROOT, job, log_fp, total_frames, scale=(2.0, 99.0))


run_mgr = RunManager()
render_queue = RenderQueue()


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    run_mgr.stop_all()
    if render_queue.current_proc:
        kill_process_tree(render_queue.current_proc)


app = FastAPI(title='Creative Code Reels Studio', lifespan=lifespan)

app.mount('/previews', StaticFiles(directory=PREVIEWS_DIR), name='previews')
app.mount('/renders', StaticFiles(directory=RENDERS_DIR), name='renders')
app.mount('/uploads', StaticFiles(directory=UPLOADS_DIR), name='uploads')
if os.path.isdir(VENDOR_THREE):
    app.mount('/vendor/three', StaticFiles(directory=VENDOR_THREE), name='vendor_three')


# ───────────────────────────── API Schemas & Routes ─────────────────────────────
class RunRequest(BaseModel):
    variant_path: Optional[str] = None
    use_fallback: bool = True


class QueueRequest(BaseModel):
    project_ids: List[str]
    duration: Optional[float] = None
    quality: str = 'high'
    use_fallback: bool = True


def serialize_project(proj: dict) -> dict:
    pid = proj['id']
    existing_mp4 = proj.get('existing_video')
    has_existing_mp4 = bool(existing_mp4 and os.path.exists(existing_mp4))
    return {
        'id': pid,
        'folder': proj['folder'],
        'title': proj['title'],
        'subtitle': proj['subtitle'],
        'category': proj['category'],
        'tech': proj['tech'],
        'gpu': proj['gpu'],
        'run_kind': proj['run_kind'],
        'variants': proj.get('variants', []),
        'default_duration': proj['default_duration'],
        'resolution': proj['resolution'],
        'preview_url': f'/previews/{pid}.jpg' if os.path.exists(os.path.join(PREVIEWS_DIR, f'{pid}.jpg')) else None,
        'asset_state': project_asset_state(proj),
        'run_state': run_mgr.status_of(pid),
        'latest_render': render_queue.latest_render_for(pid),
        'existing_video_url': f'/api/projects/{pid}/existing-video' if has_existing_mp4 else None,
    }


@app.get('/api/health')
def api_health():
    return {
        'ok': True,
        'projects': len(PROJECTS),
        'ffmpeg': bool(shutil.which('ffmpeg')),
        'gpu': 'NVIDIA GeForce GTX 1660 Ti',
    }


@app.get('/api/state')
def api_state():
    return {
        'projects': [serialize_project(p) for p in PROJECTS],
        'queue': render_queue.list_jobs(),
    }


@app.get('/api/projects/{pid}/protected-photo/{filename}')
def api_protected_photo(pid: str, filename: str):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj or not proj.get('protected_photos_dir'):
        raise HTTPException(404)
    pdir = os.path.abspath(proj['protected_photos_dir'])
    fp = os.path.abspath(os.path.join(pdir, os.path.basename(filename)))
    if not fp.startswith(pdir) or not os.path.isfile(fp):
        raise HTTPException(404)
    return FileResponse(fp)


@app.get('/api/projects/{pid}/existing-video')
def api_existing_video(pid: str):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj or not proj.get('existing_video') or not os.path.isfile(proj['existing_video']):
        raise HTTPException(404)
    return FileResponse(proj['existing_video'], media_type='video/mp4')


@app.get('/api/projects/{pid}/active-photo')
def api_active_photo(pid: str, fallback: int = 1):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj:
        raise HTTPException(404)
    fp = resolve_single_asset(pid, 'photo')
    if fp and os.path.isfile(fp):
        return FileResponse(fp)
    is_req = any(a['slot'] == 'photo' and a['required'] for a in proj.get('assets', []))
    if fallback and is_req and os.path.isfile(SAMPLE_PORTRAIT):
        return FileResponse(SAMPLE_PORTRAIT)
    raise HTTPException(404, 'No photo uploaded')


@app.post('/api/projects/{pid}/assets/{slot}')
async def api_upload_assets(pid: str, slot: str, files: List[UploadFile] = File(...)):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj:
        raise HTTPException(404, 'Unknown project')
    spec = next((a for a in proj.get('assets', []) if a['slot'] == slot), None)
    if not spec:
        raise HTTPException(400, f'Unknown asset slot: {slot}')

    sdir = slot_dir(pid, slot)
    if not spec.get('multiple'):
        # Replace only previous dashboard uploads in this single-file slot (never touches project files)
        for old in os.listdir(sdir):
            old_p = os.path.join(sdir, old)
            if os.path.isfile(old_p):
                os.remove(old_p)

    saved = []
    for uf in files:
        fname = sanitize_filename(uf.filename)
        dest = os.path.join(sdir, fname)
        if spec.get('multiple') and os.path.exists(dest):
            stem, ext = os.path.splitext(fname)
            dest = os.path.join(sdir, f'{stem}_{uuid.uuid4().hex[:4]}{ext}')
        data = await uf.read()
        with open(dest, 'wb') as out:
            out.write(data)
        saved.append(os.path.basename(dest))
    return {'saved': saved, 'project': serialize_project(proj)}


@app.delete('/api/projects/{pid}/assets/{slot}/{filename}')
def api_delete_asset(pid: str, slot: str, filename: str):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj:
        raise HTTPException(404)
    sdir = os.path.abspath(slot_dir(pid, slot))
    fp = os.path.abspath(os.path.join(sdir, os.path.basename(filename)))
    if not fp.startswith(sdir) or not os.path.isfile(fp):
        raise HTTPException(404, 'Uploaded file not found (protected files cannot be deleted)')
    os.remove(fp)
    return {'deleted': filename, 'project': serialize_project(proj)}


@app.post('/api/projects/{pid}/run')
def api_run_project(pid: str, req: RunRequest = RunRequest()):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj:
        raise HTTPException(404)
    st = run_mgr.start(proj, variant_path=req.variant_path, use_fallback=req.use_fallback)
    return {'run_state': st, 'project': serialize_project(proj)}


@app.post('/api/projects/{pid}/stop')
def api_stop_project(pid: str):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj:
        raise HTTPException(404)
    st = run_mgr.stop(pid)
    return {'run_state': st, 'project': serialize_project(proj)}


@app.get('/api/projects/{pid}/logs')
def api_run_logs(pid: str):
    if pid not in PROJECTS_BY_ID:
        raise HTTPException(404)
    return {'project_id': pid, 'logs': run_mgr.logs_of(pid), 'run_state': run_mgr.status_of(pid)}


@app.post('/api/queue')
def api_enqueue(req: QueueRequest):
    added = []
    for pid in req.project_ids:
        proj = PROJECTS_BY_ID.get(pid)
        if not proj:
            raise HTTPException(404, f'Unknown project: {pid}')
        dur = req.duration if len(req.project_ids) == 1 else None
        added.append(render_queue.enqueue(proj, duration=dur, quality=req.quality, use_fallback=req.use_fallback))
    return {'added': added, 'queue': render_queue.list_jobs()}


@app.get('/api/queue')
def api_list_queue():
    return {'queue': render_queue.list_jobs()}


@app.get('/api/queue/{jid}')
def api_job_detail(jid: str):
    job = render_queue.get_job(jid)
    if not job:
        raise HTTPException(404)
    return job


@app.post('/api/queue/{jid}/cancel')
def api_cancel_job(jid: str):
    return render_queue.cancel(jid)


@app.post('/api/queue/clear')
def api_clear_queue():
    render_queue.clear_finished()
    return {'queue': render_queue.list_jobs()}


# ───────────────────────────── Non-Invasive Project File Serving ─────────────────────────────
AUTO_PHOTO_SNIPPET = """
<script>
/* Injected over HTTP by Creative Code Reels Dashboard (disk file unmodified) */
(async () => {
  try {
    const res = await fetch(__PHOTO_URL__);
    if (!res.ok) return;
    const blob = await res.blob();
    const file = new File([blob], 'uploaded_photo.png', { type: blob.type || 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const inp = document.querySelector(__SELECTOR__);
    if (inp) {
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } catch (e) {}
})();
</script>
"""


@app.get('/projects/{pid}/{subpath:path}')
def serve_project_file(pid: str, subpath: str, fallback: int = Query(1), local_three: int = Query(0)):
    proj = PROJECTS_BY_ID.get(pid)
    if not proj:
        raise HTTPException(404)
    base_dir = os.path.abspath(os.path.join(REPO_ROOT, proj['folder']))
    rel = subpath.strip('/') or proj.get('entry', 'index.html')

    # Non-invasively serve uploaded murti.png for hanuman-ji-particles when requested
    if pid == 'hanuman-ji-particles' and rel == 'murti.png':
        up = resolve_single_asset(pid, 'photo')
        if up and os.path.isfile(up):
            return FileResponse(up)

    target = os.path.abspath(os.path.join(base_dir, rel))
    if not target.startswith(base_dir) or not os.path.isfile(target):
        raise HTTPException(404)

    if target.lower().endswith(('.html', '.htm')):
        html = open(target, encoding='utf-8', errors='replace').read()
        if local_three and os.path.isdir(VENDOR_THREE):
            html = html.replace(
                'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js',
                '/vendor/three/build/three.module.js',
            ).replace(
                'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/',
                '/vendor/three/examples/jsm/',
            )
        sel = proj.get('auto_file_selector')
        if sel and pid != 'hanuman-ji-particles':
            has_up = bool(resolve_single_asset(pid, 'photo'))
            is_req = any(a['slot'] == 'photo' and a['required'] for a in proj.get('assets', []))
            if has_up or (fallback and is_req):
                inj = (
                    AUTO_PHOTO_SNIPPET
                    .replace('__PHOTO_URL__', json.dumps(f'/api/projects/{pid}/active-photo?fallback={fallback}'))
                    .replace('__SELECTOR__', json.dumps(sel))
                )
                if '</body>' in html:
                    html = html.replace('</body>', inj + '</body>', 1)
                else:
                    html += inj
        return HTMLResponse(html)

    return FileResponse(target)


app.mount('/static', StaticFiles(directory=STATIC_DIR), name='static')


@app.get('/')
def root():
    idx = os.path.join(STATIC_DIR, 'index.html')
    if not os.path.isfile(idx):
        return Response('Dashboard UI missing', status_code=500)
    return FileResponse(idx)


if __name__ == '__main__':
    import uvicorn
    port = int(os.environ.get('DASHBOARD_PORT', '8787'))
    uvicorn.run(app, host='127.0.0.1', port=port, log_level='info')
