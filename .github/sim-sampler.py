import subprocess,time,sys,collections,re
def snap():
    d={}
    for l in subprocess.run(['ps','-Axo','pid=,time=,comm='],capture_output=True,text=True).stdout.splitlines():
        m=re.match(r'\s*(\d+)\s+(?:(\d+):)?(\d+):([\d.]+)\s+(.*)',l)
        if m: d[int(m[1])]=(int(m[2] or 0)*3600+int(m[3])*60+float(m[4]),m[5])
    return d
a=snap();t=time.time()
while True:
    time.sleep(15); b=snap(); n=time.time(); c=collections.Counter()
    for p,(s,name) in b.items():
        sim='sim:' if 'CoreSimulator' in name or 'RuntimeRoot' in name else 'mac:'
        c[sim+name.split('/')[-1][:32]]+=s-(a[p][0] if p in a and a[p][1]==name else 0)
    load=subprocess.run(['sysctl','-n','vm.loadavg'],capture_output=True,text=True).stdout.split()[1]
    print(time.strftime('%H:%M:%S'),'load',load,'cpu%%=%d procs=%d sim%%=%d |'%(100*sum(c.values())/(n-t),len(b),100*sum(v for k,v in c.items() if k[:3]=='sim')/(n-t)),' '.join(f'{k}={100*v/(n-t):.0f}' for k,v in c.most_common(9)),flush=True)
    a,t=b,n
