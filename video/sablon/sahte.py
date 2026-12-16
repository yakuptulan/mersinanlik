import sys,json,re
from hizala import hece
t=0.3;out=[]
for w in open(sys.argv[1],encoding='utf8').read().split():
    d=hece(w)*0.175; out.append({'w':w,'s':round(t,3),'e':round(t+d,3)}); t+=d+0.05
    if re.search(r'[.?!:]$',w): t+=0.32
    elif w.endswith(','): t+=0.15
json.dump({'sure':round(t+0.4,3),'kelimeler':out},open(sys.argv[2],'w'),ensure_ascii=False)
print(round(t,1))
