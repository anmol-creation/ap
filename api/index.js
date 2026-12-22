import { timingSafeEqual } from "node:crypto";
import { getConfig, listGalleryFiles, getFile, commitFile, getVisualGuideRegistry, commitVisualGuideRegistry } from "../lib/github.js";
import { normalizeCloudinaryImageUrl, parseVisualGuideRegistry, renderVisualGuideRegistry } from "../lib/visual-guide-registry.js";
import { createPromptFileSource, readPromptRecords, updatePromptRecords } from "../lib/prompt-files.js";

const MAX_CHANGES = 20;

// Each category maps to a folder under PROMPT_GALLERY_ROOT that exists in the repository; null means no folder exists yet.
const CATEGORY_FOLDERS = {
  image: "database/image/",
  video: null,
  "web-dev": "database/web-dev/",
  "graphic-design": null,
  other: null
};

function filesInCategory(files, category) {
  if (!Object.hasOwn(CATEGORY_FOLDERS, category)) throw badRequest("Unknown category.");
  const folder = CATEGORY_FOLDERS[category];
  if (!folder) return [];
  const prefix = `${getConfig().root}/${folder}`;
  return files.filter((file) => file.path.startsWith(prefix));
}

const NEW_FILE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

// Returns the bare name for a new data file, accepted only directly inside a category folder.
function newFileBaseName(path) {
  const { root } = getConfig();
  if (!path.endsWith(".js")) throw badRequest("New files must be JavaScript files.");
  for (const folder of Object.values(CATEGORY_FOLDERS)) {
    if (!folder) continue;
    const prefix = `${root}/${folder}`;
    if (!path.startsWith(prefix)) continue;
    const base = path.slice(prefix.length, -3);
    if (NEW_FILE_NAME.test(base)) return base;
  }
  throw badRequest("New files must use a valid name inside a category folder.");
}

function authorized(req) {
  const provided = req.headers["x-admin-password"];
  if (typeof provided !== "string") return false;
  const expected = Buffer.from(process.env.ADMIN_PASSWORD, "utf8");
  const candidate = Buffer.from(provided, "utf8");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function send(res, status, body) {
  res.status(status).json(body);
}

function badRequest(message) {
  return Object.assign(new Error(message), { httpStatus: 400 });
}

async function withRecordCounts(files) {
  return Promise.all(files.map(async (file) => {
    if (!file.path.includes("/database/")) return { ...file, recordCount: null };
    try {
      const { content } = await getFile(file.path);
      return { ...file, recordCount: readPromptRecords(content).length };
    } catch (error) {
      return { ...file, recordCount: null, error: error.message };
    }
  }));
}

function visualGuideCommitMessage(message) {
  if (message === undefined || message === null || message === "") return "Update Image Visual Guide from ac Admin Panel";
  if (typeof message !== "string" || message.length > 200 || /[\r\n]/.test(message)) throw badRequest("Commit messages must be a single line of 200 characters or fewer.");
  return message.trim() || "Update Image Visual Guide from ac Admin Panel";
}

async function publishVisualGuide(changes, sha, message) {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 100 || typeof sha !== "string") {
    throw badRequest("Provide a registry SHA and between 1 and 100 image changes.");
  }
  const ids = new Set();
  const current = await getVisualGuideRegistry();
  if (current.sha !== sha) throw Object.assign(new Error("The Visual Guide registry changed since it was loaded. Refresh before publishing."), { httpStatus: 409 });
  const { entries, initializer } = parseVisualGuideRegistry(current.content);
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  for (const change of changes) {
    if (!change || typeof change.id !== "string" || ids.has(change.id) || !entryById.has(change.id)) throw badRequest("Each change must target a unique existing Visual Guide image ID.");
    ids.add(change.id);
    entryById.get(change.id).url = normalizeCloudinaryImageUrl(change.url);
  }
  const content = renderVisualGuideRegistry(current.content, initializer, entries);
  try {
    const { commit } = await commitVisualGuideRegistry({ content, sha, message: visualGuideCommitMessage(message) });
    return { path: current.path, branch: current.branch, commit: commit?.html_url || null, count: changes.length };
  } catch (error) {
    if (error.httpStatus === 409) error.message = "GitHub rejected the save because the registry changed after it was loaded. Refresh and re-apply your edits before publishing.";
    throw error;
  }
}

async function publishChanges(changes, message) {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > MAX_CHANGES) {
    throw badRequest(`Provide between 1 and ${MAX_CHANGES} file changes.`);
  }
  for (const change of changes) {
    if (!change?.path || typeof change.content !== "string" || (!change.create && !change.sha)) {
      throw badRequest("Each change needs path, content and original SHA.");
    }
  }
  const creates = changes.filter((change) => change.create);
  if (creates.length) {
    const existing = new Set((await listGalleryFiles()).map((file) => file.path));
    for (const change of creates) {
      newFileBaseName(change.path);
      if (existing.has(change.path)) throw badRequest("A file with this name already exists. Choose another name.");
    }
  }
  const results = [];
  for (const change of changes) {
    try {
      const { commit } = await commitFile({ path: change.path, content: change.content, sha: change.create ? undefined : change.sha, message });
      results.push({ path: change.path, commit: commit?.html_url || null });
    } catch (error) {
      const committed = results.map((result) => result.path.split("/").pop().replace(/\.js$/, "")).join(", ") || "none";
      error.message = `${error.message} Already committed: ${committed}.`;
      throw error;
    }
  }
  return results;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!process.env.ADMIN_PASSWORD) return send(res, 500, { error: "ADMIN_PASSWORD is not set on the server." });
  if (!authorized(req)) return send(res, 401, { error: "Unauthorized. Enter the Admin Panel password." });

  try {
    const url = new URL(req.url, "http://localhost");
    const action = url.searchParams.get("action");

    if (req.method === "GET" && action === "config") return send(res, 200, { config: getConfig() });
    if (req.method === "GET" && action === "visual-guide") {
      const registry = await getVisualGuideRegistry();
      return send(res, 200, { path: registry.path, branch: registry.branch, sha: registry.sha, entries: parseVisualGuideRegistry(registry.content).entries });
    }
    if (req.method === "POST" && action === "visual-guide-publish") {
      const { changes, sha, message } = req.body || {};
      return send(res, 200, { ok: true, result: await publishVisualGuide(changes, sha, message) });
    }
    if (req.method === "GET" && action === "categories") {
      const files = await listGalleryFiles();
      const { root } = getConfig();
      const categories = Object.keys(CATEGORY_FOLDERS).map((id) => ({
        id,
        count: filesInCategory(files, id).length,
        folder: CATEGORY_FOLDERS[id] ? `${root}/${CATEGORY_FOLDERS[id]}` : null
      }));
      return send(res, 200, { categories });
    }
    if (req.method === "GET" && action === "files") {
      const files = filesInCategory(await listGalleryFiles(), url.searchParams.get("category") || "");
      return send(res, 200, { files: await withRecordCounts(files) });
    }
    if (req.method === "GET" && action === "file") {
      const file = await getFile(url.searchParams.get("path") || "");
      return send(res, 200, { ...file, records: readPromptRecords(file.content) });
    }
    if (req.method === "POST" && action === "render") {
      const { path, records, create } = req.body || {};
      if (!path || !Array.isArray(records)) throw badRequest("Path and records are required.");
      if (create) {
        const fileName = newFileBaseName(path);
        if ((await listGalleryFiles()).some((file) => file.path === path)) throw badRequest("A file with this name already exists. Choose another name.");
        return send(res, 200, { content: createPromptFileSource(fileName, records) });
      }
      const file = await getFile(path);
      return send(res, 200, { content: updatePromptRecords(file.content, records) });
    }
    if (req.method === "POST" && action === "publish") {
      const { changes, message } = req.body || {};
      return send(res, 200, { ok: true, results: await publishChanges(changes, message) });
    }
    return send(res, 404, { error: "Unknown API action." });
  } catch (error) {
    return send(res, error.httpStatus || 400, { error: error.message || "Request failed." });
  }
}
