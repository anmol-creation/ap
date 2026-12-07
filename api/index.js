import { timingSafeEqual } from "node:crypto";
import { getConfig, listGalleryFiles, getFile, commitFile } from "../lib/github.js";
import { fileInventory, readPromptRecords, updatePromptRecords } from "../lib/prompt-files.js";

const MAX_CHANGES = 20;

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

async function filesWithRecordCounts() {
  const files = await listGalleryFiles();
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

async function publishChanges(changes, message) {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > MAX_CHANGES) {
    throw badRequest(`Provide between 1 and ${MAX_CHANGES} file changes.`);
  }
  for (const change of changes) {
    if (!change?.path || typeof change.content !== "string" || !change.sha) {
      throw badRequest("Each change needs path, content and original SHA.");
    }
  }
  const results = [];
  for (const change of changes) {
    try {
      const { commit } = await commitFile({ path: change.path, content: change.content, sha: change.sha, message });
      results.push({ path: change.path, commit: commit?.html_url || null });
    } catch (error) {
      const committed = results.map((result) => result.path).join(", ") || "none";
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
    if (req.method === "GET" && action === "files") return send(res, 200, { files: await filesWithRecordCounts() });
    if (req.method === "GET" && action === "file") {
      const file = await getFile(url.searchParams.get("path") || "");
      return send(res, 200, { ...file, records: fileInventory(file.content) });
    }
    if (req.method === "POST" && action === "render") {
      const { path, records } = req.body || {};
      if (!path || !Array.isArray(records)) throw badRequest("Path and records are required.");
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
