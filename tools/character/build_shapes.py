"""Builds public/avatar/shapes.bin and shapes.json: the face and body shape data.

Inputs (both CC0): the MPFB example character and the MakeHuman base mesh and targets.
Usage: build_shapes.py <makehuman/data dir> <dir with orig.json and opt.json> <output dir>
"""
import json, sys, glob
import numpy as np
from scipy.spatial import cKDTree
from scipy.optimize import lsq_linear

D, W, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2] + '/', sys.argv[3] + '/'
orig = json.load(open(W + 'orig.json')); opt = json.load(open(W + 'opt.json'))
arr = lambda m, k, n: np.array(m[k], float).reshape(-1, n)

V, VT, F, g = [], [], {}, None
for l in open(D + '3dobjs/base.obj'):
    s = l.split()
    if not s: continue
    if s[0] == 'v': V.append([float(x) for x in s[1:4]])
    elif s[0] == 'vt': VT.append([float(x) for x in s[1:3]])
    elif s[0] == 'g': g = s[1]; F.setdefault(g, [])
    elif s[0] == 'f': F[g].append([tuple(int(y) - 1 for y in x.split('/')[:2]) for x in s[1:]])
V, VT = np.array(V), np.array(VT)
body = sorted({v for f in F['body'] for v, _ in f}); NB = len(body)
assert body == list(range(NB))
cache = {}
def tg(name):
    if name not in cache:
        d = np.zeros_like(V)
        for l in open(D + 'targets/' + name + '.target'):
            if l.strip() and l[0] != '#':
                s = l.split(); d[int(s[0])] = [float(x) for x in s[1:]]
        cache[name] = d
    return cache[name]

# 1. match character vertices to the base mesh by UV, then fit the full base mesh to it
uvv = {vt: v for f in F['body'] for v, vt in f}
ks = np.array(list(uvv)); vs = np.array([uvv[k] for k in ks]); tree = cKDTree(VT[ks])
def base_index(m):
    uv = arr(m, 'uv', 2).copy(); uv[:, 1] = 1 - uv[:, 1]
    d, i = tree.query(uv); return d, vs[i]
d, mp = base_index(orig['meshes']['base']); assert d.max() < 1e-6
P = arr(orig['meshes']['base'], 'pos', 3) * 10
fit = [f[len(D + 'targets/'):-7] for f in glob.glob(D + 'targets/macrodetails/**/*.target', recursive=True)
       if ('female-young' in f)]
A = np.stack([tg(n) for n in fit])
X = np.hstack([A[:, mp].reshape(len(fit), -1).T, np.tile(np.eye(3), (len(P), 1))])
r = lsq_linear(X, (P - V[mp]).ravel(), bounds=([0] * len(fit) + [-20] * 3, [1.5] * len(fit) + [20] * 3))
full = V + np.tensordot(r.x[:-3], A, 1) + r.x[-3:]
res = np.linalg.norm(full[mp] - P, axis=1)
print('fit residual mm (median, max):', np.median(res) * 100, res.max() * 100)
# replace fitted positions by exact ones where the character has the vertex
full[mp] = P

# 2. shapes
U = 'macrodetails/universal-%s-%s-%s'; E = 'macrodetails/%s-%s-%s'
avg = 'averagemuscle-averageweight'
mac = {}
mac['masculine'] = tg(U % ('male', 'young', avg)) + tg(E % ('caucasian', 'male', 'young')) - tg(U % ('female', 'young', avg)) - tg(E % ('caucasian', 'female', 'young'))
for e in ('african', 'asian'):
    mac[e] = .5 * sum(tg(E % (e, s, 'young')) - tg(E % ('caucasian', s, 'young')) for s in ('male', 'female'))
mac['older'] = .5 * sum(tg(U % (s, 'old', avg)) + tg(E % ('caucasian', s, 'old')) - tg(U % (s, 'young', avg)) - tg(E % ('caucasian', s, 'young')) for s in ('male', 'female'))
for n, w in (('fuller', 'maxweight'), ('leaner', 'minweight')):
    mac[n] = .5 * sum(tg(U % (s, 'young', 'averagemuscle-' + w)) - tg(U % (s, 'young', avg)) for s in ('male', 'female'))
lr = lambda n: tg('%s/l-%s' % tuple(n.split('/'))) + tg('%s/r-%s' % tuple(n.split('/')))
sl = {
  'faceWidth': (tg('head/head-scale-horiz-incr'), tg('head/head-scale-horiz-decr')),
  'jaw': (tg('chin/chin-width-incr') + .6 * tg('head/head-square'), tg('chin/chin-width-decr') + .6 * tg('head/head-triangular')),
  'chin': (tg('chin/chin-height-incr'), tg('chin/chin-height-decr')),
  'cheekbones': (lr('cheek/cheek-bones-incr'), lr('cheek/cheek-bones-decr')),
  'eyeSize': (lr('eyes/eye-scale-incr'), lr('eyes/eye-scale-decr')),
  'eyeSpacing': (lr('eyes/eye-trans-out'), lr('eyes/eye-trans-in')),
  'eyeTilt': (lr('eyes/eye-corner2-up'), lr('eyes/eye-corner2-down')),
  'noseWidth': (tg('nose/nose-scale-horiz-incr'), tg('nose/nose-scale-horiz-decr')),
  'noseLength': (tg('nose/nose-scale-vert-incr'), tg('nose/nose-scale-vert-decr')),
  'noseBridge': (tg('nose/nose-hump-incr'), tg('nose/nose-hump-decr')),
  'mouthWidth': (tg('mouth/mouth-scale-horiz-incr'), tg('mouth/mouth-scale-horiz-decr')),
  'lips': (tg('mouth/mouth-upperlip-volume-incr') + tg('mouth/mouth-lowerlip-volume-incr'), tg('mouth/mouth-upperlip-volume-decr') + tg('mouth/mouth-lowerlip-volume-decr')),
}
shapes = dict(mac)
for k, (a, b) in sl.items(): shapes[k + '+'] = a; shapes[k + '-'] = b

# keep the base of the neck still, so the skeleton stays valid
bones = {k: np.array(v) * 10 for k, v in orig['bones'].items()}
ring = np.where(np.abs(full[:NB, 1] - bones['Neck'][1]) < .15)[0]
ring = ring[np.abs(full[ring, 0]) < .8]
for k in mac: shapes[k] = shapes[k] - shapes[k][ring].mean(0)

# 3. rigid parts: eyes and the inside of the mouth follow translation plus scale
def helper(prefix): return np.array(sorted({v for n in F if n.startswith(prefix) for f in F[n] for v, _ in f}))
print([n for n in F if n.startswith('helper')])
parts = {'eyeL': helper('helper-l-eye'), 'eyeR': helper('helper-r-eye'),
         'mouth': np.concatenate([helper('helper-upper-teeth'), helper('helper-lower-teeth')])}
parts = {'eyeL': np.array([v for v in parts['eyeL'] if 'lash' not in '']), 'eyeR': parts['eyeR'], 'mouth': parts['mouth']}
rigid = {}
for n, d in shapes.items():
    rigid[n] = {}
    for p, idx in parts.items():
        c = full[idx].mean(0); a = full[idx] - c; t = d[idx].mean(0); s = ((d[idx] - t) * a).sum() / (a * a).sum()
        rigid[n][p] = [*(t / 10).round(6).tolist(), round(float(s), 5)]
centers = {p: (full[i].mean(0) / 10).round(6).tolist() for p, i in parts.items()}

# 4. bind the other meshes to the base mesh, in the compressed file's vertex order
bind, blob, off = {}, [], 0
def put(a):
    global off
    b = a.tobytes(); b += b'\0' * (-len(b) % 4); o = off; blob.append(b); off += len(b); return o
bt = cKDTree(full[:NB])
scale = {}
for name, m in opt['meshes'].items():
    q = arr(m, 'pos', 3); p0 = arr(orig['meshes'][name], 'pos', 3)
    s = (q.max(0) - q.min(0)).sum() / (p0.max(0) - p0.min(0)).sum(); o = q.min(0) - s * p0.min(0)
    pw = (q - o) / s * 10
    e = cKDTree(p0 * 10).query(pw)[0].max(); assert e < .02, (name, e)
    scale[name] = {'s': float(s), 'o': o.tolist(), 'count': len(q)}
    if name == 'base':
        d_, i_ = base_index(m); assert d_.max() < 2e-3
        near = np.linalg.norm(full[i_] - pw, axis=1); print('base binding error mm', near.max() * 100); 
        bind[name] = {'k': 1, 'off': put(i_.astype('<u2'))}
        basemap = i_
    elif name in ('high-poly', 'teeth_base', 'tongue01'):
        bind[name] = {'rigid': 'eyes' if name == 'high-poly' else 'mouth'}
    else:
        k = 4; dd, ii = bt.query(pw, k=k); w = 1 / (dd + .02) ** 2; w /= w.sum(1, keepdims=True)
        bind[name] = {'k': k, 'off': put(ii.astype('<u2')), 'woff': put((w * 255).round().astype('u1'))}

# 5. region masks on the base mesh: scalp, beard, lips, inside of the mouth
hp = arr(orig['meshes']['ponytail01'], 'pos', 3) * 10; hp = hp[hp[:, 2] > bones['Ponytail1'][2] + .1]
dh = cKDTree(hp).query(full[:NB])[0]; head = full[:NB, 1] > bones['Head'][1]
ear = np.linalg.norm(tg('ears/l-ear-scale-incr')[:NB] + tg('ears/r-ear-scale-incr')[:NB], axis=1) > .01
eye_y = bones['LeftEye'][1]
# Generous region that may carry hair; the skin texture's painted hairline decides the exact edge.
back = full[:NB, 2] < .75
scalp = np.clip(1.6 - dh / .28, 0, 1) * head * (back | (full[:NB, 1] > eye_y + .42))
scalp[(full[:NB, 2] < .3) & (full[:NB, 1] > eye_y - .2) & head] = 1
scalp[(np.abs(full[:NB, 0]) > .58) & (full[:NB, 1] > eye_y + .02) & (full[:NB, 2] < .95) & head] = 1
scalp *= np.where(ear, 0., 1.)
lips = np.linalg.norm(sl['lips'][0][:NB], axis=1); lips = np.clip(lips / np.percentile(lips[lips > 1e-4], 60), 0, 1)
mouth_c = full[:NB][lips > .8].mean(0); print('mouth centre', mouth_c, 'eye', bones['LeftEye'])
y, z, x = full[:NB, 1], full[:NB, 2], np.abs(full[:NB, 0])
ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
nose = np.linalg.norm(tg('nose/nose-scale-horiz-incr')[:NB], axis=1) > .02
top = mouth_c[1] + .13 - ramp(x, .22, .34) * .1 + ramp(x, .42, .68) ** 1.5 * .5
beard = ramp(top - y, -.1, .3) * ramp(y, mouth_c[1] - .66, mouth_c[1] - .44) * ramp(z, .35, .6) * ~nose * ~ear
# The inside of the mouth has its own patch in the texture, away from the face.
faceuv = np.zeros(NB, bool)
for f in F['body']:
    for v, vt in f:
        if VT[vt][0] > .62: faceuv[v] = True
inner = (x < .4) & (np.abs(y - mouth_c[1]) < .4) & (z > .2) & ~faceuv; print('inside-mouth vertices', inner.sum())
beard = np.where(inner, 0, beard)
masks = np.stack([scalp, beard, lips, inner], 1)
moff = put((np.clip(masks, 0, 1) * 255).astype('u1'))

# 6. sparse shape deltas (int16)
meta = {}
for n, d in shapes.items():
    db = d[:NB] / 10; nz = np.where(np.abs(db).max(1) > 2e-5)[0]
    sc = np.abs(db).max() / 32767
    meta[n] = {'n': len(nz), 'scale': float(sc), 'ioff': put(nz.astype('<u2')), 'doff': put((db[nz] / sc).round().astype('<i2')), 'rigid': rigid[n]}
open(OUT + 'shapes.bin', 'wb').write(b''.join(blob))
json.dump({'baseCount': NB, 'centers': centers, 'meshes': scale, 'bind': bind, 'masks': moff, 'shapes': meta}, open(OUT + 'shapes.json', 'w'), separators=(',', ':'))
print('bytes', off, 'shapes', len(meta)); print({k: v['rigid'] for k, v in list(meta.items())[:2]})
