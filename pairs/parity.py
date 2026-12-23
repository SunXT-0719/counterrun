"""Independent Decimal oracle for paired times, plus direct exercise of the Python operation."""
import csv
from decimal import Decimal as D, ROUND_HALF_UP
import hashlib
import io
import json
from pathlib import Path
import runpy
import statistics
import sys
import tempfile

home = Path(__file__).resolve().parent
skill = runpy.run_path(str(home / 'skill' / 'timing.py'))


def expect(valid, why):
    if not valid:
        raise ValueError(why)


def oracle(csv_text, js):
    rows = list(csv.reader(io.StringIO(csv_text.lstrip('\ufeff')),
                           delimiter='\t' if '\t' in csv_text else ','))
    data = [(label, first, D(a), D(b)) for label, first, a, b in rows[1:]]
    a = statistics.median(r[2] for r in data)
    b = statistics.median(r[3] for r in data)
    delta = statistics.median(q-p for _, _, p, q in data)
    pct = (100*(a-b)/a).quantize(D('0.01'), rounding=ROUND_HALF_UP)
    actual = skill['measure'](skill['parse_table'](csv_text))
    expect(js['stats']==actual, 'Implementations disagree')
    expect(D(js['a'])==a and D(js['b'])==b and D(js['delta_us'])==delta*1000, 'Display rounding')
    expect(D(js['reduction'])==pct and str(abs(pct))==js['reduction'].lstrip('-'), 'Percent')
    for key in ('A','B','?','all'):
        rows = [r for r in data if key=='all' or r[1]==key]
        s = actual if key=='all' else actual['order'][key]
        expect(s['wins']==sum(q<p for _,_,p,q in rows), 'Wins')
        expect(s['ties']==sum(p==q for _,_,p,q in rows), 'Ties')
        expect(s['losses']==sum(q>p for _,_,p,q in rows), 'Losses')
        expect(s['n']==len(rows), 'Count')
        diff = 2_000_000*statistics.median(q-p for _,_,p,q in rows) if rows else None
        expect(s['twiceDelta']==diff,'Median of differences')
    expect(actual['firstFail']==next((r[0] for r in data if r[3]>=r[2]),None),'First non-win')


def reject(f,*args):
    try:
        f(*args)
    except ValueError:
        return
    raise AssertionError("Rejected input accepted")


def audit():
    tests=json.load(sys.stdin)
    for row in tests['normal']:
        oracle(row['csv'],row)
    for text in tests['broken']:
        reject(skill['parse_table'],text)
    load=lambda f: json.loads((home/'example-run'/f).read_text())
    source=load('request.json')
    trace=load('spark.json')
    report=load('review.json')
    with tempfile.TemporaryDirectory() as folder:
        out=Path(folder)/'queue.csv'
        reconstructed=skill['review'](source,trace,out)
        expect(reconstructed==report,'Saved review')
        expect(out.read_bytes()==(home/'example-run/queue.csv').read_bytes(),'Queue replay')
        altered={**source,'claims':['A different claim',*source['claims'][1:]]}
        reject(skill['review'],altered,trace,Path(folder)/'hold.csv')
        expect(not (Path(folder)/'hold.csv').exists(),'Changed claim wrote an output')
        # A tie is also an exception to strictly faster.
        tied={**source,'csv':'a_ms,b_ms\n1,0.5\n2,2\n'}
        replay=skill['review'](tied,trace,Path(folder)/'tie.csv')
        expect(replay['rows'][0]['witness']=='r2' and replay['rows'][0]['status']=='CONFLICT','Tie witness')
        # Exact positive percentage boundary for decimal half-up rounding.
        mid={'scope':'LAYER','claim':'MEDIAN'}
        rounds=skill['measure'](skill['parse_table']('a_ms,b_ms\n200,199.99'))
        for label,status in [('0.01','MATCH'),('0.02','CONFLICT'),('0','REVIEW')]:
            expect(skill['compare']('Kernel median latency fell by '+label+'%.',mid,rounds)[0]==status,'Rounding')
        for s in ['Median time fell by 0.01%.','The kernel median latency fell by 0.01% and won every pair.',
                  'Kernel throughput fell by 0.01%.','The process median time fell by 0.01%.',
                  'Kernel median latency fell to 0.01%.','Kernel median latency fell by 0.01 ms.',
                  '内核的耗时中位数降了0.01%，是否部署？','The kernel median fell by 0.01%.']:
            expect(skill['compare'](s,mid,rounds)[0]=='REVIEW','Unsupported wording '+s)
        for t in ['=2+2','  @text',' +12','-9','＝5']:
            expect(skill['protected'](t).startswith("'"),'Spreadsheet text')
    for group in ('inputs','outputs'):
        for r in load('harness.json')['receipt'][group]:
            raw=(home/'example-run'/r['path']).read_bytes()
            expect(hashlib.sha256(raw).hexdigest()==r['sha256'],'Recorded file mismatch')
    print(len(tests['normal']),'tables,',len(tests['broken']),'malformed inputs, recorded review, tie, rounding and replay checks passed.')


if __name__=='__main__':
    audit()
