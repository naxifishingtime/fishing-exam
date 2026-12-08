# 원곡 작곡·합성: 잔잔한 피아노 곡 (Claude 작곡, 저작권 없음)
import numpy as np, subprocess, sys
SR=44100; BPM=63; BEAT=60/BPM; BAR=3
def midi_f(m): return 440*2**((m-69)/12)
chords=[(38,(54,57,61)),(47,(54,57,62)),(43,(54,59,62)),(45,(52,57,61)),
        (40,(55,59,66)),(43,(54,59,62)),(47,(50,54,61)),(45,(52,57,64))]
mel1=[[(0,81,2),(2,78,1)],[(0,78,2),(2,76,1)],[(0,74,3)],[(0,73,2),(2,76,1)],
      [(0,78,2),(2,79,1)],[(0,81,2),(2,78,1)],[(0,73,2),(2,74,1)],[(0,76,3)]]
mel2=[[(0,81,1),(1,83,1),(2,81,1)],[(0,78,3)],[(0,79,1),(1,78,1),(2,74,1)],[(0,76,3)],
      [(0,71,2),(2,74,1)],[(0,78,2),(2,76,1)],[(0,74,2),(2,73,1)],[(0,69,3)]]
notes=[]  # (start_sec, midi, dur_sec, vel)
bar=0
for rep in range(2):
  for half,mel in enumerate([mel1,mel2]):
    for i,(bass,ch) in enumerate(chords):
      t0=bar*BAR*BEAT
      notes.append((t0,bass,BAR*BEAT,0.50))
      for k,m in enumerate(ch): notes.append((t0+BEAT+k*0.018,m,2*BEAT,0.26))
      v=0.55 if rep==0 else 0.48
      for (b,m,d) in mel[i]: notes.append((t0+b*BEAT,m,d*BEAT,v+0.04*np.sin(i)))
      bar+=1
LOOP=bar*BAR*BEAT; TAIL=5.0
N=int((LOOP+TAIL)*SR); L=np.zeros(N); R=np.zeros(N)
rng=np.random.default_rng(7)
for (t,m,dur,vel) in notes:
  f=midi_f(m); B=0.00035
  ring=min(dur+1.2, 7.0); n=int(ring*SR); tt=np.arange(n)/SR
  tau=2.6*(261.6/f)**0.55
  s=np.zeros(n)
  for p in range(1,11):
    fp=p*f*np.sqrt(1+B*p*p)
    if fp>SR/2.2: break
    amp=(1/p**1.25)*(0.6 if p==1 else 1)*(1.0 if f<600 else (600/f)**0.3)
    for det in (-0.7,0.7):
      s+=0.5*amp*np.sin(2*np.pi*fp*2**(det/1200)*tt+rng.uniform(0,6.28))*np.exp(-tt*(p**0.75)/tau)
  att=np.minimum(1,tt/0.004)
  rel_start=dur; rel=np.where(tt>rel_start, np.exp(-(tt-rel_start)/0.35), 1.0)
  s*=att*rel*vel
  i0=int(t*SR); seg=s[:max(0,min(n,N-i0))]
  pan=np.clip((m-60)/40,-0.5,0.5)
  L[i0:i0+len(seg)]+=seg*(1-pan)*0.5; R[i0:i0+len(seg)]+=seg*(1+pan)*0.5
# 소프트 리버브: 지수 감쇠 노이즈 임펄스 응답
irn=int(2.4*SR); it=np.arange(irn)/SR
def ir(seed):
  g=np.random.default_rng(seed).standard_normal(irn)*np.exp(-it/0.55)
  # 고역 감쇠
  k=np.ones(12)/12; return np.convolve(g,k,'same')*0.06
def conv(x,h):
  n=1<<int(np.ceil(np.log2(len(x)+len(h)))); return np.fft.irfft(np.fft.rfft(x,n)*np.fft.rfft(h,n),n)[:len(x)]
Lw=L*0.8+conv(L,ir(1)); Rw=R*0.8+conv(R,ir(2))
# 이음새 없는 반복: 꼬리를 앞으로 접기
loopN=int(LOOP*SR)
for ch in (Lw,Rw): ch[:N-loopN]+=ch[loopN:]
st=np.stack([Lw[:loopN],Rw[:loopN]],1)
st/=np.max(np.abs(st))*1.12
pcm=(st*32767).astype('<i2').tobytes()
out=sys.argv[1]
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','s16le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','112k',out],input=pcm,check=True)
print('loop seconds',round(LOOP,2))
