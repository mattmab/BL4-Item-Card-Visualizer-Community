"""Review the staged snapshot. This heuristic check does not determine ownership."""
from pathlib import Path
import re,subprocess as sp,sys,hashlib,json
def git(*args):return sp.check_output(['git',*args])
names=git('ls-files','-z').decode().strip('\0').split('\0')
print('commits',git('rev-list','--all','--count').decode().strip(),'remotes',len(git('remote').splitlines()))
patterns=[rb'-----BEGIN [A-Z ]*PRIVATE KEY',rb'(?:ghp_|github_pat_|AKIA|sk-live-)[\w-]{12,}',rb'(?i)(?:password|api_key|access_token|client_secret)\s*[:=]\s*["\x27][^"\x27]{5,}',rb'(?i)(?:[a-z]:[\\/](?:users|hobbydevelopment)|/home/\w+/|git[@]github|https?://(?!github.com/Nicnl/borderlands4-serials|127\.0\.0\.1|localhost))',rb'@U[0-9A-Za-z]{6}',rb'\b[0-9]{17,20}\b']
# Previously published replay links and JSON pins. Changes require fresh review.
replay={
  "research/batch/msbt-replay/README.md": "bafc13688d1ff94f9f01e5ca7c6c2914ac3671c171499d4b5d67cfb54d29d665",
  "research/batch/msbt-replay/engine-files.json": "cdd175e24649d86b14d143f1b5d402bff3675db35dd9a0ed3587a459c03f3a85",
  "research/batch/msbt-replay/observer-pins.json": "5c655b68728afaf9a48f80e18e50ebebd706dfb686cc721a0739dc0fbf8550b3"
}
result=[]
for n in names:
 if n=='MANIFEST.sha256':continue
 if Path(n).suffix not in ('.js','.cjs','.html','.php','.py','.json','.md') and n not in ['LICENSE','.gitignore','.gitattributes','Bl4ItemCards/private/.htaccess']:raise SystemExit(n)
 if n in replay and hashlib.sha256(git('show',':'+n)).hexdigest()==replay[n]:
  if Path(n).read_bytes()!=git('show',':'+n):raise SystemExit(n)
  result.append(replay[n]+'  '+n+'\n')
  continue
 if n.endswith('.json') and n not in ['baseline.json','art-index.json','Bl4ItemCards/samples.json','Bl4ItemCards/private/layout.json']:raise SystemExit(n)
 data=git('show',':'+n)
 if data!=Path(n).read_bytes() or b'\0' in data:raise SystemExit(n)
 data.decode('utf8')
 for i,p in enumerate(patterns):
  if re.search(p,data):raise SystemExit(f'Review {n} rule {i}')
 result.append(hashlib.sha256(data).hexdigest()+'  '+n+'\n')
report=''.join(result).encode()
if '--write' in sys.argv:Path('MANIFEST.sha256').write_bytes(report)
elif git('show',':MANIFEST.sha256')!=report:raise SystemExit('Stale manifest')
print('Scanned',len(result),'files')

