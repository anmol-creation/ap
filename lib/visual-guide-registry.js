import { parse } from "@babel/parser";

const ALLOWED_KEYS = new Set(["id", "kind", "key", "name", "title", "section", "url"]);
const VISUAL_GUIDE_PATH = "pages/image/simple/js/visual-guide/image-registry.js";
const VISUAL_GUIDE_BRANCH = "feature/visual-guide-edits";

function badRequest(message) {
  return Object.assign(new Error(message), { httpStatus: 400 });
}

function literalValue(node) {
  if (node.type === "StringLiteral" || node.type === "NumericLiteral" || node.type === "BooleanLiteral") return node.value;
  if (node.type === "NullLiteral") return null;
  if (node.type === "ArrayExpression") return node.elements.map((element) => {
    if (!element) throw badRequest("The Visual Guide registry contains an unsupported array value.");
    return literalValue(element);
  });
  if (node.type === "ObjectExpression") {
    const record = Object.create(null);
    for (const property of node.properties) {
      if (property.type !== "ObjectProperty" || property.computed || property.shorthand) throw badRequest("The Visual Guide registry contains an unsupported object value.");
      const key = property.key.name ?? property.key.value;
      if (!ALLOWED_KEYS.has(key) || Object.hasOwn(record, key)) throw badRequest("The Visual Guide registry contains an unsupported field.");
      record[key] = literalValue(property.value);
    }
    return record;
  }
  throw badRequest("The Visual Guide registry contains executable or unsupported syntax.");
}

export function parseVisualGuideRegistry(source) {
  const ast = parse(source, { sourceType: "module" });
  const declaration = ast.program.body.find((item) => item.type === "ExportNamedDeclaration" && item.declaration?.type === "VariableDeclaration" && item.declaration.declarations.some((entry) => entry.id.name === "imageRegistry"));
  const initializer = declaration?.declaration.declarations.find((entry) => entry.id.name === "imageRegistry")?.init;
  if (!initializer || initializer.type !== "ArrayExpression" || !Array.isArray(initializer.elements)) throw badRequest("The Visual Guide registry source format is not supported.");
  const entries = literalValue(initializer);
  const ids = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !/^[a-z][a-z0-9:-]{1,127}$/.test(entry.id) || ids.has(entry.id) || !["thumb", "leaf", "item", "generated"].includes(entry.kind) || typeof entry.key !== "string" || typeof entry.title !== "string" || typeof entry.section !== "string" || typeof entry.url !== "string" || (entry.kind === "item" && typeof entry.name !== "string")) {
      throw badRequest("The Visual Guide registry contains an invalid or duplicate record.");
    }
    ids.add(entry.id);
  }
  return { entries, initializer };
}

export function renderVisualGuideRegistry(source, initializer, entries) {
  const replacement = JSON.stringify(entries, null, 2);
  return `${source.slice(0, initializer.start)}${replacement}${source.slice(initializer.end)}`;
}

export function normalizeCloudinaryImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048) throw badRequest("Use a valid Cloudinary image URL.");
  let url;
  try { url = new URL(value); } catch { throw badRequest("Use a valid Cloudinary image URL."); }
  if (url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" || url.username || url.password || url.hash || !/^\/[A-Za-z0-9_-]+\/image\/upload\//.test(url.pathname)) {
    throw badRequest("Image URLs must be HTTPS Cloudinary delivery URLs from res.cloudinary.com.");
  }
  return url.toString();
}

export { VISUAL_GUIDE_BRANCH, VISUAL_GUIDE_PATH };
