import recast from "recast";
import babelParser from "recast/parsers/babel.js";

function getKeyName(node) {
  if (!node) return null;
  if (node.type === "Identifier") return node.name;
  if (node.type === "StringLiteral" || node.type === "Literal") return node.value;
  return null;
}

function propertyValue(objectNode, key) {
  const prop = objectNode.properties.find((p) => !p.computed && getKeyName(p.key) === key);
  if (!prop) return undefined;
  const node = prop.value;
  if (node.type === "StringLiteral" || node.type === "NumericLiteral" || node.type === "BooleanLiteral" || node.type === "NullLiteral" || node.type === "Literal") return node.value;
  return undefined;
}

function objectToPlain(node) {
  if (!node || node.type !== "ObjectExpression") return null;
  const out = {};
  for (const prop of node.properties) {
    if (prop.type !== "ObjectProperty" && prop.type !== "Property") continue;
    const key = getKeyName(prop.key);
    if (!key) continue;
    const value = prop.value;
    if (value.type === "StringLiteral" || value.type === "NumericLiteral" || value.type === "BooleanLiteral" || value.type === "NullLiteral" || value.type === "Literal") out[key] = value.value;
    else if (value.type === "ArrayExpression") {
      out[key] = value.elements.map((el) => {
        if (!el) return null;
        if (el.type === "StringLiteral" || el.type === "NumericLiteral" || el.type === "BooleanLiteral" || el.type === "NullLiteral" || el.type === "Literal") return el.value;
        return null;
      });
    } else if (value.type === "ObjectExpression") out[key] = objectToPlain(value);
  }
  return out;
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
  const records = array.elements.map((node) => objectToPlain(node));
  if (records.some((record) => !record)) throw new Error("This file contains non-plain records. A custom source adapter is required; no changes were made.");
  return records;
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

export function fileInventory(source) {
  const records = readPromptRecords(source);
  return records.map((record, index) => ({ ...record, __index: index }));
}
