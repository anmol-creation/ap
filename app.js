const $ = (id) => document.getElementById(id);
const SESSION_KEY = "ac_admin_password";
const SESSION_ENDED = "Your session has ended. Enter the Admin Panel password to continue.";
const WORKSPACE_VIEWS = ["projects-screen", "promto-screen", "visual-categories-screen", "visual-guide-screen", "categories-screen", "gallery-screen"];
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
const NEW_FILE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const displayFilePath = (path) => path.replace(/\.(js|json)$/i, "");
const displayFileName = (path) => displayFilePath(path.split("/").pop());
// state.password is set only after the server accepts it (see unlock), so it always matches a verified session.
const state = { password: "", category: null, files: [], selectedPath: "", current: null, workingRecords: [], originalRecords: [], pending: new Map() };
const visualGuideState = { entries: [], sha: "", branch: "", path: "", pending: new Map(), editingId: "", page: 0 };
const VISUAL_GUIDE_PAGE_SIZE = 48;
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
  $("publish-dialog").close(); $("prompt-dialog").close(); $("move-dialog").close(); $("image-viewer").close(); $("visual-edit-dialog").close(); $("visual-publish-dialog").close();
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
    b.textContent = displayFileName(file.path); b.title = file.error ? `${displayFilePath(file.path)}\n${file.error}` : displayFilePath(file.path); b.onclick = () => selectFile(file.path).catch(reportError); list.append(b);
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
const VISUAL_GUIDE_CATEGORIES = [
  { id: "image", name: "Image", mark: "IM", available: true, description: "Edit Image Visual Guide cards and publish approved image URLs." },
  { id: "video", name: "Video", mark: "VD", available: false, description: "Video Visual Guide management is coming soon." },
  { id: "web-dev", name: "Web Development", mark: "WD", available: false, description: "Web Development Visual Guide management is coming soon." },
  { id: "graphic-design", name: "Graphic Design", mark: "GD", available: false, description: "Graphic Design Visual Guide management is coming soon." },
  { id: "other", name: "Other / General", mark: "OT", available: false, description: "Other Visual Guide management is coming soon." }
];

function showVisualCategories() {
  showView("visual-categories-screen");
  const cards = VISUAL_GUIDE_CATEGORIES.map((category) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `category-card${category.available ? " is-available" : " is-coming-soon"}`;
    card.disabled = !category.available;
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
    status.textContent = category.available ? "Open" : "Coming soon";
    card.append(mark, text, status);
    if (category.available) card.onclick = () => loadVisualGuide().catch(reportVisualGuideError);
    return card;
  });
  $("visual-category-grid").replaceChildren(...cards);
}

function visualGuideError(message, isError = false) {
  const notice = $("visual-guide-notice");
  notice.textContent = message;
  notice.classList.remove("hidden");
  notice.classList.toggle("error-notice", isError);
}

function reportVisualGuideError(error) {
  if (error.status === 401) return lockDashboard(SESSION_ENDED);
  visualGuideError(error.message || "Unable to load the Image Visual Guide.", true);
}

async function loadVisualGuide() {
  showView("visual-guide-screen");
  $("visual-guide-notice").classList.add("hidden");
  $("visual-card-grid").replaceChildren();
  $("visual-guide-source").textContent = "Loading registry…";
  const data = await api("visual-guide");
  visualGuideState.entries = data.entries;
  visualGuideState.sha = data.sha;
  visualGuideState.branch = data.branch;
  visualGuideState.path = data.path;
  visualGuideState.pending.clear();
  visualGuideState.page = 0;
  const sections = [...new Set(data.entries.map((entry) => entry.section))].sort((a, b) => a.localeCompare(b));
  const filter = $("visual-section-filter");
  const previousFilter = filter.value;
  filter.replaceChildren(new Option("All sections", ""), ...sections.map((section) => new Option(section, section)));
  if (sections.includes(previousFilter)) filter.value = previousFilter;
  $("visual-guide-source").textContent = `${data.path} · ${data.branch}`;
  renderVisualGuideCards();
}

function safeVisualImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function renderVisualGuideCards() {
  const query = $("visual-search").value.trim().toLowerCase();
  const selectedSection = $("visual-section-filter").value;
  const matchingEntries = visualGuideState.entries.filter((entry) =>
    (!selectedSection || entry.section === selectedSection) &&
    (!query || `${entry.title} ${entry.key} ${entry.section} ${entry.id}`.toLowerCase().includes(query))
  );
  const pageCount = Math.max(1, Math.ceil(matchingEntries.length / VISUAL_GUIDE_PAGE_SIZE));
  visualGuideState.page = Math.min(visualGuideState.page, pageCount - 1);
  const pageStart = visualGuideState.page * VISUAL_GUIDE_PAGE_SIZE;
  const entries = matchingEntries.slice(pageStart, pageStart + VISUAL_GUIDE_PAGE_SIZE);
  const cards = entries.map((entry) => {
    const card = document.createElement("article");
    card.className = `visual-card${visualGuideState.pending.has(entry.id) ? " is-pending" : ""}`;
    const frame = document.createElement("div");
    frame.className = "visual-card-image";
    const imageUrl = safeVisualImageUrl(visualGuideState.pending.get(entry.id) || entry.url);
    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = entry.title;
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      image.onerror = () => { frame.replaceChildren(Object.assign(document.createElement("span"), { className: "image-error-badge", textContent: "Image unavailable" })); };
      frame.append(image);
    } else {
      const unavailable = document.createElement("span");
      unavailable.className = "muted small";
      unavailable.textContent = "Image unavailable";
      frame.append(unavailable);
    }
    const content = document.createElement("div");
    content.className = "visual-card-content";
    const title = document.createElement("strong");
    title.textContent = entry.title;
    const section = document.createElement("span");
    section.className = "muted small";
    section.textContent = entry.section;
    const id = document.createElement("code");
    id.textContent = entry.id;
    const source = document.createElement("a");
    source.className = "visual-source-url";
    source.href = imageUrl || "#";
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.textContent = visualGuideState.pending.get(entry.id) || entry.url;
    source.setAttribute("aria-label", `Open image source for ${entry.title}`);
    const meta = document.createElement("div");
    meta.className = "visual-card-meta";
    const kind = document.createElement("span");
    kind.className = "category-count";
    kind.textContent = entry.kind === "generated" ? "Generated card" : entry.kind === "thumb" ? "Thumbnail" : entry.kind === "item" ? "Option card" : "Guide image";
    const status = document.createElement("span");
    status.className = "visual-card-status";
    status.textContent = visualGuideState.pending.has(entry.id) ? "Draft" : "Published";
    meta.append(kind, status);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn secondary visual-edit-button";
    edit.textContent = "Replace image";
    edit.onclick = () => openVisualEditor(entry.id);
    content.append(title, section, id, source, meta, edit);
    card.append(frame, content);
    return card;
  });
  $("visual-card-grid").replaceChildren(...cards);
  $("visual-guide-count").textContent = `${matchingEntries.length} card${matchingEntries.length === 1 ? "" : "s"}`;
  const rangeStart = matchingEntries.length ? pageStart + 1 : 0;
  const rangeEnd = Math.min(pageStart + entries.length, matchingEntries.length);
  $("visual-page-summary").textContent = `Page ${visualGuideState.page + 1} of ${pageCount} · Showing ${rangeStart}–${rangeEnd}`;
  $("visual-page-prev").disabled = visualGuideState.page === 0;
  $("visual-page-next").disabled = visualGuideState.page >= pageCount - 1;
  const pendingCount = visualGuideState.pending.size;
  $("visual-publish-summary").textContent = pendingCount ? `${pendingCount} image change${pendingCount === 1 ? "" : "s"} saved locally` : "No unpublished image changes";
  $("visual-review-btn").disabled = !pendingCount;
}

function cloudinaryImageUrl(value) {
  try {
    const url = new URL(value);
    return value.length <= 2048 && url.protocol === "https:" && url.hostname === "res.cloudinary.com" && !url.username && !url.password && !url.hash && /^\/[A-Za-z0-9_-]+\/image\/upload\//.test(url.pathname);
  } catch {
    return false;
  }
}

function previewVisualImage(value) {
  const preview = $("visual-edit-preview");
  preview.replaceChildren();
  if (!cloudinaryImageUrl(value)) {
    preview.textContent = "Enter an HTTPS Cloudinary delivery URL to preview.";
    preview.classList.add("is-invalid");
    return;
  }
  preview.classList.remove("is-invalid");
  const image = document.createElement("img");
  image.alt = "Replacement image preview";
  image.referrerPolicy = "no-referrer";
  image.onload = () => { if (image.naturalWidth > 0) preview.classList.add("is-loaded"); };
  image.onerror = () => { preview.classList.remove("is-loaded"); preview.textContent = "This URL did not load an image. Check the Cloudinary URL and try again."; preview.classList.add("is-invalid"); };
  image.src = value;
  preview.append(image);
}

function openVisualEditor(id) {
  const entry = visualGuideState.entries.find((item) => item.id === id);
  if (!entry) return;
  visualGuideState.editingId = id;
  $("visual-edit-title").textContent = entry.title;
  $("visual-edit-context").textContent = `${entry.section} · ${id}`;
  $("visual-edit-error").textContent = "";
  $("visual-url").value = visualGuideState.pending.get(id) || entry.url;
  previewVisualImage($("visual-url").value);
  $("visual-edit-dialog").showModal();
}

function checkVisualImageLoaded(value) {
  return new Promise((resolve) => {
    const image = new Image();
    const timeout = setTimeout(() => { image.src = ""; resolve(false); }, 10000);
    image.onload = () => { clearTimeout(timeout); resolve(image.naturalWidth > 0); };
    image.onerror = () => { clearTimeout(timeout); resolve(false); };
    image.referrerPolicy = "no-referrer";
    image.src = value;
  });
}

async function saveVisualImage(event) {
  event.preventDefault();
  const id = visualGuideState.editingId;
  const entry = visualGuideState.entries.find((item) => item.id === id);
  const url = $("visual-url").value.trim();
  const error = $("visual-edit-error");
  error.textContent = "";
  if (!entry || !cloudinaryImageUrl(url)) {
    error.textContent = "Use an HTTPS Cloudinary delivery URL from res.cloudinary.com.";
    return;
  }
  const saveButton = $("save-visual-edit");
  saveButton.disabled = true;
  saveButton.textContent = "Checking image…";
  const loaded = await checkVisualImageLoaded(url);
  saveButton.disabled = false;
  saveButton.textContent = "Save locally";
  if (!loaded) {
    error.textContent = "The image could not be loaded. Check that the Cloudinary URL is public and points to an image.";
    return;
  }
  if (url === entry.url) visualGuideState.pending.delete(id);
  else visualGuideState.pending.set(id, url);
  $("visual-edit-dialog").close();
  renderVisualGuideCards();
}

function reviewVisualGuidePublish() {
  const changes = [...visualGuideState.pending.entries()];
  if (!changes.length) return;
  $("visual-publish-target").textContent = `${visualGuideState.path} · ${visualGuideState.branch}`;
  const list = changes.map(([id, url]) => {
    const entry = visualGuideState.entries.find((item) => item.id === id);
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = entry?.title || id;
    const oldUrl = document.createElement("code");
    oldUrl.textContent = `Old: ${entry?.url || "Unavailable"}`;
    const newUrl = document.createElement("code");
    newUrl.textContent = `New: ${url}`;
    item.append(title, document.createElement("br"), oldUrl, document.createElement("br"), newUrl);
    return item;
  });
  $("visual-change-list").replaceChildren(...list);
  $("visual-publish-error").textContent = "";
  $("visual-publish-dialog").showModal();
}

async function publishVisualGuide() {
  const button = $("confirm-visual-publish");
  button.disabled = true;
  button.textContent = "Publishing…";
  $("visual-publish-error").textContent = "";
  try {
    const changes = [...visualGuideState.pending.entries()].map(([id, url]) => ({ id, url }));
    const result = await api("visual-guide-publish", {
      method: "POST",
      body: { changes, sha: visualGuideState.sha, message: $("visual-commit-message").value.trim() || "Update Image Visual Guide images from ac Admin Panel" }
    });
    visualGuideState.pending.clear();
    $("visual-publish-dialog").close();
    await loadVisualGuide();
    visualGuideError(`Published ${result.result.count} image change${result.result.count === 1 ? "" : "s"} to ${result.result.branch}.`);
  } catch (error) {
    $("visual-publish-error").textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Confirm publish";
  }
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
  const draft = state.pending.get(path);
  state.current = data; state.workingRecords = structuredClone(draft ? draft.records : data.records); state.originalRecords = structuredClone(data.records);
  $("current-file-title").textContent = displayFileName(path); $("current-file-path").textContent = displayFilePath(path);
  $("add-btn").disabled = false; renderFiles(); renderPrompts(); updateStats();
}
function markPending(role = "") {
  const path = state.current.path;
  if (JSON.stringify(state.workingRecords) === JSON.stringify(state.originalRecords)) state.pending.delete(path);
  else state.pending.set(path,{path,sha:state.current.sha,records:structuredClone(state.workingRecords),role:role||state.pending.get(path)?.role||""});
  updateStats();
}
function renderPrompts() {
  const q = $("search-input").value.trim().toLowerCase(), root = $("prompt-list"); root.innerHTML = "";
  const rows = state.workingRecords.map((record,index)=>({record,index})).filter(x=>!q||JSON.stringify(x.record).toLowerCase().includes(q));
  if(!rows.length){root.className="prompt-list empty-state";root.textContent=state.workingRecords.length?"No matching prompts.":"No prompts in this file yet.";return;}
  root.className="prompt-list";
  rows.forEach(({record,index})=>{
    const card=document.createElement("article");card.className="prompt-row";
    const info=document.createElement("div");info.className="prompt-row-info";
    const h=document.createElement("h3"),idLine=document.createElement("p"),actions=document.createElement("div");
    h.textContent=record.title||record.id||`Prompt ${index+1}`;idLine.className="prompt-row-id";idLine.textContent=record.id?`ID: ${record.id}`:"ID not assigned";
    actions.className="prompt-row-actions";
    const edit=document.createElement("button");edit.className="mini-btn";edit.textContent="Edit";edit.onclick=()=>openEditor(index);
    const del=document.createElement("button");del.className="mini-btn";del.textContent="Delete";del.onclick=()=>{if(confirm("Remove this prompt from the local draft? GitHub changes only after publishing.")){state.workingRecords.splice(index,1);markPending();renderPrompts();}};
    const move=document.createElement("button");move.className="mini-btn";move.textContent="Move";move.onclick=()=>openMoveDialog(index);
    actions.append(edit,move,del);info.append(h,idLine,actions);
    if(isCodeCategory(state.category)){card.classList.add("code-row");card.append(info,...codePanel(record));root.append(card);return;}
    const thumb=document.createElement("div");thumb.className="prompt-row-thumb";
    const frame=document.createElement("div");frame.className="image-frame";fillImageFrame(frame,record.ai_image,"AI image");thumb.append(frame);
    card.append(info,thumb);root.append(card);
  });
}
const CODE_CATEGORY = "web-dev";
const isCodeCategory = (categoryId) => categoryId === CODE_CATEGORY;
const EMPTY_PREVIEW_DOCUMENT = '<!doctype html><html><body style="font:14px sans-serif;margin:16px">No code to preview yet.</body></html>';
const TAILWIND_BROWSER_SCRIPT = '<script src="https://cdn.tailwindcss.com"></script>';
const CODE_TOKEN = /(<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|\/\/[^\n]*)|(<\/?[A-Za-z][^\s/>]*)|("[^"\n]*"|'[^'\n]*')/g;
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function highlightCode(code) {
  let html = "", last = 0;
  for (const match of code.matchAll(CODE_TOKEN)) {
    html += escapeHtml(code.slice(last, match.index));
    const kind = match[1] ? "comment" : match[2] ? "tag" : "string";
    html += `<span class="tok-${kind}">${escapeHtml(match[0])}</span>`;
    last = match.index + match[0].length;
  }
  return html + escapeHtml(code.slice(last));
}
function buildPreviewDocument(code, css = "") {
  const text = typeof code === "string" ? code : "";
  if (!text.trim()) return EMPTY_PREVIEW_DOCUMENT;
  const styles = css && css.trim() ? `<style>${css}</style>` : "";
  if (/<!doctype|<html[\s>]/i.test(text)) return `${text}${styles}`;
  return `<!doctype html><html><head><meta charset="utf-8">${TAILWIND_BROWSER_SCRIPT}${styles}</head><body>${text}</body></html>`;
}
function setCodePreview(frame, code, css) {
  frame.srcdoc = buildPreviewDocument(code, css);
}
function codePreviewFrame(title) {
  const frame = document.createElement("iframe");
  frame.className = "code-preview-frame";
  frame.title = `Live preview of ${title}`;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.loading = "lazy";
  return frame;
}
function codePanel(record) {
  const frame = codePreviewFrame(record.title || record.id || "prompt");
  setCodePreview(frame, record.html, record.css);
  const details = document.createElement("details");
  details.className = "code-details";
  const summary = document.createElement("summary");
  summary.textContent = "Code";
  const block = document.createElement("pre");
  block.className = "code-block";
  const code = document.createElement("code");
  if (typeof record.html === "string" && record.html.trim()) code.innerHTML = highlightCode(record.html);
  else code.textContent = "No code saved for this prompt.";
  block.append(code);
  details.append(summary, block);
  return [frame, details];
}
let editorCss = "";
let codePreviewTimer = 0;
function editorIsCodeRecord() {
  return isCodeCategory($("record-index").value === "" ? $("prompt-category").value : state.category);
}
function syncEditorMode() {
  const codeRecord = editorIsCodeRecord();
  $("image-fields").classList.toggle("hidden", codeRecord);
  $("code-fields").classList.toggle("hidden", !codeRecord);
}
function syncCodeScroll() {
  const editor = $("field-html"), highlight = $("field-html-highlight");
  highlight.scrollTop = editor.scrollTop;
  highlight.scrollLeft = editor.scrollLeft;
}
function updateCodeHighlight() {
  $("field-html-highlight").innerHTML = `${highlightCode($("field-html").value)}\n`;
  syncCodeScroll();
}
function scheduleEditorPreview() {
  clearTimeout(codePreviewTimer);
  codePreviewTimer = setTimeout(() => setCodePreview($("field-html-preview"), $("field-html").value, editorCss), 300);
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
  const known=["id","prompt","ai_image","ref_image","subject","title","tags",...(isCodeCategory(state.category)?["html","css"]:[])],extra=Object.fromEntries(Object.entries(r).filter(([k])=>!known.includes(k)));
  $("field-extra").value=Object.keys(extra).length?JSON.stringify(extra,null,2):"";$("field-html").value=r.html||"";editorCss=typeof r.css==="string"?r.css:"";updateCodeHighlight();setCodePreview($("field-html-preview"),$("field-html").value,editorCss);renderFormPreviews();prepareDestination(index);syncEditorMode();$("prompt-dialog").showModal();
}
async function saveEditor(e){
  e.preventDefault();
  if(editorSaving)return;
  editorSaving=true;
  try{
    const idx=$("record-index").value,old=idx===""?{}:state.workingRecords[Number(idx)],extraText=$("field-extra").value.trim(),extra=extraText?JSON.parse(extraText):{};
    if(!extra||typeof extra!=="object"||Array.isArray(extra))throw Error("Other fields must be a JSON object.");
    const codeRecord=editorIsCodeRecord();
    const imageFields=codeRecord?[]:[["ai_image","AI image URL",$("field-ai-image").value.trim()],["ref_image","Reference image URL",$("field-ref-image").value.trim()]];
    for(const [,label,value] of imageFields){if(value&&!isHttpUrl(value))throw Error(`${label} must start with http:// or https://.`);}
    const r={...old,...extra};if(idx!=="")r.id=old.id;r.prompt=$("field-prompt").value.trim();
    for(const [k,,v] of [...imageFields,["subject","",$("field-subject").value.trim()],["title","",$("field-title").value.trim()]]){if(v)r[k]=v;else delete r[k];}
    const tags=$("field-tags").value.split(",").map(x=>x.trim()).filter(Boolean);if(tags.length)r.tags=tags;else delete r.tags;
    if(codeRecord){const html=$("field-html").value;if(!html.trim())throw Error("Code is required for Web Development prompts.");r.html=html;}
    if(!r.prompt)throw Error("Prompt is required.");
    if(idx!==""){
      state.workingRecords[Number(idx)]=r;markPending();
    }else{
      await addNewPrompt(destinations.prompt.read(),r);
    }
    renderPrompts();$("prompt-dialog").close();
  }catch(err){$("form-error").textContent=err.message;}
  finally{editorSaving=false;}
}
async function renderFile(path,records){
  const data=await api("render",{method:"POST",body:{path,records}});return data.content;
}
async function reviewPublish(){
  const list=$("change-files");list.innerHTML="";
  for(const change of orderedPendingChanges()){
    const li=document.createElement("li");li.textContent=displayFilePath(change.path);list.append(li);
    if(change.create){change.content=await renderNewFile(change.path,change.records);continue;}
    const fresh=await api("file",{query:`&path=${encodeURIComponent(change.path)}`});
    change.sha=fresh.sha;change.content=await renderFile(change.path,change.records);
  }
  $("publish-error").textContent="";$("publish-dialog").showModal();
}
async function publish(){
  try{
    $("confirm-publish").disabled=true;
    const changes=orderedPendingChanges().map(({path,sha,content,create})=>({path,sha,content,create:Boolean(create)}));
    const result=await api("publish",{method:"POST",body:{changes,message:$("commit-message").value.trim()}});
    state.pending.clear();renderPublishStatus();$("publish-dialog").close();notice(`Published ${result.results.length} file(s) to GitHub successfully.`);await loadFiles().catch(reportError);
  }catch(e){if(e.status===401)return reportError(e);$("publish-error").textContent=e.message;}finally{$("confirm-publish").disabled=false;}
}
// Destinations are written to the staged draft only; GitHub changes happen only through publish.
// Destination files are committed before move sources so a prompt is never removed before its copy is saved.
function orderedPendingChanges() {
  const changes = [...state.pending.values()];
  return [...changes.filter(change => change.role !== "source"), ...changes.filter(change => change.role === "source")];
}
async function renderNewFile(path,records){
  const data=await api("render",{method:"POST",body:{path,records,create:true}});return data.content;
}
function prepareDestination(index) {
  $("prompt-destination").classList.toggle("hidden", index !== null);
  if (index !== null) return;
  promptIdIndex = null;
  destinations.prompt.open({ category: state.category, path: state.selectedPath }).catch(reportError);
  loadPromptIdIndex().then(loaded => { promptIdIndex = loaded; refreshPromptIdPreview(); }).catch(reportError);
}
async function stagedTarget(destination) {
  if (destination.mode === "new") {
    if (state.pending.has(destination.path)) throw Error("A new file with this name is already staged. Choose it from the file list.");
    return { path: destination.path, create: true, records: [] };
  }
  const staged = state.pending.get(destination.path);
  if (staged) return structuredClone(staged);
  const file = await api("file", { query: `&path=${encodeURIComponent(destination.path)}` });
  return { path: destination.path, sha: file.sha, records: structuredClone(file.records) };
}
let editorSaving = false;
let promptIdIndex = null;
class PromptIdConflict extends Error {}
function promptIdPrefix(path) {
  return path.split("/").pop().replace(/\.js$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function nextPromptId(prefix, ownersById) {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let highest = 0;
  for (const id of ownersById.keys()) {
    const match = pattern.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `${prefix}_${String(highest + 1).padStart(2, "0")}`;
}
function assertPromptIdAvailable(index, id, ignoredPath = "") {
  const owners = [...(index.ownersById.get(id) || [])].filter(path => path !== ignoredPath);
  if (owners.length) throw new PromptIdConflict(`ID ${id} already exists in ${owners.map(displayFileName).join(", ")}. Nothing was saved.`);
}
async function loadPromptIdIndex() {
  const { categories } = await api("categories");
  const persistedPaths = [];
  for (const category of categories.filter(item => item.folder)) {
    const { files } = await api("files", { query: `&category=${encodeURIComponent(category.id)}` });
    persistedPaths.push(...files.filter(isDataFile).map(item => item.path));
  }
  const recordsByPath = new Map();
  for (const path of persistedPaths) {
    const staged = state.pending.get(path);
    recordsByPath.set(path, staged ? staged.records : (await api("file", { query: `&path=${encodeURIComponent(path)}` })).records);
  }
  for (const [path, entry] of state.pending) if (!recordsByPath.has(path)) recordsByPath.set(path, entry.records);
  const ownersById = new Map();
  for (const [path, records] of recordsByPath) {
    for (const record of records) {
      if (!ownersById.has(record.id)) ownersById.set(record.id, new Set());
      ownersById.get(record.id).add(path);
    }
  }
  return { ownersById };
}
function refreshPromptIdPreview() {
  if ($("record-index").value !== "" || !promptIdIndex) return;
  try {
    const destination = destinations.prompt.read();
    $("field-id").value = nextPromptId(promptIdPrefix(destination.path), promptIdIndex.ownersById);
  } catch {
    $("field-id").value = "";
  }
}
async function addNewPrompt(destination, record) {
  for (let attempt = 0; ; attempt++) {
    const index = await loadPromptIdIndex();
    record.id = nextPromptId(promptIdPrefix(destination.path), index.ownersById);
    try {
      if (destination.mode === "existing" && destination.path === state.selectedPath) {
        assertPromptIdAvailable(index, record.id);
        state.workingRecords.push(record);
        markPending();
      } else {
        await stageRecordIn(destination, record);
      }
      return;
    } catch (err) {
      if (!(err instanceof PromptIdConflict) || attempt === 2) throw err;
    }
  }
}
async function stageRecordIn(destination, record, { ignoredPath = "" } = {}) {
  const target = await stagedTarget(destination);
  const index = await loadPromptIdIndex();
  assertPromptIdAvailable(index, record.id, ignoredPath);
  if (target.records.some(item => item.id === record.id)) throw new PromptIdConflict(`ID ${record.id} already exists in ${displayFileName(target.path)}. Nothing was saved.`);
  target.records.push(record);
  state.pending.set(target.path, target);
  updateStats();
  notice(`Staged in ${displayFileName(target.path)}. Publish to save it to GitHub.`);
}
let moveIndex = null;
function openMoveDialog(index) {
  moveIndex = index;
  const record = state.workingRecords[index];
  $("move-summary").textContent = `${record.title || record.id || "Prompt"} is in ${displayFileName(state.current.path)}.`;
  $("move-error").textContent = "";
  destinations.move.open({ category: state.category, exclude: state.current.path }).catch(reportError);
  $("move-dialog").showModal();
}
async function moveSelectedPrompt(e) {
  e.preventDefault();
  try {
    const destination = destinations.move.read();
    if (destination.mode === "existing" && destination.path === state.current.path) throw Error("Choose a different file. The prompt is already in this one.");
    await stageRecordIn(destination, structuredClone(state.workingRecords[moveIndex]), { ignoredPath: state.current.path });
    state.workingRecords.splice(moveIndex, 1);
    markPending("source");
    renderPrompts();
    $("move-dialog").close();
    notice(`Moved to ${displayFileName(destination.path)}. Publish to save both files.`);
  } catch (err) {
    $("move-error").textContent = err.message;
  }
}
function destinationPicker(prefix) {
  const root = $(`${prefix}-destination`), category = $(`${prefix}-category`), file = $(`${prefix}-file`), name = $(`${prefix}-name`), existingPanel = $(`${prefix}-existing`), newPanel = $(`${prefix}-new`);
  const modeInputs = [...root.querySelectorAll(`input[name="${prefix}-mode"]`)];
  let folders = new Map(), knownPaths = new Set(), excludedPath = "", requestId = 0;
  const selectedMode = () => modeInputs.find(input => input.checked).value;
  function showMode() {
    const isNew = selectedMode() === "new";
    existingPanel.classList.toggle("hidden", isNew);
    newPanel.classList.toggle("hidden", !isNew);
  }
  async function loadCategories(preferredId) {
    const { categories } = await api("categories");
    folders = new Map(categories.map(item => [item.id, item.folder]));
    category.replaceChildren(...categories.map(item => {
      const option = new Option(item.folder ? categoryName(item.id) : `${categoryName(item.id)} (no folder yet)`, item.id);
      option.disabled = !item.folder;
      return option;
    }));
    const usable = categories.find(item => item.id === preferredId && item.folder) || categories.find(item => item.folder);
    category.value = usable ? usable.id : "";
  }
  async function loadFiles(preferredPath = "") {
    const id = ++requestId, categoryId = category.value, folder = folders.get(categoryId);
    if (!folder) { file.replaceChildren(); file.disabled = true; knownPaths = new Set(); root.dispatchEvent(new Event("picker-updated")); return; }
    const { files } = await api("files", { query: `&category=${encodeURIComponent(categoryId)}` });
    if (id !== requestId) return;
    const staged = [...state.pending.values()].filter(entry => entry.create && entry.path.startsWith(folder));
    knownPaths = new Set([...files.map(item => item.path), ...staged.map(entry => entry.path)]);
    const options = [
      ...files.filter(isDataFile).filter(item => item.path !== excludedPath).map(item => new Option(displayFileName(item.path), item.path)),
      ...staged.map(entry => new Option(`${displayFileName(entry.path)} (not published)`, entry.path))
    ];
    if (options.length) file.replaceChildren(...options);
    else file.replaceChildren(new Option("No files in this category", ""));
    file.disabled = !options.length;
    if (preferredPath && options.some(option => option.value === preferredPath)) file.value = preferredPath;
    root.dispatchEvent(new Event("picker-updated"));
  }
  function read() {
    const categoryId = category.value, folder = folders.get(categoryId);
    if (!folder) throw Error("Choose a category that has a folder in the repository.");
    if (selectedMode() === "existing") {
      if (!file.value) throw Error("Choose a data file in this category.");
      return { mode: "existing", category: categoryId, path: file.value };
    }
    const base = name.value.trim();
    if (!NEW_FILE_NAME.test(base)) throw Error("New file names use letters, numbers, hyphens or underscores and start with a letter.");
    const path = `${folder}${base}.js`;
    if (knownPaths.has(path)) throw Error(`${base} already exists in ${categoryName(categoryId)}. Choose it from the list or pick another name.`);
    return { mode: "new", category: categoryId, path };
  }
  async function open({ category: categoryId, path = "", exclude = "" }) {
    excludedPath = exclude;
    name.value = "";
    modeInputs.find(input => input.value === "existing").checked = true;
    showMode();
    await loadCategories(categoryId);
    await loadFiles(path);
  }
  modeInputs.forEach(input => input.addEventListener("change", showMode));
  category.addEventListener("change", () => loadFiles().catch(reportError));
  return { open, read };
}
const destinations = { prompt: destinationPicker("prompt"), move: destinationPicker("move") };
for (const eventName of ["change", "input", "picker-updated"]) $("prompt-destination").addEventListener(eventName, () => { refreshPromptIdPreview(); syncEditorMode(); });
$("login-form").onsubmit=async e=>{e.preventDefault();$("login-error").textContent="";try{await unlock($("admin-password").value);$("admin-password").value="";}catch(err){$("login-error").textContent=err.status===401?"Incorrect admin password.":err.message;}};
$("logout-btn").onclick=()=>{state.pending.clear();visualGuideState.pending.clear();state.files=[];state.category=null;lastCategoryId=null;lockDashboard();};
$("refresh-btn").onclick=()=>loadFiles().catch(reportError);$("add-btn").onclick=()=>openEditor();$("search-input").oninput=renderPrompts;
$("prompt-form").onsubmit=saveEditor;$("close-dialog").onclick=$("cancel-dialog").onclick=()=>$("prompt-dialog").close();
$("publish-btn").onclick=()=>reviewPublish().catch(reportError);$("close-publish").onclick=$("cancel-publish").onclick=()=>$("publish-dialog").close();$("confirm-publish").onclick=publish;
$("field-ai-image").addEventListener("input",renderFormPreviews);$("field-ref-image").addEventListener("input",renderFormPreviews);
$("field-html").addEventListener("input",()=>{updateCodeHighlight();scheduleEditorPreview();});$("field-html").addEventListener("scroll",syncCodeScroll);
$("close-viewer").onclick=()=>$("image-viewer").close();
$("move-form").onsubmit=moveSelectedPrompt;$("close-move").onclick=$("cancel-move").onclick=()=>$("move-dialog").close();
$("image-viewer").addEventListener("click",e=>{if(e.target===$("image-viewer"))$("image-viewer").close();});
$("open-gallery").onclick=()=>showCategories().catch(reportError);
$("open-visual-guide").onclick=showVisualCategories;
$("back-to-promto-from-visual").onclick=()=>showView("promto-screen");
$("back-to-visual-categories").onclick=showVisualCategories;
$("visual-refresh-btn").onclick=()=>{if(visualGuideState.pending.size&&!confirm("Discard the local Image Visual Guide drafts and reload the registry?"))return;loadVisualGuide().catch(reportVisualGuideError);};
$("visual-search").oninput=()=>{visualGuideState.page=0;renderVisualGuideCards();};
$("visual-section-filter").onchange=()=>{visualGuideState.page=0;renderVisualGuideCards();};
$("visual-page-prev").onclick=()=>{visualGuideState.page=Math.max(0,visualGuideState.page-1);renderVisualGuideCards();};
$("visual-page-next").onclick=()=>{visualGuideState.page+=1;renderVisualGuideCards();};
$("visual-url").oninput=()=>previewVisualImage($("visual-url").value.trim());
$("visual-edit-form").onsubmit=saveVisualImage;
$("close-visual-edit").onclick=$("cancel-visual-edit").onclick=()=>$("visual-edit-dialog").close();
$("visual-review-btn").onclick=reviewVisualGuidePublish;
$("close-visual-publish").onclick=$("cancel-visual-publish").onclick=()=>$("visual-publish-dialog").close();
$("confirm-visual-publish").onclick=publishVisualGuide;
$("back-to-categories").onclick=backToCategories;
$("categories-publish-btn").onclick=()=>reviewPublish().catch(reportError);
$("back-to-promto").onclick=()=>showView("promto-screen");
$("back-to-projects").onclick=()=>showView("projects-screen");
renderProjects();
const savedPassword=sessionStorage.getItem(SESSION_KEY);
if(savedPassword)unlock(savedPassword).catch(err=>{sessionStorage.removeItem(SESSION_KEY);$("login-error").textContent=err.status===401?"Your saved session is no longer valid. Enter the Admin Panel password.":err.message;});
