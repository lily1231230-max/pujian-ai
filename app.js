const $ = (id) => document.getElementById(id);
const audio = $("audioPlayer");
const fileInput = $("audioFile");
let audioUrl = null;
let audioBuffer = null;
let sourceFile = null;
let installPrompt = null;
const palette = {vocals:"#d49cff",drums:"#ffb77c",bass:"#83c9ff",other:"#9bdfb5",piano:"#e7d68b",guitar:"#ff8f9c"};
const labels = {vocals:"人声",drums:"鼓组",bass:"贝斯",other:"其他乐器",piano:"钢琴",guitar:"吉他"};
function formatTime(seconds){if(!Number.isFinite(seconds))return "00:00";const m=Math.floor(seconds/60),s=Math.floor(seconds%60);return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")}
function loadFile(file){
  if(!file)return;
  if(!file.type.startsWith("audio/")&&!/\.(mp3|wav|m4a|flac|ogg|aac|aiff?)$/i.test(file.name)){alert("请选择 MP3、WAV、M4A、FLAC、OGG、AAC 或 AIFF 音频文件。");return}
  if(file.size>25*1024*1024){alert("当前版本单个音频文件限制为 25 MB。");return}
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  sourceFile=file;
  audioUrl=URL.createObjectURL(file);audio.src=audioUrl;
  $("fileName").textContent=file.name;
  $("fileMeta").textContent=(file.size/1024/1024).toFixed(1)+" MB · 本地文件";
  $("transcribeBtn").disabled=false;
  $("emptyState").hidden=true;$("trackArea").hidden=false;
  $("apiNotice").textContent="音频已载入本地工作区。点击“开始 AI 扒谱”后，文件将上传至谱见 AI 服务端；只有配置识别服务后才会转发给 AI 引擎。";
  $("durationLabel").textContent="读取时长中…";
  audio.onloadedmetadata=()=>{$("durationLabel").textContent=formatTime(audio.duration);drawWaveform()};
  $("tracks").innerHTML="";
  selectedInstruments().forEach(key=>addTrack(key));
  drawWaveform();
  const reader=new FileReader();
  reader.onload=async()=>{try{const ctx=new (window.AudioContext||window.webkitAudioContext)();audioBuffer=await ctx.decodeAudioData(reader.result.slice(0));drawWaveform();ctx.close()}catch(e){audioBuffer=null}};
  reader.readAsArrayBuffer(file);
}
function selectedInstruments(){return [...document.querySelectorAll(".instrument-list input:checked")].map(x=>x.value)}
function addTrack(key){const row=document.createElement("div");row.className="track-row";row.innerHTML='<span class="track-name"></span><div class="track-bar"></div>';row.querySelector(".track-name").textContent=labels[key];row.querySelector(".track-bar").style.setProperty("--track-color",palette[key]);$("tracks").appendChild(row)}
function drawWaveform(){
 const canvas=$("waveform"),ctx=canvas.getContext("2d"),w=canvas.clientWidth||600,h=116,dpr=window.devicePixelRatio||1;
 canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
 ctx.strokeStyle="#30394a";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();
 if(!audioBuffer){ctx.fillStyle="#9b8bbd";for(let x=0;x<w;x+=5){const v=4+Math.abs(Math.sin(x*.038)*13)+Math.abs(Math.sin(x*.011)*8);ctx.fillRect(x,h/2-v,2,v*2)}return}
 const data=audioBuffer.getChannelData(0),step=Math.max(1,Math.floor(data.length/w));
 ctx.fillStyle="#a994ed";for(let x=0;x<w;x++){let min=1,max=-1;for(let j=0;j<step;j++){const v=data[x*step+j]||0;if(v<min)min=v;if(v>max)max=v}ctx.fillRect(x,h/2+min*47,1,Math.max(1,(max-min)*47))}
}
$("audioFile").addEventListener("change",e=>loadFile(e.target.files[0]));
const drop=$("dropzone");drop.addEventListener("dragover",e=>{e.preventDefault();drop.classList.add("dragover")});drop.addEventListener("dragleave",()=>drop.classList.remove("dragover"));drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("dragover");loadFile(e.dataTransfer.files[0])});
document.querySelectorAll(".instrument-list input").forEach(input=>input.addEventListener("change",()=>{if(!$("trackArea").hidden){$("tracks").innerHTML="";selectedInstruments().forEach(addTrack)}}));
document.querySelectorAll(".view-switch button").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll(".view-switch button").forEach(b=>b.classList.toggle("active",b===button));$("scoreTitle").textContent=button.dataset.view==="number"?"简谱预览":"五线谱预览"}));
$("transcribeBtn").addEventListener("click",async()=>{
  if(!sourceFile)return;
  const button=$("transcribeBtn"),notice=$("apiNotice");
  button.disabled=true;button.textContent="正在提交音频…";
  notice.textContent="正在将音频安全提交到谱见 AI 服务端，请稍候。";
  const form=new FormData();
  form.set("audio",sourceFile,sourceFile.name);
  form.set("quality",$("quality").value);
  form.set("instruments",JSON.stringify(selectedInstruments()));
  try{
    const response=await fetch("/api/transcribe",{method:"POST",body:form});
    const data=await response.json().catch(()=>({error:"服务端返回了无法解析的响应。"}));
    if(!response.ok)throw new Error(data.error||("识别请求失败（"+response.status+"）。"));
    notice.textContent=data.message||"识别任务已提交。"+(data.job_id?" 任务编号："+data.job_id:"");
    if(data.status==="completed"||data.result){$("scoreTitle").textContent="AI 识别结果已返回";$("scorePlaceholder").querySelector("span").textContent="识别结果已返回，下一步接入音符与乐谱渲染。"}
  }catch(error){notice.textContent=error.message||"提交失败，请稍后重试。"}
  finally{button.disabled=false;button.innerHTML='<span>✦</span> 开始 AI 扒谱 <span class="button-arrow">→</span>'}
});
$("zoomIn").addEventListener("click",()=>{$("scorePlaceholder").style.height=Math.min(260,$("scorePlaceholder").offsetHeight+20)+"px"});
$("zoomOut").addEventListener("click",()=>{$("scorePlaceholder").style.height=Math.max(85,$("scorePlaceholder").offsetHeight-20)+"px"});
window.addEventListener("resize",()=>{if(!$("trackArea").hidden)drawWaveform()});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").hidden=false});
$("installBtn").addEventListener("click",async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installBtn").hidden=true});
if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}))}
