import { VISUAL_GUIDE_BRANCH, VISUAL_GUIDE_PATH } from "./visual-guide-registry.js";

const apiBase = "https://api.github.com";

function failure(message, httpStatus) {
  return Object.assign(new Error(message), { httpStatus });
}

// Upstream GitHub failures are returned as 502 (or 409 for a stale save) so they are never
// mistaken for an Admin Panel 401, which the dashboard treats as an expired session.
function githubFailure(status, detail, c) {
  const reason = detail || `HTTP ${status}`;
  const messages = {
    401: "GitHub rejected GITHUB_TOKEN (invalid or expired). Create a new token and update it in Vercel.",
    403: `GitHub denied the request (${reason}). Check the token permissions and API rate limit.`,
    404: `GitHub could not find ${c.owner}/${c.repo} on branch "${c.branch}", or the requested path. Check PROMPT_REPO_OWNER, PROMPT_REPO_NAME, PROMPT_REPO_BRANCH, and that GITHUB_TOKEN can read that repository.`,
    409: "GitHub rejected the save because the file changed after it was loaded. Refresh and re-apply your edits before publishing.",
    422: `GitHub rejected the change: ${reason}`
  };
  return failure(messages[status] || `GitHub request failed (${reason}).`, status === 409 ? 409 : 502);
}

function config() {
  const required = ["GITHUB_TOKEN", "PROMPT_REPO_OWNER", "PROMPT_REPO_NAME", "PROMPT_REPO_BRANCH"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw failure(`Missing environment variables: ${missing.join(", ")}`, 500);
  return {
    token: process.env.GITHUB_TOKEN,
    owner: process.env.PROMPT_REPO_OWNER,
    repo: process.env.PROMPT_REPO_NAME,
    branch: process.env.PROMPT_REPO_BRANCH,
    root: (process.env.PROMPT_GALLERY_ROOT || "pages/prompt_gallery").replace(/^\/|\/$/g, "")
  };
}

async function request(path, options = {}) {
  const c = config();
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${c.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw githubFailure(response.status, body.message, c);
  return body;
}

export function getConfig() {
  const c = config();
  return { owner: c.owner, repo: c.repo, branch: c.branch, root: c.root };
}

export async function listGalleryFiles() {
  const c = config();
  const tree = await request(`/repos/${c.owner}/${c.repo}/git/trees/${encodeURIComponent(c.branch)}?recursive=1`);
  if (tree.truncated) throw failure("GitHub tree response was truncated; narrow the repository path.", 502);
  return (tree.tree || [])
    .filter((item) => item.type === "blob" && item.path.startsWith(`${c.root}/`) &&
      item.path.endsWith(".js") && (item.path.includes("/database/") || item.path === `${c.root}/database.js`))
    .map((item) => ({ path: item.path, sha: item.sha, size: item.size }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export async function getFile(path) {
  const c = config();
  if (!path.startsWith(`${c.root}/`) || !path.endsWith(".js")) throw new Error("File path is outside the allowed Prompt Gallery folder.");
  const result = await request(`/repos/${c.owner}/${c.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(c.branch)}`);
  if (Array.isArray(result)) throw new Error("Expected a file, received a directory.");
  if (typeof result.content !== "string") throw failure("GitHub did not return this file's contents. It may be too large for the contents API.", 502);
  return {
    path,
    sha: result.sha,
    content: Buffer.from(result.content || "", "base64").toString("utf8")
  };
}

export async function commitFile({ path, content, sha, message }) {
  const c = config();
  if (!path.startsWith(`${c.root}/`) || !path.endsWith(".js")) throw new Error("File path is outside the allowed Prompt Gallery folder.");
  return request(`/repos/${c.owner}/${c.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "PUT",
    body: JSON.stringify({
      message: message || "Update Prompt Gallery from ac Admin Panel",
      content: Buffer.from(content, "utf8").toString("base64"),
      sha,
      branch: c.branch
    })
  });
}

async function assertVisualGuideBranchIsNotDefault(c) {
  const repository = await request(`/repos/${c.owner}/${c.repo}`);
  if (["main", "master"].includes(VISUAL_GUIDE_BRANCH) || repository.default_branch === VISUAL_GUIDE_BRANCH) {
    throw failure("Visual Guide publishing is disabled because its feature branch is the repository default branch.", 409);
  }
}

export async function getVisualGuideRegistry() {
  const c = config();
  await assertVisualGuideBranchIsNotDefault(c);
  const file = await request(`/repos/${c.owner}/${c.repo}/contents/${VISUAL_GUIDE_PATH.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(VISUAL_GUIDE_BRANCH)}`);
  if (Array.isArray(file) || typeof file.content !== "string") throw failure("GitHub did not return the Visual Guide registry source.", 502);
  return { path: VISUAL_GUIDE_PATH, branch: VISUAL_GUIDE_BRANCH, sha: file.sha, content: Buffer.from(file.content, "base64").toString("utf8") };
}

export async function commitVisualGuideRegistry({ content, sha, message }) {
  const c = config();
  await assertVisualGuideBranchIsNotDefault(c);
  return request(`/repos/${c.owner}/${c.repo}/contents/${VISUAL_GUIDE_PATH.split("/").map(encodeURIComponent).join("/")}`, {
    method: "PUT",
    body: JSON.stringify({
      message: message || "Update Image Visual Guide from ac Admin Panel",
      content: Buffer.from(content, "utf8").toString("base64"),
      sha,
      branch: VISUAL_GUIDE_BRANCH
    })
  });
}
