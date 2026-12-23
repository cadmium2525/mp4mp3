#!/usr/bin/env python3
"""
つなぐ：VOICEVOX CORE で音声を作るスクリプト（setup.sh で入れた VOICEVOX CORE を使う）。

  python vvcore.py --batch              … 標準入力の JSON 1 行ごとに処理して、結果を 1 行の JSON で返す（tools/voice.mjs が使う）
  python vvcore.py --serve 50021        … VOICEVOX ENGINE と同じ形の HTTP API（/version /speakers /audio_query /synthesis）を 127.0.0.1 で開く
  python vvcore.py --say "こんにちは" --style 3 --out a.wav   … 1 つだけ作る（動作確認用）

--dir（既定：環境変数 TSUNAGU_VOICEVOX_DIR、なければ ~/.cache/tsunagu/voicevox）に setup.sh が入れたものを使う。
AudioQuery の JSON は VOICEVOX ENGINE と同じ形（accent_phrases, speedScale, ...）。

--batch の入力（1 行 1 件）:
  {"op": "speakers"}
  {"op": "tts", "text": "読む文", "style": 3, "params": {"speedScale": 1.1, ...}, "out": "/path/a.wav"}
  {"op": "synth", "query": {AudioQuery}, "style": 3, "out": "/path/a.wav"}
出力: {"ok": true, ...} / {"ok": false, "error": "..."}
"""
import argparse
import json
import os
import sys
import threading
import wave
from pathlib import Path


def default_dir():
    return Path(os.environ.get('TSUNAGU_VOICEVOX_DIR') or Path.home() / '.cache' / 'tsunagu' / 'voicevox')


class Engine:
    def __init__(self, root: Path):
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        import voicevox_core
        self.vc = voicevox_core
        self.VoiceModelFile = VoiceModelFile
        libs = sorted((root / 'onnxruntime').rglob('libvoicevox_onnxruntime.so*')) + sorted((root / 'onnxruntime').rglob('libvoicevox_onnxruntime*.dylib'))
        if not libs:
            raise RuntimeError(f'ONNX Runtime が見つかりません（{root}/onnxruntime）。setup.sh を実行してください')
        dic = next((p.parent for p in (root / 'dict').rglob('sys.dic')), None)
        if not dic:
            raise RuntimeError(f'Open JTalk の辞書が見つかりません（{root}/dict）。setup.sh を実行してください')
        ort = Onnxruntime.load_once(filename=str(libs[-1]))
        self.syn = Synthesizer(ort, OpenJtalk(str(dic)))
        self.lock = threading.Lock()
        # スタイル ID → VVM ファイル（必要になったときに読み込む）
        self.style_file = {}
        self.metas = []
        self.loaded = set()
        for vvm in sorted((root / 'models').glob('*.vvm'), key=lambda p: (len(p.stem), p.stem)):
            with VoiceModelFile.open(str(vvm)) as m:
                for c in m.metas:
                    styles = [{'name': s.name, 'id': int(s.id), 'type': str(getattr(s, 'type', 'talk'))} for s in c.styles]
                    talk = [s for s in styles if s['type'] in ('talk', 'streaming_talk')]  # しゃべる声だけ（歌は除く）
                    if not talk:
                        continue
                    for s in talk:
                        self.style_file.setdefault(s['id'], vvm)
                    old = next((x for x in self.metas if x['name'] == c.name), None)
                    if old:
                        old['styles'] += [s for s in talk if s['id'] not in {x['id'] for x in old['styles']}]
                    else:
                        self.metas.append({'name': c.name, 'speaker_uuid': c.speaker_uuid, 'styles': talk, 'version': str(c.version)})
        if not self.style_file:
            raise RuntimeError(f'音声モデル（.vvm）がありません（{root}/models）。setup.sh を実行してください')

    def ensure(self, style):
        style = int(style)
        f = self.style_file.get(style)
        if not f:
            raise RuntimeError(f'スタイル ID {style} の音声モデルがありません（入っている ID: {sorted(self.style_file)}）')
        if f not in self.loaded:
            with self.VoiceModelFile.open(str(f)) as m:
                self.syn.load_voice_model(m)
            self.loaded.add(f)
        return style

    # ---------- AudioQuery ⇔ ENGINE の JSON ----------
    def mora_json(self, m):
        if m is None:
            return None
        g = (lambda k: m.get(k)) if isinstance(m, dict) else (lambda k: getattr(m, k))
        return {'text': g('text'), 'consonant': g('consonant'), 'consonant_length': g('consonant_length'),
                'vowel': g('vowel'), 'vowel_length': g('vowel_length'), 'pitch': g('pitch')}

    def query_json(self, q):
        return {
            'accent_phrases': [{'moras': [self.mora_json(m) for m in ap.moras], 'accent': ap.accent,
                                'pause_mora': self.mora_json(ap.pause_mora), 'is_interrogative': ap.is_interrogative}
                               for ap in q.accent_phrases],
            'speedScale': q.speed_scale, 'pitchScale': q.pitch_scale, 'intonationScale': q.intonation_scale,
            'volumeScale': q.volume_scale, 'prePhonemeLength': q.pre_phoneme_length, 'postPhonemeLength': q.post_phoneme_length,
            'outputSamplingRate': q.output_sampling_rate, 'outputStereo': q.output_stereo, 'kana': q.kana,
        }

    def query_obj(self, d):
        vc = self.vc

        def mora(m):
            if not m:
                return None
            return vc.Mora(text=m['text'], vowel=m['vowel'], vowel_length=float(m['vowel_length']), pitch=float(m['pitch']),
                           consonant=m.get('consonant'), consonant_length=(None if m.get('consonant_length') is None else float(m['consonant_length'])))
        aps = [vc.AccentPhrase(moras=[mora(m) for m in ap['moras']], accent=int(ap['accent']), pause_mora=mora(ap.get('pause_mora')),
                               is_interrogative=bool(ap.get('is_interrogative', False))) for ap in d['accent_phrases']]
        return vc.AudioQuery(accent_phrases=aps, speed_scale=float(d.get('speedScale', 1)), pitch_scale=float(d.get('pitchScale', 0)),
                             intonation_scale=float(d.get('intonationScale', 1)), volume_scale=float(d.get('volumeScale', 1)),
                             pre_phoneme_length=float(d.get('prePhonemeLength', 0.1)), post_phoneme_length=float(d.get('postPhonemeLength', 0.1)),
                             output_sampling_rate=int(d.get('outputSamplingRate', 24000)), output_stereo=bool(d.get('outputStereo', False)),
                             kana=d.get('kana'))

    # ---------- 操作 ----------
    def audio_query(self, text, style, kana=False):
        style = self.ensure(style)
        with self.lock:
            q = self.syn.create_audio_query_from_kana(text, style) if kana else self.syn.create_audio_query(text, style)
        return self.query_json(q)

    def synthesis(self, query, style):
        style = self.ensure(style)
        q = self.query_obj(query)
        with self.lock:
            return self.syn.synthesis(q, style)

    def tts(self, text, style, params=None, kana=False):
        q = self.audio_query(text, style, kana)
        for k, v in (params or {}).items():
            if k == 'pauseScale':
                for ap in q['accent_phrases']:
                    if ap.get('pause_mora'):
                        ap['pause_mora']['vowel_length'] *= float(v)
            elif k in q and v is not None:
                q[k] = v
        return q, self.synthesis(q, style)


def wav_seconds(data: bytes) -> float:
    import io
    with wave.open(io.BytesIO(data)) as w:
        return w.getnframes() / w.getframerate()


def batch(engine):
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = {}
        try:
            req = json.loads(line)
            op = req.get('op')
            if op == 'speakers':
                res = {'ok': True, 'speakers': engine.metas}
            elif op in ('tts', 'synth'):
                if op == 'tts':
                    q, wav = engine.tts(req['text'], req['style'], req.get('params'), req.get('kana', False))
                else:
                    q = req['query']
                    wav = engine.synthesis(q, req['style'])
                Path(req['out']).parent.mkdir(parents=True, exist_ok=True)
                Path(req['out']).write_bytes(wav)
                res = {'ok': True, 'query': q, 'duration': wav_seconds(wav)}
            elif op == 'query':
                res = {'ok': True, 'query': engine.audio_query(req['text'], req['style'], req.get('kana', False))}
            else:
                res = {'ok': False, 'error': f'知らない op: {op}'}
        except Exception as e:  # 1 件の失敗で止めない
            res = {'ok': False, 'error': str(e)}
        if isinstance(req, dict) and 'id' in req:
            res['id'] = req['id']
        sys.stdout.write(json.dumps(res, ensure_ascii=False) + '\n')
        sys.stdout.flush()


def serve(engine, port):
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from urllib.parse import urlparse, parse_qs

    class H(BaseHTTPRequestHandler):
        def cors(self):
            self.send_header('Access-Control-Allow-Origin', self.headers.get('Origin') or '*')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.send_header('Access-Control-Allow-Private-Network', 'true')

        def reply(self, code, body, ctype='application/json'):
            if isinstance(body, (dict, list)) or ctype == 'application/json':
                body = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.cors()
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

        def do_OPTIONS(self):
            self.send_response(204)
            self.cors()
            self.end_headers()

        def do_GET(self):
            u = urlparse(self.path)
            if u.path == '/version':
                return self.reply(200, f'tsunagu-vvcore {engine.vc.__version__}')
            if u.path == '/speakers':
                return self.reply(200, engine.metas)
            self.reply(404, {'detail': 'Not Found'})

        def do_POST(self):
            u = urlparse(self.path)
            qs = {k: v[0] for k, v in parse_qs(u.query).items()}
            n = int(self.headers.get('Content-Length') or 0)
            body = self.rfile.read(n) if n else b''
            try:
                if u.path == '/audio_query':
                    return self.reply(200, engine.audio_query(qs['text'], qs['speaker']))
                if u.path == '/synthesis':
                    return self.reply(200, engine.synthesis(json.loads(body), qs['speaker']), 'audio/wav')
                self.reply(404, {'detail': 'Not Found'})
            except Exception as e:
                self.reply(422, {'detail': str(e)})

    httpd = ThreadingHTTPServer(('127.0.0.1', port), H)
    print(f'VOICEVOX ENGINE 互換 API: http://127.0.0.1:{port}  （止めるには Ctrl+C）', flush=True)
    httpd.serve_forever()


def main():
    ap = argparse.ArgumentParser(description='つなぐ：VOICEVOX CORE で音声を作る')
    ap.add_argument('--dir', default=None)
    ap.add_argument('--batch', action='store_true')
    ap.add_argument('--serve', type=int, default=None, metavar='PORT')
    ap.add_argument('--say', default=None)
    ap.add_argument('--style', type=int, default=3)
    ap.add_argument('--out', default='voice.wav')
    ap.add_argument('--list', action='store_true', help='入っている声とスタイル ID の一覧')
    a = ap.parse_args()
    engine = Engine(Path(a.dir) if a.dir else default_dir())
    if a.list:
        for c in engine.metas:
            print(c['name'], ' '.join(f"{s['name']}={s['id']}" for s in c['styles']))
    elif a.batch:
        print(json.dumps({'ok': True, 'ready': True}), flush=True)
        batch(engine)
    elif a.serve:
        serve(engine, a.serve)
    elif a.say:
        q, wav = engine.tts(a.say, a.style)
        Path(a.out).write_bytes(wav)
        print(f'{a.out}: {wav_seconds(wav):.2f} 秒')
    else:
        ap.print_help()


if __name__ == '__main__':
    main()
