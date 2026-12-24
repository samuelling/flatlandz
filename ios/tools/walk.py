#!/usr/bin/env python3
"""walk.py <Flatlandz.app> <tour.json> <out folder> <simulator name> [<name to fall back on> ...]
Boots a simulator, installs the app, and takes it through the steps of a tour (see tour.mjs and Flatlandz/SelfCheck.swift), one picture per
step. Afterwards it stops the page's process the way iOS does when memory runs out, and looks whether the game comes back."""
import json, os, pathlib, re, shutil, subprocess as sp, sys, time
app, tour, out, *names = sys.argv[1:]; ID = 'com.samuelling.flatlandz'; out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
def sim(*a, timeout=300):
    try: return sp.run(['xcrun', 'simctl', *a], capture_output=True, text=True, timeout=timeout)
    except sp.TimeoutExpired: print('simctl', a[0], 'took more than', timeout, 's', flush=True); return sp.CompletedProcess(a, 1, '', 'too slow')
have = [(r, d) for r, l in json.loads(sim('list', 'devices', 'available', '-j').stdout)['devices'].items() if 'iOS' in r for d in l]
find = lambda n: next(((r, d) for r, d in sorted(have, key=lambda x: [int(q) for q in re.findall(r'\d+', x[0].split('iOS-')[1])[:2]], reverse=True) if d['name'] == n), None)
pick = next((p for p in map(find, names) if p), None)
if not pick: sys.exit('none of these simulators: ' + ', '.join(names) + '\nthere are: ' + ', '.join(sorted({d['name'] + ' ' + r.split('.')[-1] for r, d in have})))
run, dev = pick; U = dev['udid']; print(dev['name'], run.split('.')[-1], U, flush=True); (out / 'device').write_text(U)
sim('boot', U); sim('bootstatus', U, '-b', timeout=900)
r = sim('install', U, app); print('install', r.returncode, r.stderr[:300])
docs = pathlib.Path(sim('get_app_container', U, ID, 'data').stdout.strip()) / 'Documents'; docs.mkdir(exist_ok=True)
for f in docs.iterdir(): f.is_file() and f.unlink()                    # nothing left over from the last walk
steps = json.load(open(tour)); shutil.copy(tour, docs / 'tour.json')
def shot(name): r = sim('io', U, 'screenshot', '--type=png', str(out / f'{name}.png')); print('no picture:', r.stderr[:200]) if r.returncode else None
r = sim('launch', U, ID, '-Tour', 'YES'); print('launch', r.stdout.strip(), r.stderr[:300], flush=True)
done, bad, last, t0 = [], 0, None, time.time()
while True:
    try: at = json.loads((docs / 'at.json').read_text())
    except Exception: at = None
    if at is None or at.get('n') == last:
        if time.time() - t0 > (300 if last is None else 150): print('::error::nothing more after', last); bad += 1; shot('stuck'); break
        time.sleep(0.1); continue
    if at['n'] == -1: break
    last = at['n']; name = f"{last:02d}-{at['name']}"; shot(name); (docs / f'go-{last}').write_text('')
    wrong = str(at['came']).startswith('FAILED') or bool(at['log']); bad += wrong; done.append(at)
    print(('BAD ' if wrong else 'ok  ') + name, f"{at['secs']:.1f} s", str(at['came'])[:1400], *(['\n       ' + l[:900] for l in at['log'][:5]]), flush=True); t0 = time.time()
json.dump(done, open(out / 'steps.json', 'w'), indent=1); print(len(done), 'of', len(steps), 'steps, bad:', bad, flush=True)
# only the page that belongs to this simulator: its parent is the simulator's own launchd, which carries the device's id
def page():
    ps = [l.split(None, 3) for l in sp.run(['ps', '-Ao', 'pid=,ppid=,rss=,command='], capture_output=True, text=True).stdout.splitlines()]
    boss = {q[0] for q in ps if len(q) > 3 and 'launchd_sim' in q[3] and U in q[3]}
    return [(q[0], int(q[2]) // 1024) for q in ps if len(q) > 3 and q[1] in boss and 'WebContent' in q[3]]
was = page(); print('page process, MB:', was)
if len(was) == 1: sp.run(['kill', '-9', was[0][0]]); time.sleep(12); shot('90-after-a-stop'); print('after a stop, MB:', page())
r = sim('spawn', U, 'log', 'show', '--last', '6m', '--style', 'compact', '--predicate', 'process == "Flatlandz" AND messageType >= 16'); print('\n'.join(r.stdout.splitlines()[-14:])[:2600])
sim('terminate', U, ID); sys.exit(1 if bad or len(done) < len(steps) else 0)
