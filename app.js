const $ = (id) => document.getElementById(id);
const audio = $("audioPlayer");
let audioUrl = null;
let audioBuffer = null;
let sourceFile = null;
let installPrompt = null;
let pendingQuote = null;
let activeJobId = null;
let pollTimer = null;
let lastResult = null;
const palette = ["#d49cff","#ffb77c","#83c9ff","#9bdfb5","#e7d68b","#ff8f9c","#a6a8ff"];
function formatTime(seconds){if(!Number.isFinite(seconds))return "00:00";const m=Math.floor(seconds/60),s=Math.floor(seconds%60);return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")}
function setNotice(message){$("apiNotice").textContent=message}
function loadFile(file){
  if(!file)return;
  if(!file.type.startsWith("audio/")&&!/\.(mp3|wav|m4a|flac|ogg|aac|aiff?)$/i.test(file.name)){alert("请选择 MP3、WAV、M4A、FLAC、OGG、AAC 或 AIFF 音频文件。");return}
  if(file.size>25*1024*1024){alert("当前版本单个音频文件限制为 25 MB。");return}
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  sourceFile=file;pendingQuote=null;lastResult=null;
  audioUrl=URL.createObjectURL(file);audio.src=audioUrl;
  $("fileName").textContent=file.name;
  $("fileMeta").textContent=(file.size/1024/1024).toFixed(1)+" MB · 本地文件";
  $("transcribeBtn").disabled=false;
  $("transcribeBtn").innerHTML='<span>✦</span> 估算识别费用 <span class="button-arrow">→</span>';
  $("exportMidi").disabled=true;$("exportPdf").disabled=true;
  $("emptyState").hidden=true;$("trackArea").hidden=false;
  setNotice("音频已载入。先估算费用；确认后才会上传并启动付费识别。");
  $("durationLabel").textContent="读取时长中…";
  $("tracks").innerHTML="";
  audio.onloadedmetadata=()=>{$("durationLabel").textContent=formatTime(audio.duration);drawWaveform()};
  drawWaveform();
  const reader=new FileReader();
  reader.onload=async()=>{try{const ctx=new (window.AudioContext||window.webkitAudioContext)();audioBuffer=await ctx.decodeAudioData(reader.result.slice(0));drawWaveform();ctx.close()}catch(e){audioBuffer=null}};
  reader.readAsArrayBuffer(file);
}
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
document.querySelectorAll(".view-switch button").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll(".view-switch button").forEach(b=>b.classList.toggle("active",b===button));$("scoreTitle").textContent=button.dataset.view==="number"?"简谱预览":"五线谱预览"}));
async function estimateCost(){
  if(!sourceFile||!Number.isFinite(audio.duration)||!audio.duration)throw new Error("音频时长尚未读取完成，请稍候。");
  const durationMs=Math.round(audio.duration*1000);
  const response=await fetch("/api/preflight?duration_ms="+durationMs);
  const data=await response.json().catch(()=>({error:"费用估算服务返回了无效响应。"}));
  if(!response.ok)throw new Error(data.error||"无法估算识别费用。");
  pendingQuote=data;
  const cost=Number(data.credits||data.credits_required||0);
  setNotice("预计消耗 "+cost.toLocaleString()+" credits。估算不扣费；点击按钮再次确认后才会启动识别。");
  $("transcribeBtn").innerHTML='<span>✦</span> 确认开始（约 '+cost.toLocaleString()+' 积分） <span class="button-arrow">→</span>';
}
function showResult(result){
  lastResult=result;
  const notes=result.notes||[];
  const groups=new Map();
  for(const note of notes){const key=note.instrument||"其他";groups.set(key,(groups.get(key)||0)+1)}
  $("tracks").innerHTML="";
  [...groups.entries()].forEach(([name,count],i)=>{
    const row=document.createElement("div");row.className="track-row";
    const label=document.createElement("span");label.className="track-name";label.textContent=name+" · "+count+" 音符";
    const bar=document.createElement("div");bar.className="track-bar";bar.style.setProperty("--track-color",palette[i%palette.length]);
    row.append(label,bar);$("tracks").appendChild(row);
  });
  $("scoreTitle").textContent="AI 识别完成 · "+notes.length+" 个音符";
  $("scorePlaceholder").querySelector("span").textContent="已识别 "+notes.length+" 个音符，"+groups.size+" 个声部。五线谱/简谱排版渲染将在下一阶段完善。";
  $("scorePlaceholder").style.height="125px";
  $("exportMidi").disabled=!result.midi_url;
  $("exportPdf").disabled=!(result.score_bundle_url||(result.score_pdfs||[]).length);
  let xml=$("exportMusicXml");if(!xml){xml=document.createElement("button");xml.id="exportMusicXml";xml.className="secondary-button";xml.textContent="导出 MusicXML";$("exportMidi").parentElement.appendChild(xml)}
  xml.disabled=!result.musicxml_url;xml.onclick=()=>{if(result.musicxml_url)window.open(result.musicxml_url,"_blank","noopener")};
  $("exportMidi").onclick=()=>{if(result.midi_url)window.open(result.midi_url,"_blank","noopener")};
  $("exportPdf").onclick=()=>{const target=result.score_bundle_url||(result.score_pdfs||[])[0]?.url;if(target)window.open(target,"_blank","noopener")};
}
async function pollJob(jobId){
  activeJobId=jobId;
  const poll=async()=>{
    try{
      const response=await fetch("/api/jobs/"+encodeURIComponent(jobId));
      const data=await response.json().catch(()=>({error:"读取进度失败。"}));
      if(!response.ok)throw new Error(data.error||"读取扒谱进度失败。");
      if(data.status==="succeeded"){
        clearTimeout(pollTimer);activeJobId=null;
        showResult(data.result||{});
        setNotice("AI 扒谱完成。MIDI、MusicXML 和可用的 PDF 已准备好下载。");
        $("transcribeBtn").disabled=false;$("transcribeBtn").innerHTML='<span>✦</span> 重新估算费用 <span class="button-arrow">→</span>';
        return;
      }
      if(data.status==="errored"||data.status==="failed"){
        clearTimeout(pollTimer);activeJobId=null;
        throw new Error(data.error?.message||data.message||"AI 识别失败，请检查音频后重试。");
      }
      const percent=Number(data.progress_percent||0);
      const count=Number(data.note_count||0);
      setNotice("AI 正在识别… "+percent+"% · 已发现 "+count+" 个音符。");
      pollTimer=setTimeout(poll,2500);
    }catch(error){
      clearTimeout(pollTimer);activeJobId=null;
      setNotice(error.message||"识别过程中出现错误。");
      $("transcribeBtn").disabled=false;$("transcribeBtn").innerHTML='<span>✦</span> 重新估算费用 <span class="button-arrow">→</span>';
    }
  };
  await poll();
}
$("transcribeBtn").addEventListener("click",async()=>{
  if(!sourceFile)return;
  const button=$("transcribeBtn");
  button.disabled=true;
  try{
    if(!pendingQuote){button.textContent="正在估算…";await estimateCost();button.disabled=false;return}
    button.textContent="正在上传并启动 AI…";
    setNotice("正在上传音频到 Mirelo 并创建识别任务。");
    const form=new FormData();form.set("audio",sourceFile,sourceFile.name);form.set("timing",$("quality").value);
    const response=await fetch("/api/transcribe",{method:"POST",headers:{"Idempotency-Key":crypto.randomUUID()},body:form});
    const data=await response.json().catch(()=>({error:"服务端返回了无法解析的响应。"}));
    if(!response.ok)throw new Error(data.error||"无法启动 AI 扒谱。");
    pendingQuote=null;
    setNotice("任务已创建，正在等待 AI 识别…");
    button.textContent="正在识别…";
    await pollJob(data.job_id);
  }catch(error){
    setNotice(error.message||"提交失败，请稍后重试。");
    button.disabled=false;button.innerHTML='<span>✦</span> 重新估算费用 <span class="button-arrow">→</span>';
  }
});
$("zoomIn").addEventListener("click",()=>{$("scorePlaceholder").style.height=Math.min(260,$("scorePlaceholder").offsetHeight+20)+"px"});
$("zoomOut").addEventListener("click",()=>{$("scorePlaceholder").style.height=Math.max(85,$("scorePlaceholder").offsetHeight-20)+"px"});
window.addEventListener("resize",()=>{if(!$("trackArea").hidden)drawWaveform()});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").hidden=false});
$("installBtn").addEventListener("click",async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installBtn").hidden=true});
if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}))}
