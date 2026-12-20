addEventListener('DOMContentLoaded',()=>{
const ar=document.getElementById("ar"),hs=[...ar.querySelectorAll("h2")];
const words=ar.innerText.split(/\s+/).length;rt.textContent=Math.max(1,Math.round(words/230))+" min · "+words+" words";
const S=[{t:"Start",el:document.querySelector(".lede")},...hs.map((h,i)=>{h.id=h.id||"s"+(i+1);h.dataset.s="s"+(i+1);return{t:h.textContent,el:h}})];
sn.textContent="s"+(S.length-1);
const gap=44,svgNS="http://www.w3.org/2000/svg";nv.setAttribute("width",220);nv.setAttribute("height",gap*(S.length-1)+20);
const NW=innerWidth<900?Math.min(innerWidth-36,420):220,CH=innerWidth<900?Math.floor((NW-70)/8):22;nv.setAttribute("width",NW);let g="";S.forEach((s,i)=>{const y=10+i*gap;if(i)g+=`<line x1="8" y1="${y-gap+8}" x2="8" y2="${y-8}"/>`;g+=`<a href="#${i?S[i].el.id:"top"}"><g class="n" data-i="${i}"><circle cx="8" cy="${y}" r="6"/><text x="26" y="${y+4}">${("s"+i).padEnd(4)} ${s.t.length>CH?s.t.slice(0,CH-1)+"…":s.t}</text></g></a>`});
g+=`<circle class="tok" r="2.5" cx="8" cy="10"/>`;nv.innerHTML=g;const tok=nv.querySelector(".tok"),ns=[...nv.querySelectorAll(".n")];
function upd(){const y=scrollY+innerHeight*.35;let c=0;S.forEach((s,i)=>{if(s.el.getBoundingClientRect().top+scrollY<=y)c=i});
ns.forEach((n,i)=>{n.classList.toggle("on",i===c);n.classList.toggle("done",i<c)});tok.style.transform=`translateY(${c*gap}px)`;st.textContent="s"+c;
pg.style.width=(100*scrollY/Math.max(1,document.body.scrollHeight-innerHeight))+"%"}
addEventListener("scroll",upd,{passive:true});upd();
/* lede: a thin ring of modules, token travels as you scroll */
const x=cv.getContext("2d");function draw(){const w=cv.width=cv.clientWidth*1.5,h=cv.height=cv.clientHeight*1.5,cx=w*.78,cy=h*.55,R=Math.min(w,h)*.42,N=48,k=Math.floor((scrollY/400+performance.now()/2400)%N);
for(let i=0;i<N;i++){const a=i/N*Math.PI*2-Math.PI/2;x.save();x.translate(cx+Math.cos(a)*R,cy+Math.sin(a)*R*.38);x.rotate(a);x.fillStyle=i===k?"#fff":"#2a2a2a";x.fillRect(-9,-4,18,8);x.restore()}
if(!matchMedia("(prefers-reduced-motion:reduce)").matches)requestAnimationFrame(draw)}draw();

});
