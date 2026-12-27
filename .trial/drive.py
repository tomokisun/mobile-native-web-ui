import re, subprocess, sys, time, xml.etree.ElementTree as ET
PKG='com.example.genba'; out=sys.argv[3]; failed=[]
def adb(*a): return subprocess.run(['adb',*a],capture_output=True,text=True).stdout
def nodes():
    d=adb('exec-out','uiautomator','dump','/dev/tty')
    return list(ET.fromstring(d[d.index('<hierarchy'):d.rindex('>')+1]).iter('node')) if '<hierarchy' in d else []
def spot(label):
    for exact in (True,False):
        for n in nodes():
            for t in (n.get('text',''),n.get('content-desc','')):
                if (t==label) if exact else (label in t):
                    l,t_,r,b=map(int,re.findall(r'-?\d+',n.get('bounds')))
                    if r>l and b>t_: return (l+r)//2,(t_+b)//2
def wait(label,t=40):
    end=time.monotonic()+t
    while time.monotonic()<end:
        if s:=spot(label): return s
        if w:=spot('Wait'): adb('shell','input','tap',*map(str,w))
        time.sleep(1)
def shot(n):
    open(f'{out}/{n}.png','wb').write(subprocess.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout)
def step(name,label,tap=False,t=40):
    s=wait(label,t); shot(name); print('OK  ' if s else 'FAIL',name,label,flush=True)
    if not s:
        failed.append(name); print([n.get('text') or n.get('content-desc') for n in nodes() if n.get('text') or n.get('content-desc')][:40])
    elif tap: adb('shell','input','tap',*map(str,s)); time.sleep(1.5)
def start(): subprocess.run(['adb','shell','am','start','-W','-n',PKG+'/.MainActivity'],stdout=subprocess.DEVNULL)
def server(on):
    global proc
    if on: proc=subprocess.Popen(['node','.trial/server.mjs'],stdout=open(out+'/server.log','a'))
    else: proc.kill(); proc.wait()
proc=None; server(True)
adb('install','-r',sys.argv[1]); adb('reverse','tcp:8787','tcp:8787'); adb('logcat','-c'); start()
step('01-start','ログインしてください',t=90)
step('02-login','ログイン',tap=True)
step('03-list','第40工区')
step('04-open','第40工区',tap=True)
step('05-detail','作業内容 40')
step('06-field','コメント',tap=False)
f=[n for n in nodes() if n.get('class')=='android.widget.EditText']
def type_(text):
    f=[n for n in nodes() if n.get('class')=='android.widget.EditText']
    if not f: print('no field'); return
    l,t,r,b=map(int,re.findall(r'-?\d+',f[-1].get('bounds'))); adb('shell','input','tap',str((l+r)//2),str((t+b)//2)); time.sleep(1.5); adb('shell','input','text',text); time.sleep(1)
type_('hello'); step('07-send','送信',tap=True); step('08-sent','hello')
server(False); type_('offline'); step('09-send','送信',tap=True); step('10-waiting','送信待ち')
adb('shell','am','force-stop',PKG); start()
step('11-relaunch-offline','第40工区'); step('12-open','第40工区',tap=True); step('13-waiting','送信待ち')
server(True); step('14-sent-later','offline',t=70); time.sleep(15); shot('15-after')
print('still waiting' if spot('送信待ち') else 'delivered')
adb('shell','input','keyevent','BACK'); time.sleep(1); adb('shell','input','keyevent','BACK')
start(); step('16-add','追加',tap=True); type_('site'); step('17-form','保存'); shot('17-form')
adb('shell','am','force-stop',PKG); start()
step('18-account','アカウント',tap=True); step('19-logout','ログアウト',tap=True); step('20-out','ログイン')
step('21-home','日報',tap=True); step('22-gate','ログインしてください')
# The address of the host, as the guide gives for the dev server.
adb('uninstall',PKG); adb('install','-r',sys.argv[2]); start()
step('30-login','ログイン',tap=True,t=60); step('31-10.0.2.2','第40工区',t=12)
print('\n'.join(l for l in adb('logcat','-d').splitlines() if 'Mixed Content' in l or 'CORS' in l or 'mnwui' in l.lower())[-3000:])
print(open(out+'/server.log').read()[-1500:]); print('failed',failed)
