import re, subprocess, sys, time, xml.etree.ElementTree as ET
PKG='com.example.genba'; out=sys.argv[3]; failed=[]; proc=None
def adb(*a): return subprocess.run(['adb',*a],capture_output=True,text=True).stdout
def nodes():
    d=adb('exec-out','uiautomator','dump','/dev/tty')
    return list(ET.fromstring(d[d.index('<hierarchy'):d.rindex('>')+1]).iter('node')) if '<hierarchy' in d else []
def spot(label):
    seen=nodes()
    for exact in (True,False):
        for n in seen:
            for t in (n.get('text',''),n.get('content-desc','')):
                if (t==label) if exact else (label in t):
                    l,t_,r,b=map(int,re.findall(r'-?\d+',n.get('bounds')))
                    if r>l and b>t_: return (l+r)//2,(t_+b)//2
def wait(label,t=40):
    end=time.monotonic()+t
    while time.monotonic()<end:
        if s:=spot(label): return s
        time.sleep(1)
def step(name,label,tap=False,t=40):
    s=wait(label,t); print('OK  ' if s else 'FAIL',name,label,flush=True)
    if not s:
        failed.append(name); print([n.get('text') or n.get('content-desc') for n in nodes() if n.get('text') or n.get('content-desc')][:40])
    elif tap: adb('shell','input','tap',*map(str,s)); time.sleep(1.5)
def start(): subprocess.run(['adb','shell','am','start','-W','-n',PKG+'/.MainActivity'],stdout=subprocess.DEVNULL)
def restart(): adb('shell','am','force-stop',PKG); start()
def server(on):
    global proc
    if on: proc=subprocess.Popen(['node','.trial/server.mjs'],stdout=open(out+'/server.log','a'),stderr=subprocess.DEVNULL)
    else: proc.kill(); proc.wait()
def write(text):
    f=[n for n in nodes() if n.get('class')=='android.widget.EditText']
    if not f: print('no field'); failed.append('field '+text); return
    l,t,r,b=map(int,re.findall(r'-?\d+',f[-1].get('bounds'))); adb('shell','input','tap',str((l+r)//2),str((t+b)//2)); time.sleep(1.5); adb('shell','input','text',text); time.sleep(1)
    step('send '+text,'送信',tap=True)
server(True)
adb('install','-r',sys.argv[1]); adb('reverse','tcp:8787','tcp:8787'); adb('logcat','-c'); start()
step('01-gate','ログインしてください',t=90); step('02-login','ログイン',tap=True)
step('03-list','第40工区'); step('04-open','第40工区',tap=True); step('05-detail','作業内容 40')
write('hello'); step('06-sent','hello')
server(False); write('offline'); step('07-waiting','送信待ち')
restart(); step('10-server-down-list','第40工区'); step('11-open','第40工区',tap=True); step('12-detail','作業内容 40'); step('13-waiting','送信待ち')
adb('shell','cmd','connectivity','airplane-mode','enable'); time.sleep(3)
restart(); step('20-airplane-list','第40工区'); step('21-airplane-notice','圏外です'); step('22-open','第40工区',tap=True); step('23-detail','作業内容 40'); step('24-waiting','送信待ち')
adb('shell','cmd','connectivity','airplane-mode','disable'); server(True)
end=time.monotonic()+90
while time.monotonic()<end and spot('送信待ち'): time.sleep(2)
gone=not spot('送信待ち'); print('OK  ' if gone else 'FAIL','30-delivered'); gone or failed.append('30-delivered')
step('31-comment','offline')
# The address of the host, as the guide gives for the dev server. The guide says that it is blocked.
adb('uninstall',PKG); adb('install','-r',sys.argv[2]); start()
step('40-gate','ログインしてください',t=60); time.sleep(3); step('41-login','ログイン',tap=True); step('42-blocked','Failed to fetch')
print('\n'.join(l for l in adb('logcat','-d').splitlines() if 'Mixed Content' in l)[-1200:])
print(open(out+'/server.log').read()[-1500:]); proc.kill(); print('failed',failed); sys.exit(bool(failed))
