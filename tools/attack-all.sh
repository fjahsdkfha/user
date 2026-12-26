#!/bin/sh
# 사용법: tools/attack-all.sh <set> <출력 json> [샤드 수] [시도 횟수]
cd "$(dirname "$0")/.." && T=$(mktemp -d) && N=${3:-8} && i=0
mkdir -p attacks/bin && gcc -O2 -w -o attacks/bin/memtool attacks/native/memtool.c && gcc -O2 -w -shared -fPIC -o attacks/bin/speed.so attacks/native/speed.c -ldl || exit 1
while [ $i -lt $N ]; do node tools/run-attacks.mjs "$1" --shard=$i/$N --trials=${4:-1} --out=$T/$i.json > $T/$i.log 2>&1 & i=$((i+1)); done; wait
cat $T/*.log; node -e '
const fs=require("fs"),d=process.argv[1],a=fs.readdirSync(d).filter(f=>f.endsWith(".json")).flatMap(f=>JSON.parse(fs.readFileSync(d+"/"+f)));
const v=a.filter(r=>r.valid!==false&&r.result!=="오류"),ok=v.filter(r=>r.result!=="뚫림");console.log(`유효 공격 ${v.length}/${a.length}, 방어 ${ok.length} (${(100*ok.length/v.length).toFixed(1)}%)`);
for(const t of [1,2,3]){const w=v.filter(r=>r.tier===t);if(w.length)console.log(` tier ${t}: ${w.filter(r=>r.result!=="뚫림").length}/${w.length}`)}
fs.writeFileSync(process.argv[2],JSON.stringify(a.sort((x,y)=>x.tier-y.tier||(x.id<y.id?-1:1)),null,1))' $T "$2"
