import sys, subprocess, numpy as np, wave
src, dst = sys.argv[1], sys.argv[2]
sr=44100
raw=subprocess.run(['ffmpeg','-v','error','-i',src,'-ac','1','-ar',str(sr),'-f','s16le','-'],capture_output=True).stdout
x=np.frombuffer(raw,np.int16).astype(np.float32)
win=int(sr*0.01); n=len(x)//win
e=np.sqrt((x[:n*win].reshape(n,win)**2).mean(1)+1e-9)
db=20*np.log10(e/32768)
sil=db<-40
out=[]; i=0; keep=0.14
while i<n:
    if sil[i]:
        j=i
        while j<n and sil[j]: j+=1
        L=(j-i)*0.01
        if L>0.32 and i>0 and j<n:
            k=int(keep/0.01)
            out.append(x[i*win:(i+k)*win]); out.append(x[(j-k)*win:j*win])
        else: out.append(x[i*win:j*win])
        i=j
    else:
        j=i
        while j<n and not sil[j]: j+=1
        out.append(x[i*win:j*win]); i=j
y=np.concatenate(out).astype(np.int16)
w=wave.open('/tmp/k.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes()); w.close()
subprocess.run(['ffmpeg','-v','error','-y','-i','/tmp/k.wav','-af','atempo=1.08','-ar','48000',dst])
