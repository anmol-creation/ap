import recast from "recast";
import babelParser from "recast/parsers/babel.js";

const LITERAL_TYPES = new Set(["StringLiteral", "NumericLiteral", "BooleanLiteral", "NullLiteral", "Literal"]);

function getKeyName(node) {
  if (!node) return null;
  if (node.type === "Identifier") return node.name;
  if (node.type === "StringLiteral" || node.type === "Literal") return node.value;
  return null;
}

// Unsupported expressions are rejected instead of skipped, so a save can never silently drop a field.
function unsupported(where, type) {
  return new Error(`This file contains a value the admin panel cannot read safely (${type} at ${where}). Edit it in GitHub directly; no changes were made.`);
}

function plainValue(node, where) {
  if (LITERAL_TYPES.has(node.type)) return node.value ?? null;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  if (node.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "NumericLiteral") return -node.argument.value;
  if (node.type === "ArrayExpression") {
    return node.elements.map((element, index) => {
      if (!element) throw unsupported(`${where}[${index}]`, "array hole");
      return plainValue(element, `${where}[${index}]`);
    });
  }
  if (node.type === "ObjectExpression") return objectToPlain(node, where);
  throw unsupported(where, node.type);
}

function objectToPlain(node, where) {
  const record = {};
  for (const property of node.properties) {
    const key = property.type === "ObjectProperty" && !property.computed ? getKeyName(property.key) : null;
    if (key === null) throw unsupported(where, property.type);
    record[key] = plainValue(property.value, `${where}.${key}`);
  }
  return record;
}

function findRecordArray(ast) {
  const candidates = [];
  function visit(node, parent = null) {
    if (!node || typeof node !== "object") return;
    if (node.type === "ArrayExpression") {
      const objectCount = node.elements.filter((el) => el && el.type === "ObjectExpression").length;
      if (objectCount > 0 || node.elements.length === 0) candidates.push({ node, objectCount, parent });
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "loc" || key === "tokens" || key === "comments" || key === "start" || key === "end") continue;
      if (Array.isArray(value)) value.forEach((child) => visit(child, node));
      else if (value && typeof value === "object" && typeof value.type === "string") visit(value, node);
    }
  }
  visit(ast);
  candidates.sort((a, b) => b.objectCount - a.objectCount);
  return candidates[0]?.node || null;
}

export function readPromptRecords(source) {
  const ast = recast.parse(source, { parser: babelParser });
  const array = findRecordArray(ast);
  if (!array) throw new Error("No JavaScript array of prompt objects was found in this file.");
  return array.elements.map((element, index) => {
    const where = `record ${index + 1}`;
    if (!element || element.type !== "ObjectExpression") throw unsupported(where, element?.type || "array hole");
    return objectToPlain(element, where);
  });
}

function literalNode(value) {
  const printable = JSON.stringify(value, null, 2);
  const parsed = recast.parse(`const __record = ${printable};`, { parser: babelParser });
  return parsed.program.body[0].declarations[0].init;
}

export function updatePromptRecords(source, records) {
  const ast = recast.parse(source, { parser: babelParser });
  const array = findRecordArray(ast);
  if (!array) throw new Error("Cannot safely identify a prompt record array in this file.");
  if (records.some((record) => !record || typeof record !== "object" || Array.isArray(record))) {
    throw new Error("Every prompt must be a plain object.");
  }
  array.elements = records.map(literalNode);
  return recast.print(ast).code;
}

const RESERVED_WORDS = new Set(["await", "break", "case", "catch", "class", "const", "continue", "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "let", "new", "null", "return", "static", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield"]);

function exportNameFor(fileName) {
  const [first = "", ...rest] = fileName.split(/[-_]+/).filter(Boolean);
  const name = [first.charAt(0).toLowerCase() + first.slice(1), ...rest.map((word) => word.charAt(0).toUpperCase() + word.slice(1))].join("");
  return RESERVED_WORDS.has(name) ? `${name}Data` : name;
}

export function createPromptFileSource(fileName, records) {
  return updatePromptRecords(`export const ${exportNameFor(fileName)} = [];\n`, records);
}

export function fileInventory(source) {
  return readPromptRecords(source);
}
