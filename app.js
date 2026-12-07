const $ = (id) => document.getElementById(id);
const SESSION_KEY = "ac_admin_password";
const SESSION_ENDED = "Your session has ended. Enter the Admin Panel password to continue.";
const WORKSPACE_VIEWS = ["projects-screen", "promto-screen", "categories-screen", "gallery-screen"];
const PROJECTS = [
  { id: "anmolcreations", name: "anmolcreations", mark: "ac", description: "Core brand and workspace files.", available: false },
  { id: "promtoengine", name: "PromtoEngine", mark: "PE", description: "Prompt gallery source records and publishing.", available: true },
  { id: "hindu-encyclopedia", name: "Hindu Encyclopedia", mark: "HE", description: "Encyclopedia entries and reference content.", available: false },
  { id: "ut-ac", name: "UT.ac", mark: "UT", description: "University web project.", available: false },
  { id: "portfolio", name: "Portfolio", mark: "PF", description: "Portfolio site and case studies.", available: false },
  { id: "janmarg", name: "Janmarg", mark: "JM", description: "Janmarg project workspace.", available: false },
  { id: "rider-community", name: "Rider Community", mark: "RC", description: "Community platform for riders.", available: false },
  { id: "blog", name: "Blog", mark: "BL", description: "Articles and writing.", available: false },
];
const CATEGORIES = [
  { id: "image", name: "Image", mark: "IM", description: "AI image prompt records." },
  { id: "video", name: "Video", mark: "VD", description: "Video prompt records." },
  { id: "web-dev", name: "Web Development", mark: "WD", description: "Buttons, cards, navbars and layouts." },
  { id: "graphic-design", name: "Graphic Design", mark: "GD", description: "Graphic design prompt records." },
  { id: "other", name: "Other / General", mark: "OT", description: "Prompt records not assigned to a category." }
];
let lastCategoryId = null;
function showView(viewId) {
  for (const view of WORKSPACE_VIEWS) $(view).classList.toggle("hidden", view !== viewId);
}
function openProject(projectId) {
  if (projectId === "promtoengine") showView("promto-screen");
}
function projectCard(project) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = `project-card ${project.available ? "is-available" : "is-coming-soon"}`;
  card.disabled = !project.available;
  const mark = document.createElement("span");
  mark.className = "project-mark";
  mark.textContent = project.mark;
  mark.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "project-text";
  const name = document.createElement("strong");
  name.textContent = project.name;
  const description = document.createElement("span");
  description.className = "muted small";
  description.textContent = project.description;
  text.append(name, description);
  const status = document.createElement("span");
  status.className = "project-status";
  status.textContent = project.available ? "Open" : "Coming soon";
  card.append(mark, text, status);
  card.onclick = () => openProject(project.id);
  return card;
}
function renderProjects() {
  $("project-grid").replaceChildren(...PROJECTS.map(projectCard));
}
const isDataFile = (file) => file.path.includes("/database/");
// state.password is set only after the server accepts it (see unlock), so it always matches a verified session.
const state = { password: "", category: null, files: [], selectedPath: "", current: null, workingRecords: [], originalRecords: [], pending: new Map() };
async function api(action, options = {}) {
  const password = options.password ?? state.password;
  const response = await fetch(`/api/index?action=${encodeURIComponent(action)}${options.query || ""}`, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json", ...(password ? { "x-admin-password": password } : {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || `Request failed (${response.status})`), { status: response.status });
  return data;
}
function notice(message, error = false) { $("notice").textContent = message; $("notice").classList.remove("hidden","error-notice"); if(error) $("notice").classList.add("error-notice"); }
function connected(label) { $("connection-state").textContent = label; $("connection-state").classList.add("connected"); $("logout-btn").classList.remove("hidden"); }
function totalPromptCount() {
  let total = 0;
  for (const file of state.files.filter(isDataFile)) {
    const pending = state.pending.get(file.path);
    const count = pending ? pending.records.length : file.recordCount;
    if (typeof count !== "number") return "—";
    total += count;
  }
  return total;
}
function updateStats() {
  $("stat-files").textContent = state.files.filter(isDataFile).length;
  $("stat-total").textContent = state.category ? totalPromptCount() : "—";
  $("stat-pending").textContent = state.pending.size;
  renderPublishStatus();
}
function renderPublishStatus() {
  const hasChanges = state.pending.size > 0;
  const summary = hasChanges ? `${state.pending.size} file(s) have unpublished changes` : "No unpublished changes";
  for (const id of ["publish-summary", "categories-publish-summary"]) $(id).textContent = summary;
  for (const id of ["publish-btn", "categories-publish-btn"]) $(id).disabled = !hasChanges;
}
async function unlock(password) {
  const {config} = await api("config", {password});
  state.password = password;
  sessionStorage.setItem(SESSION_KEY, password);
  showDashboard(config);
}
function showDashboard(config) {
  $("login-screen").classList.add("hidden");
  showView("projects-screen");
  connected(`${config.owner}/${config.repo} · ${config.branch}`);
}
function lockDashboard(message = "") {
  sessionStorage.removeItem(SESSION_KEY); state.password = "";
  $("publish-dialog").close(); $("prompt-dialog").close(); $("image-viewer").close();
  WORKSPACE_VIEWS.forEach(view => $(view).classList.add("hidden")); $("login-screen").classList.remove("hidden");
  $("logout-btn").classList.add("hidden");
  $("connection-state").textContent = "Not connected"; $("connection-state").classList.remove("connected");
  $("login-error").textContent = message;
}
function reportError(error) {
  if (error.status === 401) return lockDashboard(SESSION_ENDED);
  notice(error.message, true);
}
async function loadFiles() {
  const category = state.category;
  if (!category) return;
  const {files} = await api("files", {query:`&category=${encodeURIComponent(category)}`});
  if (category !== state.category) return;
  state.files = files; renderFiles(); updateStats();
  if (!files.length) return showEmptyCategory();
  if (state.selectedPath && files.some(f => f.path === state.selectedPath)) await selectFile(state.selectedPath);
  else await selectFile(files[0].path);
}
function showEmptyCategory() {
  clearFileView();
  $("prompt-list").textContent = `No prompt files are available in ${categoryName(state.category)} yet.`;
}
function renderFiles() {
  const dataFiles = state.files.filter(isDataFile);
  if (!dataFiles.length) return setFileListMessage("No files in this category.");
  const list = $("file-list"); list.innerHTML = "";
  dataFiles.forEach(file => {
    const b = document.createElement("button"); b.className = `file-item ${file.path === state.selectedPath ? "active" : ""}`;
    b.textContent = file.path.split("/").pop(); b.title = file.error ? `${file.path}\n${file.error}` : file.path; b.onclick = () => selectFile(file.path).catch(reportError); list.append(b);
  });
}
function categoryName(categoryId) {
  return CATEGORIES.find(category => category.id === categoryId)?.name || "";
}
function setFileListMessage(message) {
  const note = document.createElement("p");
  note.className = "muted small";
  note.textContent = message;
  $("file-list").replaceChildren(note);
}
function clearFileView() {
  state.current = null; state.workingRecords = []; state.originalRecords = []; state.selectedPath = "";
  $("current-file-title").textContent = "Choose a data file";
  $("current-file-path").textContent = "Prompt Gallery source";
  $("add-btn").disabled = true;
  $("prompt-list").className = "prompt-list empty-state";
  $("prompt-list").textContent = "Select a data file from the left to view its prompts.";
}
function categoryCard(category, count) {
  const selected = lastCategoryId === category.id;
  const card = document.createElement("button");
  card.type = "button";
  card.className = `category-card${selected ? " is-selected" : ""}`;
  if (selected) card.setAttribute("aria-current", "true");
  const mark = document.createElement("span");
  mark.className = "project-mark";
  mark.textContent = category.mark;
  mark.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "project-text";
  const name = document.createElement("strong");
  name.textContent = category.name;
  const description = document.createElement("span");
  description.className = "muted small";
  description.textContent = category.description;
  text.append(name, description);
  const status = document.createElement("span");
  status.className = "category-count";
  status.textContent = count === undefined ? "Loading..." : count === 0 ? "No files" : `${count} file${count === 1 ? "" : "s"}`;
  card.append(mark, text, status);
  card.onclick = () => selectCategory(category.id);
  return card;
}
function renderCategoryCards(counts) {
  $("category-grid").replaceChildren(...CATEGORIES.map(category => categoryCard(category, counts.get(category.id))));
}
async function showCategories() {
  showView("categories-screen");
  renderPublishStatus();
  renderCategoryCards(new Map());
  const {categories} = await api("categories");
  renderCategoryCards(new Map(categories.map(({id, count}) => [id, count])));
}
function selectCategory(categoryId) {
  lastCategoryId = categoryId;
  state.category = categoryId; state.files = []; state.selectedPath = "";
  clearFileView();
  setFileListMessage("Loading files...");
  $("gallery-category-title").textContent = categoryName(categoryId);
  showView("gallery-screen");
  updateStats();
  loadFiles().catch(reportError);
}
function backToCategories() {
  state.category = null; state.files = []; state.selectedPath = "";
  clearFileView();
  showCategories().catch(reportError);
}
async function selectFile(path) {
  state.selectedPath = path;
  const data = await api("file", {query:`&path=${encodeURIComponent(path)}`});
  state.current = data; state.workingRecords = structuredClone(data.records); state.originalRecords = structuredClone(data.records);
  $("current-file-title").textContent = path.split("/").pop(); $("current-file-path").textContent = path;
  $("add-btn").disabled = false; renderFiles(); renderPrompts(); updateStats();
}
function markPending() {
  const path = state.current.path;
  if (JSON.stringify(state.workingRecords) === JSON.stringify(state.originalRecords)) state.pending.delete(path);
  else state.pending.set(path,{path,sha:state.current.sha,records:structuredClone(state.workingRecords)});
  updateStats();
}
function renderPrompts() {
  const q = $("search-input").value.trim().toLowerCase(), root = $("prompt-list"); root.innerHTML = "";
  const rows = state.workingRecords.map((record,index)=>({record,index})).filter(x=>!q||JSON.stringify(x.record).toLowerCase().includes(q));
  if(!rows.length){root.className="prompt-list empty-state";root.textContent=state.workingRecords.length?"No matching prompts.":"No prompts in this file yet.";return;}
  root.className="prompt-list";
  rows.forEach(({record,index})=>{
    const card=document.createElement("article");card.className="prompt-card";
    const info=document.createElement("div"),h=document.createElement("h3"),p=document.createElement("p"),m=document.createElement("div");
    h.textContent=record.title||record.id||`Prompt ${index+1}`;p.textContent=record.prompt||"(No prompt text field)";
    m.className="prompt-meta";m.textContent=[record.id?`ID: ${record.id}`:"",record.subject||"",Array.isArray(record.tags)?record.tags.join(", "):""].filter(Boolean).join(" · ");
    info.className="prompt-info";info.append(h,p,m);const thumbs=document.createElement("div");thumbs.className="card-thumbs";thumbs.append(imageSlot(record.ai_image,"AI image"),imageSlot(record.ref_image,"Reference image"));const actions=document.createElement("div");actions.className="card-actions";
    const edit=document.createElement("button");edit.className="mini-btn";edit.textContent="Edit";edit.onclick=()=>openEditor(index);
    const del=document.createElement("button");del.className="mini-btn";del.textContent="Delete";del.onclick=()=>{if(confirm("Remove this prompt from the local draft? GitHub changes only after publishing.")){state.workingRecords.splice(index,1);markPending();renderPrompts();}};
    actions.append(edit,del);card.append(info,thumbs,actions);root.append(card);
  });
}
const IMAGE_UNAVAILABLE = "Image unavailable";
function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}
function imagePlaceholder(message, { unavailable = false, hint = "" } = {}) {
  const box = document.createElement("div");
  box.className = unavailable ? "image-placeholder unavailable" : "image-placeholder";
  const title = document.createElement("span");
  title.textContent = message;
  box.append(title);
  if (hint) {
    const note = document.createElement("small");
    note.textContent = hint;
    box.append(note);
  }
  return box;
}
function fillImageFrame(frame, rawValue, label) {
  const source = rawValue == null ? "" : String(rawValue).trim();
  frame.dataset.source = source;
  frame.replaceChildren();
  if (!source) {
    frame.append(imagePlaceholder("No image added"));
    return;
  }
  if (!isHttpUrl(source)) {
    frame.append(imagePlaceholder(IMAGE_UNAVAILABLE, { unavailable: true, hint: "Use an http:// or https:// link" }));
    return;
  }
  const image = document.createElement("img");
  image.alt = `${label} preview`;
  image.loading = "lazy";
  image.decoding = "async";
  image.onerror = () => {
    if (frame.dataset.source !== source) return;
    frame.replaceChildren(imagePlaceholder(IMAGE_UNAVAILABLE, { unavailable: true, hint: "This link could not be loaded" }));
  };
  image.src = source;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "image-open";
  open.setAttribute("aria-label", `View full-size ${label.toLowerCase()}`);
  open.onclick = () => openImageViewer(source, label);
  open.append(image);
  frame.append(open);
}
function imageSlot(value, label) {
  const slot = document.createElement("figure");
  slot.className = "image-slot";
  const frame = document.createElement("div");
  frame.className = "image-frame";
  fillImageFrame(frame, value, label);
  const caption = document.createElement("figcaption");
  caption.textContent = label;
  slot.append(frame, caption);
  return slot;
}
function renderFormPreviews() {
  fillImageFrame($("field-ai-image-preview"), $("field-ai-image").value, "AI image");
  fillImageFrame($("field-ref-image-preview"), $("field-ref-image").value, "Reference image");
}
function openImageViewer(source, label) {
  const viewer = $("image-viewer"), image = $("viewer-image"), unavailable = $("viewer-error");
  $("viewer-label").textContent = label;
  image.alt = `${label}, full size`;
  image.classList.remove("hidden");
  unavailable.classList.add("hidden");
  image.onerror = () => {
    image.classList.add("hidden");
    unavailable.classList.remove("hidden");
  };
  image.src = source;
  viewer.showModal();
}
function openEditor(index=null){
  $("prompt-form").reset();$("form-error").textContent="";$("record-index").value=index===null?"":String(index);
  const r=index===null?{}:state.workingRecords[index];$("dialog-title").textContent=index===null?"Add prompt":"Edit prompt";
  $("field-id").value=r.id||"";$("field-prompt").value=r.prompt||"";$("field-ai-image").value=r.ai_image||"";$("field-ref-image").value=r.ref_image||"";
  $("field-subject").value=r.subject||"";$("field-title").value=r.title||"";$("field-tags").value=Array.isArray(r.tags)?r.tags.join(", "):"";
  const known=["id","prompt","ai_image","ref_image","subject","title","tags"],extra=Object.fromEntries(Object.entries(r).filter(([k])=>!known.includes(k)));
  $("field-extra").value=Object.keys(extra).length?JSON.stringify(extra,null,2):"";renderFormPreviews();$("prompt-dialog").showModal();
}
function saveEditor(e){
  e.preventDefault();
  try{
    const idx=$("record-index").value,old=idx===""?{}:state.workingRecords[Number(idx)],extraText=$("field-extra").value.trim(),extra=extraText?JSON.parse(extraText):{};
    if(!extra||typeof extra!=="object"||Array.isArray(extra))throw Error("Other fields must be a JSON object.");
    for(const [label,value] of [["AI image URL",$("field-ai-image").value.trim()],["Reference image URL",$("field-ref-image").value.trim()]]){if(value&&!isHttpUrl(value))throw Error(`${label} must start with http:// or https://.`);}
    const r={...old,...extra};r.id=$("field-id").value.trim();r.prompt=$("field-prompt").value.trim();
    for(const [k,v] of [["ai_image",$("field-ai-image").value.trim()],["ref_image",$("field-ref-image").value.trim()],["subject",$("field-subject").value.trim()],["title",$("field-title").value.trim()]]){if(v)r[k]=v;else delete r[k];}
    const tags=$("field-tags").value.split(",").map(x=>x.trim()).filter(Boolean);if(tags.length)r.tags=tags;else delete r.tags;
    if(!r.id||!r.prompt)throw Error("ID and Prompt are required.");
    if(state.workingRecords.some((x,i)=>x.id===r.id&&(idx===""||i!==Number(idx))))throw Error("This ID already exists in the selected file.");
    if(idx==="")state.workingRecords.push(r);else state.workingRecords[Number(idx)]=r;
    markPending();renderPrompts();$("prompt-dialog").close();
  }catch(err){$("form-error").textContent=err.message;}
}
async function renderFile(path,records){
  const data=await api("render",{method:"POST",body:{path,records}});return data.content;
}
async function reviewPublish(){
  const list=$("change-files");list.innerHTML="";
  for(const change of state.pending.values()){
    const li=document.createElement("li");li.textContent=change.path;list.append(li);
    const fresh=await api("file",{query:`&path=${encodeURIComponent(change.path)}`});
    change.sha=fresh.sha;change.content=await renderFile(change.path,change.records);
  }
  $("publish-error").textContent="";$("publish-dialog").showModal();
}
async function publish(){
  try{
    $("confirm-publish").disabled=true;
    const changes=[...state.pending.values()].map(({path,sha,content})=>({path,sha,content}));
    const result=await api("publish",{method:"POST",body:{changes,message:$("commit-message").value.trim()}});
    state.pending.clear();renderPublishStatus();$("publish-dialog").close();notice(`Published ${result.results.length} file(s) to GitHub successfully.`);await loadFiles().catch(reportError);
  }catch(e){if(e.status===401)return reportError(e);$("publish-error").textContent=e.message;}finally{$("confirm-publish").disabled=false;}
}
$("login-form").onsubmit=async e=>{e.preventDefault();$("login-error").textContent="";try{await unlock($("admin-password").value);$("admin-password").value="";}catch(err){$("login-error").textContent=err.status===401?"Incorrect admin password.":err.message;}};
$("logout-btn").onclick=()=>{state.pending.clear();state.files=[];state.category=null;lastCategoryId=null;lockDashboard();};
$("refresh-btn").onclick=()=>loadFiles().catch(reportError);$("add-btn").onclick=()=>openEditor();$("search-input").oninput=renderPrompts;
$("prompt-form").onsubmit=saveEditor;$("close-dialog").onclick=$("cancel-dialog").onclick=()=>$("prompt-dialog").close();
$("publish-btn").onclick=()=>reviewPublish().catch(reportError);$("close-publish").onclick=$("cancel-publish").onclick=()=>$("publish-dialog").close();$("confirm-publish").onclick=publish;
$("field-ai-image").addEventListener("input",renderFormPreviews);$("field-ref-image").addEventListener("input",renderFormPreviews);
$("close-viewer").onclick=()=>$("image-viewer").close();
$("image-viewer").addEventListener("click",e=>{if(e.target===$("image-viewer"))$("image-viewer").close();});
$("open-gallery").onclick=()=>showCategories().catch(reportError);
$("back-to-categories").onclick=backToCategories;
$("categories-publish-btn").onclick=()=>reviewPublish().catch(reportError);
$("back-to-promto").onclick=()=>showView("promto-screen");
$("back-to-projects").onclick=()=>showView("projects-screen");
renderProjects();
const savedPassword=sessionStorage.getItem(SESSION_KEY);
if(savedPassword)unlock(savedPassword).catch(err=>{sessionStorage.removeItem(SESSION_KEY);$("login-error").textContent=err.status===401?"Your saved session is no longer valid. Enter the Admin Panel password.":err.message;});
