const apiBase = "https://api.github.com";

function config() {
  const required = ["GITHUB_TOKEN", "PROMPT_REPO_OWNER", "PROMPT_REPO_NAME", "PROMPT_REPO_BRANCH"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")}`);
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
  if (!response.ok) {
    const message = body.message || `GitHub request failed (${response.status})`;
    throw new Error(message);
  }
  return body;
}

export function getConfig() {
  const c = config();
  return { owner: c.owner, repo: c.repo, branch: c.branch, root: c.root };
}

export async function listGalleryFiles() {
  const c = config();
  const tree = await request(`/repos/${c.owner}/${c.repo}/git/trees/${encodeURIComponent(c.branch)}?recursive=1`);
  if (tree.truncated) throw new Error("GitHub tree response was truncated; narrow the repository path.");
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
