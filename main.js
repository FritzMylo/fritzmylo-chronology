var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod2) => __copyProps(__defProp({}, "__esModule", { value: true }), mod2);

// src/main.js
var main_exports = {};
__export(main_exports, {
  default: () => EridaChronologyEditorPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian12 = require("obsidian");

// src/core/constants.js
var VIEW_TYPE = "fritzmylo-chronology-editor";
var DEFAULT_SETTINGS = {
  sourceFilePath: "",
  maxEventYears: 30,
  columnDate: "\u0414\u0430\u0442\u0430",
  columnRegion: "\u0420\u0435\u0433\u0438\u043E\u043D",
  columnEvent: "\u0421\u043E\u0431\u044B\u0442\u0438\u0435",
  columnDescription: "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435"
};
var MAX_EVENT_YEARS = 30;
var DATA_DIR = ".chronology";
var FRONTMATTER_ID_KEY = "chronology-id";
var CHRONOLOGY_BLOCK_START = "<!-- fritzmylo-chronology:start -->";
var CHRONOLOGY_BLOCK_END = "<!-- fritzmylo-chronology:end -->";

// src/core/regions.js
function splitRegionCell(value) {
  return String(value || "").split(/[,;]/).map((part) => part.trim()).filter(Boolean);
}
function joinRegionCell(names) {
  return names.join(", ");
}
function stripRegionLinks(value) {
  return String(value || "").replace(/\[\[([^\]]+)\]\]/g, (match, inner) => {
    const target = inner.split(/\\?\|/)[0];
    return target.split("/").pop().replace(/\.md$/i, "").trim();
  });
}
function makeRegionId(regions) {
  let index = (regions || []).length + 1;
  const taken = new Set((regions || []).map((region) => region.id));
  while (taken.has(`reg-${String(index).padStart(3, "0")}`)) index += 1;
  return `reg-${String(index).padStart(3, "0")}`;
}
function syncRegionsFromEvents(state) {
  if (!Array.isArray(state.regions)) state.regions = [];
  const known = new Set(state.regions.map((region) => region.name));
  const found = /* @__PURE__ */ new Set();
  for (const event of Object.values(state.events || {})) {
    for (const name of splitRegionCell(event.region)) found.add(name);
  }
  let added = 0;
  for (const name of [...found].sort((a, b) => a.localeCompare(b, "ru"))) {
    if (known.has(name)) continue;
    state.regions.push({ id: makeRegionId(state.regions), name, notePath: "" });
    known.add(name);
    added += 1;
  }
  return added;
}

// src/core/tags.js
var GROUP_COLORS = ["#d85a30", "#1d9e75", "#ba7517", "#d4537e", "#639922", "#7f77dd", "#5dcaa5", "#993c1d"];
var splitTagCell = splitRegionCell;
var joinTagCell = joinRegionCell;
function eventTagValues(event, groupName) {
  return splitTagCell(event && event.tags ? event.tags[groupName] : "");
}
function setEventTagValues(event, groupName, values) {
  if (!event.tags) event.tags = {};
  const unique = [];
  for (const value of values) if (value && !unique.includes(value)) unique.push(value);
  if (unique.length) event.tags[groupName] = joinTagCell(unique);
  else delete event.tags[groupName];
}
function newGroup(name, index = 0) {
  return { name, color: GROUP_COLORS[index % GROUP_COLORS.length], mainFirst: false, graphMode: "copy", visible: true };
}
function syncTagGroups(state) {
  if (!state) return 0;
  if (!Array.isArray(state.tagGroups)) state.tagGroups = [];
  const known = new Set(state.tagGroups.map((group) => group.name));
  let added = 0;
  for (const id of state.order || Object.keys(state.events || {})) {
    const event = state.events[id];
    if (!event) continue;
    if (!event.tags || typeof event.tags !== "object") event.tags = {};
    for (const name of Object.keys(event.tags)) {
      if (known.has(name)) continue;
      state.tagGroups.push(newGroup(name, state.tagGroups.length));
      known.add(name);
      added += 1;
    }
  }
  return added;
}
function tagGroupNames(state) {
  return (state && state.tagGroups || []).map((group) => group.name);
}
function groupValueCounts(state, groupName) {
  const counts = /* @__PURE__ */ new Map();
  const record = (state && state.tagGroups || []).find((group) => group.name === groupName);
  for (const value of record && Array.isArray(record.declared) ? record.declared : []) counts.set(value, 0);
  for (const event of Object.values(state && state.events || {})) {
    for (const value of eventTagValues(event, groupName)) counts.set(value, (counts.get(value) || 0) + 1);
  }
  return counts;
}
function groupValues(state, groupName) {
  return [...groupValueCounts(state, groupName).keys()].sort((a, b) => a.localeCompare(b, "ru"));
}
function validateGroupName(state, name, columns, currentName = null) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return "\u0418\u043C\u044F \u0433\u0440\u0443\u043F\u043F\u044B \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043F\u0443\u0441\u0442\u044B\u043C.";
  if (/[|]/.test(trimmed)) return "\u0412 \u0438\u043C\u0435\u043D\u0438 \u0433\u0440\u0443\u043F\u043F\u044B \u043D\u0435\u043B\u044C\u0437\u044F \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C \u0432\u0435\u0440\u0442\u0438\u043A\u0430\u043B\u044C\u043D\u0443\u044E \u0447\u0435\u0440\u0442\u0443.";
  const base = Object.entries(columns || {}).filter(([key]) => key !== "region").map(([, value]) => value);
  if (base.includes(trimmed)) return `\xAB${trimmed}\xBB \u2014 \u044D\u0442\u043E \u0438\u043C\u044F \u043E\u0441\u043D\u043E\u0432\u043D\u043E\u0439 \u043A\u043E\u043B\u043E\u043D\u043A\u0438 \u0442\u0430\u0431\u043B\u0438\u0446\u044B.`;
  if ((state.tagGroups || []).some((group) => group.name === trimmed && group.name !== currentName)) return "\u0413\u0440\u0443\u043F\u043F\u0430 \u0441 \u0442\u0430\u043A\u0438\u043C \u0438\u043C\u0435\u043D\u0435\u043C \u0443\u0436\u0435 \u0435\u0441\u0442\u044C.";
  return null;
}
function validateTagValue(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "\u041F\u0443\u0441\u0442\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435.";
  if (/[,;|]/.test(trimmed)) return "\u0412 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0438 \u043D\u0435\u043B\u044C\u0437\u044F \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C \u0437\u0430\u043F\u044F\u0442\u0443\u044E, \u0442\u043E\u0447\u043A\u0443 \u0441 \u0437\u0430\u043F\u044F\u0442\u043E\u0439 \u0438 \u0432\u0435\u0440\u0442\u0438\u043A\u0430\u043B\u044C\u043D\u0443\u044E \u0447\u0435\u0440\u0442\u0443.";
  return null;
}
function renameGroup(state, from, to) {
  for (const event of Object.values(state.events || {})) {
    if (!event.tags || !(from in event.tags)) continue;
    event.tags[to] = event.tags[from];
    delete event.tags[from];
  }
  const record = (state.tagGroups || []).find((group) => group.name === from);
  if (record) record.name = to;
}
function removeGroup(state, name) {
  let touched = 0;
  for (const event of Object.values(state.events || {})) {
    if (!event.tags || !(name in event.tags)) continue;
    delete event.tags[name];
    touched += 1;
  }
  state.tagGroups = (state.tagGroups || []).filter((group) => group.name !== name);
  return touched;
}
function tagValueNote(state, groupName, value) {
  const record = (state.tagGroups || []).find((group) => group.name === groupName);
  return record && record.notes ? record.notes[value] || "" : "";
}
function tagLinkMaps(state) {
  const maps = /* @__PURE__ */ new Map();
  for (const group of state && state.tagGroups || []) {
    const notes = group.notes || {};
    const map = new Map(Object.entries(notes).filter(([, path]) => path));
    if (map.size) maps.set(group.name, map);
  }
  return maps;
}
function setTagValueNote(state, groupName, value, path) {
  const record = (state.tagGroups || []).find((group) => group.name === groupName);
  if (!record) return;
  if (!record.notes || typeof record.notes !== "object") record.notes = {};
  if (path) record.notes[value] = path;
  else delete record.notes[value];
}
function declareTagValue(state, groupName, value) {
  const record = (state.tagGroups || []).find((group) => group.name === groupName);
  if (!record) return;
  if (!Array.isArray(record.declared)) record.declared = [];
  if (!record.declared.includes(value)) record.declared.push(value);
}
function renameTagValue(state, groupName, from, to) {
  const record = (state.tagGroups || []).find((group) => group.name === groupName);
  if (record && Array.isArray(record.declared)) {
    record.declared = [...new Set(record.declared.map((v) => v === from ? to : v))];
  }
  if (record && record.notes && record.notes[from]) {
    if (!record.notes[to]) record.notes[to] = record.notes[from];
    delete record.notes[from];
  }
  let touched = 0;
  for (const event of Object.values(state.events || {})) {
    const values = eventTagValues(event, groupName);
    if (!values.includes(from)) continue;
    setEventTagValues(event, groupName, values.map((value) => value === from ? to : value));
    touched += 1;
  }
  return touched;
}
function removeTagValue(state, groupName, value) {
  setTagValueNote(state, groupName, value, "");
  const record = (state.tagGroups || []).find((group) => group.name === groupName);
  if (record && Array.isArray(record.declared)) record.declared = record.declared.filter((v) => v !== value);
  let touched = 0;
  for (const event of Object.values(state.events || {})) {
    const values = eventTagValues(event, groupName);
    if (!values.includes(value)) continue;
    setEventTagValues(event, groupName, values.filter((item) => item !== value));
    touched += 1;
  }
  return touched;
}
function tagsSignature(tags, normalize = (value) => String(value || "").replace(/\s+/g, " ").trim()) {
  if (!tags) return "";
  const parts = Object.keys(tags).filter((key) => normalize(tags[key])).sort().map((key) => `${key}=${normalize(tags[key])}`);
  return parts.join("\u241D");
}

// src/core/reconcile.js
function eventSignature(event) {
  const base = [event.date, event.region, event.title, event.description].map((value) => String(value || "").replace(/\s+/g, " ").trim()).join("\u241F");
  const tags = tagsSignature(event.tags);
  return tags ? `${base}\u241F${tags}` : base;
}
function comparableText(value) {
  return String(value || "").replace(/\\\|/g, "|").replace(/<br\s*\/?>/gi, " ").replace(/^\*\*/, "").replace(/\*\*$/, "").replace(/\s+/g, " ").trim();
}
function comparableSignature(event) {
  const base = [event.date, event.region, event.title, event.description].map(comparableText).join("\u241F");
  const tags = tagsSignature(event.tags, comparableText);
  return tags ? `${base}\u241F${tags}` : base;
}
function eventChanged(oldEvent, nextEvent) {
  return comparableSignature(oldEvent) !== comparableSignature(nextEvent);
}
function makeId(existingIds, seed = 1) {
  let index = seed;
  while (existingIds.has(`ev-${String(index).padStart(4, "0")}`)) index += 1;
  return { id: `ev-${String(index).padStart(4, "0")}`, nextSeed: index + 1 };
}
function reconcile(previous, parsedEvents) {
  const priorEvents = previous && previous.events ? previous.events : {};
  const priorOrder = previous && Array.isArray(previous.order) ? previous.order : [];
  const warnings = previous && previous.warnings ? previous.warnings : {};
  const existingIds = new Set(Object.keys(priorEvents));
  const available = priorOrder.filter((id) => priorEvents[id]);
  const unusedIds = new Set(available);
  const assigned = new Array(parsedEvents.length).fill(null);
  const exactBuckets = /* @__PURE__ */ new Map();
  const titleBuckets = /* @__PURE__ */ new Map();
  for (const id of available) {
    const oldEvent = priorEvents[id];
    const signature = comparableSignature(oldEvent);
    if (!exactBuckets.has(signature)) exactBuckets.set(signature, []);
    exactBuckets.get(signature).push(id);
    const title = comparableText(oldEvent.title);
    if (!titleBuckets.has(title)) titleBuckets.set(title, []);
    titleBuckets.get(title).push(id);
  }
  function takeCandidate(bucket) {
    if (!bucket) return null;
    while (bucket.length > 0) {
      const id = bucket.shift();
      if (unusedIds.has(id)) {
        unusedIds.delete(id);
        return id;
      }
    }
    return null;
  }
  for (let index = 0; index < parsedEvents.length; index += 1) {
    assigned[index] = takeCandidate(exactBuckets.get(comparableSignature(parsedEvents[index])));
  }
  const titleCountInFile = /* @__PURE__ */ new Map();
  for (const parsed of parsedEvents) {
    const title = comparableText(parsed.title);
    titleCountInFile.set(title, (titleCountInFile.get(title) || 0) + 1);
  }
  for (let index = 0; index < parsedEvents.length; index += 1) {
    if (assigned[index]) continue;
    const title = comparableText(parsedEvents[index].title);
    if (titleCountInFile.get(title) !== 1) continue;
    const bucket = (titleBuckets.get(title) || []).filter((id) => unusedIds.has(id));
    if (bucket.length !== 1) continue;
    assigned[index] = takeCandidate(bucket);
  }
  for (let index = 0; index < parsedEvents.length; index += 1) {
    if (assigned[index]) continue;
    const parsed = parsedEvents[index];
    const found = available.find((id) => unusedIds.has(id) && (comparableText(priorEvents[id].date) === comparableText(parsed.date) || comparableText(priorEvents[id].title) === comparableText(parsed.title)));
    if (!found) continue;
    unusedIds.delete(found);
    assigned[index] = found;
  }
  let seed = 1;
  const nextEvents = {};
  const nextOrder = [];
  const changedIds = [];
  const newIds = [];
  for (let index = 0; index < parsedEvents.length; index += 1) {
    const parsed = parsedEvents[index];
    let id = assigned[index];
    if (!id) {
      const generated = makeId(existingIds, seed);
      id = generated.id;
      seed = generated.nextSeed;
      existingIds.add(id);
      newIds.push(id);
    }
    const oldEvent = priorEvents[id];
    nextEvents[id] = {
      id,
      ...parsed,
      parentId: oldEvent ? oldEvent.parentId || null : null,
      relations: oldEvent ? oldEvent.relations || [] : [],
      ...oldEvent && oldEvent.kind ? { kind: oldEvent.kind } : {}
    };
    nextOrder.push(id);
    if (oldEvent && eventChanged(oldEvent, parsed)) changedIds.push(id);
  }
  const nextWarnings = {};
  for (const [id, items] of Object.entries(warnings)) {
    if (nextEvents[id]) nextWarnings[id] = Array.isArray(items) ? items : [];
  }
  return {
    state: {
      version: 2,
      sourcePath: previous ? previous.sourcePath : "",
      events: nextEvents,
      order: nextOrder,
      warnings: nextWarnings,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    changedIds,
    newIds,
    removedIds: Array.from(unusedIds)
  };
}
function reconcileState(previous, parsedEvents) {
  const result = reconcile(previous, parsedEvents);
  const carried = { ...previous || {} };
  delete carried.events;
  delete carried.order;
  delete carried.warnings;
  delete carried.updatedAt;
  const state = { ...carried, ...result.state };
  if (Array.isArray(previous && previous.collapsedIds)) {
    state.collapsedIds = previous.collapsedIds.filter((id) => state.events[id]);
  }
  let droppedLinks = 0;
  for (const event of Object.values(state.events)) {
    if (event.parentId && !state.events[event.parentId]) {
      event.parentId = null;
      droppedLinks += 1;
    }
    const relations = (event.relations || []).filter((relation) => state.events[relation.to]);
    if (relations.length !== (event.relations || []).length) {
      droppedLinks += (event.relations || []).length - relations.length;
      event.relations = relations;
    }
  }
  result.state = state;
  result.droppedLinks = droppedLinks;
  return result;
}
function compareStateWithParsed(state, parsedEvents) {
  const pool = /* @__PURE__ */ new Map();
  for (const id of state.order) {
    if (!state.events[id]) continue;
    const signature = comparableSignature(state.events[id]);
    if (!pool.has(signature)) pool.set(signature, []);
    pool.get(signature).push(id);
  }
  const fileTitles = [];
  for (const event of parsedEvents) {
    const ids = pool.get(comparableSignature(event));
    if (ids && ids.length) ids.shift();
    else fileTitles.push(event.title || "(\u0431\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F)");
  }
  const stateTitles = [];
  for (const ids of pool.values()) for (const id of ids) stateTitles.push(state.events[id].title || "(\u0431\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F)");
  return {
    onlyInFile: fileTitles.length,
    onlyInState: stateTitles.length,
    fileTitles,
    stateTitles,
    divergent: fileTitles.length > 0 || stateTitles.length > 0
  };
}

// src/core/markdown.js
function splitMarkdownRow(line) {
  const text = line.trim();
  if (!text.startsWith("|") || !text.endsWith("|")) return null;
  const cells = [];
  let current = "";
  let wikiDepth = 0;
  let escaped = false;
  for (let i = 1; i < text.length - 1; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      current += char;
      escaped = true;
      continue;
    }
    if (char === "[" && next === "[") {
      wikiDepth += 1;
      current += "[[";
      i += 1;
      continue;
    }
    if (char === "]" && next === "]" && wikiDepth > 0) {
      wikiDepth -= 1;
      current += "]]";
      i += 1;
      continue;
    }
    if (char === "|" && wikiDepth === 0) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}
function isSeparatorRow(cells) {
  return cells && cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
}
function normalizeTitle(value) {
  return String(value || "").replace(/^\*\*/, "").replace(/\*\*$/, "").replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
}
var DEFAULT_COLUMNS = { date: "\u0414\u0430\u0442\u0430", region: "\u0420\u0435\u0433\u0438\u043E\u043D", event: "\u0421\u043E\u0431\u044B\u0442\u0438\u0435", description: "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435" };
function readHeader(cells, columns) {
  const col = columns || DEFAULT_COLUMNS;
  const names = cells.map(normalizeTitle);
  const index = {};
  for (const key of ["date", "event", "description"]) {
    const found = names.indexOf(col[key]);
    if (found < 0 || names.indexOf(col[key], found + 1) >= 0) return null;
    index[key] = found;
  }
  const tags = [];
  names.forEach((name, i) => {
    if (Object.values(index).includes(i) || !name) return;
    if (tags.some((tag) => tag.name === name)) return;
    tags.push({ name, index: i });
  });
  return { names, index, tags, key: names.join("\u241F") };
}
function parseChronology(markdown, columns = null) {
  const lines = markdown.split(/\r?\n/);
  let headerLine = -1;
  let separatorLine = -1;
  let header = null;
  const events = [];
  for (let line = 0; line < lines.length; line += 1) {
    const cells = splitMarkdownRow(lines[line]);
    if (!cells) continue;
    if (headerLine < 0) {
      header = cells.length >= 3 ? readHeader(cells, columns) : null;
      if (header) headerLine = line;
      continue;
    }
    if (separatorLine < 0) {
      if (isSeparatorRow(cells) && cells.length === header.names.length) separatorLine = line;
      else {
        headerLine = -1;
        header = null;
      }
      continue;
    }
    if (cells.length !== header.names.length) continue;
    const at = (key) => header.index[key] === void 0 ? "" : cells[header.index[key]];
    const tags = {};
    for (const tag of header.tags) {
      const value = stripRegionLinks(cells[tag.index].replace(/<br\s*\/?>/gi, " ")).trim();
      if (value) tags[tag.name] = value;
    }
    const event = {
      line,
      date: at("date").replace(/<br\s*\/?>/gi, " ").trim(),
      title: normalizeTitle(at("event")),
      description: at("description").trim(),
      tags,
      rawLine: lines[line],
      rawLayout: header.key
    };
    event.sourceSignature = eventSignature(event);
    events.push(event);
  }
  return { events, lines, headerLine, separatorLine, header, tagColumns: header ? header.tags.map((tag) => tag.name) : [] };
}
function markdownRowSnapshot(markdown, columns) {
  const parsed = parseChronology(markdown, columns);
  if (parsed.headerLine < 0 || parsed.separatorLine < 0) return null;
  return { parsed, fingerprint: parsed.events.map(comparableSignature).join("\u241E") };
}
function escapeCell(value) {
  return String(value || "").replace(/\r?\n/g, "<br>").replace(/(^|[^\\])\|/g, "$1\\|").trim();
}
function editorText(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, "\n");
}
function storageText(value) {
  return String(value || "").replace(/\r?\n/g, "<br>");
}
function tableLayout(columns = null, tagNames = []) {
  const col = columns || DEFAULT_COLUMNS;
  const names = [col.date, ...tagNames, col.event, col.description];
  return { names, tagNames: [...tagNames], key: names.join("\u241F"), col };
}
var LEGACY_LAYOUT_KEY = (col) => [col.date, col.region, col.event, col.description].join("\u241F");
function tagCellForPublish(text, links) {
  if (!links || links.size === 0) return text || "";
  return joinRegionCell(splitRegionCell(text).map((name) => links.has(name) ? `[[${name}]]` : name));
}
function serializeRow(event, linkMaps = null, layout = null) {
  const lay = layout || tableLayout();
  const tagText = (name) => tagCellForPublish(event.tags ? event.tags[name] : "", linkMaps ? linkMaps.get(name) : null);
  const rawLayout = event.rawLayout || LEGACY_LAYOUT_KEY(lay.col);
  if (event.rawLine && event.sourceSignature === eventSignature(event)) {
    const cells = splitMarkdownRow(event.rawLine);
    const oldNames = rawLayout.split("\u241F");
    if (cells && cells.length === oldNames.length) {
      const tagSame = (name) => {
        const at = oldNames.indexOf(name);
        return at >= 0 ? comparableText(cells[at]) === comparableText(tagText(name)) : !comparableText(tagText(name));
      };
      if (rawLayout === lay.key && lay.tagNames.every(tagSame)) return event.rawLine;
      const rebuilt = lay.names.map((name) => {
        const at = oldNames.indexOf(name);
        if (lay.tagNames.includes(name)) return at >= 0 && tagSame(name) ? cells[at] : escapeCell(tagText(name));
        if (at >= 0) return cells[at];
        if (name === lay.col.date) return escapeCell(event.date);
        if (name === lay.col.event) return `**${escapeCell(event.title)}**`;
        if (name === lay.col.description) return escapeCell(event.description);
        return "";
      });
      return `| ${rebuilt.join(" | ")} |`;
    }
  }
  const tagCells = lay.tagNames.map((name) => escapeCell(tagText(name)));
  return `| ${[escapeCell(event.date), ...tagCells, `**${escapeCell(event.title)}**`, escapeCell(event.description)].join(" | ")} |`;
}
function createChronologyBlock(orderedEvents, columns = null, linkMap = null, tagNames = []) {
  const layout = tableLayout(columns, tagNames);
  return [
    CHRONOLOGY_BLOCK_START,
    `| ${layout.names.join(" | ")} |`,
    `|${layout.names.map(() => " --- |").join("")}`,
    ...orderedEvents.map((event) => serializeRow(event, linkMap, layout)),
    CHRONOLOGY_BLOCK_END
  ];
}
function createChronologyMarkdown(orderedEvents, columns = null, linkMap = null, tagNames = []) {
  return [
    "# Chronology",
    "",
    ...createChronologyBlock(orderedEvents, columns, linkMap, tagNames),
    ""
  ].join("\n");
}
function findChronologyTable(lines, columns = null) {
  for (const strict of [true, false]) {
    for (let headerLine = 0; headerLine < lines.length - 1; headerLine += 1) {
      const header = splitMarkdownRow(lines[headerLine]);
      const separator = splitMarkdownRow(lines[headerLine + 1]);
      if (!header || !isSeparatorRow(separator) || separator.length !== header.length) continue;
      if (strict ? !readHeader(header, columns) : header.length !== 4) continue;
      let endLine = headerLine + 2;
      while (endLine < lines.length) {
        const cells = splitMarkdownRow(lines[endLine]);
        if (!cells || cells.length !== header.length) break;
        endLine += 1;
      }
      return { headerLine, endLine };
    }
  }
  return null;
}
function publishChronologyMarkdown(markdown, orderedEvents, columns = null, linkMap = null, tagNames = []) {
  if (!markdown) return createChronologyMarkdown(orderedEvents, columns, linkMap, tagNames);
  const newline = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.split(/\r?\n/);
  const startLines = [];
  const endLines = [];
  lines.forEach((line, index) => {
    if (line.trim() === CHRONOLOGY_BLOCK_START) startLines.push(index);
    if (line.trim() === CHRONOLOGY_BLOCK_END) endLines.push(index);
  });
  const block = createChronologyBlock(orderedEvents, columns, linkMap, tagNames);
  if (startLines.length === 1 && endLines.length === 1 && startLines[0] < endLines[0]) {
    return [...lines.slice(0, startLines[0]), ...block, ...lines.slice(endLines[0] + 1)].join(newline);
  }
  if (startLines.length > 0 || endLines.length > 0) {
    throw new Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0435\u043D\u044B \u043C\u0430\u0440\u043A\u0435\u0440\u044B \u0442\u0430\u0431\u043B\u0438\u0446\u044B \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438: \u043D\u0443\u0436\u0435\u043D \u0440\u043E\u0432\u043D\u043E \u043E\u0434\u0438\u043D start \u0438 \u043E\u0434\u0438\u043D end.");
  }
  const table = findChronologyTable(lines, columns);
  if (!table) {
    throw new Error("\u0412 \u044D\u043A\u0441\u043F\u043E\u0440\u0442\u043D\u043E\u043C \u0444\u0430\u0439\u043B\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430 \u0442\u0430\u0431\u043B\u0438\u0446\u0430 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u0434\u043B\u044F \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438 \u043C\u0430\u0440\u043A\u0435\u0440\u043E\u0432.");
  }
  return [...lines.slice(0, table.headerLine), ...block, ...lines.slice(table.endLine)].join(newline);
}

// src/core/threadTypes.js
var THREAD_PATTERNS = [["solid", "\u0441\u043F\u043B\u043E\u0448\u043D\u0430\u044F"], ["dashed", "\u043F\u0443\u043D\u043A\u0442\u0438\u0440"], ["dotted", "\u0442\u043E\u0447\u043A\u0438"]];
var THREAD_ENDS = [["arrow", "\u2192 \u0441\u0442\u0440\u0435\u043B\u043A\u0430"], ["both", "\u2194 \u0432 \u043E\u0431\u0435 \u0441\u0442\u043E\u0440\u043E\u043D\u044B"], ["none", "\u2014 \u0431\u0435\u0437 \u043D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F"], ["bar", "\u22A3 \u043F\u0440\u043E\u0442\u0438\u0432\u043E\u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435"], ["dot", "\u2022 \u043E\u0442\u043D\u043E\u0441\u0438\u0442\u0441\u044F \u043A"]];
var THREAD_DRAW = [["line", "\u043B\u0438\u043D\u0438\u0435\u0439"], ["mark", "\u043C\u0435\u0442\u043A\u043E\u0439"]];
var MARK_LABELS = [["year", "\u0433\u043E\u0434"], ["name", "\u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435"], ["word", "\u043F\u0435\u0440\u0432\u043E\u0435 \u0441\u043B\u043E\u0432\u043E"], ["pair", "\u043D\u043E\u043C\u0435\u0440 \u043F\u0430\u0440\u044B"], ["dot", "\u0437\u0430\u0441\u0435\u0447\u043A\u0430"]];
var DEFAULT_THREAD_TYPES = [
  { id: "leads", name: "\u0412\u0435\u0434\u0451\u0442 \u043A", pattern: "solid", end: "arrow", draw: "line", order: true },
  { id: "review", name: "\u041F\u0435\u0440\u0435\u0441\u043C\u0430\u0442\u0440\u0438\u0432\u0430\u0442\u044C \u0432\u043C\u0435\u0441\u0442\u0435", pattern: "dashed", end: "both", draw: "mark", order: false }
];
function ensureThreadTypes(state) {
  if (!Array.isArray(state.threadTypes) || !state.threadTypes.length) {
    state.threadTypes = DEFAULT_THREAD_TYPES.map((t) => ({ ...t }));
  }
  return state.threadTypes;
}
function threadTypes(state) {
  return ensureThreadTypes(state);
}
function threadType(state, id) {
  const list = ensureThreadTypes(state);
  return list.find((t) => t.id === id) || { id, name: id, pattern: "solid", end: "arrow", draw: "line", order: false, unknown: true };
}
function isDirected(type) {
  return type.end === "arrow" || type.end === "bar" || type.end === "dot";
}
function orderTypeIds(state) {
  return new Set(ensureThreadTypes(state).filter((t) => t.order).map((t) => t.id));
}
function addThreadType(state, name) {
  const list = ensureThreadTypes(state);
  let n = list.length + 1;
  while (list.some((t) => t.id === `t${n}`)) n++;
  const type = { id: `t${n}`, name: String(name || "").trim() || `\u0412\u0438\u0434 ${n}`, pattern: "dotted", end: "arrow", draw: "line", order: false };
  list.push(type);
  return type;
}
function removeThreadType(state, id) {
  const list = ensureThreadTypes(state);
  if (list.length <= 1) return { moved: 0, to: null, refused: true };
  state.threadTypes = list.filter((t) => t.id !== id);
  const to = state.threadTypes.find((t) => t.id === "leads") || state.threadTypes[0];
  let moved = 0;
  for (const e of Object.values(state.events || {})) {
    const rels = e.relations || [];
    for (const r of rels) if (r.type === id) {
      r.type = to.id;
      moved++;
    }
    const seen = /* @__PURE__ */ new Set();
    e.relations = rels.filter((r) => {
      const k = `${r.to}|${r.type}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  if (state.board && state.board.threadType === id) state.board.threadType = to.id;
  return { moved, to };
}
function threadCount(state, id) {
  let n = 0;
  for (const e of Object.values(state.events || {})) for (const r of e.relations || []) if (r.type === id && state.events[r.to]) n++;
  return n;
}
function markSign(type, outgoing, left = false) {
  if (type.end === "both" || type.end === "none") return type.end === "both" ? "\u2194" : "\u2014";
  if (left) return type.end === "bar" ? "\u22A3" : type.end === "dot" ? "\u2192\u2022" : "\u2192";
  if (type.end === "bar") return outgoing ? "\u22A3" : "\u22A2";
  if (type.end === "dot") return outgoing ? "\u2022\u2192" : "\u2190\u2022";
  return outgoing ? "\u2192" : "\u2190";
}

// src/core/time/structure.js
var EARTH_STRUCTURE = Object.freeze({
  id: "earth",
  hoursPerDay: 24,
  months: Object.freeze([
    { name: "\u042F\u043D\u0432\u0430\u0440\u044C", days: 31 },
    { name: "\u0424\u0435\u0432\u0440\u0430\u043B\u044C", days: 28 },
    { name: "\u041C\u0430\u0440\u0442", days: 31 },
    { name: "\u0410\u043F\u0440\u0435\u043B\u044C", days: 30 },
    { name: "\u041C\u0430\u0439", days: 31 },
    { name: "\u0418\u044E\u043D\u044C", days: 30 },
    { name: "\u0418\u044E\u043B\u044C", days: 31 },
    { name: "\u0410\u0432\u0433\u0443\u0441\u0442", days: 31 },
    { name: "\u0421\u0435\u043D\u0442\u044F\u0431\u0440\u044C", days: 30 },
    { name: "\u041E\u043A\u0442\u044F\u0431\u0440\u044C", days: 31 },
    { name: "\u041D\u043E\u044F\u0431\u0440\u044C", days: 30 },
    { name: "\u0414\u0435\u043A\u0430\u0431\u0440\u044C", days: 31 }
  ].map(Object.freeze)),
  // Gregorian: every 4th year +1, every 100th −1, every 400th +1, added to February.
  leaps: Object.freeze([Object.freeze({ month: 1, rules: Object.freeze([[4, 1], [100, -1], [400, 1]]), cycle: null })])
});
function leapEntries(structure) {
  if (Array.isArray(structure.leaps)) return structure.leaps;
  if (structure.leap) return [{ month: structure.leap.month, rules: structure.leap.rules || [], cycle: null }];
  return [];
}
var mod = (value, base) => (value % base + base) % base;
function structureProblems(structure) {
  const problems = [];
  if (!structure || typeof structure !== "object") return ["\u0421\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 \u0433\u043E\u0434\u0430 \u043D\u0435 \u0437\u0430\u0434\u0430\u043D\u0430"];
  if (!Number.isInteger(structure.hoursPerDay) || structure.hoursPerDay < 1) {
    problems.push("\u0427\u0430\u0441\u043E\u0432 \u0432 \u0441\u0443\u0442\u043A\u0430\u0445 \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u0446\u0435\u043B\u043E\u0435 \u0447\u0438\u0441\u043B\u043E \u043D\u0435 \u043C\u0435\u043D\u044C\u0448\u0435 1");
  }
  const months = structure.months || [];
  if (!months.some((month) => !month.leapOnly)) problems.push("\u0412 \u0433\u043E\u0434\u0443 \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u0445\u043E\u0442\u044F \u0431\u044B \u043E\u0434\u0438\u043D \u043C\u0435\u0441\u044F\u0446");
  const names = /* @__PURE__ */ new Set();
  months.forEach((month, index) => {
    const label = month.name ? `\xAB${month.name}\xBB` : `\u2116${index + 1}`;
    if (!String(month.name || "").trim()) problems.push(`\u041C\u0435\u0441\u044F\u0446 \u2116${index + 1}: \u043D\u0435\u0442 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F`);
    else if (/[\d.]/.test(month.name)) problems.push(`\u041C\u0435\u0441\u044F\u0446 ${label}: \u0432 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0438 \u043D\u0435 \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u0446\u0438\u0444\u0440 \u0438 \u0442\u043E\u0447\u0435\u043A`);
    else if (names.has(month.name.toLowerCase())) problems.push(`\u041C\u0435\u0441\u044F\u0446 ${label} \u0432\u0441\u0442\u0440\u0435\u0447\u0430\u0435\u0442\u0441\u044F \u0434\u0432\u0430\u0436\u0434\u044B`);
    names.add(String(month.name || "").toLowerCase());
    if (month.leapOnly) {
      if (month.days !== 0) problems.push(`\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439 \u0434\u0435\u043D\u044C ${label}: \u0432 \u043E\u0431\u044B\u0447\u043D\u044B\u0435 \u0433\u043E\u0434\u044B \u0443 \u043D\u0435\u0433\u043E \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C 0 \u0434\u043D\u0435\u0439`);
      if (!leapEntries(structure).some((entry) => entry.month === index)) {
        problems.push(`\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439 \u0434\u0435\u043D\u044C ${label}: \u0434\u043B\u044F \u043D\u0435\u0433\u043E \u043D\u0435 \u0437\u0430\u0434\u0430\u043D\u043E \u043F\u0440\u0430\u0432\u0438\u043B\u043E \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u0438`);
      }
    } else if (!Number.isInteger(month.days) || month.days < 1) {
      problems.push(`\u041C\u0435\u0441\u044F\u0446 ${label}: \u0447\u0438\u0441\u043B\u043E \u0434\u043D\u0435\u0439 \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u0446\u0435\u043B\u044B\u043C \u0438 \u043D\u0435 \u043C\u0435\u043D\u044C\u0448\u0435 1`);
    }
  });
  for (const entry of leapEntries(structure)) {
    const target = months[entry.month];
    const label = target ? `\xAB${target.name}\xBB` : "?";
    if (!Number.isInteger(entry.month) || !target) {
      problems.push("\u041F\u0440\u0430\u0432\u0438\u043B\u043E \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u0438 \u043F\u0440\u0438\u043F\u0438\u0441\u0430\u043D\u043E \u043D\u0435\u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u044E\u0449\u0435\u043C\u0443 \u043C\u0435\u0441\u044F\u0446\u0443");
      continue;
    }
    for (const [divisor, delta] of entry.rules || []) {
      if (!Number.isInteger(divisor) || divisor < 1 || !Number.isInteger(delta) || delta === 0) {
        problems.push(`${label}: \u043F\u0440\u0430\u0432\u0438\u043B\u043E \xAB\u043A\u0430\u0436\u0434\u044B\u0439 ${divisor}-\u0439 \u0433\u043E\u0434 ${delta > 0 ? "+" : ""}${delta}\xBB \u043D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u043E`);
      }
    }
    const cycle = entry.cycle;
    if (cycle) {
      if (!Number.isInteger(cycle.length) || cycle.length < 1) problems.push(`${label}: \u0434\u043B\u0438\u043D\u0430 \u0446\u0438\u043A\u043B\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u043D\u0435 \u043C\u0435\u043D\u044C\u0448\u0435 1`);
      else if ((cycle.years || []).some((year) => !Number.isInteger(year) || year < 1 || year > cycle.length)) {
        problems.push(`${label}: \u043D\u043E\u043C\u0435\u0440\u0430 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0445 \u043B\u0435\u0442 \u0434\u043E\u043B\u0436\u043D\u044B \u0431\u044B\u0442\u044C \u043E\u0442 1 \u0434\u043E ${cycle.length}`);
      }
    }
    if (!(entry.rules || []).length && !(cycle && (cycle.years || []).length)) {
      problems.push(`${label}: \u043F\u0440\u0430\u0432\u0438\u043B\u043E \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u0438 \u043F\u0443\u0441\u0442\u043E\u0435`);
    }
  }
  return problems;
}
function baseDays(structure) {
  return structure.months.reduce((sum, month) => sum + (month.days || 0), 0);
}
function entryExtra(entry, year) {
  let extra = 0;
  for (const [divisor, delta] of entry.rules || []) {
    if (mod(year, divisor) === 0) extra += delta;
  }
  const cycle = entry.cycle;
  if (cycle && cycle.length > 0 && (cycle.years || []).includes(mod(year - 1, cycle.length) + 1)) extra += 1;
  return extra;
}
function entryExtraBefore(entry, passed) {
  let total = 0;
  for (const [divisor, delta] of entry.rules || []) total += delta * Math.floor(passed / divisor);
  const cycle = entry.cycle;
  if (cycle && cycle.length > 0) {
    const years = cycle.years || [];
    const rest = mod(passed, cycle.length);
    total += Math.floor(passed / cycle.length) * years.length + years.filter((year) => year <= rest).length;
  }
  return total;
}
function extraDays(structure, year) {
  return leapEntries(structure).reduce((sum, entry) => sum + entryExtra(entry, year), 0);
}
function yearLength(structure, year) {
  return baseDays(structure) + extraDays(structure, year);
}
function averageYearLength(structure) {
  let average = baseDays(structure);
  for (const entry of leapEntries(structure)) {
    for (const [divisor, delta] of entry.rules || []) average += delta / divisor;
    if (entry.cycle && entry.cycle.length > 0) average += (entry.cycle.years || []).length / entry.cycle.length;
  }
  return average;
}
function monthLengths(structure, year) {
  const lengths = structure.months.map((month) => month.days || 0);
  for (const entry of leapEntries(structure)) {
    if (lengths[entry.month] !== void 0) lengths[entry.month] += entryExtra(entry, year);
  }
  return lengths;
}
function daysBeforeYear(structure, year) {
  const passed = year - 1;
  let days = passed * baseDays(structure);
  for (const entry of leapEntries(structure)) days += entryExtraBefore(entry, passed);
  return days;
}
function yearOfDay(structure, day) {
  const average = averageYearLength(structure) || 1;
  let year = Math.floor(day / average) + 1;
  while (daysBeforeYear(structure, year) > day) year -= 1;
  while (daysBeforeYear(structure, year + 1) <= day) year += 1;
  return year;
}
function hourOf(structure, { year, month = 1, day = 1, hour = 0 }) {
  const lengths = monthLengths(structure, year);
  let days = daysBeforeYear(structure, year);
  for (let index = 0; index < month - 1; index += 1) days += lengths[index];
  days += day - 1;
  return days * structure.hoursPerDay + hour;
}
function positionOf(structure, hourIndex) {
  const dayIndex = Math.floor(hourIndex / structure.hoursPerDay);
  const hour = hourIndex - dayIndex * structure.hoursPerDay;
  const year = yearOfDay(structure, dayIndex);
  let rest = dayIndex - daysBeforeYear(structure, year);
  const lengths = monthLengths(structure, year);
  let month = 1;
  while (month <= lengths.length && rest >= lengths[month - 1]) {
    rest -= lengths[month - 1];
    month += 1;
  }
  return { year, month, day: rest + 1, hour };
}
function yearFraction(structure, hourIndex) {
  const { year } = positionOf(structure, hourIndex);
  const start = hourOf(structure, { year });
  return { year, fraction: (hourIndex - start) / (yearLength(structure, year) * structure.hoursPerDay) };
}
function hourAtFraction(structure, year, fraction) {
  const start = hourOf(structure, { year });
  const length = yearLength(structure, year) * structure.hoursPerDay;
  return start + Math.min(length - 1, Math.max(0, Math.floor(fraction * length + 1e-9)));
}
function nextMonth(structure, year, month) {
  return month < structure.months.length ? { year, month: month + 1 } : { year: year + 1, month: 1 };
}
function addMonths(structure, year, month, delta) {
  const months = structure.months;
  let position = { year, month };
  const step = delta >= 0 ? 1 : -1;
  for (let left = Math.abs(delta); left > 0; ) {
    if (step > 0) position = position.month < months.length ? { year: position.year, month: position.month + 1 } : { year: position.year + 1, month: 1 };
    else position = position.month > 1 ? { year: position.year, month: position.month - 1 } : { year: position.year - 1, month: months.length };
    if (!months[position.month - 1].leapOnly) left -= 1;
  }
  return position;
}
function monthNumberOf(structure, monthIndex) {
  const month = structure.months[monthIndex - 1];
  if (!month || month.leapOnly) return null;
  return structure.months.slice(0, monthIndex).filter((item) => !item.leapOnly).length;
}
function monthIndexOfNumber(structure, number2) {
  let count = 0;
  for (let index = 0; index < structure.months.length; index += 1) {
    if (structure.months[index].leapOnly) continue;
    count += 1;
    if (count === number2) return index + 1;
  }
  return null;
}
function suggestLeapRules(yearDays, maxCycle = 1e3) {
  const base = Math.floor(yearDays);
  const fraction = yearDays - base;
  const suggestions = [];
  if (fraction < 1e-9) return [{ base, leapYears: 0, cycleLength: 1, years: [], driftPer1000: 0 }];
  let [p0, q0, p1, q1] = [0, 1, 1, 0];
  let x = fraction;
  for (let step = 0; step < 20; step += 1) {
    const a = Math.floor(x);
    const [p, q] = [a * p1 + p0, a * q1 + q0];
    if (q > maxCycle) break;
    if (p > 0) {
      const years = [];
      for (let i = 1; i <= q; i += 1) {
        if (Math.floor(i * p / q) - Math.floor((i - 1) * p / q) === 1) years.push(i);
      }
      suggestions.push({ base, leapYears: p, cycleLength: q, years, driftPer1000: (fraction - p / q) * 1e3 });
    }
    [p0, q0, p1, q1] = [p1, q1, p, q];
    const rest = x - a;
    if (rest < 1e-12) break;
    x = 1 / rest;
  }
  return suggestions;
}

// src/core/time/parse.js
var MARKERS_RU = {
  approx: ["\u043E\u043A.", "\u043E\u043A", "\u043E\u043A\u043E\u043B\u043E"],
  approxSuffix: "?",
  century: ["\u0432.", "\u0432", "\u0432\u0435\u043A"],
  millennium: ["\u0442\u044B\u0441.", "\u0442\u044B\u0441", "\u0442\u044B\u0441\u044F\u0447\u0435\u043B\u0435\u0442\u0438\u0435"],
  decadeSuffix: "-\u0435",
  hourSuffix: "\u0447",
  yearSuffix: ["\u0433.", "\u0433", "\u0433\u043E\u0434"]
};
var DASHES = "-\u2013\u2014";
var ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1e3 };
function romanToInt(text) {
  const upper = String(text).toUpperCase();
  if (!/^[IVXLCDM]+$/.test(upper)) return null;
  let total = 0;
  for (let index = 0; index < upper.length; index += 1) {
    const value = ROMAN[upper[index]];
    const next = ROMAN[upper[index + 1]] || 0;
    total += value < next ? -value : value;
  }
  return total > 0 && intToRoman(total) === upper ? total : null;
}
function intToRoman(number2) {
  const table = [
    [1e3, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"]
  ];
  let rest = number2;
  let out = "";
  for (const [value, letters] of table) {
    while (rest >= value) {
      out += letters;
      rest -= value;
    }
  }
  return out;
}
var escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var alternatives = (words) => [...words].sort((a, b) => b.length - a.length).map(escape).join("|");
function buildPatterns(markers) {
  const approx = new RegExp(`^(?:${alternatives(markers.approx)})\\s*`, "i");
  const yearSuffix = `(?:\\s*(?:${alternatives(markers.yearSuffix)}))?`;
  return {
    approx,
    hour: new RegExp(`^(\\d{1,2})\\.(\\d{1,2})\\.(-?\\d+)${yearSuffix}\\s+(\\d{1,2})(?::00|\\s*${escape(markers.hourSuffix)})$`, "i"),
    day: new RegExp(`^(\\d{1,2})\\.(\\d{1,2})\\.(-?\\d+)${yearSuffix}$`, "i"),
    monthNumber: new RegExp(`^(\\d{1,2})\\.(-?\\d+)${yearSuffix}$`, "i"),
    hourName: new RegExp(`^(\\d{1,2})\\s+([^\\d.]+?)\\s+(-?\\d+)${yearSuffix}\\s+(\\d{1,2})(?::00|\\s*${escape(markers.hourSuffix)})$`, "i"),
    dayName: new RegExp(`^(\\d{1,2})\\s+([^\\d.]+?)\\s+(-?\\d+)${yearSuffix}$`, "i"),
    monthName: new RegExp(`^([^\\d.]+?)\\s+(-?\\d+)${yearSuffix}$`, "i"),
    decade: new RegExp(`^(\\d*0)${escape(markers.decadeSuffix)}$`, "i"),
    century: new RegExp(`^([IVXLCDM]+|\\d+)\\s*(?:${alternatives(markers.century)})$`, "i"),
    millennium: new RegExp(`^([IVXLCDM]+|\\d+)\\s*(?:${alternatives(markers.millennium)})$`, "i"),
    year: new RegExp(`^(-?\\d+)${yearSuffix}$`, "i")
  };
}
var PATTERN_CACHE = /* @__PURE__ */ new Map();
function patternsFor(markers) {
  if (!PATTERN_CACHE.has(markers)) PATTERN_CACHE.set(markers, buildPatterns(markers));
  return PATTERN_CACHE.get(markers);
}
function ordinal(text) {
  return /^\d+$/.test(text) ? Number(text) : romanToInt(text);
}
function parseEdge(text, structure, markers = MARKERS_RU) {
  const patterns = patternsFor(markers);
  let rest = String(text || "").trim().replace(/\s+/g, " ");
  let approx = false;
  const prefix = rest.match(patterns.approx);
  if (prefix) {
    approx = true;
    rest = rest.slice(prefix[0].length);
  }
  if (rest.endsWith(markers.approxSuffix)) {
    approx = true;
    rest = rest.slice(0, -markers.approxSuffix.length).trim();
  }
  if (!rest) return null;
  const byNumber = (number2) => monthIndexOfNumber(structure, number2);
  const byName = (name) => {
    const wanted = name.trim().toLowerCase();
    const index = structure.months.findIndex((month) => month.name.toLowerCase() === wanted);
    return index >= 0 ? index + 1 : null;
  };
  const validDay = (day) => Number.isInteger(day) && day >= 1 && day <= 99;
  const validHour = (hour) => hour >= 0 && hour < structure.hoursPerDay;
  let match;
  if (match = rest.match(patterns.hour)) {
    const [d, m, y, h] = match.slice(1).map(Number);
    const month = byNumber(m);
    if (!month || !validDay(d) || !validHour(h)) return null;
    return { precision: "hour", approx, year: y, month, day: d, hour: h, fromYear: y, toYear: y };
  }
  if (match = rest.match(patterns.day)) {
    const [d, m, y] = match.slice(1).map(Number);
    const month = byNumber(m);
    if (!month || !validDay(d)) return null;
    return { precision: "day", approx, year: y, month, day: d, fromYear: y, toYear: y };
  }
  if (match = rest.match(patterns.monthNumber)) {
    const month = byNumber(Number(match[1]));
    const y = Number(match[2]);
    if (!month) return null;
    return { precision: "month", approx, year: y, month, fromYear: y, toYear: y };
  }
  if (match = rest.match(patterns.hourName)) {
    const month = byName(match[2]);
    const [d, y, h] = [Number(match[1]), Number(match[3]), Number(match[4])];
    if (month && validDay(d) && validHour(h)) return { precision: "hour", approx, year: y, month, day: d, hour: h, fromYear: y, toYear: y };
  }
  if (match = rest.match(patterns.dayName)) {
    const month = byName(match[2]);
    const [d, y] = [Number(match[1]), Number(match[3])];
    if (month && validDay(d)) return { precision: "day", approx, year: y, month, day: d, fromYear: y, toYear: y };
  }
  if (match = rest.match(patterns.monthName)) {
    const month = byName(match[1]);
    if (month) {
      const y = Number(match[2]);
      return { precision: "month", approx, year: y, month, fromYear: y, toYear: y };
    }
  }
  if (match = rest.match(patterns.decade)) {
    const start = Number(match[1]);
    return { precision: "decade", approx, year: start, fromYear: Math.max(1, start), toYear: start + 9 };
  }
  if (match = rest.match(patterns.millennium)) {
    const n = ordinal(match[1]);
    if (!n) return null;
    return { precision: "millennium", approx, year: (n - 1) * 1e3 + 1, fromYear: (n - 1) * 1e3 + 1, toYear: n * 1e3 };
  }
  if (match = rest.match(patterns.century)) {
    const n = ordinal(match[1]);
    if (!n) return null;
    return { precision: "century", approx, year: (n - 1) * 100 + 1, fromYear: (n - 1) * 100 + 1, toYear: n * 100 };
  }
  if (match = rest.match(patterns.year)) {
    const y = Number(match[1]);
    return { precision: "year", approx, year: y, fromYear: y, toYear: y };
  }
  return null;
}
var LEGACY = /^(-?\d+)\s*(?:[-–—]\s*(-?\d+))?/;
function parseDateCell(text, structure, markers = MARKERS_RU) {
  const source = String(text || "").trim();
  if (!source) return null;
  const single = parseEdge(source, structure, markers);
  if (single) return { start: single, end: single, mode: "strict" };
  for (let index = 1; index < source.length - 1; index += 1) {
    if (!DASHES.includes(source[index])) continue;
    if (source.slice(index, index + markers.decadeSuffix.length) === markers.decadeSuffix) continue;
    const left = parseEdge(source.slice(0, index), structure, markers);
    if (!left) continue;
    const right = parseEdge(source.slice(index + 1), structure, markers);
    if (right) return { start: left, end: right, mode: "strict" };
  }
  const legacy = source.match(LEGACY);
  if (!legacy) return null;
  const a = Number(legacy[1]);
  const b = legacy[2] === void 0 ? a : Number(legacy[2]);
  const edge = (y) => ({ precision: "year", approx: false, year: y, fromYear: y, toYear: y });
  const ignored = source.slice(legacy[0].length).trim();
  const result = { start: edge(Math.min(a, b)), end: edge(Math.max(a, b)), mode: "legacy" };
  if (ignored) result.ignored = ignored;
  return result;
}
function hasNonPositiveYears(parsed) {
  return Boolean(parsed) && (parsed.start.fromYear <= 0 || parsed.end.fromYear <= 0);
}

// src/core/time/resolve.js
var DEFAULT_PADDING = Object.freeze({
  hour: 3,
  // hours
  day: 3,
  // days
  month: 1,
  // months
  year: 5,
  // years
  decade: 10,
  // years
  century: 25,
  // years
  millennium: 250
  // years
});
var yearStart = (structure, year) => hourOf(structure, { year });
function unitSpan(structure, edge) {
  switch (edge.precision) {
    case "hour": {
      const start = hourOf(structure, edge);
      return [start, start + 1];
    }
    case "day": {
      const start = hourOf(structure, { year: edge.year, month: edge.month, day: edge.day });
      return [start, start + structure.hoursPerDay];
    }
    case "month": {
      const start = hourOf(structure, { year: edge.year, month: edge.month });
      const next = nextMonth(structure, edge.year, edge.month);
      return [start, hourOf(structure, next)];
    }
    default:
      return [yearStart(structure, edge.fromYear), yearStart(structure, edge.toYear + 1)];
  }
}
function paddedSpan(structure, edge, [start, end], padding) {
  if (!edge.approx) return [start, end];
  const amount = padding[edge.precision] ?? DEFAULT_PADDING[edge.precision];
  switch (edge.precision) {
    case "hour":
      return [start - amount, end + amount];
    case "day":
      return [start - amount * structure.hoursPerDay, end + amount * structure.hoursPerDay];
    case "month": {
      const before = addMonths(structure, edge.year, edge.month, -amount);
      const after = addMonths(structure, edge.year, edge.month, amount + 1);
      return [hourOf(structure, before), hourOf(structure, after)];
    }
    default:
      return [yearStart(structure, edge.fromYear - amount), yearStart(structure, edge.toYear + amount + 1)];
  }
}
function dayExists(structure, edge) {
  if (edge.precision === "month") return monthLengths(structure, edge.year)[edge.month - 1] > 0;
  if (edge.precision !== "day" && edge.precision !== "hour") return true;
  return edge.day <= monthLengths(structure, edge.year)[edge.month - 1];
}
function resolveEdge(structure, edge, padding = DEFAULT_PADDING) {
  if (!edge || !dayExists(structure, edge)) return null;
  const unit = unitSpan(structure, edge);
  let [earliest, latest] = paddedSpan(structure, edge, unit, padding);
  if (unit[0] >= 0) earliest = Math.max(0, earliest);
  return { nominal: unit[0], unitEnd: unit[1], earliest, latest, precision: edge.precision, approx: edge.approx };
}
function resolveDate(structure, parsed, padding = DEFAULT_PADDING) {
  if (!parsed) return null;
  let start = resolveEdge(structure, parsed.start, padding);
  let end = resolveEdge(structure, parsed.end, padding);
  if (!start || !end) return null;
  if (start.nominal > end.nominal) [start, end] = [end, start];
  return { start, end };
}
function checkCauseEffect(cause, effect) {
  if (!cause || !effect) return "ok";
  if (cause.start.nominal <= effect.start.nominal) return "ok";
  return cause.start.earliest >= effect.start.latest ? "violation" : "uncertain";
}
function checkContainment(child, parent) {
  if (!child || !parent) return "ok";
  const startsBefore = child.start.nominal < parent.start.nominal;
  const endsAfter = child.end.unitEnd > parent.end.unitEnd;
  if (!startsBefore && !endsAfter) return "ok";
  const certainBefore = startsBefore && child.start.latest <= parent.start.earliest;
  const certainAfter = endsAfter && child.end.earliest >= parent.end.latest;
  return certainBefore || certainAfter ? "violation" : "uncertain";
}

// src/core/time/calendars.js
function activeCalendar(state) {
  const calendars = state && state.calendars || [];
  return calendars.find((calendar) => calendar.id === state.activeCalendar) || null;
}
function absoluteToEra(calendar, year) {
  if (!calendar) return { eraYear: year, eraKey: "", suffix: "" };
  const forward = calendar.forwardEras || [];
  const sorted = forward.slice().sort((a, b) => b.startYear - a.startYear);
  for (const era of sorted) {
    if (year >= era.startYear) {
      return {
        eraYear: year - era.startYear + (calendar.zeroYear ? 0 : 1),
        eraKey: `fwd-${forward.indexOf(era)}`,
        suffix: era.suffix
      };
    }
  }
  if (calendar.backwardEra && forward.length > 0) {
    const pivot = Math.min(...forward.map((era) => era.startYear));
    return {
      eraYear: calendar.zeroYear ? pivot - year - 1 : pivot - year,
      eraKey: "back",
      suffix: calendar.backwardEra.suffix
    };
  }
  return { eraYear: year, eraKey: "", suffix: "" };
}
function eraToAbsolute(calendar, eraKey, eraYear) {
  if (!calendar || !eraKey) return eraYear;
  const forward = calendar.forwardEras || [];
  if (eraKey === "back" && calendar.backwardEra && forward.length > 0) {
    const pivot = Math.min(...forward.map((era2) => era2.startYear));
    return calendar.zeroYear ? pivot - eraYear - 1 : pivot - eraYear;
  }
  const match = /^fwd-(\d+)$/.exec(eraKey);
  const era = match ? forward[Number(match[1])] : null;
  return era ? era.startYear + eraYear - (calendar.zeroYear ? 0 : 1) : eraYear;
}
function formatEraYear(calendar, year) {
  const info = absoluteToEra(calendar, year);
  return info.eraKey ? `${info.eraYear} ${info.suffix}` : String(year);
}
function eraOptions(calendar) {
  if (!calendar) return [];
  const options = [];
  const forward = calendar.forwardEras || [];
  if (calendar.backwardEra && forward.length > 0) options.push({ key: "back", label: calendar.backwardEra.suffix });
  else if (forward.length > 0) options.push({ key: "", label: "\u0431\u0435\u0437 \u044D\u0440\u044B" });
  forward.forEach((era, index) => options.push({ key: `fwd-${index}`, label: era.suffix }));
  return options;
}
var UNITS = [
  { precision: "millennium", size: 1e3 },
  { precision: "century", size: 100 },
  { precision: "decade", size: 10 }
];
function coarseUnitOf(calendar, fromYear, toYear) {
  const a = absoluteToEra(calendar, fromYear);
  const b = absoluteToEra(calendar, toYear);
  if (a.eraKey !== b.eraKey) return null;
  const low = Math.min(a.eraYear, b.eraYear);
  const high = Math.max(a.eraYear, b.eraYear);
  if (Math.abs(toYear - fromYear) !== high - low) return null;
  const base = calendar && calendar.zeroYear && a.eraKey ? 0 : 1;
  for (const unit of UNITS) {
    if (high - low !== unit.size - 1) continue;
    if (unit.precision === "decade") {
      if (low % 10 === 0 && low > 0) return { precision: "decade", eraYear: low, eraKey: a.eraKey, suffix: a.suffix };
      continue;
    }
    if ((low - base) % unit.size === 0 && low - base >= 0) {
      return { precision: unit.precision, ordinal: (low - base) / unit.size + 1, eraKey: a.eraKey, suffix: a.suffix };
    }
  }
  return null;
}
function coarseUnitSpan(calendar, { precision, ordinal: ordinal2, eraYear, eraKey }) {
  let low;
  let high;
  if (precision === "decade") {
    low = eraYear;
    high = eraYear + 9;
  } else {
    const size = precision === "millennium" ? 1e3 : 100;
    const base = calendar && calendar.zeroYear && eraKey ? 0 : 1;
    low = (ordinal2 - 1) * size + base;
    high = low + size - 1;
  }
  const x = eraToAbsolute(calendar, eraKey, low);
  const y = eraToAbsolute(calendar, eraKey, high);
  return { fromYear: Math.min(x, y), toYear: Math.max(x, y) };
}

// src/core/time/frames.js
var DEFAULT_ANCHOR = { calendarDate: { year: 1, month: 1, day: 1 }, abstractDate: { year: 1, month: 1, day: 1 } };
function dayExists2(structure, date) {
  if (!date || !Number.isInteger(date.year) || !Number.isInteger(date.month) || !Number.isInteger(date.day)) return false;
  const lengths = monthLengths(structure, date.year);
  return date.month >= 1 && date.month <= lengths.length && date.day >= 1 && date.day <= lengths[date.month - 1];
}
function calendarProblems(calendar, planet) {
  if (!calendar || !calendar.structure) return [];
  const name = calendar.name || "\u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C";
  const structure = { ...calendar.structure, hoursPerDay: planet.hoursPerDay };
  const problems = structureProblems(structure).map((problem) => `${name}: ${problem}`);
  if (problems.length > 0) return problems;
  const anchor = calendar.anchor || DEFAULT_ANCHOR;
  if (!dayExists2(structure, anchor.calendarDate)) problems.push(`${name}: \u0432 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0435 \u043D\u0435\u0442 \u0442\u0430\u043A\u043E\u0433\u043E \u0434\u043D\u044F \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F`);
  if (!dayExists2(planet, anchor.abstractDate)) problems.push(`${name}: \u0432 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0435 \u043D\u0435\u0442 \u0442\u0430\u043A\u043E\u0433\u043E \u0434\u043D\u044F \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430`);
  return problems;
}
function calendarFrame(calendar, planet) {
  if (!calendar || !calendar.structure || calendarProblems(calendar, planet).length > 0) {
    return { own: false, structure: planet, offsetHours: 0 };
  }
  const structure = { ...calendar.structure, hoursPerDay: planet.hoursPerDay };
  const anchor = calendar.anchor || DEFAULT_ANCHOR;
  const offsetHours = hourOf(planet, anchor.abstractDate) - hourOf(structure, anchor.calendarDate);
  return { own: true, structure, offsetHours };
}
var toCalendarHour = (frame, hour) => hour - frame.offsetHours;
var toAbstractHour = (frame, hour) => hour + frame.offsetHours;
function unitOfSpan(frame, calendar, a, b) {
  const s = frame.structure;
  if (b - a === 1) return { precision: "hour", ...positionOf(s, a) };
  if (a % s.hoursPerDay !== 0 || b % s.hoursPerDay !== 0) return null;
  if (b - a === s.hoursPerDay) {
    const position = positionOf(s, a);
    return { precision: "day", year: position.year, month: position.month, day: position.day };
  }
  const first = positionOf(s, a);
  const last = positionOf(s, b - 1);
  if (first.day !== 1) return null;
  if (first.year === last.year && first.month === last.month && hourOf(s, nextMonth(s, last.year, last.month)) === b) {
    return { precision: "month", year: first.year, month: first.month };
  }
  if (first.month !== 1 || hourOf(s, { year: last.year + 1 }) !== b) return null;
  if (first.year === last.year) return { precision: "year", year: first.year };
  const coarse = coarseUnitOf(calendar, first.year, last.year);
  return coarse ? { ...coarse, year: first.year } : null;
}

// src/core/time/format.js
var pad2 = (value) => String(value).padStart(2, "0");
function dayMonth(edge, structure, withDay) {
  const number2 = monthNumberOf(structure, edge.month);
  if (number2 !== null) return withDay ? `${pad2(edge.day)}.${pad2(number2)}.` : `${pad2(number2)}.`;
  const name = structure.months[edge.month - 1].name;
  return withDay ? `${edge.day} ${name} ` : `${name} `;
}
function formatEdge(edge, markers = MARKERS_RU, structure = EARTH_STRUCTURE) {
  const prefix = edge.approx ? `${markers.approx[0]} ` : "";
  switch (edge.precision) {
    case "hour":
      return `${prefix}${dayMonth(edge, structure, true)}${edge.year} ${edge.hour}:00`;
    case "day":
      return `${prefix}${dayMonth(edge, structure, true)}${edge.year}`;
    case "month":
      return `${prefix}${dayMonth(edge, structure, false)}${edge.year}`;
    case "decade":
      return `${prefix}${edge.year}${markers.decadeSuffix}`;
    case "century":
      return `${prefix}${intToRoman(Math.ceil(edge.toYear / 100))} ${markers.century[0]}`;
    case "millennium":
      return `${prefix}${intToRoman(Math.ceil(edge.toYear / 1e3))} ${markers.millennium[0]}`;
    default:
      return `${prefix}${edge.year}`;
  }
}
function formatDateCell(parsed, markers = MARKERS_RU, structure = EARTH_STRUCTURE) {
  if (!parsed) return "";
  const start = formatEdge(parsed.start, markers, structure);
  const end = formatEdge(parsed.end, markers, structure);
  return start === end ? start : `${start} \u2013 ${end}`;
}

// src/core/time/display.js
var pad22 = (value) => String(value).padStart(2, "0");
function coarseLabel(unit, markers) {
  const tail = unit.suffix ? ` ${unit.suffix}` : "";
  if (unit.precision === "decade") return `${unit.eraYear}${markers.decadeSuffix}${tail}`;
  const word = unit.precision === "century" ? markers.century[0] : markers.millennium[0];
  return `${intToRoman(unit.ordinal)} ${word}${tail}`;
}
function describeEdge(edge, calendar, markers, structure) {
  const prefix = edge.approx ? `${markers.approx[0]} ` : "";
  if (!calendar) return formatEdge(edge, markers, structure);
  const yearText = formatEraYear(calendar, edge.year);
  const number2 = edge.month ? monthNumberOf(structure, edge.month) : null;
  const name = edge.month ? structure.months[edge.month - 1].name : "";
  const dayMonth2 = number2 !== null ? `${pad22(edge.day)}.${pad22(number2)}.` : `${edge.day} ${name} `;
  const monthOnly = number2 !== null ? `${pad22(number2)}.` : `${name} `;
  switch (edge.precision) {
    case "hour":
      return `${prefix}${dayMonth2}${yearText}, ${edge.hour}:00`;
    case "day":
      return `${prefix}${dayMonth2}${yearText}`;
    case "month":
      return `${prefix}${monthOnly}${yearText}`;
    case "decade":
    case "century":
    case "millennium": {
      const unit = coarseUnitOf(calendar, edge.fromYear, edge.toYear);
      if (unit) return prefix + coarseLabel(unit, markers);
      return `${prefix}${formatEraYear(calendar, edge.fromYear)} \u2013 ${formatEraYear(calendar, edge.toYear)}`;
    }
    default:
      return prefix + yearText;
  }
}
function calendarUnitLabel(unit, calendar, structure, markers) {
  if (unit.precision === "decade" || unit.precision === "century" || unit.precision === "millennium") return coarseLabel(unit, markers);
  const yearText = formatEraYear(calendar, unit.year);
  if (unit.precision === "year") return yearText;
  const number2 = monthNumberOf(structure, unit.month);
  const name = structure.months[unit.month - 1].name;
  if (unit.precision === "month") return number2 !== null ? `${pad22(number2)}.${yearText}` : `${name} ${yearText}`;
  const dayMonth2 = number2 !== null ? `${pad22(unit.day)}.${pad22(number2)}.` : `${unit.day} ${name} `;
  return unit.precision === "hour" ? `${dayMonth2}${yearText}, ${unit.hour}:00` : `${dayMonth2}${yearText}`;
}
function describeInOwnCalendar(parsed, text, planet, calendar, frame, markers) {
  const resolved = resolveDate(planet, parsed);
  if (!resolved) return text;
  const cs = frame.structure;
  const prefix = (approx) => approx ? `${markers.approx[0]} ` : "";
  const a = toCalendarHour(frame, resolved.start.nominal);
  const b = toCalendarHour(frame, resolved.end.unitEnd);
  const whole = unitOfSpan(frame, calendar, a, b);
  if (whole && resolved.start.approx === resolved.end.approx) return prefix(resolved.start.approx) + calendarUnitLabel(whole, calendar, cs, markers);
  const edgeText = (edge) => {
    if (edge.precision === "day" || edge.precision === "hour") {
      const position = positionOf(cs, toCalendarHour(frame, edge.nominal));
      return prefix(edge.approx) + calendarUnitLabel({ precision: edge.precision, ...position }, calendar, cs, markers);
    }
    const ea = toCalendarHour(frame, edge.nominal);
    const eb = toCalendarHour(frame, edge.unitEnd);
    const unit = unitOfSpan(frame, calendar, ea, eb);
    if (unit) return prefix(edge.approx) + calendarUnitLabel(unit, calendar, cs, markers);
    const level = edge.precision === "month" ? "month" : "year";
    const first2 = calendarUnitLabel({ precision: level, ...positionOf(cs, ea) }, calendar, cs, markers);
    const last = calendarUnitLabel({ precision: level, ...positionOf(cs, eb - 1) }, calendar, cs, markers);
    return prefix(edge.approx) + (first2 === last ? first2 : `${first2} \u2013 ${last}`);
  };
  const first = edgeText(resolved.start);
  const second = edgeText(resolved.end);
  return first === second ? first : `${first} \u2013 ${second}`;
}
function describeDate(text, { structure, calendar = null, markers = MARKERS_RU }) {
  const parsed = parseDateCell(text, structure, markers);
  if (!parsed) return text;
  const frame = calendarFrame(calendar, structure);
  if (frame.own) return describeInOwnCalendar(parsed, text, structure, calendar, frame, markers);
  const { start, end } = parsed;
  const yearsOnly = start.precision === "year" && end.precision === "year";
  if (yearsOnly && start.approx === end.approx && start.year !== end.year) {
    const unit = coarseUnitOf(calendar, Math.min(start.year, end.year), Math.max(start.year, end.year));
    if (unit) return (start.approx ? `${markers.approx[0]} ` : "") + coarseLabel(unit, markers);
  }
  if (parsed.mode === "legacy" || yearsOnly && !start.approx && !end.approx) {
    const low = Math.min(start.year, end.year);
    const high = Math.max(start.year, end.year);
    const first2 = formatEraYear(calendar, low);
    return low === high ? first2 : `${first2} \u2013 ${formatEraYear(calendar, high)}`;
  }
  const first = describeEdge(start, calendar, markers, structure);
  const second = describeEdge(end, calendar, markers, structure);
  return first === second ? first : `${first} \u2013 ${second}`;
}

// src/core/dates.js
var COARSE_OR_YEAR = /* @__PURE__ */ new Set(["year", "decade", "century", "millennium"]);
var CACHE_LIMIT = 5e3;
var resolvedCaches = /* @__PURE__ */ new WeakMap();
var checkedStructures = /* @__PURE__ */ new WeakMap();
function structureOf(state) {
  const own = state && state.timeSystem;
  if (!own) return EARTH_STRUCTURE;
  if (!checkedStructures.has(own)) checkedStructures.set(own, structureProblems(own).length === 0);
  return checkedStructures.get(own) ? own : EARTH_STRUCTURE;
}
function fractionalYear(structure, hour) {
  const { year } = positionOf(structure, hour);
  const start = hourOf(structure, { year });
  return year + (hour - start) / (yearLength(structure, year) * structure.hoursPerDay);
}
function resolveDateText(dateText, structure = EARTH_STRUCTURE) {
  if (!resolvedCaches.has(structure)) resolvedCaches.set(structure, /* @__PURE__ */ new Map());
  const resolvedCache = resolvedCaches.get(structure);
  const key = String(dateText);
  if (resolvedCache.has(key)) return resolvedCache.get(key);
  const parsed = parseDateCell(dateText, structure);
  const resolved = parsed ? resolveDate(structure, parsed) : null;
  const value = resolved ? { parsed, resolved } : null;
  if (resolvedCache.size >= CACHE_LIMIT) resolvedCache.clear();
  resolvedCache.set(key, value);
  return value;
}
function parseInterval(dateText, structure = EARTH_STRUCTURE) {
  const value = resolveDateText(dateText, structure);
  if (!value) return null;
  const { start, end } = value.resolved;
  const startYear = fractionalYear(structure, start.nominal);
  const endYear = COARSE_OR_YEAR.has(end.precision) ? fractionalYear(structure, end.unitEnd) - 1 : fractionalYear(structure, end.unitEnd);
  return { start: startYear, end: Math.max(startYear, endYear) };
}
function formatYear(year, calendars, activeId, structure = EARTH_STRUCTURE) {
  if (!calendars || !activeId) return String(year);
  const calendar = calendars.find((c) => c.id === activeId);
  if (!calendar) return String(year);
  const frame = calendarFrame(calendar, structure);
  if (!frame.own || !Number.isInteger(year)) return formatEraYear(calendar, year);
  const calendarYear = positionOf(frame.structure, toCalendarHour(frame, hourOf(structure, { year }))).year;
  return formatEraYear(calendar, calendarYear);
}
function formatDateDisplay(dateStr, calendars, activeId, structure = EARTH_STRUCTURE) {
  const calendar = calendars && activeId ? calendars.find((c) => c.id === activeId) || null : null;
  return describeDate(dateStr, { structure, calendar });
}
function eraOrderProblems(calendar) {
  const eras = calendar && calendar.forwardEras || [];
  const problems = [];
  for (let index = 1; index < eras.length; index += 1) {
    const previous = eras[index - 1];
    const current = eras[index];
    if ((current.startYear || 0) <= (previous.startYear || 0)) {
      problems.push(`${calendar.name}: \xAB${current.name || "\u044D\u0440\u0430"}\xBB \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u043D\u0435 \u043F\u043E\u0437\u0436\u0435 \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0435\u0439 \xAB${previous.name || "\u044D\u0440\u0430"}\xBB`);
    }
  }
  return problems;
}
function chronologySortValue(event, structure = EARTH_STRUCTURE) {
  const interval = parseInterval(event.date, structure);
  return interval ? interval.start : Number.MAX_SAFE_INTEGER;
}

// src/core/words.js
function eventsWord(count) {
  const abs = Math.abs(count) % 100;
  const tail = abs % 10;
  if (abs > 10 && abs < 20) return "\u0441\u043E\u0431\u044B\u0442\u0438\u0439";
  if (tail === 1) return "\u0441\u043E\u0431\u044B\u0442\u0438\u0435";
  if (tail >= 2 && tail <= 4) return "\u0441\u043E\u0431\u044B\u0442\u0438\u044F";
  return "\u0441\u043E\u0431\u044B\u0442\u0438\u0439";
}
function yearsWord(count) {
  const abs = Math.abs(count) % 100;
  const tail = abs % 10;
  if (abs > 10 && abs < 20) return "\u043B\u0435\u0442";
  if (tail === 1) return "\u0433\u043E\u0434";
  if (tail >= 2 && tail <= 4) return "\u0433\u043E\u0434\u0430";
  return "\u043B\u0435\u0442";
}

// src/core/links.js
function descendantsOf(state, rootId) {
  const result = [];
  const queue = [rootId];
  const visited = /* @__PURE__ */ new Set([rootId]);
  while (queue.length > 0) {
    const parentId = queue.shift();
    for (const id of state.order) {
      const event = state.events[id];
      if (event && event.parentId === parentId && !visited.has(id)) {
        visited.add(id);
        result.push(id);
        queue.push(id);
      }
    }
  }
  return result;
}
function ancestorsOf(state, childId) {
  const result = [];
  const visited = /* @__PURE__ */ new Set([childId]);
  let current = state.events[childId];
  while (current && current.parentId && !visited.has(current.parentId)) {
    visited.add(current.parentId);
    result.push(current.parentId);
    current = state.events[current.parentId];
  }
  return result;
}
function wouldCreateCycle(state, childId, parentId) {
  return childId === parentId || descendantsOf(state, childId).includes(parentId);
}
function relationLabel(type, state) {
  if (state) return threadType(state, type).name.toLowerCase();
  if (type === "leads") return "\u0432\u0435\u0434\u0451\u0442 \u043A";
  return "\u043F\u0435\u0440\u0435\u0441\u043C\u0430\u0442\u0440\u0438\u0432\u0430\u0442\u044C \u0432\u043C\u0435\u0441\u0442\u0435";
}

// src/core/warnings.js
var yearsText = (n) => `${Math.round(n)} ${yearsWord(Math.round(n))}`;
var COARSE = /* @__PURE__ */ new Set(["decade", "century", "millennium"]);
function eventYears(event, structure) {
  const value = event ? resolveDateText(event.date, structure) : null;
  if (!value) return null;
  const { start, end } = value.resolved;
  if (COARSE.has(start.precision) || COARSE.has(end.precision)) return null;
  const interval = parseInterval(event.date, structure);
  if (!interval) return null;
  return Math.max(interval.start, interval.end) - Math.min(interval.start, interval.end);
}
function addWarning(state, id, code, text) {
  if (!state.events[id]) return;
  if (!state.warnings[id]) state.warnings[id] = [];
  const duplicate = state.warnings[id].some(
    (warning) => warningCode(warning) === code && warningText(warning) === text
  );
  if (!duplicate) state.warnings[id].push(makeWarning(code, text));
}
function propagateImpact(state, changedIds) {
  for (const changedId of changedIds) {
    const changed = state.events[changedId];
    if (!changed) continue;
    for (const ancestorId of ancestorsOf(state, changedId)) {
      addWarning(state, ancestorId, "impact.nested-changed", `\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0432\u043B\u043E\u0436\u0435\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${changed.title}`);
    }
    for (const descendantId of descendantsOf(state, changedId)) {
      addWarning(state, descendantId, "impact.parent-changed", `\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0440\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${changed.title}`);
    }
    for (const relation of changed.relations || []) {
      if (state.events[relation.to]) {
        addWarning(state, relation.to, "impact.relation-changed", `\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0441\u0432\u044F\u0437\u0430\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${changed.title}`);
      }
    }
    for (const candidate of Object.values(state.events)) {
      if ((candidate.relations || []).some((relation) => relation.to === changedId)) {
        addWarning(state, candidate.id, "impact.relation-changed", `\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0441\u0432\u044F\u0437\u0430\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${changed.title}`);
      }
    }
  }
}
function legacyFormalWarningText(message) {
  const text = String(message || "");
  return text.startsWith("\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0432\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0433\u0440\u0430\u043D\u0438\u0446\u044B") || text.includes("\u0432\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0432\u0440\u0435\u043C\u0435\u043D\u043D\u044B\u0435 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \u043F\u0440\u043E\u0446\u0435\u0441\u0441\u0430") || text.startsWith("\u041D\u0430\u0440\u0443\u0448\u0435\u043D\u0430 \u0441\u0432\u044F\u0437\u044C:") || text.startsWith("\u041D\u0430\u0440\u0443\u0448\u0435\u043D\u0430 \u0441\u0432\u044F\u0437\u044C \u0441") || text.startsWith("\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0434\u043E\u043B\u0436\u043D\u043E \u043D\u0430\u0445\u043E\u0434\u0438\u0442\u044C\u0441\u044F \u0432\u043D\u0443\u0442\u0440\u0438") || text.endsWith("\u0432\u044B\u0448\u043B\u043E \u0437\u0430 \u0432\u0440\u0435\u043C\u0435\u043D\u043D\u044B\u0435 \u0433\u0440\u0430\u043D\u0438\u0446\u044B");
}
function makeWarning(code, text) {
  return { code, text };
}
function warningText(warning) {
  if (warning && typeof warning === "object") return String(warning.text || "");
  return String(warning || "");
}
function warningCode(warning) {
  if (warning && typeof warning === "object" && warning.code) return String(warning.code);
  return legacyFormalWarningText(warning) ? "formal.legacy" : "impact.legacy";
}
function isFormalWarning(warning) {
  return warningCode(warning).startsWith("formal.");
}
function isSoftWarning(warning) {
  return warningCode(warning).startsWith("formal.soft.");
}
function isViolationWarning(warning) {
  return isFormalWarning(warning) && !isSoftWarning(warning);
}
function clearFormalWarnings(state) {
  for (const [id, warnings] of Object.entries(state.warnings || {})) {
    const remaining = (warnings || []).filter((warning) => !isFormalWarning(warning));
    if (remaining.length > 0) state.warnings[id] = remaining;
    else delete state.warnings[id];
  }
}
function validateTemporalRules(state, options = {}) {
  const ordered = orderTypeIds(state);
  clearFormalWarnings(state);
  const structure = structureOf(state);
  const maxYears = Number.isFinite(options.maxEventYears) && options.maxEventYears > 0 ? options.maxEventYears : MAX_EVENT_YEARS;
  const resolved = (event) => {
    const value = event ? resolveDateText(event.date, structure) : null;
    return value ? value.resolved : null;
  };
  for (const event of Object.values(state.events)) {
    const own = resolved(event);
    if (!own) {
      const raw = String(event.date || "").trim();
      addWarning(state, event.id, "formal.date-unparsed", raw ? `\u0414\u0430\u0442\u0430 \xAB${raw}\xBB \u043D\u0435 \u0440\u0430\u0437\u043E\u0431\u0440\u0430\u043D\u0430: \u043D\u0443\u0436\u0435\u043D \u0433\u043E\u0434, \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u043B\u0435\u0442 \u0438\u043B\u0438 \u0434\u0430\u0442\u0430 \u0432\u0438\u0434\u0430 12.05.300, \xAB\u043E\u043A. 300\xBB, \xABIII \u0432.\xBB. \u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0443\u0445\u043E\u0434\u0438\u0442 \u0432 \u043A\u043E\u043D\u0435\u0446 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438.` : "\u0414\u0430\u0442\u0430 \u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D\u0430: \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u0443\u0445\u043E\u0434\u0438\u0442 \u0432 \u043A\u043E\u043D\u0435\u0446 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438.");
    }
    const parsedOwn = resolveDateText(event.date, structure);
    if (parsedOwn && hasNonPositiveYears(parsedOwn.parsed)) {
      addWarning(state, event.id, "formal.year-before-one", "\u0414\u0430\u0442\u0430 \u0440\u0430\u043D\u044C\u0448\u0435 \u0433\u043E\u0434\u0430 1 \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430: \u043D\u0443\u043B\u0435\u0432\u043E\u0433\u043E \u0438 \u043E\u0442\u0440\u0438\u0446\u0430\u0442\u0435\u043B\u044C\u043D\u044B\u0445 \u043B\u0435\u0442 \u043D\u0435\u0442. \u0421\u0434\u0432\u0438\u043D\u044C\u0442\u0435 \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430 \u0438\u043B\u0438 \u0438\u0441\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0434\u0430\u0442\u0443.");
    }
    if (own && event.kind !== "period") {
      const years = eventYears(event, structure);
      if (years !== null && years > maxYears + 1e-9) {
        addWarning(state, event.id, "formal.event-too-long", `\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0434\u043B\u0438\u0442\u0441\u044F ${yearsText(years)} \u2014 \u0431\u043E\u043B\u044C\u0448\u0435 ${maxYears}. \u0422\u0430\u043A\u043E\u0435 \u0434\u043B\u0438\u043D\u043D\u043E\u0435 \u2014 \u044D\u0442\u043E \u043F\u0435\u0440\u0438\u043E\u0434: \u043F\u0435\u0440\u0435\u0432\u0435\u0434\u0438\u0442\u0435 \u0437\u0430\u043F\u0438\u0441\u044C \u0432 \u043F\u0435\u0440\u0438\u043E\u0434.`);
      }
    }
    if (event.parentId && state.events[event.parentId]) {
      const parentEvent = state.events[event.parentId];
      const verdict = checkContainment(own, resolved(parentEvent));
      if (verdict === "violation") {
        addWarning(state, event.id, "formal.child-outside-parent", `\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0432\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \xAB${parentEvent.title}\xBB`);
        addWarning(state, event.parentId, "formal.parent-child-outside", `\xAB${event.title}\xBB \u0432\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0432\u0440\u0435\u043C\u0435\u043D\u043D\u044B\u0435 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \u043F\u0440\u043E\u0446\u0435\u0441\u0441\u0430`);
      } else if (verdict === "uncertain") {
        addWarning(state, event.id, "formal.soft.child-outside-parent", `\u0421\u043E\u0431\u044B\u0442\u0438\u0435, \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u0432\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \xAB${parentEvent.title}\xBB: \u0434\u0430\u0442\u044B \u043F\u0440\u0438\u0431\u043B\u0438\u0437\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0435`);
        addWarning(state, event.parentId, "formal.soft.parent-child-outside", `\xAB${event.title}\xBB, \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u0432\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0432\u0440\u0435\u043C\u0435\u043D\u043D\u044B\u0435 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \u043F\u0440\u043E\u0446\u0435\u0441\u0441\u0430`);
      }
    }
    for (const relation of event.relations || []) {
      const target = state.events[relation.to];
      if (!target || !ordered.has(relation.type)) continue;
      const verdict = checkCauseEffect(own, resolved(target));
      if (verdict === "violation") {
        addWarning(state, event.id, "formal.cause-after-effect", `\u041D\u0430\u0440\u0443\u0448\u0435\u043D\u0430 \u0441\u0432\u044F\u0437\u044C: \u043F\u0440\u0438\u0447\u0438\u043D\u0430 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u043F\u043E\u0437\u0436\u0435 \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u044F \xAB${target.title}\xBB`);
        addWarning(state, target.id, "formal.relation-broken", `\u041D\u0430\u0440\u0443\u0448\u0435\u043D\u0430 \u0441\u0432\u044F\u0437\u044C \u0441 \xAB${event.title}\xBB`);
      } else if (verdict === "uncertain") {
        addWarning(state, event.id, "formal.soft.cause-after-effect", `\u041F\u043E\u0440\u044F\u0434\u043E\u043A \u043D\u0435 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0451\u043D: \u043F\u0440\u0438\u0447\u0438\u043D\u0430, \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u043F\u043E\u0437\u0436\u0435 \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u044F \xAB${target.title}\xBB`);
        addWarning(state, target.id, "formal.soft.relation-uncertain", `\u041F\u043E\u0440\u044F\u0434\u043E\u043A \u0441\u043E \xAB${event.title}\xBB \u043D\u0435 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0451\u043D: \u0434\u0430\u0442\u044B \u043F\u0440\u0438\u0431\u043B\u0438\u0437\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0435`);
      }
    }
  }
}

// src/core/migrations.js
function migrateRelationTypesV2(state) {
  if (!state || state.migrations?.simplifiedRelationTypesV2) return false;
  let changed = false;
  for (const event of Object.values(state.events || {})) {
    for (const relation of event.relations || []) {
      if (relation.type === "continues" || relation.type === "before") {
        relation.type = "leads";
        changed = true;
      } else if (relation.type === "inside") {
        relation.type = "review";
        changed = true;
      }
    }
  }
  state.migrations = { ...state.migrations || {}, simplifiedRelationTypesV2: true };
  return changed;
}
function migrateRegionListV4(state) {
  if (!state || Array.isArray(state.regions) || state.migrations?.regionAsTagV5) return false;
  state.regions = [];
  syncRegionsFromEvents(state);
  return true;
}
function migrateWarningObjectsV3(state) {
  if (!state || state.migrations?.warningObjectsV3) return false;
  for (const [id, items] of Object.entries(state.warnings || {})) {
    if (!Array.isArray(items)) {
      delete state.warnings[id];
      continue;
    }
    state.warnings[id] = items.map((item) => item && typeof item === "object" && item.code ? item : makeWarning(warningCode(item), warningText(item)));
  }
  state.migrations = { ...state.migrations || {}, warningObjectsV3: true };
  return true;
}
function migrateRegionToTagsV5(state, regionColumn = "\u0420\u0435\u0433\u0438\u043E\u043D") {
  if (!state || state.migrations?.regionAsTagV5) return false;
  const name = String(regionColumn || "\u0420\u0435\u0433\u0438\u043E\u043D");
  if (!Array.isArray(state.tagGroups)) state.tagGroups = [];
  const style = state.regionStyle || {};
  const regions = Array.isArray(state.regions) ? state.regions : [];
  const used = /* @__PURE__ */ new Set();
  for (const event of Object.values(state.events || {})) {
    const before = eventSignature(event);
    const values = splitRegionCell(event.region);
    if (!event.tags || typeof event.tags !== "object") event.tags = {};
    if (values.length) {
      event.tags = { [name]: values.join(", "), ...event.tags };
      values.forEach((v) => used.add(v));
    }
    delete event.region;
    if (event.sourceSignature && event.sourceSignature === before) event.sourceSignature = eventSignature(event);
  }
  let group = state.tagGroups.find((g) => g.name === name);
  if (!group) {
    group = { name, color: style.color || "#378add", mainFirst: true, graphMode: "copy", visible: style.visible !== false };
    state.tagGroups.unshift(group);
  }
  const notes = {};
  for (const r of regions) if (r.notePath) notes[r.name] = r.notePath;
  if (Object.keys(notes).length) group.notes = { ...group.notes || {}, ...notes };
  const declared = regions.map((r) => r.name).filter((n) => !used.has(n));
  if (declared.length) group.declared = [.../* @__PURE__ */ new Set([...group.declared || [], ...declared])];
  const board = state.board;
  if (board && typeof board === "object") {
    if (!board.groupBy || board.groupBy === "__region") board.groupBy = name;
    if (board.y && Object.keys(board.y).length) {
      board.yBy = board.yBy || {};
      board.yBy[name] = { ...board.y, ...board.yBy[name] || {} };
    }
    board.y = {};
    if (board.laneOrder && board.laneOrder.__region) {
      board.laneOrder[name] = board.laneOrder.__region;
      delete board.laneOrder.__region;
    }
  }
  state.legacyRegions = regions;
  delete state.regions;
  delete state.regionStyle;
  state.migrations = { ...state.migrations || {}, regionAsTagV5: true };
  return true;
}

// src/ui/ChronologyEditorView.js
var import_obsidian10 = require("obsidian");

// src/ui/TimeSystemModal.js
var import_obsidian4 = require("obsidian");

// src/core/time/restructure.js
var FINE = /* @__PURE__ */ new Set(["month", "day", "hour"]);
function moveEdge(edge, from, to) {
  if (!FINE.has(edge.precision)) return edge;
  const resolved = resolveEdge(from, { ...edge, approx: false });
  if (!resolved) return null;
  const { fraction } = yearFraction(from, resolved.nominal);
  const position = positionOf(to, hourAtFraction(to, edge.year, fraction));
  const moved = { ...edge, year: edge.year, fromYear: edge.year, toYear: edge.year, month: position.month };
  if (edge.precision === "month") {
    delete moved.day;
    delete moved.hour;
  } else {
    moved.day = position.day;
    if (edge.precision === "hour") moved.hour = position.hour;
    else delete moved.hour;
  }
  return moved;
}
function hasFineEdge(text, structure, markers = MARKERS_RU) {
  const parsed = parseDateCell(text, structure, markers);
  return Boolean(parsed && parsed.mode === "strict" && (FINE.has(parsed.start.precision) || FINE.has(parsed.end.precision)));
}
function rewriteDate(text, from, to, markers = MARKERS_RU) {
  if (!hasFineEdge(text, from, markers)) return text;
  const parsed = parseDateCell(text, from, markers);
  const start = moveEdge(parsed.start, from, to);
  const end = parsed.end === parsed.start ? start : moveEdge(parsed.end, from, to);
  if (!start || !end) return text;
  return formatDateCell({ start, end }, markers, to);
}

// src/ui/CalendarEditorModal.js
var import_obsidian = require("obsidian");
var CalendarEditorModal = class extends import_obsidian.Modal {
  constructor(app, state, plugin, sourcePath, onSave) {
    super(app);
    this.state = state;
    this.plugin = plugin;
    this.sourcePath = sourcePath;
    this.onSave = onSave;
  }
  onOpen() {
    if (!this.state.calendars) this.state.calendars = [];
    this.contentEl.createEl("h3", { text: "\u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0438" });
    this.listEl = this.contentEl.createDiv();
    this.renderList();
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    actions.createEl("button", { text: "+ \u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C", cls: "chronology-button" }).addEventListener("click", () => {
      this.state.calendars.push({
        id: "cal-" + Date.now(),
        name: "\u041D\u043E\u0432\u044B\u0439 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C",
        zeroYear: false,
        backwardEra: null,
        forwardEras: [{ name: "\u041D\u043E\u0432\u0430\u044F \u044D\u0440\u0430", suffix: "\u043D.\u044D.", startYear: 1 }]
      });
      this.renderList();
    });
    actions.createEl("button", { text: "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C", cls: "chronology-button" }).addEventListener("click", async () => {
      const problems = this.state.calendars.flatMap(eraOrderProblems);
      if (problems.length > 0) {
        new import_obsidian.Notice(`\u042D\u0440\u044B \u0438\u0434\u0443\u0442 \u043D\u0435 \u043F\u043E \u0432\u043E\u0437\u0440\u0430\u0441\u0442\u0430\u043D\u0438\u044E, \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E.
${problems.join("\n")}`);
        return;
      }
      await this.plugin.writeState(this.sourcePath, this.state);
      this.close();
      this.onSave();
    });
  }
  renderList() {
    this.listEl.empty();
    for (const cal of this.state.calendars) {
      const card = this.listEl.createDiv({ cls: "chronology-calendar-card" });
      const head = card.createDiv({ cls: "chronology-calendar-card-head" });
      const nameInput = head.createEl("input", { type: "text", cls: "chronology-cell-input", value: cal.name });
      nameInput.style.fontWeight = "bold";
      nameInput.style.flex = "1";
      nameInput.addEventListener("input", () => {
        cal.name = nameInput.value;
      });
      const removeBtn = head.createEl("button", { text: "\xD7", cls: "chronology-editor-remove" });
      removeBtn.addEventListener("click", () => {
        this.state.calendars = this.state.calendars.filter((c) => c.id !== cal.id);
        if (this.state.activeCalendar === cal.id) this.state.activeCalendar = null;
        this.renderList();
      });
      const zeroRow = card.createDiv({ cls: "chronology-calendar-option" });
      const zeroCb = zeroRow.createEl("input", { type: "checkbox" });
      zeroCb.checked = !!cal.zeroYear;
      zeroCb.addEventListener("change", () => {
        cal.zeroYear = zeroCb.checked;
      });
      zeroRow.createEl("label", { text: "\u042D\u0440\u044B \u043D\u0430\u0447\u0438\u043D\u0430\u044E\u0442\u0441\u044F \u0441 \u043D\u0443\u043B\u0435\u0432\u043E\u0433\u043E \u0433\u043E\u0434\u0430" });
      card.createEl("div", { text: "\u041E\u0431\u0440\u0430\u0442\u043D\u0430\u044F \u044D\u0440\u0430 (\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E)", cls: "chronology-calendar-section-label" });
      if (cal.backwardEra) {
        const bRow = card.createDiv({ cls: "chronology-calendar-era-row" });
        const bName = bRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: cal.backwardEra.name || "" });
        bName.placeholder = "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435";
        bName.addEventListener("input", () => {
          cal.backwardEra.name = bName.value;
        });
        const bSuf = bRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: cal.backwardEra.suffix || "" });
        bSuf.placeholder = "\u0421\u0443\u0444\u0444\u0438\u043A\u0441";
        bSuf.style.width = "80px";
        bSuf.addEventListener("input", () => {
          cal.backwardEra.suffix = bSuf.value;
        });
        bRow.createEl("button", { text: "\xD7", cls: "chronology-editor-remove" }).addEventListener("click", () => {
          cal.backwardEra = null;
          this.renderList();
        });
      } else {
        card.createEl("button", { text: "+ \u041E\u0431\u0440\u0430\u0442\u043D\u0430\u044F \u044D\u0440\u0430", cls: "chronology-button" }).addEventListener("click", () => {
          cal.backwardEra = { name: "\u0414\u043E \u044D\u043F\u043E\u0445\u0438", suffix: "\u0434\u043E \u044D." };
          this.renderList();
        });
      }
      card.createEl("div", { text: "\u041F\u0440\u044F\u043C\u044B\u0435 \u044D\u0440\u044B", cls: "chronology-calendar-section-label" });
      for (let ei = 0; ei < (cal.forwardEras || []).length; ei += 1) {
        const era = cal.forwardEras[ei];
        const next = cal.forwardEras[ei + 1];
        const span2 = next ? (next.startYear || 0) - (era.startYear || 0) : null;
        const broken = span2 !== null && span2 <= 0;
        const eRow = card.createDiv({ cls: `chronology-calendar-era-row${broken ? " is-conflict" : ""}` });
        const handle = eRow.createSpan({ cls: "chronology-drag-handle chronology-era-drag", text: "\u283F" });
        handle.setAttr("draggable", "true");
        handle.setAttr("title", "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u044C \u044D\u0440\u0443");
        handle.addEventListener("dragstart", (dragEvent) => {
          this.dragEra = { calendarId: cal.id, index: ei };
          dragEvent.dataTransfer.effectAllowed = "move";
          dragEvent.dataTransfer.setData("text/plain", String(ei));
          eRow.addClass("is-dragging-row");
        });
        handle.addEventListener("dragend", () => {
          eRow.removeClass("is-dragging-row");
          this.dragEra = null;
        });
        eRow.addEventListener("dragover", (dragEvent) => {
          if (!this.dragEra || this.dragEra.calendarId !== cal.id) return;
          dragEvent.preventDefault();
          eRow.addClass("is-drop-target");
        });
        eRow.addEventListener("dragleave", () => eRow.removeClass("is-drop-target"));
        eRow.addEventListener("drop", (dropEvent) => {
          dropEvent.preventDefault();
          eRow.removeClass("is-drop-target");
          if (!this.dragEra || this.dragEra.calendarId !== cal.id) return;
          const from = this.dragEra.index;
          this.dragEra = null;
          if (from === ei) return;
          const [moved] = cal.forwardEras.splice(from, 1);
          cal.forwardEras.splice(ei, 0, moved);
          this.renderList();
        });
        const eName = eRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: era.name || "" });
        eName.placeholder = "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435";
        eName.addEventListener("input", () => {
          era.name = eName.value;
        });
        const eSuf = eRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: era.suffix || "" });
        eSuf.placeholder = "\u0421\u0443\u0444\u0444\u0438\u043A\u0441";
        eSuf.style.width = "80px";
        eSuf.addEventListener("input", () => {
          era.suffix = eSuf.value;
        });
        const eStart = eRow.createEl("input", { type: "number", cls: "chronology-cell-input", value: String(era.startYear || 0) });
        eStart.placeholder = "\u041D\u0430\u0447\u0430\u043B\u043E";
        eStart.style.width = "80px";
        eStart.addEventListener("input", () => {
          era.startYear = parseInt(eStart.value, 10) || 0;
        });
        eStart.addEventListener("blur", () => this.renderList());
        const lengthEl = eRow.createSpan({ cls: `chronology-era-length${broken ? " is-conflict" : ""}` });
        if (span2 !== null) lengthEl.setText(broken ? "\u043A\u043E\u043D\u0444\u043B\u0438\u043A\u0442 \u0434\u0430\u0442" : `${span2} ${yearsWord(span2)}`);
        eRow.createEl("button", { text: "\xD7", cls: "chronology-editor-remove" }).addEventListener("click", () => {
          cal.forwardEras.splice(ei, 1);
          this.renderList();
        });
      }
      card.createEl("button", { text: "+ \u042D\u0440\u0430", cls: "chronology-button" }).addEventListener("click", () => {
        if (!cal.forwardEras) cal.forwardEras = [];
        const lastEnd = cal.forwardEras.length > 0 ? cal.forwardEras[cal.forwardEras.length - 1].startYear + 500 : 1;
        cal.forwardEras.push({ name: "\u041D\u043E\u0432\u0430\u044F \u044D\u0440\u0430", suffix: "\u044D.", startYear: lastEnd });
        this.renderList();
      });
      if (this.renderExtra) this.renderExtra(card, cal);
    }
    if (this.state.calendars.length === 0) {
      this.listEl.createEl("p", { text: "\u041D\u0435\u0442 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0435\u0439. \u0414\u0430\u0442\u044B \u043E\u0442\u043E\u0431\u0440\u0430\u0436\u0430\u044E\u0442\u0441\u044F \u043A\u0430\u043A \u0430\u0431\u0441\u043E\u043B\u044E\u0442\u043D\u044B\u0435 \u0447\u0438\u0441\u043B\u0430.", cls: "setting-item-description" });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
function renderCalendarsInto(host, holder, renderExtra = null) {
  if (!holder.calendars) holder.calendars = [];
  const context = {
    listEl: host,
    state: holder,
    dragEra: null,
    renderExtra,
    renderList() {
      CalendarEditorModal.prototype.renderList.call(this);
    }
  };
  context.renderList();
  return context;
}

// src/ui/modals.js
var import_obsidian2 = require("obsidian");
var EventSuggestModal = class extends import_obsidian2.FuzzySuggestModal {
  constructor(app, events, onChoose, placeholder = "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435\u2026") {
    super(app);
    this.events = events;
    this.onChoose = onChoose;
    this.setPlaceholder(placeholder);
  }
  getItems() {
    return this.events;
  }
  getItemText(event) {
    return `${event.kind === "period" ? "\u041F\u0435\u0440\u0438\u043E\u0434 \xB7 " : ""}${event.date} \u2014 ${event.title}`;
  }
  onChooseItem(event) {
    this.onChoose(event);
  }
};
var RelationTypeModal = class extends import_obsidian2.Modal {
  constructor(app, onChoose, types = null) {
    super(app);
    this.onChoose = onChoose;
    this.types = types;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: "\u0427\u0442\u043E \u0434\u043E\u043B\u0436\u043D\u0430 \u043E\u0437\u043D\u0430\u0447\u0430\u0442\u044C \u0441\u0432\u044F\u0437\u044C?" });
    const choices = this.types ? [...this.types.map((t) => [t.id, t.name]), ["part", "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0447\u0430\u0441\u0442\u044C\u044E (\u0432\u043B\u043E\u0436\u0438\u0442\u044C)"]] : [["leads", "\u0412\u0435\u0434\u0451\u0442 \u043A \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u043C\u0443 \u0441\u043E\u0431\u044B\u0442\u0438\u044E"], ["review", "\u041F\u0435\u0440\u0435\u0441\u043C\u0430\u0442\u0440\u0438\u0432\u0430\u0442\u044C \u0432\u043C\u0435\u0441\u0442\u0435"], ["part", "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0447\u0430\u0441\u0442\u044C\u044E (\u0432\u043B\u043E\u0436\u0438\u0442\u044C)"]];
    for (const [value, label] of choices) {
      const button = this.contentEl.createEl("button", { text: label, cls: "chronology-modal-choice" });
      button.addEventListener("click", () => {
        this.close();
        this.onChoose(value);
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ConfirmDeleteModal = class extends import_obsidian2.Modal {
  constructor(app, event, childCount, onConfirm) {
    super(app);
    this.event = event;
    this.childCount = childCount;
    this.onConfirm = onConfirm;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: `\u0423\u0434\u0430\u043B\u0438\u0442\u044C \xAB${this.event.title}\xBB?` });
    this.contentEl.createEl("p", {
      text: this.childCount > 0 ? `\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u043E. \u0415\u0433\u043E \u0447\u0430\u0441\u0442\u0435\u0439: ${this.childCount}; \u043E\u043D\u0438 \u043E\u0441\u0442\u0430\u043D\u0443\u0442\u0441\u044F \u0438 \u043F\u043E\u0434\u043D\u0438\u043C\u0443\u0442\u0441\u044F \u043D\u0430 \u0443\u0440\u043E\u0432\u0435\u043D\u044C \u0432\u044B\u0448\u0435.` : "\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u043E \u0438\u0437 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430 \u0438 \u0438\u0437 Markdown \u043F\u0440\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0438."
    });
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    const cancel = actions.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", cls: "chronology-button" });
    cancel.addEventListener("click", () => this.close());
    const remove = actions.createEl("button", { text: "\u0423\u0434\u0430\u043B\u0438\u0442\u044C", cls: "chronology-button chronology-delete-confirm" });
    remove.addEventListener("click", () => {
      this.close();
      this.onConfirm();
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
var NoteSuggestModal = class extends import_obsidian2.FuzzySuggestModal {
  constructor(app, onChoose) {
    super(app);
    this.onChoose = onChoose;
    this.setPlaceholder("\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0437\u0430\u043C\u0435\u0442\u043A\u0443\u2026");
  }
  getItems() {
    return this.app.vault.getMarkdownFiles();
  }
  getItemText(file) {
    return file.path;
  }
  onChooseItem(file) {
    this.onChoose(file);
  }
};
var SimpleConfirmModal = class extends import_obsidian2.Modal {
  constructor(app, title, message, confirmText, onConfirm) {
    super(app);
    this.titleText = title;
    this.message = message;
    this.confirmText = confirmText;
    this.onConfirm = onConfirm;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: this.titleText });
    this.contentEl.createEl("p", { text: this.message });
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    actions.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", cls: "chronology-button" }).addEventListener("click", () => this.close());
    actions.createEl("button", { text: this.confirmText, cls: "chronology-button" }).addEventListener("click", () => {
      this.close();
      this.onConfirm();
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
var CreateChronologyModal = class extends import_obsidian2.Modal {
  constructor(app, onConfirm) {
    super(app);
    this.onConfirm = onConfirm;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E" });
    this.contentEl.createEl("p", { text: "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u043F\u0443\u0442\u044C \u043A \u043D\u043E\u0432\u043E\u043C\u0443 Markdown-\u0444\u0430\u0439\u043B\u0443 \u0432\u043D\u0443\u0442\u0440\u0438 vault." });
    const input = this.contentEl.createEl("input", { type: "text", value: "Chronology.md" });
    input.style.width = "100%";
    input.style.marginBottom = "12px";
    input.addClass("chronology-cell-input");
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    const cancel = actions.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", cls: "chronology-button" });
    cancel.addEventListener("click", () => this.close());
    const create = actions.createEl("button", { text: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C", cls: "chronology-button" });
    create.addEventListener("click", () => {
      const val = input.value.trim();
      if (val) {
        this.close();
        this.onConfirm(val);
      }
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const val = input.value.trim();
        if (val) {
          this.close();
          this.onConfirm(val);
        }
      }
    });
    setTimeout(() => input.select(), 50);
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ChronologyPickModal = class extends import_obsidian2.FuzzySuggestModal {
  constructor(app, paths, onChoose) {
    super(app);
    this.paths = paths;
    this.onChoose = onChoose;
    this.setPlaceholder("\u041A\u0430\u043A\u0443\u044E \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E \u043E\u0442\u043A\u0440\u044B\u0442\u044C");
  }
  getItems() {
    return this.paths;
  }
  getItemText(path) {
    return path.replace(/\.md$/i, "");
  }
  onChooseItem(path) {
    this.onChoose(path);
  }
};

// src/ui/ShiftCountModal.js
var import_obsidian3 = require("obsidian");

// src/core/time/shift.js
var LEGACY_LEAD = /^(-?\d+)\s*(?:[-–—]\s*(-?\d+))?/;
var COARSE_STEP = { decade: 10, century: 100, millennium: 1e3 };
var YEAR_ONLY = /^\s*(?:(?:ок\.?|около)\s+)?\d+\s*\??\s*(?:[-–—]\s*(?:(?:ок\.?|около)\s+)?\d+\s*\??\s*)?$/i;
function shiftDateText(text, delta, structure = EARTH_STRUCTURE, markers = MARKERS_RU) {
  const source = String(text || "");
  if (!source.trim()) return { text: source, status: "same" };
  if (!delta) return { text: source, status: "same" };
  const parsed = parseDateCell(source, structure, markers);
  if (!parsed) return { text: source, status: "skipped", note: "\u0434\u0430\u0442\u0430 \u043D\u0435 \u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F" };
  if (parsed.start.fromYear + delta < 1 || parsed.end.fromYear + delta < 1) {
    return { text: source, status: "invalid", note: "\u0433\u043E\u0434 \u0441\u0442\u0430\u043B \u0431\u044B \u043C\u0435\u043D\u044C\u0448\u0435 1" };
  }
  const shiftNumbers = (part) => part.replace(/\d+/g, (digits) => {
    const value = String(Number(digits) + delta);
    return digits.length > value.length && digits.startsWith("0") ? value.padStart(digits.length, "0") : value;
  });
  if (YEAR_ONLY.test(source)) return { text: shiftNumbers(source), status: "shifted" };
  if (parsed.mode === "legacy") {
    const lead = source.trim().match(LEGACY_LEAD)[0];
    const at = source.indexOf(lead);
    return { text: source.slice(0, at) + shiftNumbers(lead) + source.slice(at + lead.length), status: "shifted" };
  }
  let status = "shifted";
  let note;
  const moveEdge2 = (edge, side) => {
    const step = COARSE_STEP[edge.precision];
    if (step) {
      if (delta % step === 0) {
        return { ...edge, year: edge.year + delta, fromYear: edge.fromYear + delta, toYear: edge.toYear + delta };
      }
      status = "converted";
      note = "\u0432\u0435\u043A, \u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u0435 \u0438\u043B\u0438 \u0442\u044B\u0441\u044F\u0447\u0435\u043B\u0435\u0442\u0438\u0435 \u043F\u0440\u0438 \u0442\u0430\u043A\u043E\u043C \u0441\u0434\u0432\u0438\u0433\u0435 \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u0451\u0442 \u0431\u044B\u0442\u044C \u0446\u0435\u043B\u044B\u043C \u0438 \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u043E \u0433\u043E\u0434\u0430\u043C\u0438";
      const y = (side === "start" ? edge.fromYear : edge.toYear) + delta;
      return { precision: "year", approx: edge.approx, year: y, fromYear: y, toYear: y };
    }
    const moved = { ...edge, year: edge.year + delta, fromYear: edge.fromYear + delta, toYear: edge.toYear + delta };
    if (edge.day) {
      const lengths = monthLengths(structure, moved.year);
      const max = lengths[moved.month - 1] || 0;
      if (max === 0) {
        status = "clamped";
        note = "\u0442\u0430\u043A\u043E\u0433\u043E \u0432\u0441\u0442\u0430\u0432\u043D\u043E\u0433\u043E \u0434\u043D\u044F \u0432 \u043D\u043E\u0432\u043E\u043C \u0433\u043E\u0434\u0443 \u043D\u0435\u0442";
      } else if (moved.day > max) {
        moved.day = max;
        status = "clamped";
        note = "\u0442\u0430\u043A\u043E\u0433\u043E \u0434\u043D\u044F \u0432 \u043D\u043E\u0432\u043E\u043C \u0433\u043E\u0434\u0443 \u043D\u0435\u0442, \u0432\u0437\u044F\u0442 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u0434\u0435\u043D\u044C \u043C\u0435\u0441\u044F\u0446\u0430";
      }
    }
    return moved;
  };
  const start = moveEdge2(parsed.start, "start");
  const end = parsed.end === parsed.start ? COARSE_STEP[parsed.start.precision] && status === "converted" ? moveEdge2(parsed.end, "end") : start : moveEdge2(parsed.end, "end");
  return { text: formatDateCell({ start, end, mode: "strict" }, markers, structure), status, note };
}
function planShift(state, delta, structure = EARTH_STRUCTURE) {
  const changes = [];
  const blocked = [];
  for (const id of state.order || Object.keys(state.events || {})) {
    const event = state.events[id];
    if (!event) continue;
    const result = shiftDateText(event.date, delta, structure);
    if (result.status === "same") continue;
    if (result.status === "invalid") blocked.push({ id, from: event.date });
    changes.push({ id, from: event.date, to: result.text, status: result.status, note: result.note });
  }
  const calendars = (state.calendars || []).filter((calendar) => (calendar.forwardEras || []).length || calendar.anchor && calendar.anchor.abstractDate).length;
  return { delta, changes, blocked, calendars };
}
function applyShift(state, plan) {
  const { delta } = plan;
  for (const change of plan.changes) {
    if (change.status === "invalid" || change.status === "skipped") continue;
    const event = state.events[change.id];
    if (event) event.date = change.to;
  }
  for (const calendar of state.calendars || []) {
    for (const era of calendar.forwardEras || []) era.startYear += delta;
    if (calendar.anchor && calendar.anchor.abstractDate && Number.isFinite(calendar.anchor.abstractDate.year)) {
      calendar.anchor.abstractDate.year += delta;
    }
  }
}

// src/ui/ShiftCountModal.js
var ShiftCountModal = class extends import_obsidian3.Modal {
  constructor(app, view) {
    super(app);
    this.view = view;
    this.delta = 1500;
  }
  onOpen() {
    this.modalEl.addClass("chronology-shift-modal");
    this.render();
  }
  onClose() {
    this.contentEl.empty();
  }
  render() {
    const root = this.contentEl;
    root.empty();
    root.createEl("h3", { text: "\u0421\u0434\u0432\u0438\u043D\u0443\u0442\u044C \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430" });
    root.createEl("p", {
      cls: "setting-item-description",
      text: "\u041A\u043E \u0432\u0441\u0435\u043C \u0433\u043E\u0434\u0430\u043C \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u043F\u0440\u0438\u0431\u0430\u0432\u0438\u0442\u0441\u044F \u043E\u0434\u043D\u043E \u0438 \u0442\u043E \u0436\u0435 \u0447\u0438\u0441\u043B\u043E. \u0422\u0430\u043A \u043F\u0435\u0440\u0435\u0434 \u043F\u0435\u0440\u0432\u044B\u043C \u0433\u043E\u0434\u043E\u043C \u043E\u0441\u0432\u043E\u0431\u043E\u0436\u0434\u0430\u0435\u0442\u0441\u044F \u043C\u0435\u0441\u0442\u043E \u0434\u043B\u044F \u0431\u043E\u043B\u0435\u0435 \u0440\u0430\u043D\u043D\u0435\u0439 \u0438\u0441\u0442\u043E\u0440\u0438\u0438. \u041D\u0430\u0447\u0430\u043B\u0430 \u044D\u0440 \u0432\u043E \u0432\u0441\u0435\u0445 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F\u0445 \u0441\u0434\u0432\u0438\u0433\u0430\u044E\u0442\u0441\u044F \u0432\u043C\u0435\u0441\u0442\u0435 \u0441 \u0434\u0430\u0442\u0430\u043C\u0438, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u0432 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F\u0445 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0442\u0430\u043A \u0436\u0435, \u043A\u0430\u043A \u0440\u0430\u043D\u044C\u0448\u0435."
    });
    const row = root.createDiv({ cls: "chronology-time-row" });
    row.createSpan({ text: "\u0421\u0434\u0432\u0438\u043D\u0443\u0442\u044C \u043D\u0430, \u043B\u0435\u0442" });
    const input = row.createEl("input", { type: "number", attr: { step: "1" } });
    input.value = String(this.delta);
    const preview = root.createDiv({ cls: "chronology-shift-preview" });
    const actions = root.createDiv({ cls: "chronology-modal-actions" });
    const cancel = actions.createEl("button", { cls: "chronology-button", text: "\u041E\u0442\u043C\u0435\u043D\u0430" });
    cancel.addEventListener("click", () => this.close());
    const go = actions.createEl("button", { cls: "chronology-button mod-cta", text: "\u0421\u0434\u0432\u0438\u043D\u0443\u0442\u044C \u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C" });
    go.addEventListener("click", () => this.apply());
    const update = () => {
      this.delta = Math.trunc(Number(input.value) || 0);
      this.plan = this.delta ? planShift(this.view.state, this.delta, structureOf(this.view.state)) : null;
      this.renderPreview(preview);
      go.disabled = !this.plan || this.plan.blocked.length > 0 || this.plan.changes.length === 0;
    };
    input.addEventListener("input", update);
    update();
  }
  renderPreview(box) {
    box.empty();
    const plan = this.plan;
    if (!plan) {
      box.createDiv({ cls: "chronology-tag-group-muted", text: "\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0447\u0438\u0441\u043B\u043E \u043B\u0435\u0442, \u043D\u0435 \u043D\u043E\u043B\u044C." });
      return;
    }
    if (plan.blocked.length) {
      box.createDiv({ cls: "chronology-date-modal-error", text: `\u041D\u0435\u043B\u044C\u0437\u044F: \u0443 ${plan.blocked.length} \u0441\u043E\u0431. \u0433\u043E\u0434 \u0441\u0442\u0430\u043B \u0431\u044B \u043C\u0435\u043D\u044C\u0448\u0435 1 (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \xAB${plan.blocked[0].from}\xBB).` });
      return;
    }
    const moved = plan.changes.filter((c) => c.status === "shifted" || c.status === "converted" || c.status === "clamped");
    box.createDiv({ text: `\u0411\u0443\u0434\u0435\u0442 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0434\u0430\u0442: ${moved.length}. \u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0435\u0439 \u0441 \u044D\u0440\u0430\u043C\u0438: ${plan.calendars}.` });
    const examples = box.createDiv({ cls: "chronology-shift-examples" });
    for (const change of moved.slice(0, 5)) examples.createDiv({ text: `${change.from}  \u2192  ${change.to}` });
    const group = (status, title) => {
      const list = plan.changes.filter((c) => c.status === status);
      if (!list.length) return;
      const block = box.createDiv({ cls: "chronology-shift-group" });
      block.createDiv({ cls: "chronology-date-modal-note", text: `${title}: ${list.length}` });
      for (const change of list.slice(0, 8)) block.createDiv({ cls: "chronology-tag-group-muted", text: `${change.from} \u2192 ${change.to}${change.note ? ` (${change.note})` : ""}` });
    };
    group("converted", "\u0417\u0430\u043F\u0438\u0441\u0430\u043D\u044B \u0433\u043E\u0434\u0430\u043C\u0438 \u0432\u043C\u0435\u0441\u0442\u043E \u0432\u0435\u043A\u0430 \u0438\u043B\u0438 \u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u044F");
    group("clamped", "\u0414\u0435\u043D\u044C \u043F\u043E\u043F\u0440\u0430\u0432\u043B\u0435\u043D");
    group("skipped", "\u041D\u0435 \u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F \u0438 \u043E\u0441\u0442\u0430\u043D\u0443\u0442\u0441\u044F \u043A\u0430\u043A \u0435\u0441\u0442\u044C");
    box.createDiv({
      cls: "setting-item-description",
      text: `\u041F\u0435\u0440\u0435\u0434 \u0441\u0434\u0432\u0438\u0433\u043E\u043C \u043A\u043E\u043F\u0438\u0438 \u0437\u0430\u043C\u0435\u0442\u043A\u0438 \u0438 \u0434\u0430\u043D\u043D\u044B\u0445 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0432 ${DATA_DIR}/backups. \u041F\u043E\u0441\u043B\u0435 \u0441\u0434\u0432\u0438\u0433\u0430 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044F \u0441\u0440\u0430\u0437\u0443 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0443.`
    });
  }
  async backup() {
    const view = this.view;
    const adapter = this.app.vault.adapter;
    const dir = `${DATA_DIR}/backups`;
    if (!await adapter.exists(DATA_DIR)) await adapter.mkdir(DATA_DIR);
    if (!await adapter.exists(dir)) await adapter.mkdir(dir);
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    const file = this.app.vault.getAbstractFileByPath(view.sourcePath);
    const base = file ? file.basename : "chronology";
    if (file) await adapter.write(`${dir}/${base}-${stamp}-\u0434\u043E-\u0441\u0434\u0432\u0438\u0433\u0430.md`, await this.app.vault.read(file));
    await adapter.write(`${dir}/${base}-${stamp}-\u0434\u043E-\u0441\u0434\u0432\u0438\u0433\u0430.json`, JSON.stringify(view.state, null, 2));
  }
  async apply() {
    const plan = this.plan;
    if (!plan || plan.blocked.length || !plan.changes.length) return;
    try {
      await this.backup();
    } catch (error) {
      new import_obsidian3.Notice(`\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0440\u0435\u0437\u0435\u0440\u0432\u043D\u0443\u044E \u043A\u043E\u043F\u0438\u044E, \u0441\u0434\u0432\u0438\u0433 \u043E\u0442\u043C\u0435\u043D\u0451\u043D: ${error.message || error}`);
      return;
    }
    const view = this.view;
    applyShift(view.state, plan);
    view.tl = null;
    this.close();
    view.setDirty(true);
    await view.save();
    new import_obsidian3.Notice(`\u0421\u0447\u0451\u0442 \u0441\u0434\u0432\u0438\u043D\u0443\u0442 \u043D\u0430 ${plan.delta} \u043B\u0435\u0442.`);
  }
};

// src/ui/TimeSystemModal.js
var SECTIONS = [
  ["overview", "\u041E\u0431\u0437\u043E\u0440"],
  ["day", "\u0421\u0443\u0442\u043A\u0438"],
  ["months", "\u041C\u0435\u0441\u044F\u0446\u044B"],
  ["leap", "\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C"],
  ["calendars", "\u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0438 \u0438 \u044D\u0440\u044B"]
];
function cloneStructure(structure) {
  return {
    hoursPerDay: structure.hoursPerDay,
    months: structure.months.map((month) => ({ name: month.name, days: month.days, leapOnly: Boolean(month.leapOnly) })),
    leaps: leapEntries(structure).map((entry) => ({
      month: entry.month,
      rules: (entry.rules || []).map((rule) => [...rule]),
      cycle: entry.cycle ? { length: entry.cycle.length, years: [...entry.cycle.years || []] } : null
    }))
  };
}
var sameStructure = (a, b) => JSON.stringify(cloneStructure(a)) === JSON.stringify(cloneStructure(b));
var number = (value) => value === "" ? NaN : Number(value);
var formatNumber = (value, digits) => value.toFixed(digits).replace(".", ",");
function describeEntry(structure, entry) {
  const target = structure.months[entry.month];
  const parts = (entry.rules || []).map(([divisor, delta]) => `\u043A\u0430\u0436\u0434\u044B\u0439 ${divisor}-\u0439 \u0433\u043E\u0434 ${delta > 0 ? "+" : "\u2212"}${Math.abs(delta)}`);
  if (entry.cycle && entry.cycle.years.length) parts.push(`\u0446\u0438\u043A\u043B ${entry.cycle.length} \u043B\u0435\u0442: ${entry.cycle.years.join(", ")}`);
  return `${target ? target.name : "?"}: ${parts.join(", ") || "\u043F\u0440\u0430\u0432\u0438\u043B \u043D\u0435\u0442"}`;
}
var TimeSystemModal = class extends import_obsidian4.Modal {
  constructor(app, view) {
    super(app);
    this.view = view;
    this.original = structureOf(view.state);
    this.draft = cloneStructure(this.original);
    this.calendarHolder = { calendars: JSON.parse(JSON.stringify(view.state.calendars || [])) };
    this.section = "overview";
    this.preview = { year: 1, month: 1 };
    this.yearDays = "";
    this.suggestions = null;
  }
  onOpen() {
    this.modalEl.addClass("chronology-time-modal");
    this.titleEl.setText("\u0412\u0440\u0435\u043C\u044F");
    this.render();
  }
  onClose() {
    this.contentEl.empty();
  }
  render() {
    const { contentEl } = this;
    contentEl.empty();
    const layout = contentEl.createDiv({ cls: "chronology-time-layout" });
    const nav = layout.createDiv({ cls: "chronology-time-nav" });
    for (const [key, label] of SECTIONS) {
      const button = nav.createEl("button", { text: label, cls: "chronology-time-nav-item" });
      if (key === this.section) button.addClass("is-active");
      button.addEventListener("click", () => {
        this.section = key;
        this.render();
      });
    }
    this.mainEl = layout.createDiv({ cls: "chronology-time-main" });
    this.sideEl = layout.createDiv({ cls: "chronology-time-side" });
    this.renderSection();
    this.problemsEl = contentEl.createDiv({ cls: "chronology-time-problems" });
    const footer = contentEl.createDiv({ cls: "chronology-time-footer" });
    const reset = footer.createEl("button", { text: "\u0412\u0435\u0440\u043D\u0443\u0442\u044C \u0437\u0435\u043C\u043D\u0443\u044E \u0441\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0443", cls: "chronology-button" });
    reset.addEventListener("click", () => {
      this.draft = cloneStructure(EARTH_STRUCTURE);
      this.render();
    });
    footer.createDiv({ cls: "chronology-time-footer-gap" });
    footer.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", cls: "chronology-button" }).addEventListener("click", () => this.close());
    footer.createEl("button", { text: "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C", cls: "chronology-button mod-cta" }).addEventListener("click", () => this.save());
    this.refresh();
  }
  /** Re-draws everything that depends on the draft but does not hold focus: preview, overview, problems. */
  refresh() {
    this.renderPreview();
    this.renderProblems();
    if (this.section === "overview") this.renderSection();
  }
  renderSection() {
    const main = this.mainEl;
    main.empty();
    if (this.section === "overview") this.renderOverview(main);
    else if (this.section === "day") this.renderDay(main);
    else if (this.section === "months") this.renderMonths(main, this.draft);
    else if (this.section === "leap") this.renderLeap(main, this.draft);
    else this.renderCalendars(main);
  }
  renderOverview(main) {
    main.createEl("h4", { text: "\u041E\u0431\u0437\u043E\u0440" });
    const d = this.draft;
    const problems = structureProblems(d);
    const grid = main.createDiv({ cls: "chronology-time-stats" });
    const stat = (label, value) => {
      const box = grid.createDiv({ cls: "chronology-time-stat" });
      box.createDiv({ text: label, cls: "chronology-time-stat-label" });
      box.createDiv({ text: String(value), cls: "chronology-time-stat-value" });
    };
    const regular = d.months.filter((month) => !month.leapOnly);
    const leapOnly = d.months.filter((month) => month.leapOnly);
    stat("\u0427\u0430\u0441\u043E\u0432 \u0432 \u0441\u0443\u0442\u043A\u0430\u0445", d.hoursPerDay);
    stat("\u041C\u0435\u0441\u044F\u0446\u0435\u0432", leapOnly.length ? `${regular.length} + ${leapOnly.length} \u0432\u0441\u0442\u0430\u0432\u043D.` : regular.length);
    if (problems.length === 0) {
      stat("\u0414\u043D\u0435\u0439 \u0432 \u043E\u0431\u044B\u0447\u043D\u043E\u043C \u0433\u043E\u0434\u0443", d.months.reduce((sum, month) => sum + month.days, 0));
      stat("\u0421\u0440\u0435\u0434\u043D\u044F\u044F \u0434\u043B\u0438\u043D\u0430 \u0433\u043E\u0434\u0430", `${formatNumber(averageYearLength(d), 4)} \u0434\u043D.`);
    }
    const leaps = main.createDiv({ cls: "chronology-time-overview-leaps" });
    leaps.createDiv({ text: "\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C", cls: "chronology-time-stat-label" });
    if (d.leaps.length === 0) leaps.createDiv({ text: "\u041D\u0435\u0442: \u0432\u0441\u0435 \u0433\u043E\u0434\u044B \u043E\u0434\u0438\u043D\u0430\u043A\u043E\u0432\u043E\u0439 \u0434\u043B\u0438\u043D\u044B." });
    for (const entry of d.leaps) leaps.createDiv({ text: describeEntry(d, entry) });
    main.createEl("p", {
      cls: "setting-item-description",
      text: "\u042D\u0442\u043E \u0441\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 \u0433\u043E\u0434\u0430 \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430, \u0432 \u043A\u043E\u0442\u043E\u0440\u043E\u043C \u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0434\u0430\u0442\u044B \u0442\u0430\u0431\u043B\u0438\u0446\u044B. \u041F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0438\u0435 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0438 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u044E\u0442 \u0442\u0435 \u0436\u0435 \u0434\u0430\u0442\u044B \u0441\u043E \u0441\u0432\u043E\u0438\u043C\u0438 \u044D\u0440\u0430\u043C\u0438."
    });
    const shift = main.createDiv({ cls: "chronology-time-overview-leaps" });
    shift.createDiv({ text: "\u041D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430", cls: "chronology-time-stat-label" });
    shift.createDiv({ text: "\u041D\u0443\u0436\u043D\u043E \u043C\u0435\u0441\u0442\u043E \u0434\u043B\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u0440\u0430\u043D\u044C\u0448\u0435 \u043F\u0435\u0440\u0432\u043E\u0433\u043E \u0433\u043E\u0434\u0430? \u0421\u0434\u0432\u0438\u0433 \u043F\u0440\u0438\u0431\u0430\u0432\u0438\u0442 \u043E\u0434\u043D\u043E \u0447\u0438\u0441\u043B\u043E \u043A\u043E \u0432\u0441\u0435\u043C \u0434\u0430\u0442\u0430\u043C \u0438 \u043D\u0430\u0447\u0430\u043B\u0430\u043C \u044D\u0440." });
    const button = shift.createEl("button", { cls: "chronology-button", text: "\u0421\u0434\u0432\u0438\u043D\u0443\u0442\u044C \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430\u2026" });
    button.setAttr("title", "\u041E\u043A\u043D\u043E \xAB\u0412\u0440\u0435\u043C\u044F\xBB \u0437\u0430\u043A\u0440\u043E\u0435\u0442\u0441\u044F, \u043D\u0435\u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0432 \u043D\u0451\u043C \u043F\u0440\u043E\u043F\u0430\u0434\u0443\u0442");
    button.addEventListener("click", () => {
      this.close();
      new ShiftCountModal(this.app, this.view).open();
    });
  }
  renderDay(main) {
    main.createEl("h4", { text: "\u0421\u0443\u0442\u043A\u0438" });
    const row = main.createDiv({ cls: "chronology-time-row" });
    row.createSpan({ text: "\u0427\u0430\u0441\u043E\u0432 \u0432 \u0441\u0443\u0442\u043A\u0430\u0445" });
    const input = row.createEl("input", { type: "number", attr: { min: "1", step: "1" } });
    input.value = String(this.draft.hoursPerDay);
    input.addEventListener("input", () => {
      this.draft.hoursPerDay = Math.trunc(number(input.value));
      this.refresh();
    });
    main.createEl("p", {
      cls: "setting-item-description",
      text: "\u0427\u0430\u0441\u044B \u043C\u0435\u0441\u0442\u043D\u044B\u0435: \u0441\u0443\u0442\u043A\u0438 \u0434\u0435\u043B\u044F\u0442\u0441\u044F \u043D\u0430 \u0441\u0442\u043E\u043B\u044C\u043A\u043E \u0447\u0430\u0441\u043E\u0432, \u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0437\u0434\u0435\u0441\u044C \u0443\u043A\u0430\u0437\u0430\u043D\u043E. \u0414\u0440\u043E\u0431\u043D\u044B\u0445 \u0447\u0430\u0441\u043E\u0432 \u043D\u0435\u0442."
    });
  }
  renderMonths(main, target, title = "\u041C\u0435\u0441\u044F\u0446\u044B") {
    const head = main.createDiv({ cls: "chronology-time-head" });
    head.createEl(title === "\u041C\u0435\u0441\u044F\u0446\u044B" ? "h4" : "h5", { text: title });
    const actions = head.createDiv({ cls: "chronology-time-head-actions" });
    actions.createEl("button", { text: "+ \u041C\u0435\u0441\u044F\u0446", cls: "chronology-button" }).addEventListener("click", () => {
      target.months.push({ name: `\u041C\u0435\u0441\u044F\u0446 ${target.months.length + 1}`, days: 30, leapOnly: false });
      this.render();
    });
    actions.createEl("button", { text: "+ \u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439 \u0434\u0435\u043D\u044C", cls: "chronology-button" }).addEventListener("click", () => {
      target.months.push({ name: "\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439 \u0434\u0435\u043D\u044C", days: 0, leapOnly: true });
      target.leaps.push({ month: target.months.length - 1, rules: [[4, 1]], cycle: null });
      this.render();
    });
    const list = main.createDiv({ cls: "chronology-time-list" });
    let ordinary = 0;
    target.months.forEach((month, index) => {
      const row = list.createDiv({ cls: `chronology-time-month${month.leapOnly ? " is-leap-only" : ""}` });
      row.createSpan({ text: month.leapOnly ? "\u21AA" : String(++ordinary), cls: "chronology-time-month-number" });
      const name = row.createEl("input", { type: "text", cls: "chronology-time-month-name" });
      name.value = month.name;
      name.addEventListener("input", () => {
        month.name = name.value;
        this.refresh();
      });
      if (month.leapOnly) {
        row.createSpan({ text: "\u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0435 \u0433\u043E\u0434\u044B", cls: "chronology-time-note" });
      } else {
        const days = row.createEl("input", { type: "number", cls: "chronology-time-month-days", attr: { min: "1", step: "1" } });
        days.value = String(month.days);
        days.addEventListener("input", () => {
          month.days = Math.trunc(number(days.value));
          this.refresh();
        });
        row.createSpan({ text: "\u0434\u043D.", cls: "chronology-time-note" });
      }
      const button = (text, title2, handler) => {
        const element = row.createEl("button", { text, cls: "chronology-editor-remove", attr: { title: title2 } });
        element.addEventListener("click", handler);
      };
      button("\u2191", "\u0412\u044B\u0448\u0435", () => this.moveMonth(target, index, -1));
      button("\u2193", "\u041D\u0438\u0436\u0435", () => this.moveMonth(target, index, 1));
      button("\xD7", "\u0423\u0434\u0430\u043B\u0438\u0442\u044C", () => this.removeMonth(target, index));
    });
    main.createEl("p", {
      cls: "setting-item-description",
      text: "\u041F\u0440\u0430\u0437\u0434\u043D\u0438\u0447\u043D\u044B\u0435 \u0434\u043D\u0438 \u0432\u043D\u0435 \u043C\u0435\u0441\u044F\u0446\u0435\u0432 \u043C\u043E\u0436\u043D\u043E \u0441\u0434\u0435\u043B\u0430\u0442\u044C \u043C\u0435\u0441\u044F\u0446\u0435\u043C \u0434\u043B\u0438\u043D\u043E\u0439 \u0432 \u043E\u0434\u0438\u043D \u0434\u0435\u043D\u044C. \u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439 \u0434\u0435\u043D\u044C, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0431\u044B\u0432\u0430\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0435 \u0433\u043E\u0434\u044B, \u0432 \u043D\u0443\u043C\u0435\u0440\u0430\u0446\u0438\u0438 \u043C\u0435\u0441\u044F\u0446\u0435\u0432 \u043D\u0435 \u0443\u0447\u0430\u0441\u0442\u0432\u0443\u0435\u0442 \u0438 \u043F\u0438\u0448\u0435\u0442\u0441\u044F \u043F\u043E \u0438\u043C\u0435\u043D\u0438: \xAB1 \u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439 \u0434\u0435\u043D\u044C 300\xBB."
    });
  }
  moveMonth(structure, index, direction) {
    const target = index + direction;
    const months = structure.months;
    if (target < 0 || target >= months.length) return;
    [months[index], months[target]] = [months[target], months[index]];
    for (const entry of structure.leaps) {
      if (entry.month === index) entry.month = target;
      else if (entry.month === target) entry.month = index;
    }
    this.render();
  }
  removeMonth(structure, index) {
    structure.months.splice(index, 1);
    structure.leaps = structure.leaps.filter((entry) => entry.month !== index).map((entry) => ({ ...entry, month: entry.month > index ? entry.month - 1 : entry.month }));
    this.render();
  }
  renderLeap(main, target, title = "\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C") {
    const head = main.createDiv({ cls: "chronology-time-head" });
    head.createEl(title === "\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C" ? "h4" : "h5", { text: title });
    head.createEl("button", { text: "+ \u041F\u0440\u0430\u0432\u0438\u043B\u043E \u0434\u043B\u044F \u043C\u0435\u0441\u044F\u0446\u0430", cls: "chronology-button" }).addEventListener("click", () => {
      const last = target.months.map((month, index) => month.leapOnly ? -1 : index).filter((index) => index >= 0).pop() ?? 0;
      target.leaps.push({ month: last, rules: [[4, 1]], cycle: null });
      this.render();
    });
    if (target.leaps.length === 0) main.createDiv({ text: "\u041F\u0440\u0430\u0432\u0438\u043B \u043D\u0435\u0442: \u0432\u0441\u0435 \u0433\u043E\u0434\u044B \u043E\u0434\u0438\u043D\u0430\u043A\u043E\u0432\u043E\u0439 \u0434\u043B\u0438\u043D\u044B.", cls: "chronology-time-note" });
    target.leaps.forEach((entry, entryIndex) => this.renderLeapEntry(main, target, entry, entryIndex));
    this.renderHelper(main, target);
  }
  renderLeapEntry(main, structure, entry, entryIndex) {
    const card = main.createDiv({ cls: "chronology-time-card" });
    const top = card.createDiv({ cls: "chronology-time-row" });
    top.createSpan({ text: "\u0414\u043E\u0431\u0430\u0432\u043B\u044F\u0442\u044C \u0434\u043D\u0438 \u043A" });
    const target = top.createEl("select");
    structure.months.forEach((month, index) => {
      const option = target.createEl("option", { text: month.name || `\u2116${index + 1}`, value: String(index) });
      if (index === entry.month) option.selected = true;
    });
    target.addEventListener("change", () => {
      entry.month = Number(target.value);
      this.refresh();
    });
    const remove = top.createEl("button", { text: "\xD7", cls: "chronology-editor-remove", attr: { title: "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u0440\u0430\u0432\u0438\u043B\u043E" } });
    remove.addEventListener("click", () => {
      structure.leaps.splice(entryIndex, 1);
      this.render();
    });
    entry.rules.forEach((rule, ruleIndex) => {
      const row = card.createDiv({ cls: "chronology-time-row" });
      row.createSpan({ text: "\u043A\u0430\u0436\u0434\u044B\u0439" });
      const divisor = row.createEl("input", { type: "number", attr: { min: "1", step: "1" }, cls: "chronology-time-small" });
      divisor.value = String(rule[0]);
      row.createSpan({ text: "-\u0439 \u0433\u043E\u0434" });
      const sign = row.createEl("select");
      sign.createEl("option", { text: "\u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C", value: "1" });
      sign.createEl("option", { text: "\u0443\u0431\u0440\u0430\u0442\u044C", value: "-1" });
      sign.value = rule[1] < 0 ? "-1" : "1";
      const amount = row.createEl("input", { type: "number", attr: { min: "1", step: "1" }, cls: "chronology-time-small" });
      amount.value = String(Math.abs(rule[1]));
      row.createSpan({ text: "\u0434\u043D." });
      const update = () => {
        rule[0] = Math.trunc(number(divisor.value));
        rule[1] = Number(sign.value) * Math.trunc(number(amount.value));
        this.refresh();
      };
      divisor.addEventListener("input", update);
      sign.addEventListener("change", update);
      amount.addEventListener("input", update);
      const drop = row.createEl("button", { text: "\xD7", cls: "chronology-editor-remove", attr: { title: "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0443" } });
      drop.addEventListener("click", () => {
        entry.rules.splice(ruleIndex, 1);
        this.render();
      });
    });
    const add = card.createEl("button", { text: "+ \xAB\u043A\u0430\u0436\u0434\u044B\u0439 N-\u0439 \u0433\u043E\u0434\xBB", cls: "chronology-button" });
    add.addEventListener("click", () => {
      entry.rules.push([4, 1]);
      this.render();
    });
    const cycleRow = card.createDiv({ cls: "chronology-time-row" });
    const cycleToggle = cycleRow.createEl("input", { type: "checkbox" });
    cycleToggle.checked = Boolean(entry.cycle);
    cycleRow.createSpan({ text: "\u0446\u0438\u043A\u043B: \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0435 \u0433\u043E\u0434\u044B \u043F\u043E \u043D\u043E\u043C\u0435\u0440\u0430\u043C \u0432\u043D\u0443\u0442\u0440\u0438 \u0446\u0438\u043A\u043B\u0430" });
    cycleToggle.addEventListener("change", () => {
      entry.cycle = cycleToggle.checked ? { length: 30, years: [] } : null;
      this.render();
    });
    if (entry.cycle) {
      const row = card.createDiv({ cls: "chronology-time-row" });
      row.createSpan({ text: "\u0434\u043B\u0438\u043D\u0430 \u0446\u0438\u043A\u043B\u0430" });
      const length = row.createEl("input", { type: "number", attr: { min: "1", step: "1" }, cls: "chronology-time-small" });
      length.value = String(entry.cycle.length);
      row.createSpan({ text: "\u043B\u0435\u0442; \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0435 \u0433\u043E\u0434\u044B" });
      const years = row.createEl("input", { type: "text", cls: "chronology-time-years", attr: { placeholder: "2, 5, 7, 10" } });
      years.value = entry.cycle.years.join(", ");
      length.addEventListener("input", () => {
        entry.cycle.length = Math.trunc(number(length.value));
        this.refresh();
      });
      years.addEventListener("input", () => {
        entry.cycle.years = years.value.split(/[,;\s]+/).filter(Boolean).map((part) => Math.trunc(Number(part)));
        this.refresh();
      });
    }
  }
  renderHelper(main, structure) {
    const card = main.createDiv({ cls: "chronology-time-card" });
    card.createDiv({ text: "\u041F\u043E\u0434\u043E\u0431\u0440\u0430\u0442\u044C \u043F\u043E \u0434\u043B\u0438\u043D\u0435 \u0433\u043E\u0434\u0430", cls: "chronology-time-card-title" });
    const row = card.createDiv({ cls: "chronology-time-row" });
    row.createSpan({ text: "\u0414\u043B\u0438\u043D\u0430 \u0433\u043E\u0434\u0430, \u0441\u0443\u0442\u043E\u043A" });
    const input = row.createEl("input", { type: "text", attr: { placeholder: "365,2422" }, cls: "chronology-time-years" });
    input.value = this.yearDays;
    const go = row.createEl("button", { text: "\u041F\u043E\u0434\u043E\u0431\u0440\u0430\u0442\u044C", cls: "chronology-button" });
    const results = card.createDiv();
    const show = () => {
      results.empty();
      if (!this.suggestions) return;
      if (this.suggestions.error) {
        results.createDiv({ text: this.suggestions.error, cls: "chronology-date-modal-error" });
        return;
      }
      const base = structure.months.reduce((sum, month) => sum + (month.days || 0), 0);
      const wanted = this.suggestions.list[0].base;
      if (base !== wanted) {
        results.createDiv({
          cls: "chronology-date-modal-error",
          text: `\u0421\u0435\u0439\u0447\u0430\u0441 \u0432 \u043E\u0431\u044B\u0447\u043D\u043E\u043C \u0433\u043E\u0434\u0443 ${base} \u0434\u043D., \u0430 \u0434\u043B\u044F \u0442\u0430\u043A\u043E\u0439 \u0434\u043B\u0438\u043D\u044B \u0433\u043E\u0434\u0430 \u043D\u0443\u0436\u043D\u043E ${wanted}. \u041F\u043E\u043F\u0440\u0430\u0432\u044C \u043C\u0435\u0441\u044F\u0446\u044B, \u0438\u043D\u0430\u0447\u0435 \u043F\u0440\u0430\u0432\u0438\u043B\u043E \u0434\u0430\u0441\u0442 \u043D\u0435 \u0442\u0443 \u0434\u043B\u0438\u043D\u0443 \u0433\u043E\u0434\u0430.`
        });
      }
      for (const suggestion of this.suggestions.list) {
        const line = results.createDiv({ cls: "chronology-time-row" });
        const rule = suggestion.leapYears === 0 ? "\u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0445 \u043B\u0435\u0442 \u043D\u0435 \u043D\u0443\u0436\u043D\u043E" : suggestion.leapYears === 1 ? `\u043A\u0430\u0436\u0434\u044B\u0439 ${suggestion.cycleLength}-\u0439 \u0433\u043E\u0434 +1 \u0434\u0435\u043D\u044C` : `${suggestion.leapYears} \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0445 \u043D\u0430 ${suggestion.cycleLength} ${yearsWord(suggestion.cycleLength)}`;
        const drift = Math.abs(suggestion.driftPer1000);
        line.createSpan({ text: `${rule} \u2014 \u0443\u0445\u043E\u0434 ${formatNumber(drift, drift < 0.1 ? 3 : 1)} \u0434\u043D. \u0437\u0430 1000 \u043B\u0435\u0442` });
        if (suggestion.leapYears > 0) {
          line.createEl("button", { text: "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C", cls: "chronology-button" }).addEventListener("click", () => this.applySuggestion(structure, suggestion));
        }
      }
    };
    go.addEventListener("click", () => {
      this.yearDays = input.value.trim();
      const value = Number(this.yearDays.replace(",", "."));
      this.suggestions = Number.isFinite(value) && value >= 1 ? { list: suggestLeapRules(value) } : { error: "\u041D\u0443\u0436\u043D\u0430 \u0434\u043B\u0438\u043D\u0430 \u0433\u043E\u0434\u0430 \u0432 \u0441\u0443\u0442\u043A\u0430\u0445, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 365,2422" };
      show();
    });
    show();
    card.createEl("p", {
      cls: "setting-item-description",
      text: "\xAB\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C\xBB \u0437\u0430\u043C\u0435\u043D\u044F\u0435\u0442 \u0432\u0441\u0435 \u043F\u0440\u0430\u0432\u0438\u043B\u0430 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u0438 \u043E\u0434\u043D\u0438\u043C. \u0414\u0435\u043D\u044C \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u043A \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u043C\u0443 \u043E\u0431\u044B\u0447\u043D\u043E\u043C\u0443 \u043C\u0435\u0441\u044F\u0446\u0443; \u044D\u0442\u043E \u043C\u043E\u0436\u043D\u043E \u043F\u043E\u043C\u0435\u043D\u044F\u0442\u044C \u0432\u044B\u0448\u0435."
    });
  }
  applySuggestion(structure, suggestion) {
    const lastOrdinary = structure.months.map((month2, index) => month2.leapOnly ? -1 : index).filter((index) => index >= 0).pop() ?? 0;
    const existing = structure.leaps[0];
    const month = existing && structure.months[existing.month] ? existing.month : lastOrdinary;
    structure.leaps = [suggestion.leapYears === 1 ? { month, rules: [[suggestion.cycleLength, 1]], cycle: null } : { month, rules: [], cycle: { length: suggestion.cycleLength, years: [...suggestion.years] } }];
    this.render();
  }
  renderCalendars(main) {
    const head = main.createDiv({ cls: "chronology-time-head" });
    head.createEl("h4", { text: "\u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0438 \u0438 \u044D\u0440\u044B" });
    const list = main.createDiv();
    const context = renderCalendarsInto(list, this.calendarHolder, (card, calendar) => this.renderCalendarExtra(card, calendar));
    head.createEl("button", { text: "+ \u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C", cls: "chronology-button" }).addEventListener("click", () => {
      this.calendarHolder.calendars.push({
        id: "cal-" + Date.now(),
        name: "\u041D\u043E\u0432\u044B\u0439 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C",
        zeroYear: false,
        backwardEra: null,
        forwardEras: [{ name: "\u041D\u043E\u0432\u0430\u044F \u044D\u0440\u0430", suffix: "\u043D.\u044D.", startYear: 1 }]
      });
      context.renderList();
    });
    main.createEl("p", {
      cls: "setting-item-description",
      text: "\u0423 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F \u0441 \u043C\u0435\u0441\u044F\u0446\u0430\u043C\u0438 \u043F\u043B\u0430\u043D\u0435\u0442\u044B \u0433\u043E\u0434 \u043D\u0430\u0447\u0430\u043B\u0430 \u044D\u0440\u044B \u2014 \u044D\u0442\u043E \u0433\u043E\u0434 \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430. \u0423 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F \u0441\u043E \u0441\u0432\u043E\u0438\u043C\u0438 \u043C\u0435\u0441\u044F\u0446\u0430\u043C\u0438 \u2014 \u0433\u043E\u0434 \u043F\u043E \u0435\u0433\u043E \u0441\u043E\u0431\u0441\u0442\u0432\u0435\u043D\u043D\u043E\u043C\u0443 \u0441\u0447\u0451\u0442\u0443, \u0430 \u0441 \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u044B\u043C \u0441\u0447\u0451\u0442\u043E\u043C \u0435\u0433\u043E \u0441\u0432\u044F\u0437\u044B\u0432\u0430\u0435\u0442 \u043F\u0440\u0438\u0432\u044F\u0437\u043A\u0430."
    });
  }
  renderCalendarExtra(card, calendar) {
    card.createEl("div", { text: "\u041C\u0435\u0441\u044F\u0446\u044B", cls: "chronology-calendar-section-label" });
    const toggleRow = card.createDiv({ cls: "chronology-calendar-option" });
    const toggle = toggleRow.createEl("input", { type: "checkbox" });
    toggle.checked = Boolean(calendar.structure);
    toggleRow.createEl("label", { text: "\u0421\u0432\u043E\u0438 \u043C\u0435\u0441\u044F\u0446\u044B \u0438 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C (\u043D\u0435 \u043A\u0430\u043A \u0443 \u043F\u043B\u0430\u043D\u0435\u0442\u044B)" });
    toggle.addEventListener("change", () => {
      if (toggle.checked) {
        const copy = cloneStructure(this.draft);
        calendar.structure = { months: copy.months, leaps: copy.leaps };
        calendar.anchor = { calendarDate: { year: 1, month: 1, day: 1 }, abstractDate: { year: 1, month: 1, day: 1 } };
      } else {
        calendar.structure = null;
        calendar.anchor = null;
      }
      this.render();
    });
    if (!calendar.structure) return;
    if (!calendar.structure.leaps) calendar.structure.leaps = [];
    if (!calendar.anchor) calendar.anchor = { calendarDate: { year: 1, month: 1, day: 1 }, abstractDate: { year: 1, month: 1, day: 1 } };
    card.createEl("div", { text: "\u041F\u0440\u0438\u0432\u044F\u0437\u043A\u0430 \u043A \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u043C\u0443 \u0441\u0447\u0451\u0442\u0443", cls: "chronology-calendar-section-label" });
    const dateFields = (row, date, months) => {
      const field = (label, key, attrs) => {
        row.createSpan({ text: label, cls: "chronology-time-note" });
        const input = row.createEl("input", { type: "number", cls: "chronology-time-small", attr: { step: "1", ...attrs } });
        input.value = String(date[key]);
        input.addEventListener("input", () => {
          date[key] = Math.trunc(number(input.value));
          this.renderProblems();
        });
      };
      field("\u0434\u0435\u043D\u044C", "day", { min: "1" });
      row.createSpan({ text: "\u043C\u0435\u0441\u044F\u0446", cls: "chronology-time-note" });
      const month = row.createEl("select");
      months.forEach((item, index) => {
        const option = month.createEl("option", { text: item.name || `\u2116${index + 1}`, value: String(index + 1) });
        if (index + 1 === date.month) option.selected = true;
      });
      month.addEventListener("change", () => {
        date.month = Number(month.value);
        this.renderProblems();
      });
      field("\u0433\u043E\u0434", "year", {});
    };
    const calendarRow = card.createDiv({ cls: "chronology-time-row" });
    calendarRow.createSpan({ text: "\u0412 \u044D\u0442\u043E\u043C \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0435:" });
    dateFields(calendarRow, calendar.anchor.calendarDate, calendar.structure.months);
    const abstractRow = card.createDiv({ cls: "chronology-time-row" });
    abstractRow.createSpan({ text: "= \u0432 \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u043C \u0441\u0447\u0451\u0442\u0435:" });
    dateFields(abstractRow, calendar.anchor.abstractDate, this.draft.months);
    card.createEl("p", {
      cls: "setting-item-description",
      text: "\u0423\u043A\u0430\u0436\u0438 \u043B\u044E\u0431\u043E\u0439 \u0434\u0435\u043D\u044C, \u043F\u0440\u043E \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u043E \u0441\u043E\u043E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0438\u0435, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 \xAB1 \u0420\u0430\u043C\u0430\u0434\u0430\u043D\u0430 1340 = 12.05.1922\xBB. \u0427\u0430\u0441\u044B \u0438 \u0441\u0443\u0442\u043A\u0438 \u0443 \u0432\u0441\u0435\u0445 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u0435\u0439 \u043E\u0431\u0449\u0438\u0435, \u043F\u043B\u0430\u043D\u0435\u0442\u043D\u044B\u0435."
    });
    const details = card.createEl("details", { cls: "chronology-time-calendar-structure" });
    details.createEl("summary", { text: "\u041C\u0435\u0441\u044F\u0446\u044B \u0438 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C \u044D\u0442\u043E\u0433\u043E \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F" });
    if (this.openCalendarStructures && this.openCalendarStructures.has(calendar.id)) details.open = true;
    details.addEventListener("toggle", () => {
      if (!this.openCalendarStructures) this.openCalendarStructures = /* @__PURE__ */ new Set();
      if (details.open) this.openCalendarStructures.add(calendar.id);
      else this.openCalendarStructures.delete(calendar.id);
    });
    this.renderMonths(details, calendar.structure, "\u041C\u0435\u0441\u044F\u0446\u044B \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F");
    this.renderLeap(details, calendar.structure, "\u0412\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u043E\u0441\u0442\u044C \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F");
  }
  allProblems() {
    return [
      ...structureProblems(this.draft),
      ...this.calendarHolder.calendars.flatMap(eraOrderProblems),
      ...structureProblems(this.draft).length === 0 ? this.calendarHolder.calendars.flatMap((calendar) => calendarProblems(calendar, this.draft)) : []
    ];
  }
  renderPreview() {
    const side = this.sideEl;
    side.empty();
    const d = this.draft;
    if (structureProblems(d).length > 0) {
      side.createDiv({ text: "\u0418\u0441\u043F\u0440\u0430\u0432\u044C \u043E\u0448\u0438\u0431\u043A\u0438 \u0432\u043D\u0438\u0437\u0443, \u0447\u0442\u043E\u0431\u044B \u0443\u0432\u0438\u0434\u0435\u0442\u044C \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C.", cls: "chronology-time-note" });
      return;
    }
    const month = Math.min(this.preview.month, d.months.length);
    const controls = side.createDiv({ cls: "chronology-time-preview-controls" });
    const step = (delta) => {
      let { year: year2 } = this.preview;
      let index = month + delta;
      if (index < 1) {
        year2 -= 1;
        index = d.months.length;
      }
      if (index > d.months.length) {
        year2 += 1;
        index = 1;
      }
      this.preview = { year: Math.max(1, year2), month: index };
      this.renderPreview();
    };
    controls.createEl("button", { text: "\u2039", cls: "chronology-button" }).addEventListener("click", () => step(-1));
    const monthSelect = controls.createEl("select");
    d.months.forEach((item, index) => {
      const option = monthSelect.createEl("option", { text: item.name || `\u2116${index + 1}`, value: String(index + 1) });
      if (index + 1 === month) option.selected = true;
    });
    monthSelect.addEventListener("change", () => {
      this.preview.month = Number(monthSelect.value);
      this.renderPreview();
    });
    const yearInput = controls.createEl("input", { type: "number", attr: { min: "1", step: "1" }, cls: "chronology-time-small" });
    yearInput.value = String(this.preview.year);
    yearInput.addEventListener("change", () => {
      const value = Math.trunc(Number(yearInput.value));
      this.preview.year = Number.isFinite(value) && value >= 1 ? value : 1;
      this.renderPreview();
    });
    controls.createEl("button", { text: "\u203A", cls: "chronology-button" }).addEventListener("click", () => step(1));
    const year = this.preview.year;
    const base = d.months.reduce((sum, item) => sum + item.days, 0);
    const length = yearLength(d, year);
    side.createDiv({
      cls: "chronology-time-note",
      text: `${year} \u0433\u043E\u0434: ${length} \u0434\u043D.${length !== base ? " \u2014 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439" : ""}`
    });
    const lengths = monthLengths(d, year);
    const days = lengths[month - 1];
    if (days === 0) {
      side.createDiv({ text: "\u0412 \u044D\u0442\u043E\u043C \u0433\u043E\u0434\u0443 \u044D\u0442\u043E\u0433\u043E \u0434\u043D\u044F \u043D\u0435\u0442.", cls: "chronology-time-note" });
    } else {
      const grid = side.createDiv({ cls: "chronology-time-grid" });
      for (let day = 1; day <= days; day += 1) grid.createDiv({ text: String(day), cls: "chronology-time-grid-day" });
    }
    const chips = side.createDiv({ cls: "chronology-time-chips" });
    d.months.forEach((item, index) => {
      const chip = chips.createEl("button", { text: `${item.name || "?"} \xB7 ${lengths[index]}`, cls: "chronology-time-chip" });
      if (index + 1 === month) chip.addClass("is-active");
      if (lengths[index] === 0) chip.addClass("is-empty");
      chip.addEventListener("click", () => {
        this.preview.month = index + 1;
        this.renderPreview();
      });
    });
  }
  renderProblems() {
    const box = this.problemsEl;
    if (!box) return;
    box.empty();
    const problems = this.allProblems();
    for (const problem of problems) box.createDiv({ text: problem, cls: "chronology-date-modal-error" });
  }
  async save() {
    const problems = this.allProblems();
    if (problems.length > 0) {
      this.renderProblems();
      new import_obsidian4.Notice("\u0415\u0441\u0442\u044C \u043E\u0448\u0438\u0431\u043A\u0438, \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E.");
      return;
    }
    const view = this.view;
    const state = view.state;
    const from = this.original;
    const isEarth = sameStructure(this.draft, EARTH_STRUCTURE);
    const to = isEarth ? EARTH_STRUCTURE : { id: "custom", ...cloneStructure(this.draft) };
    const changed = !sameStructure(from, to);
    const affected = changed ? Object.values(state.events).filter((event) => hasFineEdge(event.date, from)) : [];
    const apply = async () => {
      if (affected.length > 0) {
        await this.backupNote();
        for (const event of affected) event.date = rewriteDate(event.date, from, to);
      }
      if (changed) {
        for (const calendar of this.calendarHolder.calendars) {
          const date = calendar.anchor && calendar.anchor.abstractDate;
          if (!calendar.structure || !date) continue;
          const text = formatEdge({ precision: "day", approx: false, ...date, fromYear: date.year, toYear: date.year }, void 0, from);
          const moved = parseDateCell(rewriteDate(text, from, to), to);
          if (moved) calendar.anchor.abstractDate = { year: moved.start.year, month: moved.start.month, day: moved.start.day };
        }
      }
      state.timeSystem = isEarth ? null : to;
      state.calendars = this.calendarHolder.calendars;
      if (state.activeCalendar && !state.calendars.some((calendar) => calendar.id === state.activeCalendar)) state.activeCalendar = null;
      this.close();
      if (affected.length > 0) {
        view.setDirty(true);
        await view.save();
      } else {
        await view.plugin.writeState(view.sourcePath, state);
        view.render();
      }
    };
    if (affected.length === 0) {
      await apply();
      return;
    }
    new SimpleConfirmModal(
      this.app,
      "\u0421\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 \u0433\u043E\u0434\u0430 \u043C\u0435\u043D\u044F\u0435\u0442\u0441\u044F",
      `${affected.length} ${affected.length === 1 ? "\u0434\u0430\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u0430" : "\u0434\u0430\u0442 \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u044B"} \u0442\u043E\u0447\u043D\u0435\u0435 \u0433\u043E\u0434\u0430. \u041E\u043D\u0438 \u0431\u0443\u0434\u0443\u0442 \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u0430\u043D\u044B \u043F\u043E\u0434 \u043D\u043E\u0432\u0443\u044E \u0441\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0443: \u043D\u043E\u043C\u0435\u0440 \u0433\u043E\u0434\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F, \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0432\u043D\u0443\u0442\u0440\u0438 \u0433\u043E\u0434\u0430 \u2014 \u0442\u043E\u0436\u0435 (\u043F\u043E \u0434\u043E\u043B\u0435 \u0433\u043E\u0434\u0430). \u041F\u0435\u0440\u0435\u0434 \u044D\u0442\u0438\u043C \u043A\u043E\u043F\u0438\u044F \u0437\u0430\u043C\u0435\u0442\u043A\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0432 ${DATA_DIR}/backups. \u0425\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044F \u0431\u0443\u0434\u0435\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430 \u0438 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u0430.`,
      "\u041F\u0435\u0440\u0435\u043F\u0438\u0441\u0430\u0442\u044C \u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C",
      () => apply()
    ).open();
  }
  async backupNote() {
    const file = this.app.vault.getAbstractFileByPath(this.view.sourcePath);
    if (!file) return;
    const text = await this.app.vault.read(file);
    const adapter = this.app.vault.adapter;
    const dir = `${DATA_DIR}/backups`;
    if (!await adapter.exists(DATA_DIR)) await adapter.mkdir(DATA_DIR);
    if (!await adapter.exists(dir)) await adapter.mkdir(dir);
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    await adapter.write(`${dir}/${file.basename}-${stamp}.md`, text);
  }
};

// src/ui/RegionGraphModal.js
var import_obsidian5 = require("obsidian");
var RegionGraphModal = class extends import_obsidian5.Modal {
  constructor(app, state, plugin, sourcePath, onSave) {
    super(app);
    this.state = state;
    this.plugin = plugin;
    this.sourcePath = sourcePath;
    this.onSave = onSave;
    this.tab = null;
  }
  onOpen() {
    this.modalEl.style.width = "680px";
    const groups = (this.state.tagGroups || []).map((g) => g.name);
    if (!this.tab || !groups.includes(this.tab.slice(6))) this.tab = groups.length ? `group:${groups[0]}` : null;
    this.contentEl.createEl("h3", { text: "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u0442\u0435\u0433\u043E\u0432" });
    this.tabsEl = this.contentEl.createDiv({ cls: "chronology-region-tabs" });
    this.bodyEl = this.contentEl.createDiv({ cls: "chronology-region-body" });
    this.renderTabs();
    this.renderBody();
  }
  persist() {
    return this.plugin.writeState(this.sourcePath, this.state);
  }
  renderTabs() {
    this.tabsEl.empty();
    const tab = (label, key) => {
      const button = this.tabsEl.createEl("button", {
        text: label,
        cls: `chronology-tagpages-tab${this.tab === key ? " is-active" : ""}`
      });
      button.setAttr("aria-pressed", String(this.tab === key));
      button.addEventListener("click", () => {
        this.tab = key;
        this.renderTabs();
        this.renderBody();
      });
    };
    for (const group of this.state.tagGroups || []) tab(group.name, `group:${group.name}`);
  }
  renderBody() {
    this.bodyEl.empty();
    if (!this.tab) {
      this.bodyEl.createDiv({ cls: "chronology-tagpages-empty", text: "\u0412 \u044D\u0442\u043E\u0439 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043A\u043E\u043B\u043E\u043D\u043E\u043A-\u0442\u0435\u0433\u043E\u0432. \u0418\u0445 \u043C\u043E\u0436\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043E\u043A\u043D\u0435 \xAB\u0413\u0440\u0443\u043F\u043F\u044B \u0442\u0435\u0433\u043E\u0432\u2026\xBB \u043D\u0430\u0434 \u0442\u0430\u0431\u043B\u0438\u0446\u0435\u0439." });
      return;
    }
    this.renderValues(this.bodyEl, this.tagAdapter(this.tab.slice(6)));
  }
  // Every tag group, the region among them: values, pages, rename, delete, add.
  tagAdapter(groupName) {
    const counts = () => groupValueCounts(this.state, groupName);
    return {
      noun: "\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435",
      list: () => [...counts().keys()].sort((a, b) => a.localeCompare(b, "ru")),
      count: (value) => counts().get(value) || 0,
      note: (value) => tagValueNote(this.state, groupName, value),
      setNote: (value, path) => setTagValueNote(this.state, groupName, value, path),
      validate: (from, to) => validateTagValue(to),
      rename: (from, to) => renameTagValue(this.state, groupName, from, to),
      remove: (value) => removeTagValue(this.state, groupName, value),
      add: (value) => declareTagValue(this.state, groupName, value),
      exists: (value) => counts().has(value)
    };
  }
  renderValues(host, a) {
    const list = host.createDiv({ cls: "chronology-region-list" });
    const names = a.list();
    if (!names.length) list.createDiv({ cls: "chronology-tagpages-empty", text: "\u041F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u043E. \u0417\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F, \u043A\u043E\u0433\u0434\u0430 \u0432\u044B \u0432\u043F\u0438\u0448\u0435\u0442\u0435 \u0438\u0445 \u0432 \u0441\u043E\u0431\u044B\u0442\u0438\u044F, \u0438\u043B\u0438 \u0434\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u043D\u0438\u0436\u0435." });
    for (const name of names) {
      const row = list.createDiv({ cls: "chronology-region-row" });
      const chip = row.createDiv({ cls: "chronology-region-chip" });
      const nameEl = chip.createSpan({ cls: "chronology-region-chip-name", text: name });
      nameEl.setAttr("title", "\u041D\u0430\u0436\u043C\u0438\u0442\u0435, \u0447\u0442\u043E\u0431\u044B \u043F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u0442\u044C");
      nameEl.addEventListener("click", () => {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "chronology-region-chip-input";
        input.value = name;
        nameEl.replaceWith(input);
        input.focus();
        input.select();
        let done = false;
        const finish = async (save) => {
          if (done) return;
          done = true;
          const next = String(input.value || "").trim();
          if (save && next !== name) {
            const error = a.validate(name, next);
            if (error) new import_obsidian5.Notice(error);
            else {
              const touched = a.rename(name, next);
              await this.persist();
              new import_obsidian5.Notice(`\u041F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u043D\u043E. \u0417\u0430\u0442\u0440\u043E\u043D\u0443\u0442\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u0439: ${touched}.`);
            }
          }
          this.renderBody();
        };
        input.addEventListener("blur", () => finish(true));
        input.addEventListener("keydown", (keyEvent) => {
          if (keyEvent.key === "Enter") finish(true);
          if (keyEvent.key === "Escape") finish(false);
        });
      });
      const count = a.count(name);
      row.createSpan({ cls: "chronology-region-count", text: `${count} ${eventsWord(count)}` });
      const path = a.note(name);
      const noteWrap = row.createDiv({ cls: "chronology-region-note" });
      const noteButton = noteWrap.createSpan({
        cls: `chronology-region-note-link${path ? " is-linked" : ""}`,
        text: path ? path.split("/").pop().replace(/\.md$/i, "") : "\u043F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u0442\u043A\u0443"
      });
      const bind = () => new NoteSuggestModal(this.app, async (file) => {
        a.setNote(name, file.path);
        await this.persist();
        this.renderBody();
      }).open();
      noteButton.setAttr("title", path || "\u041F\u0440\u0438\u0432\u044F\u0437\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u0442\u043A\u0443");
      noteButton.addEventListener("click", () => {
        if (!path) return bind();
        this.close();
        this.app.workspace.openLinkText(path, this.sourcePath || "", false);
      });
      if (path) {
        const rebind = noteWrap.createSpan({ cls: "chronology-region-rebind", text: "\u2026" });
        rebind.setAttr("title", "\u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u043C\u0435\u0442\u043A\u0443");
        rebind.addEventListener("click", bind);
        const clear = noteWrap.createSpan({ cls: "chronology-region-unlink", text: "\xD7" });
        clear.setAttr("title", "\u041E\u0442\u0432\u044F\u0437\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u0442\u043A\u0443");
        clear.addEventListener("click", async () => {
          a.setNote(name, "");
          await this.persist();
          this.renderBody();
        });
      }
      const remove = chip.createEl("button", { cls: "chronology-region-chip-remove", text: "\xD7" });
      remove.setAttr("title", "\u0423\u0434\u0430\u043B\u0438\u0442\u044C");
      remove.addEventListener("click", () => {
        const doRemove = async () => {
          const touched = a.remove(name);
          await this.persist();
          new import_obsidian5.Notice(`\u0423\u0434\u0430\u043B\u0435\u043D\u043E. \u0417\u0430\u0442\u0440\u043E\u043D\u0443\u0442\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u0439: ${touched}.`);
          this.renderBody();
        };
        if (count === 0) return doRemove();
        new SimpleConfirmModal(this.app, `\u0423\u0434\u0430\u043B\u0438\u0442\u044C \xAB${name}\xBB?`, `\u0421\u0442\u043E\u0438\u0442 \u0432 ${count} ${eventsWord(count)} \u0438 \u0431\u0443\u0434\u0435\u0442 \u0438\u0437 \u043D\u0438\u0445 \u0443\u0431\u0440\u0430\u043D\u043E.`, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C", doRemove).open();
      });
    }
    const actions = host.createDiv({ cls: "chronology-modal-actions" });
    const add = actions.createEl("button", { cls: "chronology-button", text: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435" });
    add.addEventListener("click", async () => {
      const base = "\u041D\u043E\u0432\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435";
      let name = base;
      let index = 2;
      while (a.exists(name)) {
        name = `${base} ${index}`;
        index += 1;
      }
      a.add(name);
      await this.persist();
      this.renderBody();
      for (const el of this.bodyEl.querySelectorAll(".chronology-region-chip-name")) {
        if (el.textContent === name) {
          el.click();
          break;
        }
      }
    });
    const close = actions.createEl("button", { cls: "chronology-button", text: "\u0417\u0430\u043A\u0440\u044B\u0442\u044C" });
    close.addEventListener("click", () => {
      this.close();
      this.onSave();
    });
  }
};

// src/ui/DateEditModal.js
var import_obsidian6 = require("obsidian");

// src/core/time/edit.js
var COARSE2 = /* @__PURE__ */ new Set(["decade", "century", "millennium"]);
function blankEdge(calendar) {
  const era = absoluteToEra(calendar, 1);
  return { precision: "year", approx: false, eraKey: era.eraKey, year: era.eraYear, month: 1, day: 1, hour: 0, ordinal: 1 };
}
function yearEdge(calendar, year, approx) {
  const era = absoluteToEra(calendar, year);
  return { ...blankEdge(calendar), approx, eraKey: era.eraKey, year: era.eraYear };
}
function editorEdge(calendar, edge) {
  const result = yearEdge(calendar, edge.year, edge.approx);
  if (!COARSE2.has(edge.precision)) {
    return { ...result, precision: edge.precision, month: edge.month || 1, day: edge.day || 1, hour: edge.hour || 0 };
  }
  const unit = coarseUnitOf(calendar, edge.fromYear, edge.toYear);
  if (!unit) return null;
  return { ...result, precision: unit.precision, eraKey: unit.eraKey, year: unit.eraYear ?? result.year, ordinal: unit.ordinal ?? 1 };
}
function toEditorModel(text, { structure, calendar = null, markers = MARKERS_RU }) {
  const frame = calendarFrame(calendar, structure);
  if (frame.own) return toEditorModelOwn(text, structure, calendar, frame, markers);
  const parsed = parseDateCell(text, structure, markers);
  if (!parsed) {
    const blank = blankEdge(calendar);
    return { range: false, edges: [blank, { ...blank }] };
  }
  let { start, end } = parsed;
  if (start.precision === "year" && end.precision === "year" && start.year !== end.year && start.approx === end.approx) {
    const unit = coarseUnitOf(calendar, Math.min(start.year, end.year), Math.max(start.year, end.year));
    if (unit) {
      const edge = {
        ...yearEdge(calendar, start.year, start.approx),
        precision: unit.precision,
        eraKey: unit.eraKey,
        year: unit.eraYear ?? 1,
        ordinal: unit.ordinal ?? 1
      };
      return { range: false, edges: [edge, { ...edge }] };
    }
  }
  const single = formatEdge(start, markers, structure) === formatEdge(end, markers, structure);
  let first = editorEdge(calendar, start);
  let second = single ? first && { ...first } : editorEdge(calendar, end);
  let range = !single;
  if (!first) {
    first = yearEdge(calendar, start.fromYear, start.approx);
    if (single) {
      second = yearEdge(calendar, end.toYear, end.approx);
      range = true;
    }
  }
  if (!second) second = yearEdge(calendar, end.toYear, end.approx);
  return { range, edges: [first, second] };
}
function abstractEdges(calendar, structure, edge, role, errors) {
  const label = role === "end" ? "\u041A\u043E\u043D\u0435\u0446" : "\u0414\u0430\u0442\u0430";
  if (COARSE2.has(edge.precision)) {
    if (edge.precision === "decade" && edge.year % 10 !== 0) {
      errors.push(`${label}: \u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u0435 \u0437\u0430\u0434\u0430\u0451\u0442\u0441\u044F \u0433\u043E\u0434\u043E\u043C, \u043A\u0440\u0430\u0442\u043D\u044B\u043C 10`);
      return null;
    }
    if (edge.precision !== "decade" && !(edge.ordinal >= 1)) {
      errors.push(`${label}: \u043D\u043E\u043C\u0435\u0440 ${edge.precision === "century" ? "\u0432\u0435\u043A\u0430" : "\u0442\u044B\u0441\u044F\u0447\u0435\u043B\u0435\u0442\u0438\u044F"} \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043D\u0435 \u043C\u0435\u043D\u044C\u0448\u0435 1`);
      return null;
    }
    const span2 = coarseUnitSpan(calendar, { precision: edge.precision, ordinal: edge.ordinal, eraYear: edge.year, eraKey: edge.eraKey });
    const asAbstract = coarseUnitOf(null, span2.fromYear, span2.toYear);
    if (asAbstract) {
      return [{ precision: asAbstract.precision, approx: edge.approx, year: span2.fromYear, fromYear: span2.fromYear, toYear: span2.toYear }];
    }
    const make = (y) => ({ precision: "year", approx: edge.approx, year: y, fromYear: y, toYear: y });
    return [make(span2.fromYear), make(span2.toYear)];
  }
  const year = eraToAbsolute(calendar, edge.eraKey, edge.year);
  const base = { precision: edge.precision, approx: edge.approx, year, fromYear: year, toYear: year };
  if (edge.precision === "year") return [base];
  if (!(edge.month >= 1 && edge.month <= structure.months.length)) {
    errors.push(`${label}: \u0442\u0430\u043A\u043E\u0433\u043E \u043C\u0435\u0441\u044F\u0446\u0430 \u043D\u0435\u0442`);
    return null;
  }
  if (edge.precision === "month" && structure.months[edge.month - 1].leapOnly && monthLengths(structure, year)[edge.month - 1] === 0) {
    errors.push(`${label}: \xAB${structure.months[edge.month - 1].name}\xBB \u0432 ${edge.year} \u0433\u043E\u0434\u0443 \u043D\u0435 \u0431\u044B\u0432\u0430\u0435\u0442 \u2014 \u0433\u043E\u0434 \u043D\u0435 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439`);
    return null;
  }
  base.month = edge.month;
  if (edge.precision === "month") return [base];
  const length = monthLengths(structure, year)[edge.month - 1];
  if (!(edge.day >= 1 && edge.day <= length)) {
    errors.push(length === 0 ? `${label}: \xAB${structure.months[edge.month - 1].name}\xBB \u0432 ${edge.year} \u0433\u043E\u0434\u0443 \u043D\u0435 \u0431\u044B\u0432\u0430\u0435\u0442 \u2014 \u0433\u043E\u0434 \u043D\u0435 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439` : `${label}: \u0432 \u044D\u0442\u043E\u043C \u043C\u0435\u0441\u044F\u0446\u0435 ${length} \u0434\u043D.`);
    return null;
  }
  base.day = edge.day;
  if (edge.precision === "day") return [base];
  if (!(edge.hour >= 0 && edge.hour < structure.hoursPerDay)) {
    errors.push(`${label}: \u0432 \u0441\u0443\u0442\u043A\u0430\u0445 ${structure.hoursPerDay} \u0447, \u0447\u0430\u0441 \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043E\u0442 0 \u0434\u043E ${structure.hoursPerDay - 1}`);
    return null;
  }
  base.hour = edge.hour;
  return [base];
}
var YEAR_ONE_ERROR = "\u0414\u0430\u0442\u0430 \u0440\u0430\u043D\u044C\u0448\u0435 \u0433\u043E\u0434\u0430 1 \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430. \u0421\u0447\u0451\u0442 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0441 \u0433\u043E\u0434\u0430 1: \u043D\u0443\u043B\u0435\u0432\u043E\u0433\u043E \u0438 \u043E\u0442\u0440\u0438\u0446\u0430\u0442\u0435\u043B\u044C\u043D\u044B\u0445 \u043B\u0435\u0442 \u043D\u0435\u0442. \u0415\u0441\u043B\u0438 \u043D\u0443\u0436\u043D\u043E \u0440\u0430\u043D\u044C\u0448\u0435 \u2014 \u0441\u0434\u0432\u0438\u043D\u044C\u0442\u0435 \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430 (\u0412\u0440\u0435\u043C\u044F \u2192 \u0421\u0434\u0432\u0438\u043D\u0443\u0442\u044C \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430).";
function fromEditorModel(model, { structure, calendar = null, markers = MARKERS_RU }) {
  const frame = calendarFrame(calendar, structure);
  if (frame.own) return fromEditorModelOwn(model, structure, calendar, frame, markers);
  const errors = [];
  const notes = [];
  const first = abstractEdges(calendar, structure, model.edges[0], "start", errors);
  const second = model.range ? abstractEdges(calendar, structure, model.edges[1], "end", errors) : first;
  if (!first || !second) return { text: null, errors, notes };
  const start = first[0];
  const end = second[second.length - 1];
  if (start.fromYear < 1 || end.fromYear < 1) {
    errors.push(YEAR_ONE_ERROR);
    return { text: null, errors, notes };
  }
  if (model.range && start.fromYear > end.toYear) notes.push("\u041D\u0430\u0447\u0430\u043B\u043E \u043F\u043E\u0437\u0436\u0435 \u043A\u043E\u043D\u0446\u0430 \u2014 \u043A\u0440\u0430\u044F \u043F\u043E\u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F \u043C\u0435\u0441\u0442\u0430\u043C\u0438.");
  if (first.length > 1 || second.length > 1) {
    notes.push("\u0412\u0435\u043A \u0438\u043B\u0438 \u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u0435 \u044D\u0442\u043E\u0433\u043E \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F \u043D\u0435 \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u0435\u0442 \u0441 \u0432\u0435\u043A\u043E\u043C \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u0432 \u0442\u0430\u0431\u043B\u0438\u0446\u0443 \u043B\u044F\u0436\u0435\u0442 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u043B\u0435\u0442.");
  }
  return { text: formatDateCell({ start, end }, markers, structure), errors, notes };
}
function unitEdge(calendar, unit, approx) {
  const era = absoluteToEra(calendar, unit.year);
  const edge = {
    ...blankEdge(calendar),
    approx,
    precision: unit.precision,
    eraKey: era.eraKey,
    year: era.eraYear,
    month: unit.month || 1,
    day: unit.day || 1,
    hour: unit.hour || 0
  };
  if (COARSE2.has(unit.precision)) {
    edge.eraKey = unit.eraKey;
    edge.year = unit.eraYear ?? edge.year;
    edge.ordinal = unit.ordinal ?? 1;
  }
  return edge;
}
function toEditorModelOwn(text, planet, calendar, frame, markers) {
  const parsed = parseDateCell(text, planet, markers);
  const resolved = parsed ? resolveDate(planet, parsed) : null;
  if (!resolved) {
    const blank = blankEdge(calendar);
    return { range: false, edges: [blank, { ...blank }] };
  }
  const cs = frame.structure;
  const a = toCalendarHour(frame, resolved.start.nominal);
  const b = toCalendarHour(frame, resolved.end.unitEnd);
  const whole = unitOfSpan(frame, calendar, a, b);
  if (whole && resolved.start.approx === resolved.end.approx) {
    const edge = unitEdge(calendar, whole, resolved.start.approx);
    return { range: false, edges: [edge, { ...edge }] };
  }
  const edgeFor = (edge, role) => {
    if (edge.precision === "day" || edge.precision === "hour") {
      return unitEdge(calendar, { precision: edge.precision, ...positionOf(cs, toCalendarHour(frame, edge.nominal)) }, edge.approx);
    }
    const ea = toCalendarHour(frame, edge.nominal);
    const eb = toCalendarHour(frame, edge.unitEnd);
    const unit = unitOfSpan(frame, calendar, ea, eb);
    if (unit) return unitEdge(calendar, unit, edge.approx);
    const hour = role === "start" ? ea : eb - cs.hoursPerDay;
    return unitEdge(calendar, { precision: "day", ...positionOf(cs, hour) }, edge.approx);
  };
  const first = edgeFor(resolved.start, "start");
  const second = edgeFor(resolved.end, "end");
  return { range: JSON.stringify(first) !== JSON.stringify(second), edges: [first, second] };
}
function calendarSpan(calendar, cs, edge, label, errors) {
  if (COARSE2.has(edge.precision)) {
    if (edge.precision === "decade" && edge.year % 10 !== 0) {
      errors.push(`${label}: \u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u0435 \u0437\u0430\u0434\u0430\u0451\u0442\u0441\u044F \u0433\u043E\u0434\u043E\u043C, \u043A\u0440\u0430\u0442\u043D\u044B\u043C 10`);
      return null;
    }
    if (edge.precision !== "decade" && !(edge.ordinal >= 1)) {
      errors.push(`${label}: \u043D\u043E\u043C\u0435\u0440 ${edge.precision === "century" ? "\u0432\u0435\u043A\u0430" : "\u0442\u044B\u0441\u044F\u0447\u0435\u043B\u0435\u0442\u0438\u044F"} \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043D\u0435 \u043C\u0435\u043D\u044C\u0448\u0435 1`);
      return null;
    }
    const span2 = coarseUnitSpan(calendar, { precision: edge.precision, ordinal: edge.ordinal, eraYear: edge.year, eraKey: edge.eraKey });
    return [hourOf(cs, { year: span2.fromYear }), hourOf(cs, { year: span2.toYear + 1 })];
  }
  const year = eraToAbsolute(calendar, edge.eraKey, edge.year);
  const own = { precision: edge.precision, approx: false, year, fromYear: year, toYear: year };
  if (edge.precision !== "year") {
    if (!(edge.month >= 1 && edge.month <= cs.months.length)) {
      errors.push(`${label}: \u0442\u0430\u043A\u043E\u0433\u043E \u043C\u0435\u0441\u044F\u0446\u0430 \u043D\u0435\u0442`);
      return null;
    }
    own.month = edge.month;
    const length = monthLengths(cs, year)[edge.month - 1];
    if (length === 0) {
      errors.push(`${label}: \xAB${cs.months[edge.month - 1].name}\xBB \u0432 \u044D\u0442\u043E\u043C \u0433\u043E\u0434\u0443 \u043D\u0435 \u0431\u044B\u0432\u0430\u0435\u0442 \u2014 \u0433\u043E\u0434 \u043D\u0435 \u0432\u0438\u0441\u043E\u043A\u043E\u0441\u043D\u044B\u0439`);
      return null;
    }
    if (edge.precision === "day" || edge.precision === "hour") {
      if (!(edge.day >= 1 && edge.day <= length)) {
        errors.push(`${label}: \u0432 \u044D\u0442\u043E\u043C \u043C\u0435\u0441\u044F\u0446\u0435 ${length} \u0434\u043D.`);
        return null;
      }
      own.day = edge.day;
    }
    if (edge.precision === "hour") {
      if (!(edge.hour >= 0 && edge.hour < cs.hoursPerDay)) {
        errors.push(`${label}: \u0447\u0430\u0441 \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043E\u0442 0 \u0434\u043E ${cs.hoursPerDay - 1}`);
        return null;
      }
      own.hour = edge.hour;
    }
  }
  const resolved = resolveEdge(cs, own);
  return resolved ? [resolved.nominal, resolved.unitEnd] : null;
}
function abstractEdgeAt(planet, hour, precision, approx) {
  const position = positionOf(planet, hour);
  const edge = { precision, approx, year: position.year, fromYear: position.year, toYear: position.year, month: position.month, day: position.day };
  if (precision === "hour") edge.hour = position.hour;
  return edge;
}
function abstractUnitEdge(planet, A, B, precision, approx) {
  const unit = unitOfSpan({ own: false, structure: planet, offsetHours: 0 }, null, A, B);
  if (!unit || unit.precision !== precision) return null;
  if (precision === "month") return { precision, approx, year: unit.year, fromYear: unit.year, toYear: unit.year, month: unit.month };
  if (precision === "year") return { precision, approx, year: unit.year, fromYear: unit.year, toYear: unit.year };
  const from = positionOf(planet, A).year;
  const to = positionOf(planet, B - 1).year;
  return { precision, approx, year: from, fromYear: from, toYear: to };
}
function fromEditorModelOwn(model, planet, calendar, frame, markers) {
  const errors = [];
  const notes = [];
  const cs = frame.structure;
  const roles = (edge, label) => {
    const span2 = calendarSpan(calendar, cs, edge, label, errors);
    if (!span2) return null;
    const A = toAbstractHour(frame, span2[0]);
    const B = toAbstractHour(frame, span2[1]);
    if (edge.precision === "hour") {
      const at = abstractEdgeAt(planet, A, "hour", edge.approx);
      return { start: at, end: at };
    }
    if (edge.precision === "day") {
      const at = abstractEdgeAt(planet, A, "day", edge.approx);
      return { start: at, end: at };
    }
    const same = abstractUnitEdge(planet, A, B, edge.precision, edge.approx);
    if (same) return { start: same, end: same };
    notes.push("\u041C\u0435\u0441\u044F\u0446 \u0438\u043B\u0438 \u0433\u043E\u0434 \u044D\u0442\u043E\u0433\u043E \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044F \u043D\u0435 \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u0435\u0442 \u0441 \u043C\u0435\u0441\u044F\u0446\u0435\u043C \u0438\u043B\u0438 \u0433\u043E\u0434\u043E\u043C \u0430\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u043E\u0433\u043E \u0441\u0447\u0451\u0442\u0430, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u0432 \u0442\u0430\u0431\u043B\u0438\u0446\u0443 \u043B\u044F\u0436\u0435\u0442 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0434\u043D\u0435\u0439.");
    return {
      start: abstractEdgeAt(planet, A, "day", edge.approx),
      end: abstractEdgeAt(planet, B - planet.hoursPerDay, "day", edge.approx)
    };
  };
  const first = roles(model.edges[0], model.range ? "\u041D\u0430\u0447\u0430\u043B\u043E" : "\u0414\u0430\u0442\u0430");
  const second = model.range ? roles(model.edges[1], "\u041A\u043E\u043D\u0435\u0446") : first;
  if (!first || !second) return { text: null, errors, notes: [...new Set(notes)] };
  const start = first.start;
  const end = second.end;
  if (start.fromYear < 1 || end.fromYear < 1) {
    errors.push(YEAR_ONE_ERROR);
    return { text: null, errors, notes: [...new Set(notes)] };
  }
  if (model.range && hourOf(planet, start) > hourOf(planet, end)) notes.push("\u041D\u0430\u0447\u0430\u043B\u043E \u043F\u043E\u0437\u0436\u0435 \u043A\u043E\u043D\u0446\u0430 \u2014 \u043A\u0440\u0430\u044F \u043F\u043E\u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F \u043C\u0435\u0441\u0442\u0430\u043C\u0438.");
  return { text: formatDateCell({ start, end }, markers, planet), errors, notes: [...new Set(notes)] };
}

// src/ui/DateEditModal.js
var PRECISIONS2 = [
  ["millennium", "\u0442\u044B\u0441\u044F\u0447\u0435\u043B\u0435\u0442\u0438\u0435"],
  ["century", "\u0432\u0435\u043A"],
  ["decade", "\u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u0435"],
  ["year", "\u0433\u043E\u0434"],
  ["month", "\u043C\u0435\u0441\u044F\u0446"],
  ["day", "\u0434\u0435\u043D\u044C"],
  ["hour", "\u0447\u0430\u0441"]
];
var DateEditModal = class extends import_obsidian6.Modal {
  constructor(app, options) {
    super(app);
    this.options = options;
    this.context = { structure: options.structure, calendar: options.calendar || null };
    this.model = toEditorModel(options.text || "", this.context);
    this.initialModel = JSON.stringify(this.model);
    this.fieldStructure = calendarFrame(this.context.calendar, this.context.structure).structure;
  }
  onOpen() {
    this.titleEl.setText("\u0414\u0430\u0442\u0430 \u0441\u043E\u0431\u044B\u0442\u0438\u044F");
    this.modalEl.addClass("chronology-date-modal");
    this.render();
  }
  onClose() {
    this.contentEl.empty();
  }
  render() {
    const { contentEl } = this;
    contentEl.empty();
    const calendar = this.context.calendar;
    contentEl.createDiv({
      cls: "chronology-date-modal-calendar",
      text: calendar ? `\u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C: ${calendar.name || "\u0431\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F"}` : "\u0410\u0431\u0441\u0442\u0440\u0430\u043A\u0442\u043D\u044B\u0439 \u0441\u0447\u0451\u0442 (\u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C \u043D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D)"
    });
    const modes = contentEl.createDiv({ cls: "chronology-date-modal-modes" });
    const modeButton = (label, range) => {
      const button = modes.createEl("button", { text: label, cls: "chronology-button" });
      if (this.model.range === range) button.addClass("is-active");
      button.addEventListener("click", () => {
        if (this.model.range === range) return;
        this.model.range = range;
        if (range) this.model.edges[1] = { ...this.model.edges[0] };
        this.render();
      });
    };
    modeButton("\u0422\u043E\u0447\u043A\u0430", false);
    modeButton("\u0418\u043D\u0442\u0435\u0440\u0432\u0430\u043B", true);
    const count = this.model.range ? 2 : 1;
    for (let index = 0; index < count; index += 1) this.renderEdge(contentEl, index);
    this.previewEl = contentEl.createDiv({ cls: "chronology-date-modal-preview" });
    this.updatePreview();
    const buttons = contentEl.createDiv({ cls: "chronology-date-modal-buttons" });
    const cancel = buttons.createEl("button", { text: "\u041E\u0442\u043C\u0435\u043D\u0430", cls: "chronology-button" });
    cancel.addEventListener("click", () => this.close());
    const save = buttons.createEl("button", { text: "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C", cls: "chronology-button mod-cta" });
    save.addEventListener("click", () => this.save());
  }
  renderEdge(container, index) {
    const edge = this.model.edges[index];
    const box = container.createDiv({ cls: "chronology-date-modal-edge" });
    const head = box.createDiv({ cls: "chronology-date-modal-edge-head" });
    head.createSpan({ text: this.model.range ? index === 0 ? "\u041D\u0430\u0447\u0430\u043B\u043E" : "\u041A\u043E\u043D\u0435\u0446" : "\u0414\u0430\u0442\u0430", cls: "chronology-date-modal-edge-title" });
    const approxLabel = head.createEl("label", { cls: "chronology-date-modal-approx" });
    const approx = approxLabel.createEl("input", { type: "checkbox" });
    approx.checked = Boolean(edge.approx);
    approxLabel.appendText("\u043E\u043A.");
    approx.addEventListener("change", () => {
      edge.approx = approx.checked;
      this.updatePreview();
    });
    const fields = box.createDiv({ cls: "chronology-date-modal-fields" });
    const field = (label) => {
      const wrap = fields.createDiv({ cls: "chronology-date-modal-field" });
      wrap.createSpan({ text: label, cls: "chronology-date-modal-label" });
      return wrap;
    };
    const numberInput = (label, key, attrs = {}) => {
      const input = field(label).createEl("input", { type: "number", attr: { step: "1", ...attrs } });
      input.value = String(edge[key]);
      input.addEventListener("input", () => {
        const value = Number(input.value);
        edge[key] = Number.isFinite(value) ? Math.trunc(value) : NaN;
        this.updatePreview();
      });
      input.addEventListener("keydown", (keyEvent) => {
        if (keyEvent.key === "Enter") {
          keyEvent.preventDefault();
          this.save();
        }
      });
      return input;
    };
    const precision = field("\u0442\u043E\u0447\u043D\u043E\u0441\u0442\u044C").createEl("select");
    for (const [value, label] of PRECISIONS2) {
      const option = precision.createEl("option", { text: label, value });
      if (value === edge.precision) option.selected = true;
    }
    precision.addEventListener("change", () => {
      edge.precision = precision.value;
      if (edge.precision === "decade") edge.year = Math.floor(edge.year / 10) * 10;
      this.render();
    });
    const p = edge.precision;
    if (p === "millennium" || p === "century") numberInput(p === "century" ? "\u0432\u0435\u043A" : "\u0442\u044B\u0441\u044F\u0447\u0435\u043B\u0435\u0442\u0438\u0435", "ordinal", { min: "1" });
    if (p === "hour" || p === "day") numberInput("\u0434\u0435\u043D\u044C", "day", { min: "1" });
    if (p === "hour" || p === "day" || p === "month") {
      const month = field("\u043C\u0435\u0441\u044F\u0446").createEl("select");
      this.fieldStructure.months.forEach((item, monthIndex) => {
        const option = month.createEl("option", { text: item.name, value: String(monthIndex + 1) });
        if (monthIndex + 1 === edge.month) option.selected = true;
      });
      month.addEventListener("change", () => {
        edge.month = Number(month.value);
        this.updatePreview();
      });
    }
    if (p !== "millennium" && p !== "century") {
      numberInput(p === "decade" ? "\u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u0435 (\u0433\u043E\u0434 \u043D\u0430 0)" : "\u0433\u043E\u0434", "year", p === "decade" ? { step: "10" } : {});
    }
    const eras = eraOptions(this.context.calendar);
    if (eras.length > 0) {
      const era = field("\u044D\u0440\u0430").createEl("select");
      for (const item of eras) {
        const option = era.createEl("option", { text: item.label, value: item.key });
        if (item.key === edge.eraKey) option.selected = true;
      }
      era.addEventListener("change", () => {
        edge.eraKey = era.value;
        this.updatePreview();
      });
    }
    if (p === "hour") numberInput("\u0447\u0430\u0441", "hour", { min: "0", max: String(this.fieldStructure.hoursPerDay - 1) });
  }
  result() {
    return fromEditorModel(this.model, this.context);
  }
  updatePreview() {
    if (!this.previewEl) return;
    const { text, errors, notes } = this.result();
    this.previewEl.empty();
    if (text) {
      const shown = this.previewEl.createDiv();
      shown.createSpan({ text: "\u041F\u043E\u043A\u0430\u0436\u0435\u0442\u0441\u044F \u043A\u0430\u043A: ", cls: "chronology-date-modal-label" });
      shown.createSpan({ text: describeDate(text, this.context) });
      const stored = this.previewEl.createDiv();
      stored.createSpan({ text: "\u0412 \u0442\u0430\u0431\u043B\u0438\u0446\u0435: ", cls: "chronology-date-modal-label" });
      stored.createEl("code", { text });
    }
    for (const error of errors) this.previewEl.createDiv({ text: error, cls: "chronology-date-modal-error" });
    for (const note of notes) this.previewEl.createDiv({ text: note, cls: "chronology-date-modal-note" });
  }
  save() {
    if (JSON.stringify(this.model) === this.initialModel) {
      this.close();
      return;
    }
    const { text, errors } = this.result();
    if (!text || errors.length > 0) {
      this.updatePreview();
      return;
    }
    this.close();
    this.options.onSave(text);
  }
};

// src/ui/TagGroupsModal.js
var import_obsidian7 = require("obsidian");
var TagGroupsModal = class extends import_obsidian7.Modal {
  constructor(app, view, onDone) {
    super(app);
    this.view = view;
    this.state = view.state;
    this.onDone = onDone;
    this.markdownChanged = false;
    this.openGroup = null;
  }
  onOpen() {
    this.modalEl.addClass("chronology-tag-groups-modal");
    syncTagGroups(this.state);
    this.render();
  }
  onClose() {
    this.contentEl.empty();
    if (this.onDone) this.onDone(this.markdownChanged);
  }
  persist() {
    return this.view.plugin.writeState(this.view.sourcePath, this.state);
  }
  async changed({ markdown = false } = {}) {
    if (markdown) this.markdownChanged = true;
    await this.persist();
    this.render();
  }
  filledCount(name) {
    let count = 0;
    for (const event of Object.values(this.state.events || {})) if (event.tags && event.tags[name]) count += 1;
    return count;
  }
  render() {
    const root = this.contentEl;
    root.empty();
    root.createEl("h3", { text: "\u0413\u0440\u0443\u043F\u043F\u044B \u0442\u0435\u0433\u043E\u0432" });
    root.createEl("p", {
      cls: "chronology-tag-groups-hint",
      text: "\u041A\u0430\u0436\u0434\u0430\u044F \u0433\u0440\u0443\u043F\u043F\u0430 \u2014 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u0430\u044F \u043A\u043E\u043B\u043E\u043D\u043A\u0430 \u0442\u0430\u0431\u043B\u0438\u0446\u044B \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435. \u041F\u043E\u0434\u0441\u043A\u0430\u0437\u043A\u0438 \u043F\u0440\u0438 \u0432\u0432\u043E\u0434\u0435 \u0431\u0435\u0440\u0443\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0438\u0437 \u0441\u0432\u043E\u0435\u0439 \u0433\u0440\u0443\u043F\u043F\u044B. \u041F\u043E\u0440\u044F\u0434\u043E\u043A \u0433\u0440\u0443\u043F\u043F \u0437\u0434\u0435\u0441\u044C \u2014 \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u043A\u043E\u043B\u043E\u043D\u043E\u043A."
    });
    const cols = this.view.plugin.getColumns();
    const head = root.createDiv({ cls: "chronology-tag-group-row is-head" });
    for (const text of ["", "\u0433\u0440\u0443\u043F\u043F\u0430", "\u043D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0439", "\u0437\u0430\u043F\u043E\u043B\u043D\u0435\u043D\u043E", ""]) head.createSpan({ text });
    const groups = this.state.tagGroups || [];
    groups.forEach((group, index) => this.renderGroupRow(root, group, index, groups.length, cols));
    const addRow = root.createDiv({ cls: "chronology-tag-group-add" });
    const input = addRow.createEl("input", { type: "text", attr: { placeholder: "\u0418\u043C\u044F \u043D\u043E\u0432\u043E\u0439 \u0433\u0440\u0443\u043F\u043F\u044B, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 \xAB\u0413\u043E\u0441\u0443\u0434\u0430\u0440\u0441\u0442\u0432\u043E\xBB" } });
    const addButton = addRow.createEl("button", { cls: "chronology-button", text: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u0443" });
    const add = async () => {
      const name = input.value.trim();
      const error = validateGroupName(this.state, name, cols);
      if (error) {
        new import_obsidian7.Notice(error);
        return;
      }
      this.state.tagGroups.push(newGroup(name, this.state.tagGroups.length));
      this.openGroup = name;
      await this.changed({ markdown: true });
    };
    addButton.addEventListener("click", add);
    input.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key === "Enter") add();
    });
    const actions = root.createDiv({ cls: "chronology-modal-actions" });
    actions.createEl("button", { cls: "chronology-button", text: "\u0413\u043E\u0442\u043E\u0432\u043E" }).addEventListener("click", () => this.close());
  }
  renderGroupRow(root, group, index, total, cols) {
    const row = root.createDiv({ cls: "chronology-tag-group-row" });
    const color = row.createEl("input", { type: "color" });
    color.value = group.color;
    color.addEventListener("change", async () => {
      group.color = color.value;
      await this.changed();
    });
    const name = row.createSpan({ cls: "chronology-tag-group-name", text: group.name });
    name.setAttr("title", "\u041D\u0430\u0436\u043C\u0438\u0442\u0435, \u0447\u0442\u043E\u0431\u044B \u043F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u0443 (\u0438 \u043A\u043E\u043B\u043E\u043D\u043A\u0443)");
    name.addEventListener("click", () => this.inlineEdit(name, group.name, async (next) => {
      const error = validateGroupName(this.state, next, cols, group.name);
      if (error) {
        new import_obsidian7.Notice(error);
        return false;
      }
      if (this.openGroup === group.name) this.openGroup = next;
      if (this.view.tableFilters && Object.prototype.hasOwnProperty.call(this.view.tableFilters, group.name)) {
        this.view.tableFilters[next] = this.view.tableFilters[group.name];
        delete this.view.tableFilters[group.name];
      }
      renameGroup(this.state, group.name, next);
      await this.changed({ markdown: true });
      return true;
    }));
    const multi = row.createEl("select");
    multi.createEl("option", { value: "main", text: "\u043F\u0435\u0440\u0432\u043E\u0435 \u2014 \u0433\u043B\u0430\u0432\u043D\u043E\u0435" });
    multi.createEl("option", { value: "equal", text: "\u0432\u0441\u0435 \u0440\u0430\u0432\u043D\u044B" });
    multi.value = group.mainFirst ? "main" : "equal";
    multi.addEventListener("change", async () => {
      group.mainFirst = multi.value === "main";
      await this.changed();
    });
    const filled = this.filledCount(group.name);
    const valuesButton = row.createEl("button", { cls: "chronology-text-action", text: `${filled} \u0441\u043E\u0431. \xB7 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F ${this.openGroup === group.name ? "\u25B4" : "\u25BE"}` });
    valuesButton.addEventListener("click", () => {
      this.openGroup = this.openGroup === group.name ? null : group.name;
      this.render();
    });
    const tools = row.createDiv({ cls: "chronology-tag-group-tools" });
    const up = tools.createEl("button", { cls: "chronology-editor-remove", text: "\u2191" });
    up.setAttr("title", "\u041A\u043E\u043B\u043E\u043D\u043A\u0443 \u043B\u0435\u0432\u0435\u0435");
    up.disabled = index === 0;
    up.addEventListener("click", async () => this.move(index, -1));
    const down = tools.createEl("button", { cls: "chronology-editor-remove", text: "\u2193" });
    down.setAttr("title", "\u041A\u043E\u043B\u043E\u043D\u043A\u0443 \u043F\u0440\u0430\u0432\u0435\u0435");
    down.disabled = index === total - 1;
    down.addEventListener("click", async () => this.move(index, 1));
    const del = tools.createEl("button", { cls: "chronology-editor-remove", text: "\xD7" });
    del.setAttr("title", "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u0443");
    del.addEventListener("click", () => {
      new SimpleConfirmModal(
        this.app,
        `\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u0443 \xAB${group.name}\xBB?`,
        filled ? `\u041A\u043E\u043B\u043E\u043D\u043A\u0430 \u0438\u0441\u0447\u0435\u0437\u043D\u0435\u0442 \u0438\u0437 \u0442\u0430\u0431\u043B\u0438\u0446\u044B, \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u0431\u0443\u0434\u0443\u0442 \u0441\u0442\u0451\u0440\u0442\u044B \u0443 ${filled} \u0441\u043E\u0431. \u041F\u0440\u0438 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u043C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0438 \u0437\u0430\u043C\u0435\u0442\u043A\u0430 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0438\u0448\u0435\u0442\u0441\u044F \u0431\u0435\u0437 \u044D\u0442\u043E\u0439 \u043A\u043E\u043B\u043E\u043D\u043A\u0438.` : "\u0413\u0440\u0443\u043F\u043F\u0430 \u043F\u0443\u0441\u0442\u0430\u044F, \u043A\u043E\u043B\u043E\u043D\u043A\u0430 \u0438\u0441\u0447\u0435\u0437\u043D\u0435\u0442 \u0438\u0437 \u0442\u0430\u0431\u043B\u0438\u0446\u044B.",
        "\u0423\u0434\u0430\u043B\u0438\u0442\u044C",
        async () => {
          removeGroup(this.state, group.name);
          if (this.view.tableFilters) delete this.view.tableFilters[group.name];
          if (this.openGroup === group.name) this.openGroup = null;
          await this.changed({ markdown: true });
        }
      ).open();
    });
    if (this.openGroup === group.name) this.renderValues(root, group);
  }
  async move(index, delta) {
    const groups = this.state.tagGroups;
    const target = index + delta;
    if (target < 0 || target >= groups.length) return;
    [groups[index], groups[target]] = [groups[target], groups[index]];
    await this.changed({ markdown: true });
  }
  renderValues(root, group) {
    const box = root.createDiv({ cls: "chronology-tag-values" });
    box.style.setProperty("--group-color", group.color);
    const counts = [...groupValueCounts(this.state, group.name).entries()].sort((a, b) => a[0].localeCompare(b[0], "ru"));
    if (!counts.length) {
      box.createDiv({ cls: "chronology-tag-group-muted", text: "\u0417\u043D\u0430\u0447\u0435\u043D\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442. \u041E\u043D\u0438 \u043F\u043E\u044F\u0432\u043B\u044F\u044E\u0442\u0441\u044F, \u043A\u043E\u0433\u0434\u0430 \u0432\u043F\u0438\u0441\u044B\u0432\u0430\u0435\u0448\u044C \u0438\u0445 \u0432 \u044F\u0447\u0435\u0439\u043A\u0438 \u044D\u0442\u043E\u0439 \u043A\u043E\u043B\u043E\u043D\u043A\u0438." });
      return;
    }
    box.createDiv({ cls: "chronology-tag-group-muted", text: "\u041A\u043B\u0438\u043A \u043F\u043E \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044E \u2014 \u043F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u0442\u044C \u0432\u043E \u0432\u0441\u0435\u0445 \u0441\u043E\u0431\u044B\u0442\u0438\u044F\u0445. \u0415\u0441\u043B\u0438 \u043D\u043E\u0432\u043E\u0435 \u0438\u043C\u044F \u0443\u0436\u0435 \u0435\u0441\u0442\u044C \u0432 \u0433\u0440\u0443\u043F\u043F\u0435, \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u0441\u043E\u043B\u044C\u044E\u0442\u0441\u044F." });
    const list = box.createDiv({ cls: "chronology-tag-values-list" });
    for (const [value, count] of counts) {
      const chip = list.createDiv({ cls: "chronology-region-chip chronology-tag-chip" });
      const label = chip.createSpan({ cls: "chronology-region-chip-name", text: value });
      chip.createSpan({ cls: "chronology-tag-value-count", text: String(count) });
      label.addEventListener("click", () => this.inlineEdit(label, value, async (next) => {
        const error = validateTagValue(next);
        if (error) {
          new import_obsidian7.Notice(error);
          return false;
        }
        const merging = groupValueCounts(this.state, group.name).has(next);
        const touched = renameTagValue(this.state, group.name, value, next);
        new import_obsidian7.Notice(merging ? `\xAB${value}\xBB \u0441\u043B\u0438\u0442\u043E \u0441 \xAB${next}\xBB, \u0441\u043E\u0431\u044B\u0442\u0438\u0439: ${touched}.` : `\u041F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u043D\u043E, \u0441\u043E\u0431\u044B\u0442\u0438\u0439: ${touched}.`);
        await this.changed({ markdown: true });
        return true;
      }));
      const remove = chip.createSpan({ cls: "chronology-region-chip-remove", text: "\xD7" });
      remove.setAttr("title", "\u0423\u0431\u0440\u0430\u0442\u044C \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \u0438\u0437 \u0432\u0441\u0435\u0445 \u0441\u043E\u0431\u044B\u0442\u0438\u0439");
      remove.addEventListener("click", () => {
        new SimpleConfirmModal(this.app, `\u0423\u0431\u0440\u0430\u0442\u044C \xAB${value}\xBB?`, `\u0417\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \u0431\u0443\u0434\u0435\u0442 \u0441\u043D\u044F\u0442\u043E \u0441 ${count} \u0441\u043E\u0431. \u0433\u0440\u0443\u043F\u043F\u044B \xAB${group.name}\xBB.`, "\u0423\u0431\u0440\u0430\u0442\u044C", async () => {
          removeTagValue(this.state, group.name, value);
          await this.changed({ markdown: true });
        }).open();
      });
    }
  }
  inlineEdit(element, current, commit) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "chronology-region-chip-input";
    input.value = current;
    element.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      const next = input.value.trim();
      if (save && next && next !== current && await commit(next)) return;
      this.render();
    };
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key === "Enter") finish(true);
      if (keyEvent.key === "Escape") finish(false);
    });
  }
};

// src/ui/BoardGraph.js
var import_obsidian8 = require("obsidian");

// src/graph/timeline.js
var LANE_PALETTE = ["#7f77dd", "#1d9e75", "#d85a30", "#378add", "#ba7517", "#d4537e", "#639922", "#5dcaa5", "#ef9f27", "#993c1d", "#85b7eb", "#afa9ec", "#888780", "#b4b2a9"];
function eventSpan(text, structure) {
  const interval = parseInterval(text, structure);
  if (!interval || !Number.isFinite(interval.start) || !Number.isFinite(interval.end)) return null;
  const start = Math.min(interval.start, interval.end);
  const last = Math.max(interval.start, interval.end);
  const end = Number.isInteger(last) && Number.isInteger(start) ? last + 1 : Math.max(last, start + 1 / 365);
  return { start, end };
}
function buildTimelineModel(state, structure) {
  const events = [];
  for (const id of state.order || []) {
    const source = state.events[id];
    if (!source) continue;
    const span2 = eventSpan(source.date, structure);
    if (!span2) continue;
    events.push({ id, t: source.title || "(\u0431\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F)", start: span2.start, end: span2.end, source });
  }
  const byId = new Map(events.map((e) => [e.id, e]));
  for (const e of events) {
    e.causes = [];
    e.effects = [];
    e.children = [];
    e.parent = null;
  }
  for (const e of events) {
    for (const relation of e.source.relations || []) {
      if (relation.type !== "leads") continue;
      const target = byId.get(relation.to);
      if (!target || target === e) continue;
      e.effects.push(target);
      target.causes.push(e);
    }
    if (e.source.parentId && byId.has(e.source.parentId)) {
      e.parent = byId.get(e.source.parentId);
      e.parent.children.push(e);
    }
  }
  const first = events.length ? Math.min(...events.map((e) => e.start)) : 0;
  const last = events.length ? Math.max(...events.map((e) => e.end)) : 1;
  return { events, byId, first, last };
}

// src/graph/board.js
var NO_VALUE = "\u0411\u0435\u0437 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F";
var ALL_LANE = "\u0412\u0441\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F";
var BOARD = { K: 9, CW: 200, CH: 50, GAP: 14, ZTOP: 30, CAP: 20, ZMIN: 70, ZPAD: 24, ZGAP: 16, TOP: 14 };
var PERIOD_PALETTE = ["#b5832a", "#8a5cc2", "#2a8fa3", "#c2507a", "#6f8a2a", "#a0522d", "#3d6fb6", "#2e8b57", "#a33ea1", "#c9a227", "#b23a3a", "#5b6b7a"];
function isPeriodRecord(event) {
  return !!event && event.kind === "period";
}
function boardState(state, preferredGroup = "\u0420\u0435\u0433\u0438\u043E\u043D") {
  if (!state.board || typeof state.board !== "object") state.board = {};
  const board = state.board;
  if (!board.y || typeof board.y !== "object") board.y = {};
  if (!board.closed || typeof board.closed !== "object") board.closed = {};
  if (!board.yBy || typeof board.yBy !== "object") board.yBy = {};
  if (!board.laneOrder || typeof board.laneOrder !== "object") board.laneOrder = {};
  const groups = (state.tagGroups || []).map((g) => g.name);
  if (typeof board.groupBy !== "string" || board.groupBy && !groups.includes(board.groupBy)) {
    board.groupBy = groups.includes(preferredGroup) ? preferredGroup : groups[0] || "";
  }
  if (board.filterMode !== "hide") board.filterMode = "dim";
  return board;
}
function boardPositions(board) {
  const key = board.groupBy || "__none";
  if (!board.yBy[key]) board.yBy[key] = {};
  return board.yBy[key];
}
function buildBoardModel(state, structure, groupBy = "", laneOrder = []) {
  const model = buildTimelineModel(state, structure);
  if (!groupBy) {
    model.mainRegion = () => ALL_LANE;
    model.lanes = [ALL_LANE];
    model.regionColor = /* @__PURE__ */ new Map([[ALL_LANE, "#888780"]]);
  } else {
    const main = (e) => eventTagValues(e.source, groupBy)[0] || NO_VALUE;
    const counts = /* @__PURE__ */ new Map();
    for (const e of model.events) counts.set(main(e), (counts.get(main(e)) || 0) + 1);
    const lanes = [...counts.keys()].sort((a, b) => (a === NO_VALUE) - (b === NO_VALUE) || counts.get(b) - counts.get(a) || a.localeCompare(b, "ru"));
    model.mainRegion = main;
    model.lanes = lanes;
    model.regionColor = new Map(lanes.map((r, i) => [r, r === NO_VALUE ? "#888780" : LANE_PALETTE[i % LANE_PALETTE.length]]));
  }
  if (Array.isArray(laneOrder) && laneOrder.length) {
    const known = laneOrder.filter((r) => model.lanes.includes(r));
    const colors = model.regionColor;
    model.lanes = [...known, ...model.lanes.filter((r) => !known.includes(r))];
    model.regionColor = colors;
  }
  const periods = model.events.filter((e) => isPeriodRecord(e.source));
  const cards = model.events.filter((e) => !isPeriodRecord(e.source));
  const periodOf = (e) => {
    const seen = /* @__PURE__ */ new Set();
    let p = e.parent;
    while (p && !seen.has(p.id)) {
      if (isPeriodRecord(p.source)) return p;
      seen.add(p.id);
      p = p.parent;
    }
    return null;
  };
  const periodColor = /* @__PURE__ */ new Map();
  const outer = (p) => {
    const list = [];
    const seen = /* @__PURE__ */ new Set();
    let q = p.parent;
    while (q && !seen.has(q.id)) {
      if (isPeriodRecord(q.source)) list.push(q);
      seen.add(q.id);
      q = q.parent;
    }
    return list;
  };
  const ordered = [...periods].sort((a, b) => outer(a).length - outer(b).length || a.start - b.start);
  ordered.forEach((p, i) => {
    const laneHues = [p, ...cards.filter((c) => periodOf(c) === p)].map((x) => hue(model.regionColor.get(model.mainRegion(x))));
    const gapTo = (c) => Math.min(...laneHues.map((h) => hueGap(hue(c), h)));
    const taken = new Set(outer(p).map((q) => periodColor.get(q.id)));
    const used = new Set(periodColor.values());
    const ring = [...PERIOD_PALETTE.slice(i % PERIOD_PALETTE.length), ...PERIOD_PALETTE.slice(0, i % PERIOD_PALETTE.length)].filter((c) => !taken.has(c));
    const pick = ring.find((c) => !used.has(c) && gapTo(c) >= 40) || ring.find((c) => gapTo(c) >= 40) || [...ring].sort((a, b) => gapTo(b) - gapTo(a))[0];
    periodColor.set(p.id, pick);
  });
  const undated = (state.order || []).filter((id) => state.events[id] && !model.byId.has(id)).length;
  return { ...model, periods, cards, periodColor, periodOf, undated };
}
function hue(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255;
  const g = (n >> 8 & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (!d) return null;
  let h = max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}
function hueGap(a, b) {
  if (a === null || b === null) return 180;
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}
function cardHeight(e) {
  const lines = Math.max(1, Math.min(3, Math.ceil(String(e.t || "").length / 24)));
  return 30 + lines * 16;
}
function periodsOver(model, e) {
  const list = [];
  const seen = /* @__PURE__ */ new Set();
  for (let q = model.periodOf(e); q && !seen.has(q.id); q = model.periodOf(q)) {
    list.push(q);
    seen.add(q.id);
  }
  return list;
}
var FOLD_EVENTS = 3;
function foldedRows(model, p, region) {
  const inLane = (e) => model.mainRegion(e) === region;
  const deep = (q) => model.cards.filter((e) => inLane(e) && periodsOver(model, e).includes(q));
  const subs = model.periods.filter((q) => model.periodOf(q) === p && (inLane(q) || deep(q).length)).map((q) => ({ kind: "period", rec: q, count: deep(q).length }));
  const own = model.cards.filter((e) => inLane(e) && model.periodOf(e) === p).sort((a, b) => a.start - b.start);
  const shown = own.slice(0, FOLD_EVENTS).map((e) => ({ kind: "event", rec: e }));
  const rows = [...subs, ...shown].sort((a, b) => a.rec.start - b.rec.start);
  const more = own.length - shown.length;
  return { rows, more, total: deep(p).length };
}
var FOLD_ROW = 17;
function foldedHeight(p, rows) {
  const n = rows ? rows.rows.length + (rows.more ? 1 : 0) : 1;
  return cardHeight(p) + 2 + n * FOLD_ROW;
}
function pack(items, startY, { CW, CH, GAP }) {
  const placed = [];
  let bottom = startY;
  for (const it of items) {
    const h = it.h || CH;
    const top = it.top || 0;
    let y = startY;
    for (let again = true; again; ) {
      again = false;
      for (const p of placed) {
        const a0 = it.x - (it.l || 0);
        const a1 = it.x + CW + (it.r || 0);
        const b0 = p.x - (p.l || 0);
        const b1 = p.x + CW + (p.r || 0);
        if (a0 < b1 + GAP && b0 < a1 + GAP && y - top < p.y + p.hh + GAP && p.y - (p.top || 0) < y + h + GAP) {
          y = Math.max(p.y + p.hh + GAP + top, y + 1);
          again = true;
        }
      }
    }
    it.y = y;
    it.hh = h;
    placed.push(it);
    bottom = Math.max(bottom, y + h);
  }
  return bottom;
}
function layoutBoard(model, board, x, dims = BOARD) {
  const closed = board.closed || {};
  const saved = board.y || {};
  const closedPeriod = (e) => {
    const over = periodsOver(model, e);
    for (let i = over.length - 1; i >= 0; i--) if (closed[over[i].id]) return over[i];
    return null;
  };
  const within = (e, p) => periodsOver(model, e).includes(p);
  const zones = [];
  const offset = /* @__PURE__ */ new Map();
  const heights = /* @__PURE__ */ new Map();
  const lonelyIds = [];
  let top = dims.TOP;
  for (const region of model.lanes) {
    const inZone = model.cards.filter((e) => model.mainRegion(e) === region);
    const lonely = model.periods.filter((p) => model.mainRegion(p) === region && !inZone.some((e) => within(e, p)) && !closedPeriod(p)).sort((a, b) => a.start - b.start);
    lonelyIds.push(...lonely.map((p) => p.id));
    const head = dims.ZTOP;
    const grouped = model.periods.flatMap((p) => inZone.filter((e) => model.periodOf(e) === p).sort((a, b) => a.start - b.start));
    const rest = inZone.filter((e) => !model.periodOf(e)).sort((a, b) => a.start - b.start);
    const items = [...lonely, ...grouped, ...rest].map((e) => {
      const p = closedPeriod(e);
      const h = p ? foldedHeight(p, foldedRows(model, p, region)) : cardHeight(e);
      heights.set(e.id, h);
      const room = !p && board.marks ? board.marks(e.id) : null;
      return { id: e.id, x: x(e.start), h: room ? Math.max(h, room.h) : h, l: room ? room.l : 0, r: room ? room.r : 0 };
    });
    let bottom = pack(items, head + 4, dims);
    for (const it of items) {
      const own = saved[it.id];
      const y = Number.isFinite(own) ? Math.max(dims.ZTOP, own) : it.y;
      offset.set(it.id, y);
      const e = model.byId.get(it.id);
      if (!closedPeriod(e)) bottom = Math.max(bottom, y + heights.get(it.id));
    }
    const height = Math.max(dims.ZMIN, bottom + dims.ZPAD);
    zones.push({ region, y: top, h: height, head, color: model.regionColor.get(region) });
    top += height + dims.ZGAP;
  }
  const zoneOf = new Map(zones.map((z) => [z.region, z]));
  const cardY = (e) => zoneOf.get(model.mainRegion(e)).y + offset.get(e.id);
  const anchorOf = (p, region) => model.cards.filter((e) => model.mainRegion(e) === region && within(e, p)).sort((a, b) => a.start - b.start)[0] || null;
  const heightOf = (id) => heights.get(id) || dims.CH;
  const isLonely = (p) => lonelyIds.includes(p.id);
  return { zones, zoneOf, cardY, closedPeriod, within, anchorOf, isLonely, heightOf, offset, height: top };
}

// src/ui/BoardGraph.js
var SVG = "http://www.w3.org/2000/svg";
function div(parent, cls, text) {
  const node = document.createElement("div");
  if (cls) node.className = cls;
  if (text !== void 0) node.textContent = text;
  if (parent) parent.appendChild(node);
  return node;
}
function span(parent, cls, text) {
  const node = document.createElement("span");
  if (cls) node.className = cls;
  if (text !== void 0) node.textContent = text;
  parent.appendChild(node);
  return node;
}
var BoardGraph = class {
  constructor(view, host) {
    this.view = view;
    this.state = view.state;
    this.structure = structureOf(this.state);
    this.board = boardState(this.state, view.plugin.getColumns().region);
    this.model = buildBoardModel(this.state, this.structure, this.board.groupBy, this.board.laneOrder[this.board.groupBy]);
    this.positions = boardPositions(this.board);
    this.passes = (e) => view.passesTableFilters(e.source);
    this.hideFiltered = this.board.filterMode === "hide";
    const first = this.model.first;
    this.T0 = Math.floor(first) - 20;
    this.T1 = Math.ceil(this.model.last) + 20;
    this.x = (t) => (t - this.T0) * BOARD.K;
    this.markRoom = this.computeMarkRoom();
    this.layout = layoutBoard(this.model, { y: this.positions, closed: this.board.closed, marks: (id) => this.markRoom.get(id) }, this.x);
    this.selPeriod = view.boardSelPeriod ? this.model.byId.get(view.boardSelPeriod) || null : null;
    this.selThread = null;
    this.cardEl = /* @__PURE__ */ new Map();
    this.root = div(host, "chronology-board");
    this.stage = div(this.root, "chronology-board-stage");
    this.bg = document.createElementNS(SVG, "svg");
    this.bg.setAttribute("class", "chronology-board-bg");
    this.stage.appendChild(this.bg);
    this.ruler = document.createElementNS(SVG, "svg");
    this.ruler.setAttribute("class", "chronology-board-ruler");
    this.stage.appendChild(this.ruler);
    this.zoneLabels = div(this.stage, "chronology-board-zone-labels");
    this.world = div(this.stage, "chronology-board-world");
    this.threads = document.createElementNS(SVG, "svg");
    this.threads.setAttribute("class", "chronology-board-threads");
    this.world.appendChild(this.threads);
    this.info = div(this.root, "chronology-board-info");
    if (!this.board.view || !Number.isFinite(this.board.view.s)) this.board.view = this.initialView();
    this.v = this.board.view;
    if (view.boardReveal) {
      this.centerOn(view.boardReveal);
      view.boardReveal = null;
    }
    this.build();
    this.bindStage();
    this.apply();
    this.showInfo();
    this.resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.apply()) : null;
    if (this.resizeObserver) this.resizeObserver.observe(this.stage);
  }
  initialView() {
    const sel = this.view.selectedId && this.model.byId.get(this.view.selectedId);
    const t = sel ? sel.start : this.model.first;
    return { x: 40 - this.x(t) * 0.8, y: 34, s: 0.8 };
  }
  centerOn(id) {
    const e = this.model.byId.get(id);
    if (!e) return;
    const target = this.model.periodOf(e) && this.board.closed[this.model.periodOf(e).id] ? null : e;
    const w = this.stage.clientWidth || 900;
    const h = this.stage.clientHeight || 600;
    const zone = this.layout.zoneOf.get(this.model.mainRegion(e));
    const y = target && !isPeriodRecord(e.source) ? this.layout.cardY(e) : zone.y;
    this.v.x = w / 2 - (this.x(e.start) + BOARD.CW / 2) * this.v.s;
    this.v.y = h / 2 - (y + BOARD.CH / 2) * this.v.s;
  }
  yearText(t) {
    return formatYear(Math.floor(t), this.state.calendars, this.state.activeCalendar, this.structure);
  }
  // dates on the board read in the active calendar, like the ruler, the table and the panel
  dateText(e) {
    return formatDateDisplay(e.source.date, this.state.calendars, this.state.activeCalendar, this.structure) || e.source.date || "";
  }
  // periods a record lies in, outermost first: drawn as stripes on the card's left edge
  periodChain(e) {
    const chain = [];
    const seen = /* @__PURE__ */ new Set();
    let p = e.parent;
    while (p && !seen.has(p.id)) {
      if (isPeriodRecord(p.source)) chain.unshift(p);
      seen.add(p.id);
      p = p.parent;
    }
    return chain;
  }
  stripes(card, periods) {
    if (!periods.length) return;
    card.classList.add("has-stripes");
    const host = div(card, "chronology-board-stripes");
    for (const p of periods) {
      const s = div(host, "chronology-board-stripe");
      s.style.background = this.model.periodColor.get(p.id);
      s.title = p.t;
    }
    card.style.setProperty("--stripes", String(periods.length));
  }
  // the path of periods over a hovered card: names, years, fold; the innermost period's cards are outlined
  showPeriodsOver(card, chain) {
    clearTimeout(this.hoverTimer);
    if (this.hoverCap) this.hoverCap.remove();
    for (const c of this.world.querySelectorAll(".is-member-hover")) c.classList.remove("is-member-hover");
    const cap = div(this.world, "chronology-board-hovercap");
    cap.style.left = card.style.left;
    cap.style.top = `${parseFloat(card.style.top) - 21}px`;
    chain.forEach((p, i) => {
      if (i) span(cap, "chronology-board-hovercap-sep", "\u203A");
      const item = span(cap, "chronology-board-hovercap-item");
      item.style.setProperty("--pc", this.model.periodColor.get(p.id));
      const name = span(item, "chronology-board-caption-name", p.t);
      name.title = "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434 \u0432 \u043F\u0430\u043D\u0435\u043B\u0438";
      name.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.view.selectedId = p.id;
        this.view.graphEditorOpen = true;
        this.view.render();
      });
      span(item, "chronology-board-caption-years", this.dateText(p));
      const fold = span(item, "chronology-board-hovercap-fold", "\u0441\u0432\u0435\u0440\u043D\u0443\u0442\u044C");
      fold.title = "\u0421\u043E\u0431\u0440\u0430\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434 \u0432 \u043E\u0434\u043D\u0443 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443";
      fold.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.fold(p, true);
      });
    });
    cap.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    cap.addEventListener("mouseenter", () => clearTimeout(this.hoverTimer));
    cap.addEventListener("mouseleave", () => this.hidePeriodsSoon());
    this.hoverCap = cap;
    const inner = chain[chain.length - 1];
    for (const [id, el] of this.cardEl) {
      const rec = this.model.byId.get(id);
      if (rec && this.periodChain(rec).includes(inner)) {
        el.classList.add("is-member-hover");
        el.style.setProperty("--hc", this.model.periodColor.get(inner.id));
      }
    }
  }
  hidePeriodsSoon() {
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => {
      if (this.hoverCap) this.hoverCap.remove();
      this.hoverCap = null;
      for (const c of this.world.querySelectorAll(".is-member-hover")) c.classList.remove("is-member-hover");
    }, 700);
  }
  // ── drawing ──
  build() {
    this.cardEl.clear();
    this.periodCardEl = /* @__PURE__ */ new Map();
    const { model, layout, x } = this;
    const width = x(this.T1);
    const height = layout.height + 80;
    for (const node of [...this.world.children]) if (node !== this.threads) node.remove();
    this.world.style.width = `${width}px`;
    this.world.style.height = `${height}px`;
    this.threads.setAttribute("width", String(width));
    this.threads.setAttribute("height", String(height));
    for (const p of model.periods) {
      const color = model.periodColor.get(p.id);
      if (layout.closedPeriod(p)) continue;
      const regions = [...new Set(model.cards.filter((e) => layout.within(e, p)).map((e) => model.mainRegion(e)))];
      if (!regions.includes(model.mainRegion(p))) regions.push(model.mainRegion(p));
      for (const region of regions) {
        const anchor = layout.anchorOf(p, region);
        const zone = layout.zoneOf.get(region);
        if (!zone) continue;
        if (this.board.closed[p.id] && anchor) {
          const card2 = div(this.world, "chronology-board-card is-folded is-period");
          card2.style.setProperty("--pc", color);
          card2.style.left = `${x(anchor.start)}px`;
          card2.style.top = `${layout.cardY(anchor)}px`;
          this.stripes(card2, [...this.periodChain(p), p]);
          const fy = eventYears(p.source, this.structure);
          const rows = foldedRows(model, p, region);
          card2.style.minHeight = `${foldedHeight(p, rows)}px`;
          const meta2 = div(card2, "chronology-board-card-date chronology-board-card-meta");
          span(meta2, "chronology-board-card-when", `${this.dateText(p)}${fy ? ` \xB7 ${yearsText(fy)}` : ""}`);
          div(card2, "chronology-board-card-title", p.t);
          const list = div(card2, "chronology-board-fold-list");
          for (const r of rows.rows) {
            if (r.kind === "period") {
              const q = r.rec;
              const row = div(list, "chronology-board-fold-sub");
              row.style.setProperty("--qc", model.periodColor.get(q.id));
              span(row, "chronology-board-fold-name", q.t);
              span(row, "chronology-board-fold-n", String(r.count));
              row.title = `${q.t} \xB7 ${this.dateText(q)} \xB7 ${r.count} ${eventsWord(r.count)}`;
            } else {
              const ev = r.rec;
              const row = div(list, "chronology-board-fold-ev");
              span(row, "chronology-board-fold-year", this.dateText(ev));
              span(row, "chronology-board-fold-name", ev.t);
              row.title = `${this.dateText(ev)} \xB7 ${ev.t}`;
            }
          }
          if (rows.more) div(list, "chronology-board-fold-more", `\u0438 \u0435\u0449\u0451 ${rows.more} ${eventsWord(rows.more)}`);
          const unfold = div(card2, "chronology-board-unfold", "\u25B8");
          unfold.title = "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434";
          unfold.addEventListener("click", (ev) => {
            ev.stopPropagation();
            this.fold(p, false);
          });
          if (this.view.selectedId === p.id) card2.classList.add("is-selected");
          card2.addEventListener("pointerdown", (ev) => {
            if (ev.button !== 0 || ev.target === unfold) {
              ev.stopPropagation();
              return;
            }
            this.startFolded(ev, p, region, anchor, card2);
          });
          card2.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            this.recordMenu(ev, p);
          });
          const over = this.periodChain(p);
          if (over.length) {
            card2.addEventListener("mouseenter", () => this.showPeriodsOver(card2, over));
            card2.addEventListener("mouseleave", () => this.hidePeriodsSoon());
          }
          continue;
        }
        if (anchor) continue;
        if (!layout.isLonely(p)) continue;
        const card = div(this.world, "chronology-board-card is-period");
        card.style.setProperty("--pc", color);
        card.style.left = `${x(p.start)}px`;
        card.style.top = `${layout.cardY(p)}px`;
        card.style.minHeight = `${layout.heightOf(p.id)}px`;
        const outer = this.periodChain(p);
        this.stripes(card, [...outer, p]);
        const years = eventYears(p.source, this.structure);
        const meta = div(card, "chronology-board-card-date chronology-board-card-meta");
        span(meta, "chronology-board-card-when", `${this.dateText(p)}${years ? ` \xB7 ${yearsText(years)}` : ""}`);
        div(card, "chronology-board-card-title", p.t);
        const handle = div(card, "chronology-board-card-handle");
        handle.title = "\u041F\u0440\u043E\u0442\u044F\u043D\u0443\u0442\u044C \u043D\u0438\u0442\u043A\u0443 \u043A \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u044E";
        if (this.view.selectedId === p.id) card.classList.add("is-selected");
        card.addEventListener("pointerdown", (ev) => {
          if (ev.button !== 0) return;
          if (ev.target === handle || ev.altKey) this.startLink(ev, p);
          else this.startCard(ev, p, card);
        });
        card.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.recordMenu(ev, p);
        });
        if (outer.length) {
          card.addEventListener("mouseenter", () => this.showPeriodsOver(card, outer));
          card.addEventListener("mouseleave", () => this.hidePeriodsSoon());
        }
        this.periodCardEl.set(p.id, card);
      }
    }
    for (const [id, el] of this.periodCardEl) this.cardEl.set(id, el);
    for (const e of model.cards) {
      if (layout.closedPeriod(e)) continue;
      const passes = this.passes(e);
      if (!passes && this.hideFiltered) continue;
      const card = div(this.world, `chronology-board-card${passes ? "" : " is-filtered"}`);
      const p = model.periodOf(e);
      if (p) card.style.setProperty("--pc", model.periodColor.get(p.id));
      this.stripes(card, this.periodChain(e));
      card.style.left = `${x(e.start)}px`;
      card.style.top = `${layout.cardY(e)}px`;
      card.style.minHeight = `${layout.heightOf(e.id)}px`;
      const ey = eventYears(e.source, this.structure);
      const line = div(card, "chronology-board-card-date", `${this.dateText(e)}${ey ? ` \xB7 ${yearsText(ey)}` : ""}`);
      if (e.parent && !isPeriodRecord(e.parent.source)) {
        line.appendChild(document.createTextNode(" \xB7 "));
        span(line, "chronology-board-card-in", e.parent.t);
      }
      div(card, "chronology-board-card-title", e.t);
      const years = eventYears(e.source, this.structure);
      if (years) {
        const bar = div(card, "chronology-board-card-dur");
        bar.style.width = `${Math.max(3, Math.min(1, years / this.view.maxEventYears()) * BOARD.CW)}px`;
        bar.title = `${Math.round(years)} \u0438\u0437 ${this.view.maxEventYears()} \u043B\u0435\u0442`;
      }
      const handle = div(card, "chronology-board-card-handle");
      handle.title = "\u041F\u0440\u043E\u0442\u044F\u043D\u0443\u0442\u044C \u043D\u0438\u0442\u043A\u0443 \u043A \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u044E";
      card.title = e.t + (e.parent ? `
\u0412 \u0441\u043E\u0441\u0442\u0430\u0432\u0435: ${e.parent.t}` : "");
      card.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0) return;
        if (ev.target === handle || ev.altKey) this.startLink(ev, e);
        else this.startCard(ev, e, card);
      });
      card.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.recordMenu(ev, e);
      });
      const chain = this.periodChain(e);
      if (chain.length) {
        card.addEventListener("mouseenter", () => this.showPeriodsOver(card, chain));
        card.addEventListener("mouseleave", () => this.hidePeriodsSoon());
      }
      this.cardEl.set(e.id, card);
    }
    this.decorate();
    this.drawThreads();
  }
  box(id) {
    const { model, layout, x } = this;
    const e = model.byId.get(id);
    if (!e) return null;
    if (isPeriodRecord(e.source)) {
      const region = model.mainRegion(e);
      const outer = layout.closedPeriod(e);
      if (outer) {
        const a = layout.anchorOf(outer, region) || model.lanes.map((r) => layout.anchorOf(outer, r)).find(Boolean);
        if (a) {
          const y3 = layout.cardY(a);
          const h3 = layout.heightOf(a.id);
          return { x: x(a.start), y: y3, w: BOARD.CW, h: h3, hy: y3 + h3 / 2, key: `${outer.id}|${model.mainRegion(a)}` };
        }
      }
      const anchor = layout.anchorOf(e, region);
      if (anchor && this.board.closed[e.id]) {
        const y3 = layout.cardY(anchor);
        const h3 = layout.heightOf(anchor.id);
        return { x: x(anchor.start), y: y3, w: BOARD.CW, h: h3, hy: y3 + h3 / 2, key: `${e.id}|${region}` };
      }
      if (anchor) {
        const y3 = layout.cardY(anchor);
        const h3 = layout.heightOf(anchor.id);
        return { x: x(anchor.start), y: y3, w: BOARD.CW, h: h3, hy: y3 + h3 / 2, key: e.id };
      }
      const y2 = layout.offset.has(e.id) ? layout.cardY(e) : layout.zoneOf.get(region).y + BOARD.ZTOP;
      const h2 = layout.heightOf(e.id);
      return { x: x(e.start), y: y2, w: BOARD.CW, h: h2, hy: y2 + h2 / 2, key: e.id };
    }
    const folded = layout.closedPeriod(e);
    const v = folded ? layout.anchorOf(folded, model.mainRegion(e)) : e;
    const y = layout.cardY(v);
    const h = layout.heightOf(v.id);
    return { x: x(v.start), y, w: BOARD.CW, h, hy: y + h / 2, key: folded ? `${folded.id}|${model.mainRegion(e)}` : e.id };
  }
  threadPath(A, B) {
    const sx = A.x + A.w;
    const sy = A.hy;
    const ex = B.x;
    const ey = B.hy;
    if (ex >= sx + 24) {
      const dx = Math.max(30, (ex - sx) / 2);
      return `M${sx} ${sy} C${sx + dx} ${sy} ${ex - dx} ${ey} ${ex} ${ey}`;
    }
    const lo = Math.max(A.x, B.x);
    const hi = Math.min(A.x + A.w, B.x + B.w);
    const c1 = hi > lo + 20 ? (lo + hi) / 2 : A.x + A.w - 24;
    const c2 = hi > lo + 20 ? (lo + hi) / 2 : B.x + 24;
    if (B.y >= A.y + A.h) {
      const y1 = A.y + A.h;
      const y2 = B.y;
      const m = (y2 - y1) / 2;
      return `M${c1} ${y1} C${c1} ${y1 + m} ${c2} ${y2 - m} ${c2} ${y2}`;
    }
    if (B.y + B.h <= A.y) {
      const y1 = A.y;
      const y2 = B.y + B.h;
      const m = (y1 - y2) / 2;
      return `M${c1} ${y1} C${c1} ${y1 - m} ${c2} ${y2 + m} ${c2} ${y2}`;
    }
    return `M${sx} ${sy} C${sx + 30} ${sy} ${ex - 30} ${ey} ${ex} ${ey}`;
  }
  drawThreads() {
    const svg = this.threads;
    while (svg.firstChild) svg.firstChild.remove();
    const defs = document.createElementNS(SVG, "defs");
    const tips = { arrow: "M0 1 L9 5 L0 9 z", bar: "M7 0 L7 10", dot: "M5 2.2 a2.8 2.8 0 1 0 0.01 0" };
    for (const [shape, d] of Object.entries(tips)) {
      for (const hot of [false, true]) {
        const marker = document.createElementNS(SVG, "marker");
        const attrs = { id: `chronology-board-end-${shape}${hot ? "-hot" : ""}`, viewBox: "0 0 10 10", refX: shape === "dot" ? "5" : "8", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" };
        for (const [k, v] of Object.entries(attrs)) marker.setAttribute(k, v);
        const tip = document.createElementNS(SVG, "path");
        tip.setAttribute("d", d);
        tip.setAttribute("class", `chronology-board-arrow is-${shape} ${hot ? "is-hot" : "is-normal"}`);
        marker.appendChild(tip);
        defs.appendChild(marker);
      }
    }
    svg.appendChild(defs);
    const sel = this.view.selectedId;
    const seen = /* @__PURE__ */ new Set();
    const marks = [];
    for (const e of this.model.events) {
      for (const r of e.source.relations || []) {
        const t = this.model.byId.get(r.to);
        if (!t || t === e) continue;
        const type = threadType(this.state, r.type);
        const filteredOut = !this.passes(e) || !this.passes(t);
        if (filteredOut && this.hideFiltered && !isPeriodRecord(e.source) && !isPeriodRecord(t.source)) continue;
        const A = this.box(e.id);
        const B = this.box(t.id);
        if (!A || !B || A.key === B.key) continue;
        const pairKey = isDirected(type) ? `${A.key}>${B.key}|${type.id}` : `${[A.key, B.key].sort().join("~")}|${type.id}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        if (type.draw === "mark") {
          marks.push({ e, t, type, filteredOut });
          continue;
        }
        const isSel = !!this.selThread && this.selThread[0] === e.id && this.selThread[1] === t.id && this.selThread[2] === r.type;
        const hot = isSel || sel && (e.id === sel || t.id === sel);
        const d = this.threadPath(A, B);
        const path = document.createElementNS(SVG, "path");
        path.setAttribute("d", d);
        path.setAttribute("class", `chronology-board-thread is-${type.pattern}${hot ? " is-hot" : sel || filteredOut ? " is-faint" : ""}${isSel ? " is-selected" : ""}`);
        const end = type.end === "both" ? "arrow" : type.end;
        if (end !== "none") {
          const ref = `url(#chronology-board-end-${end}${hot ? "-hot" : ""})`;
          path.setAttribute("marker-end", ref);
          if (type.end === "both") path.setAttribute("marker-start", ref);
        }
        svg.appendChild(path);
        const hit = document.createElementNS(SVG, "path");
        hit.setAttribute("d", d);
        hit.setAttribute("class", "chronology-board-thread-hit");
        const title = document.createElementNS(SVG, "title");
        title.textContent = `${type.name}: ${e.t} \u2192 ${t.t}`;
        hit.appendChild(title);
        hit.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        hit.addEventListener("click", () => {
          this.selThread = isSel ? null : [e.id, t.id, r.type];
          this.drawThreads();
          this.showInfo();
        });
        hit.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.threadMenu(ev, e.id, t.id, r.type);
        });
        svg.appendChild(hit);
      }
    }
    this.drawMarks(marks);
  }
  // room the marks take beside each card, so automatic placement keeps neighbours clear of them
  computeMarkRoom() {
    const count = /* @__PURE__ */ new Map();
    const get = (id) => {
      if (!count.has(id)) count.set(id, { L: 0, R: 0 });
      return count.get(id);
    };
    const seen = /* @__PURE__ */ new Set();
    for (const e of this.model.events) {
      for (const r of e.source.relations || []) {
        const t = this.model.byId.get(r.to);
        if (!t || t === e) continue;
        const type = threadType(this.state, r.type);
        if (type.draw !== "mark") continue;
        const k = isDirected(type) ? `${e.id}>${t.id}|${type.id}` : `${[e.id, t.id].sort().join("~")}|${type.id}`;
        if (seen.has(k)) continue;
        seen.add(k);
        get(e.id).R += 1;
        if (isDirected(type)) get(t.id).L += 1;
        else get(t.id).R += 1;
      }
    }
    const width = { year: 66, name: 166, word: 104, pair: 46, dot: 34 }[this.board.markLabel || "year"] || 66;
    const room = /* @__PURE__ */ new Map();
    for (const [id, c] of count) room.set(id, { l: c.L ? width : 0, r: c.R ? width : 0, h: 8 + Math.max(c.L, c.R) * 17 });
    return room;
  }
  // a thread drawn as a mark: on both cards a short tail and a label of the other end; a click goes there
  drawMarks(marks) {
    for (const el of this.world.querySelectorAll(".chronology-board-mark")) el.remove();
    const per = /* @__PURE__ */ new Map();
    let pairNo = 0;
    const add = (here, other, type, outgoing, pair, rel, faint) => {
      const B = this.box(here.id);
      if (!B) return;
      const left = isDirected(type) && !outgoing;
      const key = `${B.key}|${left ? "L" : "R"}`;
      if (!per.has(key)) per.set(key, { box: B, left, list: [] });
      per.get(key).list.push({ other, type, outgoing, pair, rel, faint });
    };
    for (const { e, t, type, filteredOut } of marks) {
      pairNo += 1;
      add(e, t, type, true, pairNo, [e.id, t.id, type.id], filteredOut);
      add(t, e, type, false, pairNo, [e.id, t.id, type.id], filteredOut);
    }
    const sel = this.view.selectedId;
    const mode = this.board.markLabel || "year";
    for (const { box, left, list } of per.values()) {
      list.sort((a, b) => a.other.start - b.other.start);
      list.forEach((m, i) => {
        const el = div(this.world, `chronology-board-mark is-${m.type.pattern} is-label-${mode}${left ? " is-left" : ""}`);
        el.dataset.box = box.key;
        el.style.left = `${left ? box.x : box.x + box.w}px`;
        el.style.top = `${box.y + 4 + i * 17}px`;
        if (sel && (sel === m.other.id || sel === m.rel[0] || sel === m.rel[1])) el.classList.add("is-hot");
        else if (sel || m.faint) el.classList.add("is-faint");
        span(el, "chronology-board-mark-tail", "");
        const pill = span(el, "chronology-board-mark-pill");
        const sign = () => span(pill, "chronology-board-mark-sign", markSign(m.type, m.outgoing, left));
        if (!left) sign();
        const year = this.dateText(m.other).split(/[-–—]/)[0].trim();
        if (mode === "year") span(pill, "chronology-board-mark-year", year);
        else if (mode === "name") {
          span(pill, "chronology-board-mark-name", m.other.t);
          span(pill, "chronology-board-mark-year", year);
        } else if (mode === "word") span(pill, "chronology-board-mark-name", m.other.t.split(/\s+/)[0]);
        else if (mode === "pair") span(pill, "chronology-board-mark-year is-pair", String(m.pair));
        span(pill, "chronology-board-mark-more", `${m.other.t} \xB7 ${this.dateText(m.other)}`);
        if (left) sign();
        el.title = `${m.type.name}: ${m.outgoing ? "\u043A" : "\u043E\u0442"} \xAB${m.other.t}\xBB, ${this.dateText(m.other)}`;
        el.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.view.selectedId = m.other.id;
          this.view.boardReveal = m.other.id;
          this.view.render();
        });
        el.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.threadMenu(ev, ...m.rel);
        });
      });
    }
  }
  // a thread's own menu: its kind, and removing it
  threadMenu(ev, from, to, type) {
    const menu = new import_obsidian8.Menu();
    for (const t of threadTypes(this.state)) {
      menu.addItem((item) => item.setTitle(t.name).setChecked(t.id === type).onClick(() => this.setThreadType(from, to, type, t.id)));
    }
    menu.addSeparator && menu.addSeparator();
    menu.addItem((item) => item.setTitle("\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043D\u0438\u0442\u044C").setIcon("trash-2").onClick(() => this.removeThread([from, to, type])));
    menu.showAtMouseEvent(ev);
  }
  setThreadType(from, to, type, next) {
    if (type === next) return;
    const source = this.state.events[from];
    if (!source) return;
    const rels = source.relations || [];
    if (rels.some((r) => r.to === to && r.type === next)) source.relations = rels.filter((r) => !(r.to === to && r.type === type));
    else for (const r of rels) if (r.to === to && r.type === type) r.type = next;
    if (this.selThread && this.selThread[0] === from && this.selThread[1] === to) this.selThread = [from, to, next];
    this.view.setDirty(true);
    this.view.render();
  }
  decorate() {
    const sel = this.view.selectedId ? this.model.byId.get(this.view.selectedId) : null;
    let near = null;
    if (sel && !isPeriodRecord(sel.source)) {
      near = /* @__PURE__ */ new Set([sel.id, ...(sel.source.relations || []).map((r) => r.to)]);
      for (const e of this.model.events) if ((e.source.relations || []).some((r) => r.to === sel.id)) near.add(e.id);
    }
    const period = this.selPeriod;
    for (const [id, card] of this.cardEl) {
      const e = this.model.byId.get(id);
      const member = !!period && this.model.periodOf(e) === period;
      card.classList.toggle("is-selected", !!sel && sel.id === id);
      card.classList.toggle("is-member", member);
      card.classList.toggle("is-faint", !!near && !near.has(id) || !!period && !member);
    }
  }
  // ── view transform ──
  // the board does not go before year 1 and not far past the last event
  clampView() {
    const w = this.stage.clientWidth || 900;
    const left = Math.max(1, Math.min(this.T0, 1));
    const right = this.T1 + 200;
    const maxX = 0 - this.x(left) * this.v.s + 12;
    const minX = w - this.x(right) * this.v.s - 40;
    if (minX > maxX) this.v.x = maxX;
    else this.v.x = Math.min(maxX, Math.max(minX, this.v.x));
  }
  apply() {
    this.clampView();
    this.world.style.transform = `translate(${this.v.x}px, ${this.v.y}px) scale(${this.v.s})`;
    this.drawRuler();
    this.drawBackground();
    this.drawZoneLabels();
  }
  ticks() {
    const w = this.stage.clientWidth || 900;
    const { v } = this;
    const pxYear = BOARD.K * v.s;
    const y0 = this.T0 + (0 - v.x) / v.s / BOARD.K;
    const y1 = this.T0 + (w - v.x) / v.s / BOARD.K;
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1e3].find((s) => s * pxYear >= 70) || 1e3;
    const list = [];
    for (let t = Math.max(Math.ceil(y0 / step) * step, step); t <= y1; t += step) list.push({ t, sx: v.x + this.x(t) * v.s });
    return { list, w };
  }
  drawBackground() {
    const bg = this.bg;
    const w = this.stage.clientWidth || 900;
    const h = this.stage.clientHeight || 600;
    bg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    while (bg.firstChild) bg.firstChild.remove();
    const line = (x1, y12, x2, y2, cls) => {
      const node = document.createElementNS(SVG, "line");
      for (const [k, val] of Object.entries({ x1, y1: y12, x2, y2 })) node.setAttribute(k, String(val));
      node.setAttribute("class", cls);
      bg.appendChild(node);
    };
    const { v } = this;
    const y0 = Math.floor((this.T0 + (0 - v.x) / v.s / BOARD.K) / 10) * 10;
    const y1 = this.T0 + (w - v.x) / v.s / BOARD.K;
    const minorVisible = 10 * BOARD.K * v.s >= 5;
    for (let t = Math.max(y0, 0); t <= y1; t += 10) {
      const major = t % 50 === 0;
      if (!major && !minorVisible) continue;
      const sx = v.x + this.x(t) * v.s;
      line(sx, 0, sx, h, major ? "chronology-board-bg-year is-major" : "chronology-board-bg-year");
    }
    const edges = this.layout.zones.map((zone) => zone.y);
    const last = this.layout.zones[this.layout.zones.length - 1];
    if (last) edges.push(last.y + last.h);
    for (const y of edges) {
      const sy = this.v.y + y * this.v.s;
      if (sy > 0 && sy < h) line(0, sy, w, sy, "chronology-board-bg-zone");
    }
  }
  drawRuler() {
    const r = this.ruler;
    const { list, w } = this.ticks();
    r.setAttribute("viewBox", `0 0 ${w} 28`);
    while (r.firstChild) r.firstChild.remove();
    for (const { t, sx } of list) {
      const tick = document.createElementNS(SVG, "line");
      for (const [k, val] of Object.entries({ x1: sx, x2: sx, y1: 19, y2: 28 })) tick.setAttribute(k, String(val));
      tick.setAttribute("class", "chronology-board-ruler-tick");
      r.appendChild(tick);
      const label = document.createElementNS(SVG, "text");
      label.setAttribute("x", String(sx + 3));
      label.setAttribute("y", "15");
      label.setAttribute("class", "chronology-board-ruler-label");
      label.textContent = this.yearText(t);
      r.appendChild(label);
    }
  }
  drawZoneLabels() {
    const host = this.zoneLabels;
    while (host.firstChild) host.firstChild.remove();
    for (const zone of this.layout.zones) {
      const label = div(host, "chronology-board-zone-label", zone.region);
      label.style.color = zone.color;
      label.style.top = `${this.v.y + (zone.y + 8) * this.v.s}px`;
      label.title = "\u0422\u044F\u043D\u0438 \u0432\u0432\u0435\u0440\u0445 \u0438\u043B\u0438 \u0432\u043D\u0438\u0437, \u0447\u0442\u043E\u0431\u044B \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u043B\u043E\u0441\u0443";
      label.addEventListener("pointerdown", (ev) => this.startLaneDrag(ev, zone, label));
    }
  }
  startLaneDrag(ev, zone, label) {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    const startY = ev.clientY;
    const top = parseFloat(label.style.top);
    let moved = false;
    label.classList.add("is-dragging");
    const move = (m) => {
      if (Math.abs(m.clientY - startY) > 3) moved = true;
      label.style.top = `${top + m.clientY - startY}px`;
    };
    const up = (m) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      label.classList.remove("is-dragging");
      if (!moved) return this.drawZoneLabels();
      const rect = this.stage.getBoundingClientRect();
      const worldY = (m.clientY - rect.top - this.v.y) / this.v.s;
      const lanes = this.layout.zones.map((z) => z.region).filter((r) => r !== zone.region);
      let index = lanes.length;
      for (let i = 0; i < this.layout.zones.length; i += 1) {
        const z = this.layout.zones[i];
        if (worldY < z.y + z.h / 2) {
          index = lanes.indexOf(z.region);
          if (index < 0) index = i;
          break;
        }
      }
      lanes.splice(Math.max(0, index), 0, zone.region);
      this.board.laneOrder[this.board.groupBy] = lanes;
      this.view.setDirty(true);
      this.view.render();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  toWorld(clientX, clientY) {
    const rect = this.stage.getBoundingClientRect();
    return { x: (clientX - rect.left - this.v.x) / this.v.s, y: (clientY - rect.top - this.v.y) / this.v.s };
  }
  bindStage() {
    let pan = null;
    this.stage.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      pan = { cx: ev.clientX, cy: ev.clientY, x: this.v.x, y: this.v.y, moved: false };
      if (this.stage.setPointerCapture) this.stage.setPointerCapture(ev.pointerId);
    });
    this.stage.addEventListener("pointermove", (ev) => {
      if (!pan) return;
      const dx = ev.clientX - pan.cx;
      const dy = ev.clientY - pan.cy;
      if (Math.hypot(dx, dy) > 3) {
        pan.moved = true;
        this.stage.classList.add("is-panning");
      }
      if (pan.moved) {
        this.v.x = pan.x + dx;
        this.v.y = pan.y + dy;
        this.apply();
      }
    });
    this.stage.addEventListener("pointerup", () => {
      if (pan && !pan.moved && (this.view.selectedId || this.selPeriod || this.selThread)) {
        this.view.selectedId = null;
        this.view.graphEditorOpen = false;
        this.view.boardSelPeriod = null;
        this.view.render();
      }
      pan = null;
      this.stage.classList.remove("is-panning");
    });
    this.stage.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const rect = this.stage.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      if (ev.shiftKey) {
        this.v.x -= ev.deltaY || ev.deltaX;
      } else {
        const ns = Math.min(2.5, Math.max(0.04, this.v.s * Math.exp(-ev.deltaY * 15e-4)));
        this.v.x = mx - (mx - this.v.x) * ns / this.v.s;
        this.v.y = my - (my - this.v.y) * ns / this.v.s;
        this.v.s = ns;
      }
      this.apply();
    }, { passive: false });
    this.stage.addEventListener("contextmenu", (ev) => {
      if (ev.target.closest(".chronology-board-card, .chronology-board-caption")) return;
      ev.preventDefault();
      const p = this.toWorld(ev.clientX, ev.clientY);
      const zone = this.layout.zones.find((z) => p.y >= z.y && p.y <= z.y + z.h);
      const year = Math.max(1, Math.round(this.T0 + p.x / BOARD.K));
      const offset = zone ? Math.round(p.y - zone.y - BOARD.CH / 2) : null;
      const where = zone && this.board.groupBy ? ` \xB7 ${zone.region}` : "";
      const menu = new import_obsidian8.Menu();
      menu.addItem((item) => item.setTitle(`\u041D\u043E\u0432\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u2014 ${year}${where}`).setIcon("plus").onClick(() => this.view.createEventOnBoard(year, zone ? zone.region : "", offset, this.board.groupBy, "event")));
      menu.addItem((item) => item.setTitle(`\u041D\u043E\u0432\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434 \u2014 \u0441 ${year}${where}`).setIcon("calendar-range").onClick(() => this.view.createEventOnBoard(year, zone ? zone.region : "", offset, this.board.groupBy, "period")));
      menu.showAtMouseEvent(ev);
    });
    this.stage.tabIndex = 0;
    if (!document.activeElement || document.activeElement === document.body) setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) this.stage.focus({ preventScroll: true });
    }, 0);
    this.stage.addEventListener("keydown", (ev) => {
      if ((ev.key === "Delete" || ev.key === "Backspace") && this.selThread) {
        ev.preventDefault();
        ev.stopPropagation();
        this.removeThread(this.selThread);
      }
    });
  }
  // ── editing ──
  startCard(ev, e, card) {
    ev.stopPropagation();
    if (card.setPointerCapture) card.setPointerCapture(ev.pointerId);
    const zone = this.layout.zoneOf.get(this.model.mainRegion(e));
    const st = { cy: ev.clientY, cx: ev.clientX, y: this.layout.offset.get(e.id), moved: false };
    const cap = this.world.querySelector(`.chronology-board-caption[data-anchor="${e.id}"]`);
    const move = (m) => {
      const dy = (m.clientY - st.cy) / this.v.s;
      if (!st.moved && Math.hypot(m.clientX - st.cx, m.clientY - st.cy) < 3) return;
      st.moved = true;
      card.classList.add("is-dragging");
      const off = Math.max(BOARD.ZTOP, Math.round(st.y + dy));
      this.layout.offset.set(e.id, off);
      card.style.top = `${zone.y + off}px`;
      if (cap) cap.style.top = `${zone.y + off - 17}px`;
      this.drawThreads();
    };
    const up = () => {
      card.removeEventListener("pointermove", move);
      card.removeEventListener("pointerup", up);
      card.classList.remove("is-dragging");
      if (st.moved) {
        this.positions[e.id] = this.layout.offset.get(e.id);
        this.view.setDirty(true);
        this.view.render();
      } else {
        this.selThread = null;
        this.view.selectedId = this.view.selectedId === e.id ? null : e.id;
        this.view.graphEditorOpen = !!this.view.selectedId;
        this.view.boardSelPeriod = null;
        this.view.render();
      }
    };
    card.addEventListener("pointermove", move);
    card.addEventListener("pointerup", up);
  }
  startFolded(ev, p, region, anchor, card) {
    ev.stopPropagation();
    if (card.setPointerCapture) card.setPointerCapture(ev.pointerId);
    const zone = this.layout.zoneOf.get(region);
    const y0 = this.layout.offset.get(anchor.id);
    const st = { cy: ev.clientY, cx: ev.clientX, moved: false, off: y0 };
    const move = (m) => {
      if (!st.moved && Math.hypot(m.clientX - st.cx, m.clientY - st.cy) < 3) return;
      st.moved = true;
      card.classList.add("is-dragging");
      st.off = Math.max(BOARD.ZTOP, Math.round(y0 + (m.clientY - st.cy) / this.v.s));
      card.style.top = `${zone.y + st.off}px`;
      this.layout.offset.set(anchor.id, st.off);
      this.drawThreads();
    };
    const up = () => {
      card.removeEventListener("pointermove", move);
      card.removeEventListener("pointerup", up);
      card.classList.remove("is-dragging");
      if (st.moved) {
        const delta = st.off - y0;
        this.layout.offset.set(anchor.id, y0);
        for (const e of this.model.cards) {
          if (this.model.mainRegion(e) !== region || !this.layout.within(e, p)) continue;
          this.positions[e.id] = Math.max(BOARD.ZTOP, this.layout.offset.get(e.id) + delta);
        }
        this.view.setDirty(true);
        this.view.render();
      } else {
        this.selThread = null;
        this.view.selectedId = this.view.selectedId === p.id ? null : p.id;
        this.view.graphEditorOpen = !!this.view.selectedId;
        this.view.render();
      }
    };
    card.addEventListener("pointermove", move);
    card.addEventListener("pointerup", up);
  }
  startLink(ev, from) {
    ev.stopPropagation();
    const A = this.box(from.id);
    const tmp = document.createElementNS(SVG, "path");
    tmp.setAttribute("class", "chronology-board-thread is-hot");
    this.threads.appendChild(tmp);
    let target = null;
    const move = (m) => {
      const p = this.toWorld(m.clientX, m.clientY);
      tmp.setAttribute("d", `M${A.x + A.w} ${A.hy} C${A.x + A.w + 40} ${A.hy} ${p.x - 40} ${p.y} ${p.x} ${p.y}`);
      const hit = document.elementsFromPoint(m.clientX, m.clientY).find((n) => n.classList && n.classList.contains("chronology-board-card") && !n.classList.contains("is-folded"));
      const id = hit ? [...this.cardEl].find(([, node]) => node === hit)?.[0] : null;
      if (target && this.cardEl.get(target)) this.cardEl.get(target).classList.remove("is-target");
      target = id && id !== from.id ? id : null;
      if (target) this.cardEl.get(target).classList.add("is-target");
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      tmp.remove();
      if (!target) return;
      const source = this.state.events[from.id];
      if (!Array.isArray(source.relations)) source.relations = [];
      const kind = threadTypes(this.state).some((t) => t.id === this.board.threadType) ? this.board.threadType : "leads";
      if (!source.relations.some((r) => r.to === target && r.type === kind)) {
        source.relations.push({ to: target, type: kind });
        this.view.setDirty(true);
      }
      this.view.render();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  recordMenu(ev, e) {
    const record = this.state.events[e.id];
    const isPeriod = isPeriodRecord(record);
    const parent = record.parentId ? this.state.events[record.parentId] : null;
    const menu = new import_obsidian8.Menu();
    menu.addItem((item) => item.setTitle("\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432 \u043F\u0430\u043D\u0435\u043B\u0438").setIcon("panel-right").onClick(() => {
      this.view.selectedId = e.id;
      this.view.graphEditorOpen = true;
      this.view.render();
    }));
    this.linkMenuItems(menu, e);
    menu.addSeparator && menu.addSeparator();
    menu.addItem((item) => item.setTitle(isPeriod ? "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u0435\u043C" : "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434\u043E\u043C").setIcon(isPeriod ? "square" : "calendar-range").onClick(() => this.view.setRecordKind(record, isPeriod ? "event" : "period")));
    menu.addItem((item) => item.setTitle(record.parentId ? "\u0421\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434\u2026" : "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u0435\u0440\u0438\u043E\u0434\u2026").setIcon("corner-down-right").onClick(() => {
      this.view.selectedId = e.id;
      this.view.chooseParent();
    }));
    if (parent) {
      menu.addItem((item) => item.setTitle(`\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \xAB${parent.title}\xBB`).setIcon("unlink").onClick(() => {
        record.parentId = null;
        this.view.setDirty(true);
        this.view.render();
      }));
    }
    if (isPeriod) {
      const p = this.toWorld(ev.clientX, ev.clientY);
      const clicked = Math.round(this.T0 + p.x / BOARD.K);
      const year = clicked >= Math.floor(e.start) && clicked < Math.ceil(e.end) ? clicked : Math.floor(e.start);
      const lane = this.board.groupBy ? this.model.mainRegion(e) : "";
      menu.addItem((item) => item.setTitle(`\u041D\u043E\u0432\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u0432 \u044D\u0442\u043E\u043C \u043F\u0435\u0440\u0438\u043E\u0434\u0435 \u2014 ${year}`).setIcon("plus").onClick(() => this.view.createEventOnBoard(year, lane, null, this.board.groupBy, "event", e.id)));
      menu.addItem((item) => item.setTitle(`\u041D\u043E\u0432\u044B\u0439 \u0432\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434 \u2014 \u0441 ${year}`).setIcon("calendar-range").onClick(() => this.view.createEventOnBoard(year, lane, null, this.board.groupBy, "period", e.id)));
    }
    if (isPeriod && this.layout.anchorOf(e, this.model.mainRegion(e))) {
      const closed = !!this.board.closed[e.id];
      menu.addItem((item) => item.setTitle(closed ? "\u0420\u0430\u0437\u0432\u0435\u0440\u043D\u0443\u0442\u044C" : "\u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C").setIcon(closed ? "unfold-vertical" : "fold-vertical").onClick(() => this.fold(e, !closed)));
    }
    menu.addSeparator && menu.addSeparator();
    menu.addItem((item) => item.setTitle(isPeriod ? "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434" : "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u0435").setIcon("trash-2").onClick(() => {
      this.view.selectedId = e.id;
      this.view.deleteSelectedEvent();
    }));
    menu.showAtMouseEvent(ev);
  }
  // «connect with»: the current kind of thread, to the nearest records in time; for a kind with order, only later ones
  linkMenuItems(menu, e) {
    const kind = threadType(this.state, threadTypes(this.state).some((t) => t.id === this.board.threadType) ? this.board.threadType : "leads");
    const source = this.state.events[e.id];
    const linked = new Set((source.relations || []).filter((r) => r.type === kind.id).map((r) => r.to));
    const fits = (c) => c !== e && !linked.has(c.id) && (!kind.order || c.start >= e.start);
    const near = this.model.events.filter(fits).sort((a, b) => Math.abs(a.start - e.start) - Math.abs(b.start - e.start)).slice(0, 7).sort((a, b) => a.start - b.start);
    const link = (targetId) => {
      if (!Array.isArray(source.relations)) source.relations = [];
      if (!source.relations.some((r) => r.to === targetId && r.type === kind.id)) source.relations.push({ to: targetId, type: kind.id });
      this.view.setDirty(true);
      this.view.render();
    };
    const short = (t) => t.length > 42 ? `${t.slice(0, 41)}\u2026` : t;
    const fill = (target) => {
      for (const c of near) target.addItem((item) => item.setTitle(`${this.dateText(c).split(/[-–—]/)[0].trim()} \xB7 ${short(c.t)}`).onClick(() => link(c.id)));
      if (near.length) target.addSeparator && target.addSeparator();
      target.addItem((item) => item.setTitle("\u0414\u0440\u0443\u0433\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435\u2026").setIcon("search").onClick(() => {
        const choices = this.state.order.map((id) => this.state.events[id]).filter((r) => r && r.id !== e.id && !linked.has(r.id));
        new EventSuggestModal(this.view.app, choices, (target2) => link(target2.id), `${kind.name}: \u0441 \u043A\u0430\u043A\u0438\u043C \u0441\u043E\u0431\u044B\u0442\u0438\u0435\u043C \u0441\u0432\u044F\u0437\u0430\u0442\u044C?`).open();
      }));
    };
    menu.addItem((item) => {
      item.setTitle(`${kind.name}\u2026`).setIcon("git-branch");
      if (typeof item.setSubmenu === "function") fill(item.setSubmenu());
      else item.setDisabled && item.setDisabled(true);
    });
    if (!this.hasSubmenus()) fill(menu);
  }
  hasSubmenus() {
    if (this._submenus === void 0) {
      let ok = false;
      try {
        new import_obsidian8.Menu().addItem((item) => {
          ok = typeof item.setSubmenu === "function";
        });
      } catch (err) {
        ok = false;
      }
      this._submenus = ok;
    }
    return this._submenus;
  }
  removeThread([from, to, type = "leads"]) {
    const source = this.state.events[from];
    if (!source) return;
    source.relations = (source.relations || []).filter((r) => !(r.to === to && r.type === type));
    this.selThread = null;
    this.view.setDirty(true);
    this.view.render();
  }
  fold(p, closed) {
    if (closed) this.board.closed[p.id] = true;
    else delete this.board.closed[p.id];
    if (closed && this.selPeriod === p) {
      this.selPeriod = null;
      this.view.boardSelPeriod = null;
    }
    this.view.setDirty(true);
    this.view.render();
  }
  showInfo() {
    const info = this.info;
    while (info.firstChild) info.firstChild.remove();
    if (this.selThread) {
      const [a, b] = this.selThread.slice(0, 2).map((id) => this.model.byId.get(id));
      span(info, "", `${threadType(this.state, this.selThread[2] || "leads").name}: ${a.t} \u2192 ${b.t}  `);
      const del = span(info, "chronology-board-link", "\u0443\u0434\u0430\u043B\u0438\u0442\u044C \u043D\u0438\u0442\u044C");
      del.addEventListener("click", () => this.removeThread(this.selThread));
      span(info, "chronology-board-muted", "  (\u0438\u043B\u0438 Delete)");
      return;
    }
    if (this.selPeriod) {
      const parts = this.model.cards.filter((e) => this.model.periodOf(e) === this.selPeriod);
      span(info, "", `\u041F\u0435\u0440\u0438\u043E\u0434 \xAB${this.selPeriod.t}\xBB, \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u0432 \u0441\u043E\u0441\u0442\u0430\u0432\u0435: ${parts.length}. `);
      span(info, "chronology-board-muted", "\u0427\u0442\u043E\u0431\u044B \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u0432 \u043F\u0435\u0440\u0438\u043E\u0434, \u0432\u044B\u0434\u0435\u043B\u0438 \u0435\u0433\u043E \u0438 \u0432\u044B\u0431\u0435\u0440\u0438 \u043F\u0435\u0440\u0438\u043E\u0434 \u0432 \u043F\u0430\u043D\u0435\u043B\u0438 \u0441\u043F\u0440\u0430\u0432\u0430.");
      return;
    }
    const hidden = this.model.undated;
    span(info, "chronology-board-muted", `\u041A\u043E\u043B\u0435\u0441\u043E \u2014 \u043C\u0430\u0441\u0448\u0442\u0430\u0431, Shift+\u043A\u043E\u043B\u0435\u0441\u043E \u2014 \u0432\u0431\u043E\u043A, \u043F\u0435\u0440\u0435\u0442\u0430\u0441\u043A\u0438\u0432\u0430\u043D\u0438\u0435 \u043F\u0443\u0441\u0442\u043E\u0433\u043E \u043C\u0435\u0441\u0442\u0430 \u2014 \u0441\u0434\u0432\u0438\u0433. \u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0443 \u0442\u0430\u0441\u043A\u0430\u0435\u0448\u044C \u0432\u0432\u0435\u0440\u0445-\u0432\u043D\u0438\u0437; \u043A\u0440\u0443\u0436\u043E\u043A \u043D\u0430 \u0435\u0451 \u043F\u0440\u0430\u0432\u043E\u043C \u043A\u0440\u0430\u044E \u2014 \u043D\u043E\u0432\u0430\u044F \u043D\u0438\u0442\u044C; \u043F\u0440\u0430\u0432\u0430\u044F \u043A\u043D\u043E\u043F\u043A\u0430 \u043F\u043E \u043F\u0443\u0441\u0442\u043E\u043C\u0443 \u043C\u0435\u0441\u0442\u0443 \u2014 \u043D\u043E\u0432\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u0438\u043B\u0438 \u043F\u0435\u0440\u0438\u043E\u0434.${hidden ? ` \u0411\u0435\u0437 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u043D\u043D\u043E\u0439 \u0434\u0430\u0442\u044B \u0438 \u043D\u0435 \u043D\u0430 \u0434\u043E\u0441\u043A\u0435: ${hidden}.` : ""}`);
  }
  destroy() {
    if (this.resizeObserver) this.resizeObserver.disconnect();
  }
};

// src/ui/ThreadTypesModal.js
var import_obsidian9 = require("obsidian");
var SVG2 = "http://www.w3.org/2000/svg";
var ThreadTypesModal = class extends import_obsidian9.Modal {
  constructor(app, view) {
    super(app);
    this.view = view;
  }
  onOpen() {
    this.modalEl.addClass("chronology-thread-types-modal");
    this.render();
  }
  onClose() {
    this.contentEl.empty();
    this.view.render();
  }
  changed() {
    this.view.setDirty(true);
    this.render();
  }
  render() {
    const state = this.view.state;
    const root = this.contentEl;
    root.empty();
    root.createEl("h3", { text: "\u0412\u0438\u0434\u044B \u043D\u0438\u0442\u0435\u0439" });
    root.createEl("p", {
      cls: "chronology-thread-types-hint",
      text: "\u041D\u043E\u0432\u0430\u044F \u043D\u0438\u0442\u044C \u043D\u0430 \u0434\u043E\u0441\u043A\u0435 \u043F\u043E\u043B\u0443\u0447\u0430\u0435\u0442 \u0432\u0438\u0434, \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u043D\u0430 \u043F\u0430\u043D\u0435\u043B\u0438 \u0434\u043E\u0441\u043A\u0438. \u0412\u0438\u0434 \u0433\u043E\u0442\u043E\u0432\u043E\u0439 \u043D\u0438\u0442\u0438 \u043C\u0435\u043D\u044F\u0435\u0442\u0441\u044F \u043F\u0440\u0430\u0432\u043E\u0439 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u043F\u043E \u043D\u0435\u0439. \xAB\u041C\u0435\u0442\u043A\u043E\u0439\xBB \u2014 \u0432\u043C\u0435\u0441\u0442\u043E \u043B\u0438\u043D\u0438\u0438 \u0447\u0435\u0440\u0435\u0437 \u0434\u043E\u0441\u043A\u0443 \u043D\u0430 \u043E\u0431\u0435\u0438\u0445 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0430\u0445 \u043A\u043E\u0440\u043E\u0442\u043A\u0438\u0439 \u0445\u0432\u043E\u0441\u0442\u0438\u043A \u0441 \u0433\u043E\u0434\u043E\u043C \u0434\u0440\u0443\u0433\u043E\u0433\u043E \u043A\u043E\u043D\u0446\u0430."
    });
    const list = root.createDiv({ cls: "chronology-thread-types" });
    for (const type of threadTypes(state)) this.renderRow(list, type);
    const add = root.createDiv({ cls: "chronology-thread-types-add" });
    const input = add.createEl("input", { type: "text", attr: { placeholder: "\u041D\u043E\u0432\u044B\u0439 \u0432\u0438\u0434, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 \xAB\u041F\u0440\u043E\u0442\u0438\u0432\u043E\u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442\xBB" } });
    const btn = add.createEl("button", { cls: "mod-cta", text: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C" });
    const create = () => {
      const t = addThreadType(state, input.value);
      new import_obsidian9.Notice(`\u0414\u043E\u0431\u0430\u0432\u043B\u0435\u043D \u0432\u0438\u0434 \xAB${t.name}\xBB`);
      this.changed();
    };
    btn.addEventListener("click", create);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") create();
    });
  }
  renderRow(list, type) {
    const state = this.view.state;
    const row = list.createDiv({ cls: "chronology-thread-type" });
    const sample = row.createDiv({ cls: "chronology-thread-type-sample" });
    drawSample(sample, type);
    const name = row.createEl("input", { type: "text", cls: "chronology-thread-type-name", value: type.name });
    name.addEventListener("change", () => {
      const v = name.value.trim();
      if (!v) {
        name.value = type.name;
        return;
      }
      type.name = v;
      this.changed();
    });
    const select = (options, key, title) => {
      const el = row.createEl("select", { cls: "dropdown chronology-thread-type-select", attr: { title } });
      for (const [value, label] of options) el.createEl("option", { value, text: label });
      el.value = type[key];
      el.addEventListener("change", () => {
        type[key] = el.value;
        this.changed();
      });
    };
    select(THREAD_PATTERNS, "pattern", "\u041B\u0438\u043D\u0438\u044F");
    select(THREAD_ENDS, "end", "\u041A\u043E\u043D\u0435\u0446");
    select(THREAD_DRAW, "draw", "\u041A\u0430\u043A \u0440\u0438\u0441\u043E\u0432\u0430\u0442\u044C");
    const order = row.createEl("label", { cls: "chronology-thread-type-order", attr: { title: "\u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0442\u044C, \u0447\u0442\u043E \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u0435 \u043D\u0435 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0440\u0430\u043D\u044C\u0448\u0435 \u043F\u0440\u0438\u0447\u0438\u043D\u044B" } });
    const cb = order.createEl("input", { type: "checkbox" });
    cb.checked = !!type.order;
    order.createSpan({ text: "\u043F\u043E\u0440\u044F\u0434\u043E\u043A" });
    cb.addEventListener("change", () => {
      type.order = cb.checked;
      this.changed();
    });
    const count = threadCount(state, type.id);
    row.createSpan({ cls: "chronology-thread-type-count", text: String(count), attr: { title: "\u041D\u0438\u0442\u0435\u0439 \u044D\u0442\u043E\u0433\u043E \u0432\u0438\u0434\u0430" } });
    const del = row.createEl("button", { cls: "chronology-text-action", text: "\u0443\u0434\u0430\u043B\u0438\u0442\u044C" });
    if (threadTypes(state).length <= 1) del.setAttr("disabled", "true");
    del.addEventListener("click", () => {
      const run = () => {
        const { moved, to: to2 } = removeThreadType(state, type.id);
        if (moved) new import_obsidian9.Notice(`\u041D\u0438\u0442\u0435\u0439 \u043F\u0435\u0440\u0435\u0432\u0435\u0434\u0435\u043D\u043E \u0432 \xAB${to2.name}\xBB: ${moved}`);
        this.changed();
      };
      if (!count) return run();
      const rest = threadTypes(state).filter((t) => t.id !== type.id);
      const to = rest.find((t) => t.id === "leads") || rest[0];
      new SimpleConfirmModal(this.app, `\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0432\u0438\u0434 \xAB${type.name}\xBB?`, `\u0415\u0433\u043E \u043D\u0438\u0442\u0438 (${count}) \u043D\u0435 \u043F\u0440\u043E\u043F\u0430\u0434\u0443\u0442: \u043E\u043D\u0438 \u0441\u0442\u0430\u043D\u0443\u0442 \u0432\u0438\u0434\u043E\u043C \xAB${to.name}\xBB.`, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C", run).open();
    });
  }
};
function drawSample(host, type, width = 56) {
  const svg = document.createElementNS(SVG2, "svg");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", "14");
  svg.setAttribute("class", "chronology-thread-sample");
  const line = document.createElementNS(SVG2, "path");
  line.setAttribute("d", `M3 7 L${width - 5} 7`);
  line.setAttribute("class", `chronology-board-thread is-${type.pattern}`);
  svg.appendChild(line);
  const tip = document.createElementNS(SVG2, "path");
  const x = width - 4;
  const shapes = {
    arrow: `M${x - 7} 3 L${x} 7 L${x - 7} 11 z`,
    both: `M${x - 7} 3 L${x} 7 L${x - 7} 11 z M10 3 L3 7 L10 11 z`,
    bar: `M${x} 2 L${x} 12`,
    dot: `M${x - 3} 7 a3 3 0 1 0 0.01 0`,
    none: ""
  };
  tip.setAttribute("d", shapes[type.end] || "");
  tip.setAttribute("class", `chronology-thread-sample-tip is-${type.end}`);
  svg.appendChild(tip);
  host.appendChild(svg);
}

// src/ui/ChronologyEditorView.js
var FILTER_NONE = "\u2205";
var ChronologyEditorView = class extends import_obsidian10.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.sourcePath = "";
    this.state = null;
    this.sourceMarkdown = "";
    this.baseline = {};
    this.selectedId = null;
    this.dirty = false;
    this.fileFingerprint = null;
    this.pendingImport = null;
    this.copySelection = /* @__PURE__ */ new Set();
    this.lastSelectedId = null;
    this.visibleIds = [];
    this.displayMode = "table";
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return this.sourcePath ? `\u0425\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044F: ${this.sourcePath.split("/").pop().replace(/\.md$/i, "")}` : "\u0425\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044F";
  }
  getIcon() {
    return "table-properties";
  }
  getState() {
    return { sourcePath: this.sourcePath };
  }
  async setState(state) {
    if (state && state.sourcePath) {
      this.sourcePath = state.sourcePath;
      await this.loadSource();
    }
  }
  async onOpen() {
    this.containerEl.addClass("chronology-editor-host");
    this.registerDomEvent(this.containerEl, "keydown", (event) => {
      const pressed = (code, latin, cyrillic) => event.code === code || event.key.toLowerCase() === latin || event.key.toLowerCase() === cyrillic;
      const target = event.target;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) && target.type !== "checkbox";
      if ((event.ctrlKey || event.metaKey) && pressed("KeyS", "s", "\u044B")) {
        event.preventDefault();
        this.save();
      } else if ((event.ctrlKey || event.metaKey) && !typing && (pressed("KeyZ", "z", "\u044F") || pressed("KeyY", "y", "\u043D"))) {
        event.preventDefault();
        if (pressed("KeyY", "y", "\u043D") || event.shiftKey) this.redo();
        else this.undo();
      } else if ((event.ctrlKey || event.metaKey) && pressed("KeyC", "c", "\u0441") && this.copySelection.size > 0) {
        const target2 = event.target;
        const inField = target2 && (target2.tagName === "INPUT" || target2.tagName === "TEXTAREA" || target2.isContentEditable);
        const ownText = window.getSelection && String(window.getSelection() || "").length > 0;
        if (!(inField && target2.type !== "checkbox") && !ownText) {
          event.preventDefault();
          this.copySelectedEvents();
        }
      } else if ((event.key === "Delete" || event.key === "Backspace" && this.displayMode === "graph") && this.selectedId) {
        const target2 = event.target;
        const inField = target2 && (target2.tagName === "INPUT" || target2.tagName === "TEXTAREA" || target2.isContentEditable);
        if (!inField) {
          event.preventDefault();
          this.deleteSelectedEvent();
        }
      }
    });
    if (this.sourcePath) await this.loadSource();
    else this.renderEmpty();
  }
  async onClose() {
    if (this.boardGraph) {
      this.boardGraph.destroy();
      this.boardGraph = null;
    }
    if (this.dirty) await this.save({ onConflict: "keep-note" });
  }
  async loadSource() {
    const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
    const stored = await this.plugin.readState(this.sourcePath);
    if (stored && stored.events && Array.isArray(stored.order)) {
      this.state = stored;
      syncTagGroups(this.state);
      this.sourcePath = stored.exportPath || stored.sourcePath || this.sourcePath;
      this.sourceMarkdown = file ? await this.app.vault.read(file) : "";
      this.pendingImport = null;
      this.fileFingerprint = null;
      const snapshot = markdownRowSnapshot(this.sourceMarkdown, this.plugin.getColumns());
      if (snapshot) {
        this.fileFingerprint = snapshot.fingerprint;
        const diff = compareStateWithParsed(this.state, snapshot.parsed.events);
        if (diff.divergent) {
          this.pendingImport = { parsed: snapshot.parsed, diff };
          new import_obsidian10.Notice(`\u0422\u0430\u0431\u043B\u0438\u0446\u0430 \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u0438\u0442\u0441\u044F \u0441 \u0434\u0430\u043D\u043D\u044B\u043C\u0438 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430: \u0441\u0442\u0440\u043E\u043A \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435 ${diff.onlyInFile}, \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0435 ${diff.onlyInState}.`);
        }
      }
    } else {
      if (!file) {
        this.renderError(`\u0414\u043B\u044F \u043F\u0435\u0440\u0432\u043E\u0433\u043E \u0438\u043C\u043F\u043E\u0440\u0442\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D \u0444\u0430\u0439\u043B: ${this.sourcePath}`);
        return;
      }
      this.sourceMarkdown = await this.app.vault.read(file);
      const parsed = parseChronology(this.sourceMarkdown, this.plugin.getColumns());
      if (parsed.events.length === 0) {
        const c = this.plugin.getColumns();
        this.renderError(`\u0412 \u0444\u0430\u0439\u043B\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430 \u0442\u0430\u0431\u043B\u0438\u0446\u0430 \u0441 \u043A\u043E\u043B\u043E\u043D\u043A\u0430\u043C\u0438 ${c.date}, ${c.event}, ${c.description}. \u0418\u043C\u0435\u043D\u0430 \u043A\u043E\u043B\u043E\u043D\u043E\u043A \u043D\u0430\u0441\u0442\u0440\u0430\u0438\u0432\u0430\u044E\u0442\u0441\u044F \u0432 \u043F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u0430\u0445 \u043F\u043B\u0430\u0433\u0438\u043D\u0430.`);
        return;
      }
      const result = reconcileState({ sourcePath: this.sourcePath }, parsed.events);
      this.state = result.state;
      this.state.importedFrom = this.sourcePath;
      this.state.exportPath = this.sourcePath;
      syncTagGroups(this.state);
      const regionGroup = (this.state.tagGroups || []).find((g) => g.name === this.plugin.getColumns().region);
      if (regionGroup) regionGroup.mainFirst = true;
      this.state.migrations = { ...this.state.migrations || {}, regionAsTagV5: true };
      const dataPath = await this.plugin.writeState(this.sourcePath, this.state);
      const imported = markdownRowSnapshot(this.sourceMarkdown, this.plugin.getColumns());
      this.fileFingerprint = imported ? imported.fingerprint : null;
      this.pendingImport = null;
      new import_obsidian10.Notice(`\u0418\u043C\u043F\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u0439: ${this.state.order.length}. \u0420\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B \u0432 ${dataPath}.`);
    }
    this.state.sourcePath = this.sourcePath;
    this.state.exportPath = this.sourcePath;
    validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
    const resorted = this.sortOrderByDate();
    this.baseline = this.snapshotEvents();
    this.resetHistory();
    this.selectedId = this.selectedId && this.state.events[this.selectedId] ? this.selectedId : this.state.order[0];
    this.dirty = resorted;
    this.render();
  }
  applySelectionToRows() {
    for (const row of this.contentEl.querySelectorAll("tr[data-event-id]")) {
      const id = row.getAttribute("data-event-id");
      const selected = this.copySelection.has(id);
      row.toggleClass("is-copy-selected", selected);
      const box = row.querySelector(".chronology-copy-checkbox");
      if (box) box.checked = selected;
    }
  }
  renderCopyBar() {
    if (!this.copyBarEl) return;
    this.copyBarEl.empty();
    const count = this.copySelection.size;
    this.copyBarEl.toggleClass("is-visible", count > 0);
    if (count === 0) return;
    this.copyBarEl.createSpan({ cls: "chronology-copy-bar-text", text: `\u0412\u044B\u0431\u0440\u0430\u043D\u043E ${count} ${eventsWord(count)}` });
    const copy = this.copyBarEl.createEl("button", { cls: "chronology-button", text: "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C" });
    copy.addEventListener("click", () => this.copySelectedEvents());
    const clear = this.copyBarEl.createEl("button", { cls: "chronology-button", text: "\u0421\u043D\u044F\u0442\u044C \u0432\u044B\u0434\u0435\u043B\u0435\u043D\u0438\u0435" });
    clear.addEventListener("click", () => {
      this.copySelection.clear();
      this.applySelectionToRows();
      this.renderCopyBar();
    });
  }
  async copySelectedEvents() {
    const cols = this.plugin.getColumns();
    const order = this.visibleIds && this.visibleIds.length > 0 ? this.visibleIds : this.state.order;
    const ids = order.filter((id) => this.copySelection.has(id) && this.state.events[id]);
    if (ids.length === 0) return;
    const tagNames = tagGroupNames(this.state);
    const layout = tableLayout(cols, tagNames);
    const lines = [
      `| ${layout.names.join(" | ")} |`,
      `|${layout.names.map(() => " --- |").join("")}`,
      ...ids.map((id) => {
        const event = this.state.events[id];
        const date = formatDateDisplay(event.date, this.state.calendars, this.state.activeCalendar, structureOf(this.state));
        const tagCells = tagNames.map((name) => escapeCell(event.tags ? event.tags[name] : ""));
        return `| ${[escapeCell(date), ...tagCells, escapeCell(event.title), escapeCell(event.description)].join(" | ")} |`;
      })
    ];
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      new import_obsidian10.Notice(`\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E \u0432 \u0431\u0443\u0444\u0435\u0440: ${ids.length} ${eventsWord(ids.length)}.`);
    } catch (error) {
      console.error(error);
      new import_obsidian10.Notice("\u0411\u0443\u0444\u0435\u0440 \u043E\u0431\u043C\u0435\u043D\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D, \u0441\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C.");
    }
  }
  async applyPendingImport() {
    if (!this.pendingImport) return;
    const before = this.historySnapshot();
    const result = reconcileState(this.state, this.pendingImport.parsed.events);
    this.state = result.state;
    this.state.sourcePath = this.sourcePath;
    this.state.exportPath = this.sourcePath;
    syncTagGroups(this.state);
    propagateImpact(this.state, result.changedIds);
    validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
    this.sortOrderByDate();
    await this.plugin.writeState(this.sourcePath, this.state);
    this.baseline = this.snapshotEvents();
    if (!this.undoStack) this.resetHistory();
    this.undoStack.push(before);
    this.redoStack = [];
    this.lastSnapshot = this.historySnapshot();
    this.lastPushAt = 0;
    this.dirty = false;
    this.pendingImport = null;
    const snapshot = markdownRowSnapshot(this.sourceMarkdown, this.plugin.getColumns());
    this.fileFingerprint = snapshot ? snapshot.fingerprint : null;
    if (!this.state.events[this.selectedId]) this.selectedId = this.state.order[0];
    this.render();
    new import_obsidian10.Notice(`\u0412\u0437\u044F\u0442\u043E \u0438\u0437 \u0437\u0430\u043C\u0435\u0442\u043A\u0438: \u043D\u043E\u0432\u044B\u0445 ${result.newIds.length}, \u0438\u0437\u043C\u0435\u043D\u0451\u043D\u043D\u044B\u0445 ${result.changedIds.length}, \u043F\u0440\u043E\u043F\u0430\u0432\u0448\u0438\u0445 ${result.removedIds.length}, \u043E\u0431\u043E\u0440\u0432\u0430\u043D\u043D\u044B\u0445 \u0441\u0432\u044F\u0437\u0435\u0439 \u0441\u043D\u044F\u0442\u043E ${result.droppedLinks}.`);
  }
  snapshotEvents() {
    const snapshot = {};
    if (!this.state) return snapshot;
    for (const [id, event] of Object.entries(this.state.events)) {
      snapshot[id] = {
        date: event.date,
        region: event.region,
        title: event.title,
        description: event.description,
        tags: { ...event.tags || {} },
        parentId: event.parentId || null,
        relations: JSON.stringify(event.relations || [])
      };
    }
    return snapshot;
  }
  changedIds() {
    const result = [];
    for (const id of this.state.order) {
      const event = this.state.events[id];
      const old = this.baseline[id];
      if (!old || eventChanged(old, event)) {
        result.push(id);
      }
    }
    return result;
  }
  renderEmpty() {
    const content = this.containerEl.children[1];
    content.empty();
    content.createEl("p", { text: "\u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 Markdown-\u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E \u0438 \u0432\u044B\u0437\u043E\u0432\u0438\u0442\u0435 \u043A\u043E\u043C\u0430\u043D\u0434\u0443 \xAB\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u0446\u0435\u043D\u043D\u044B\u0439 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\xBB." });
  }
  renderError(message) {
    const content = this.containerEl.children[1];
    content.empty();
    content.createEl("p", { text: message, cls: "chronology-error" });
  }
  render() {
    if (!this.state) return this.renderEmpty();
    if (this.boardGraph) {
      this.boardGraph.destroy();
      this.boardGraph = null;
    }
    const content = this.containerEl.children[1];
    const prevGrid = content.querySelector(".chronology-grid-scroll");
    if (prevGrid) this.tableScroll = prevGrid.scrollTop;
    content.empty();
    content.addClass("chronology-editor-view");
    const toolbar = content.createDiv({ cls: "chronology-toolbar-main" });
    const left = toolbar.createDiv({ cls: "chronology-toolbar-group" });
    const viewSwitch = left.createDiv({ cls: "chronology-view-switch" });
    const tableButton = this.makeButton(viewSwitch, "table-2", "\u0422\u0430\u0431\u043B\u0438\u0446\u0430", () => {
      this.displayMode = "table";
      this.render();
    }, this.displayMode === "table" ? "is-active" : "");
    tableButton.setAttr("aria-pressed", String(this.displayMode === "table"));
    const graphButton = this.makeButton(viewSwitch, "share-2", "\u0413\u0440\u0430\u0444", () => {
      this.displayMode = "graph";
      this.render();
    }, this.displayMode === "graph" ? "is-active" : "");
    graphButton.setAttr("aria-pressed", String(this.displayMode === "graph"));
    this.makeButton(left, "plus", "\u0421\u043E\u0431\u044B\u0442\u0438\u0435", () => this.addEvent("event"));
    this.makeButton(left, "calendar-range", "\u041F\u0435\u0440\u0438\u043E\u0434", () => this.addEvent("period"));
    this.saveButtonEl = this.makeButton(left, "save", "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C", () => this.save(), this.dirty ? "is-dirty" : "");
    const undoBtn = this.makeButton(left, "undo-2", "", () => this.undo());
    undoBtn.setAttr("title", "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C (Ctrl+Z)");
    const redoBtn = this.makeButton(left, "redo-2", "", () => this.redo());
    redoBtn.setAttr("title", "\u0412\u0435\u0440\u043D\u0443\u0442\u044C (Ctrl+Shift+Z \u0438\u043B\u0438 Ctrl+Y)");
    this.makeButton(left, "file-text", "\u0417\u0430\u043C\u0435\u0442\u043A\u0430", () => this.openSourceNote());
    if (this.displayMode === "table") {
      this.makeButton(left, "trash-2", "\u0423\u0434\u0430\u043B\u0438\u0442\u044C", () => this.deleteSelectedEvent(), "chronology-delete-button", !this.selectedId);
    }
    const right = toolbar.createDiv({ cls: "chronology-toolbar-group chronology-toolbar-right" });
    const jumpWrap = right.createDiv({ cls: "chronology-jump-wrap" });
    const jump = jumpWrap.createEl("input", { type: "text", placeholder: "\u0413\u043E\u0434 \u0438\u043B\u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u0435", cls: "chronology-jump" });
    const dropdown = jumpWrap.createDiv({ cls: "chronology-jump-dropdown" });
    const updateDropdown = () => {
      dropdown.empty();
      const normalized = jump.value.trim().toLowerCase();
      if (!normalized) {
        dropdown.removeClass("is-open");
        return;
      }
      const matches = this.state.order.filter((id) => {
        const ev = this.state.events[id];
        return ev.date.toLowerCase().includes(normalized) || ev.title.toLowerCase().includes(normalized);
      }).slice(0, 10);
      if (matches.length === 0) {
        dropdown.removeClass("is-open");
        return;
      }
      dropdown.addClass("is-open");
      for (const id of matches) {
        const ev = this.state.events[id];
        const item = dropdown.createDiv({ cls: "chronology-jump-item" });
        item.createSpan({ text: ev.date, cls: "chronology-jump-item-date" });
        item.createSpan({ text: ev.title, cls: "chronology-jump-item-title" });
        item.addEventListener("mousedown", (downEvent) => {
          downEvent.preventDefault();
          dropdown.removeClass("is-open");
          jump.value = "";
          this.goToEvent(id);
        });
      }
    };
    jump.addEventListener("input", updateDropdown);
    jump.addEventListener("focus", updateDropdown);
    jump.addEventListener("blur", () => setTimeout(() => dropdown.removeClass("is-open"), 150));
    jump.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        dropdown.removeClass("is-open");
        this.jumpTo(jump.value);
      } else if (event.key === "Escape") {
        dropdown.removeClass("is-open");
        jump.blur();
      }
    });
    const cals = this.state.calendars || [];
    if (cals.length > 0) {
      const calSelect = right.createEl("select", { cls: "chronology-calendar-select" });
      calSelect.createEl("option", { text: "\u0410\u0431\u0441\u043E\u043B\u044E\u0442\u043D\u044B\u0435 \u0434\u0430\u0442\u044B", value: "" });
      for (const cal of cals) calSelect.createEl("option", { text: cal.name, value: cal.id });
      calSelect.value = this.state.activeCalendar || "";
      calSelect.addEventListener("change", async () => {
        this.state.activeCalendar = calSelect.value || null;
        await this.plugin.writeState(this.sourcePath, this.state);
        this.render();
      });
    }
    this.makeButton(right, "calendar-clock", "\u0412\u0440\u0435\u043C\u044F", () => {
      new TimeSystemModal(this.app, this).open();
    });
    const warningsWrap = right.createDiv({ cls: "chronology-warnings-wrap" });
    const warningCount = Object.values(this.state.warnings).reduce((sum, items) => sum + items.length, 0);
    const warningsBtn = this.makeButton(warningsWrap, "triangle-alert", `\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0438: ${warningCount}`, () => {
      this.warningsPanelOpen = !this.warningsPanelOpen;
      this.render();
    }, `${warningCount ? "has-warnings" : ""}${this.warningsPanelOpen ? " is-active" : ""}`, warningCount === 0);
    warningsBtn.setAttr("aria-pressed", String(!!this.warningsPanelOpen));
    if (this.warningsPanelOpen && warningCount > 0) this.renderWarningsPanel(warningsWrap, warningCount);
    if (this.pendingImport) {
      const bar = content.createDiv({ cls: "chronology-import-bar" });
      const diff = this.pendingImport.diff;
      const names = (list) => {
        const shown = (list || []).slice(0, 4).map((x) => `\xAB${x}\xBB`).join(", ");
        return list && list.length > 4 ? `${shown} \u0438 \u0435\u0449\u0451 ${list.length - 4}` : shown;
      };
      const text = bar.createDiv({ cls: "chronology-import-bar-text" });
      text.createDiv({ text: "\u0417\u0430\u043C\u0435\u0442\u043A\u0430 \u0438 \u0434\u0430\u043D\u043D\u044B\u0435 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430 \u0440\u0430\u0441\u0445\u043E\u0434\u044F\u0442\u0441\u044F." });
      if (diff.stateTitles && diff.stateTitles.length) text.createDiv({ text: `\u0422\u043E\u043B\u044C\u043A\u043E \u0432 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0435: ${names(diff.stateTitles)}. \xAB\u0412\u0437\u044F\u0442\u044C \u0438\u0437 \u0437\u0430\u043C\u0435\u0442\u043A\u0438\xBB \u0438\u0445 \u0443\u0434\u0430\u043B\u0438\u0442.` });
      if (diff.fileTitles && diff.fileTitles.length) text.createDiv({ text: `\u0422\u043E\u043B\u044C\u043A\u043E \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435: ${names(diff.fileTitles)}. \xAB\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0434\u0430\u043D\u043D\u044B\u0435 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430\xBB \u0443\u0431\u0435\u0440\u0451\u0442 \u0438\u0445 \u0438\u0437 \u0437\u0430\u043C\u0435\u0442\u043A\u0438 \u043F\u0440\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0438.` });
      const take = bar.createEl("button", { text: "\u0412\u0437\u044F\u0442\u044C \u0438\u0437 \u0437\u0430\u043C\u0435\u0442\u043A\u0438", cls: "chronology-button" });
      take.setAttr("title", "\u0422\u0430\u0431\u043B\u0438\u0446\u0430 \u0437\u0430\u043C\u0435\u0442\u043A\u0438 \u0433\u043B\u0430\u0432\u043D\u0435\u0435: \u0437\u0430\u043F\u0438\u0441\u0438, \u043A\u043E\u0442\u043E\u0440\u044B\u0445 \u0432 \u043D\u0435\u0439 \u043D\u0435\u0442, \u043F\u0440\u043E\u043F\u0430\u0434\u0443\u0442. \u041C\u043E\u0436\u043D\u043E \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u044C Ctrl+Z.");
      take.addEventListener("click", () => this.applyPendingImport());
      const keep = bar.createEl("button", { text: "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0434\u0430\u043D\u043D\u044B\u0435 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430", cls: "chronology-button" });
      keep.setAttr("title", "\u0414\u0430\u043D\u043D\u044B\u0435 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430 \u0433\u043B\u0430\u0432\u043D\u0435\u0435: \u043F\u0440\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0438 \u0437\u0430\u043C\u0435\u0442\u043A\u0430 \u043F\u0435\u0440\u0435\u043F\u0438\u0448\u0435\u0442\u0441\u044F \u043F\u043E \u043D\u0438\u043C.");
      keep.addEventListener("click", () => {
        this.pendingImport = null;
        this.fileFingerprint = null;
        this.render();
      });
    }
    this.copyBarEl = content.createDiv({ cls: "chronology-copy-bar" });
    this.renderCopyBar();
    if (this.displayMode === "table") {
      const summary = content.createDiv({ cls: "chronology-selection-summary" });
      this.renderSelectionSummary(summary);
    }
    if (this.displayMode === "graph") this.renderGraph(content);
    else this.renderTable(content);
  }
  renderTable(content) {
    this.renderColumnsBar(content);
    const scroller = content.createDiv({ cls: "chronology-grid-scroll" });
    const table = scroller.createEl("table", { cls: "chronology-grid" });
    const colgroup = table.createEl("colgroup");
    const visibleGroups = this.visibleTagGroups();
    colgroup.createEl("col", { cls: "chronology-col-structure" });
    colgroup.createEl("col", { cls: "chronology-col-date" });
    for (const group of visibleGroups) colgroup.createEl("col", { cls: "chronology-col-tag" });
    colgroup.createEl("col", { cls: "chronology-col-title" });
    colgroup.createEl("col", { cls: "chronology-col-description" });
    const thead = table.createEl("thead");
    const header = thead.createEl("tr");
    const cols = this.plugin.getColumns();
    const selectTh = header.createEl("th", { cls: "chronology-select-th" });
    const selectAll = selectTh.createEl("input", { type: "checkbox", cls: "chronology-copy-checkbox" });
    selectAll.setAttr("title", "\u0412\u044B\u0434\u0435\u043B\u0438\u0442\u044C \u0432\u0441\u0435 \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F");
    selectAll.addEventListener("click", () => {
      for (const id of this.visibleIds) {
        if (selectAll.checked) this.copySelection.add(id);
        else this.copySelection.delete(id);
      }
      this.applySelectionToRows();
      this.renderCopyBar();
    });
    header.createEl("th", { text: cols.date });
    for (const group of visibleGroups) {
      this.renderGroupHeader(header, group.name, group.name, group.color, () => groupValues(this.state, group.name));
    }
    header.createEl("th", { text: cols.event });
    header.createEl("th", { text: cols.description });
    const tbody = table.createEl("tbody");
    const displayOrder = this.state.order;
    this.visibleIds = [];
    for (const id of displayOrder) {
      const event = this.state.events[id];
      if (!this.passesTableFilters(event)) continue;
      this.visibleIds.push(id);
      this.renderEventRow(tbody, event);
    }
    if (this.tableScroll) {
      const savedScroll = this.tableScroll;
      requestAnimationFrame(() => {
        const grid = this.contentEl.querySelector(".chronology-grid-scroll");
        if (grid) grid.scrollTop = savedScroll;
      });
    }
  }
  async openSourceNote() {
    if (!this.sourcePath) return;
    const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
    if (!file) {
      new import_obsidian10.Notice("\u0417\u0430\u043C\u0435\u0442\u043A\u0430 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430.");
      return;
    }
    if (this.dirty) await this.save();
    this.plugin.suppressAutoSwitch = this.sourcePath;
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
  }
  repositionByDate(id) {
    const event = this.state.events[id];
    if (!event) return false;
    const interval = parseInterval(event.date, structureOf(this.state));
    if (!interval) return false;
    const previous = this.state.order;
    if (previous.indexOf(id) < 0) return false;
    const rest = previous.filter((other) => other !== id);
    let insertAt = rest.length;
    for (let index = 0; index < rest.length; index += 1) {
      const other = parseInterval(this.state.events[rest[index]].date, structureOf(this.state));
      if (!other) continue;
      if (other.start > interval.start || other.start === interval.start && other.end > interval.end) {
        insertAt = index;
        break;
      }
    }
    rest.splice(insertAt, 0, id);
    if (rest.every((other, index) => other === previous[index])) return false;
    this.state.order = rest;
    return true;
  }
  // Checks grouped by kind: the explanation is said once per group, a row is the event and its own detail.
  warningKind(message) {
    const code = warningCode(message);
    const max = this.maxEventYears();
    const kinds = [
      [["formal.event-too-long"], "too-long", `\u0414\u043B\u0438\u043D\u043D\u0435\u0435 ${max} \u043B\u0435\u0442`, `\u0422\u0430\u043A\u0438\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u2014 \u043F\u0435\u0440\u0438\u043E\u0434\u044B. \u041F\u0435\u0440\u0435\u0432\u0435\u0434\u0438\u0442\u0435 \u0438\u0445 \u0432 \u043F\u0435\u0440\u0438\u043E\u0434 \u0438\u043B\u0438 \u0441\u043E\u043A\u0440\u0430\u0442\u0438\u0442\u0435 \u0434\u0430\u0442\u044B.`, "error"],
      [["formal.year-before-one"], "before-one", "\u0420\u0430\u043D\u044C\u0448\u0435 \u0433\u043E\u0434\u0430 1", "\u0421\u0447\u0451\u0442 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0441 \u0433\u043E\u0434\u0430 1. \u0421\u0434\u0432\u0438\u043D\u044C\u0442\u0435 \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u0447\u0451\u0442\u0430 \u0438\u043B\u0438 \u0438\u0441\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0434\u0430\u0442\u0443.", "error"],
      [["formal.date-unparsed"], "unparsed", "\u0414\u0430\u0442\u0430 \u043D\u0435 \u0440\u0430\u0437\u043E\u0431\u0440\u0430\u043D\u0430", "\u0422\u0430\u043A\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0443\u0445\u043E\u0434\u044F\u0442 \u0432 \u043A\u043E\u043D\u0435\u0446 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u0438 \u043D\u0435 \u043F\u043E\u043F\u0430\u0434\u0430\u044E\u0442 \u043D\u0430 \u0434\u043E\u0441\u043A\u0443.", "error"],
      [["formal.child-outside-parent", "formal.parent-child-outside"], "outside", "\u0412\u044B\u0445\u043E\u0434\u0438\u0442 \u0437\u0430 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \u0442\u043E\u0433\u043E, \u043A\u0443\u0434\u0430 \u0432\u0445\u043E\u0434\u0438\u0442", "\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u0438\u0434\u0451\u0442 \u0440\u0430\u043D\u044C\u0448\u0435 \u0438\u043B\u0438 \u043F\u043E\u0437\u0436\u0435 \u043F\u0435\u0440\u0438\u043E\u0434\u0430 \u0438\u043B\u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F, \u0432 \u043A\u043E\u0442\u043E\u0440\u043E\u0435 \u0432\u0445\u043E\u0434\u0438\u0442.", "error"],
      [["formal.cause-after-effect", "formal.relation-broken"], "cause", "\u041F\u0440\u0438\u0447\u0438\u043D\u0430 \u043F\u043E\u0437\u0436\u0435 \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u044F", "\u041D\u0438\u0442\u044C \xAB\u0432\u0435\u0434\u0451\u0442 \u043A\xBB \u0438\u0434\u0451\u0442 \u043D\u0430\u0437\u0430\u0434 \u0432\u043E \u0432\u0440\u0435\u043C\u0435\u043D\u0438.", "error"]
    ];
    for (const [codes, key, title, note, tone] of kinds) if (codes.includes(code)) return { key, title, note, tone };
    if (code.startsWith("formal.soft.")) return { key: "soft", title: "\u0412\u043E\u0437\u043C\u043E\u0436\u043D\u043E \u043D\u0430\u0440\u0443\u0448\u0435\u043D\u043E", note: "\u0414\u0430\u0442\u044B \u043F\u0440\u0438\u0431\u043B\u0438\u0437\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0435, \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u043D\u0435 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0451\u043D.", tone: "soft" };
    if (code.startsWith("impact.")) return { key: "impact", title: "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0441\u0432\u044F\u0437\u0430\u043D\u043D\u043E\u0435", note: "\u041F\u043E\u043C\u0435\u0442\u043A\u0438, \u0447\u0442\u043E\u0431\u044B \u043F\u0435\u0440\u0435\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0441\u043E\u0441\u0435\u0434\u0435\u0439 \u043F\u0440\u0430\u0432\u043A\u0438. \u0418\u0445 \u043C\u043E\u0436\u043D\u043E \u0441\u043D\u044F\u0442\u044C.", tone: "note" };
    return { key: code || "other", title: "\u0414\u0440\u0443\u0433\u043E\u0435", note: "", tone: "note" };
  }
  renderWarningsPanel(host, warningCount) {
    const panel = host.createDiv({ cls: "chronology-warnings-panel" });
    const head = panel.createDiv({ cls: "chronology-warnings-head" });
    head.createSpan({ text: `\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0438: ${warningCount}`, cls: "chronology-editor-panel-title" });
    const groups = /* @__PURE__ */ new Map();
    for (const id of this.state.order) {
      const items = this.state.warnings[id];
      const ev = this.state.events[id];
      if (!ev || !items) continue;
      for (const message of items) {
        const kind = this.warningKind(message);
        if (!groups.has(kind.key)) groups.set(kind.key, { kind, rows: [] });
        groups.get(kind.key).rows.push({ id, ev, message });
      }
    }
    const order = ["too-long", "before-one", "unparsed", "outside", "cause", "soft", "impact"];
    const sorted = [...groups.values()].sort((a, b) => (order.indexOf(a.kind.key) + 99) % 99 - (order.indexOf(b.kind.key) + 99) % 99);
    const removeMessages = async (pairs) => {
      for (const { id, message } of pairs) {
        this.state.warnings[id] = (this.state.warnings[id] || []).filter((m) => m !== message);
        if (!this.state.warnings[id].length) delete this.state.warnings[id];
      }
      await this.plugin.writeState(this.sourcePath, this.state);
      this.render();
    };
    for (const { kind, rows } of sorted) {
      const section = panel.createDiv({ cls: `chronology-check-group is-${kind.tone}` });
      const top = section.createDiv({ cls: "chronology-check-group-head" });
      top.createSpan({ cls: "chronology-check-group-title", text: kind.title });
      top.createSpan({ cls: "chronology-check-group-count", text: String(rows.length) });
      if (kind.key === "impact") {
        const clear = top.createEl("button", { cls: "chronology-text-action", text: "\u0441\u043D\u044F\u0442\u044C \u0432\u0441\u0435" });
        clear.addEventListener("click", () => removeMessages(rows));
      }
      if (kind.note) section.createDiv({ cls: "chronology-check-group-note", text: kind.note });
      const list = section.createDiv({ cls: "chronology-check-list" });
      for (const { id, ev, message } of rows) {
        const row = list.createDiv({ cls: "chronology-check-row" });
        const name = row.createDiv({ cls: "chronology-check-name" });
        name.createSpan({ cls: "chronology-check-date", text: formatDateDisplay(ev.date, this.state.calendars, this.state.activeCalendar, structureOf(this.state)) || ev.date || "\u0431\u0435\u0437 \u0434\u0430\u0442\u044B" });
        const link = name.createSpan({ cls: "chronology-check-title", text: ev.title || "(\u0431\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F)" });
        link.setAttr("title", "\u041F\u0435\u0440\u0435\u0439\u0442\u0438 \u043A \u0441\u043E\u0431\u044B\u0442\u0438\u044E");
        link.addEventListener("click", () => {
          this.warningsPanelOpen = false;
          this.goToEvent(id);
        });
        const side = row.createDiv({ cls: "chronology-check-side" });
        if (kind.key === "too-long") {
          const years = eventYears(ev, structureOf(this.state));
          if (years !== null) side.createSpan({ cls: "chronology-check-detail", text: yearsText(years) });
          const fix = side.createEl("button", { cls: "chronology-button chronology-check-fix", text: "\u0432 \u043F\u0435\u0440\u0438\u043E\u0434" });
          fix.setAttr("title", "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C \u043F\u0435\u0440\u0438\u043E\u0434\u043E\u043C \u0441 \u0442\u0435\u043C\u0438 \u0436\u0435 \u0434\u0430\u0442\u0430\u043C\u0438");
          fix.addEventListener("click", () => {
            ev.kind = "period";
            validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
            this.setDirty(true);
            this.render();
          });
        } else if (kind.key !== "unparsed" && kind.key !== "before-one") {
          const quoted = /«([^»]+)»/.exec(warningText(message));
          if (quoted) side.createSpan({ cls: "chronology-check-detail", text: quoted[1] });
        }
        const action = (label, title, run) => {
          const button = side.createEl("button", { cls: "chronology-button chronology-check-fix", text: label });
          button.setAttr("title", title);
          button.addEventListener("click", run);
        };
        const recheck = () => {
          validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
          this.setDirty(true);
          this.render();
        };
        const code = warningCode(message);
        if (kind.key === "unparsed" || kind.key === "before-one") {
          action("\u0438\u0441\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0434\u0430\u0442\u0443", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0434\u0430\u0442\u0443 \u044D\u0442\u043E\u0433\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u044F", () => this.openDateEditor(ev));
        } else if (code === "formal.child-outside-parent") {
          action("\u0443\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u043F\u0435\u0440\u0438\u043E\u0434\u0430", "\u0423\u0431\u0440\u0430\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u0438\u0437 \u043F\u0435\u0440\u0438\u043E\u0434\u0430, \u0437\u0430 \u0433\u0440\u0430\u043D\u0438\u0446\u044B \u043A\u043E\u0442\u043E\u0440\u043E\u0433\u043E \u043E\u043D\u043E \u0432\u044B\u0445\u043E\u0434\u0438\u0442", () => {
            ev.parentId = null;
            recheck();
          });
          action("\u0434\u0430\u0442\u0430\u2026", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0434\u0430\u0442\u0443 \u044D\u0442\u043E\u0433\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u044F", () => this.openDateEditor(ev));
        } else if (code === "formal.cause-after-effect") {
          const quoted = /«([^»]+)»/.exec(warningText(message));
          const ordered = new Set(threadTypes(this.state).filter((t) => t.order).map((t) => t.id));
          const target = quoted ? (ev.relations || []).find((r) => ordered.has(r.type) && this.state.events[r.to] && this.state.events[r.to].title === quoted[1]) : null;
          if (target) action("\u0443\u0431\u0440\u0430\u0442\u044C \u043D\u0438\u0442\u044C", `\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043D\u0438\u0442\u044C \xAB${threadType(this.state, target.type).name.toLowerCase()}\xBB \u043A \u044D\u0442\u043E\u043C\u0443 \u0441\u043B\u0435\u0434\u0441\u0442\u0432\u0438\u044E`, () => {
            ev.relations = ev.relations.filter((r) => r !== target);
            recheck();
          });
          action("\u0434\u0430\u0442\u0430\u2026", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0434\u0430\u0442\u0443 \u044D\u0442\u043E\u0433\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u044F", () => this.openDateEditor(ev));
        } else if (kind.key === "outside" || kind.key === "cause") {
          action("\u0434\u0430\u0442\u0430\u2026", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0434\u0430\u0442\u0443 \u044D\u0442\u043E\u0433\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u044F", () => this.openDateEditor(ev));
        }
        if (!isFormalWarning(message)) {
          const x = side.createSpan({ cls: "chronology-check-x", text: "\xD7" });
          x.setAttr("title", "\u0421\u043D\u044F\u0442\u044C \u043F\u043E\u043C\u0435\u0442\u043A\u0443");
          x.addEventListener("click", () => removeMessages([{ id, message }]));
        }
      }
    }
  }
  renderGraph(content) {
    const controls = content.createDiv({ cls: "chronology-graph-controls chronology-board-controls" });
    const group = controls.createDiv({ cls: "chronology-toolbar-group" });
    this.makeButton(group, "layout-grid", "\u0420\u0430\u0441\u043A\u043B\u0430\u0434\u043A\u0430 \u0437\u0430\u043D\u043E\u0432\u043E", () => {
      const board = boardState(this.state, this.plugin.getColumns().region);
      const run = () => {
        const pos = boardPositions(board);
        for (const k of Object.keys(pos)) delete pos[k];
        this.setDirty(true);
        this.render();
      };
      if (Object.keys(boardPositions(board)).length) {
        new SimpleConfirmModal(this.app, "\u0420\u0430\u0437\u043B\u043E\u0436\u0438\u0442\u044C \u0434\u043E\u0441\u043A\u0443 \u0437\u0430\u043D\u043E\u0432\u043E?", "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0438, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u0432\u044B \u0434\u0432\u0438\u0433\u0430\u043B\u0438 \u0440\u0443\u043A\u0430\u043C\u0438, \u0432\u0435\u0440\u043D\u0443\u0442\u0441\u044F \u043D\u0430 \u043C\u0435\u0441\u0442\u0430 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E. \u041D\u0438\u0442\u0438, \u043F\u0435\u0440\u0438\u043E\u0434\u044B \u0438 \u0441\u0432\u0451\u0440\u043D\u0443\u0442\u043E\u0441\u0442\u044C \u043D\u0435 \u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F.", "\u0420\u0430\u0437\u043B\u043E\u0436\u0438\u0442\u044C", run).open();
      } else run();
    });
    this.makeButton(group, "map", "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u0442\u0435\u0433\u043E\u0432", () => {
      new RegionGraphModal(this.app, this.state, this.plugin, this.sourcePath, () => {
        this.setDirty(true);
        this.render();
      }).open();
    });
    this.renderBoardLanesAndFilters(controls);
    this.renderBoardThreadPicker(controls);
    const graphArea = content.createDiv({ cls: "chronology-graph-area" });
    const graphBody = graphArea.createDiv({ cls: "chronology-graph-body" });
    const host = graphBody.createDiv({ cls: "chronology-board-host" });
    this.boardGraph = new BoardGraph(this, host);
    this.renderGraphEditorPanel(graphBody);
  }
  // Groups the board can split by and filter by: the region column and every tag group.
  boardGroups() {
    return (this.state.tagGroups || []).map((g) => ({ key: g.name, label: g.name, color: g.color })).map((g) => {
      const values = /* @__PURE__ */ new Set();
      for (const id of this.state.order) {
        const ev = this.state.events[id];
        if (ev) for (const v of this.filterValuesOf(ev, g.key)) values.add(v);
      }
      return { ...g, values: [...values].sort((a, b) => a.localeCompare(b, "ru")) };
    });
  }
  // filter of one group as a list: a single value from the table header counts as a list of one
  filterList(key) {
    if (!this.tableFilters || !Object.prototype.hasOwnProperty.call(this.tableFilters, key)) return [];
    const value = this.tableFilters[key];
    if (Array.isArray(value)) return value;
    return [value === null ? FILTER_NONE : value];
  }
  toggleFilterValue(key, value) {
    if (!this.tableFilters) this.tableFilters = {};
    const list = this.filterList(key);
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    if (next.length) this.tableFilters[key] = next;
    else delete this.tableFilters[key];
  }
  renderBoardLanesAndFilters(controls) {
    const board = boardState(this.state, this.plugin.getColumns().region);
    const groups = this.boardGroups();
    if (!this.tableFilters) this.tableFilters = {};
    const lanesWrap = controls.createDiv({ cls: "chronology-toolbar-group chronology-board-pick" });
    const current = groups.find((g) => g.key === board.groupBy) || { key: "", label: "\u0431\u0435\u0437 \u043F\u043E\u043B\u043E\u0441" };
    const lanesBtn = lanesWrap.createEl("button", { cls: "chronology-button chronology-board-pick-btn" });
    lanesBtn.createSpan({ cls: "chronology-board-pick-label", text: "\u041F\u043E\u043B\u043E\u0441\u044B \u043F\u043E" });
    lanesBtn.createSpan({ text: current.label });
    lanesBtn.addEventListener("click", (ev) => {
      const menu = new import_obsidian10.Menu();
      menu.addItem((item) => item.setTitle("\u0431\u0435\u0437 \u043F\u043E\u043B\u043E\u0441").setChecked(!board.groupBy).onClick(() => {
        board.groupBy = "";
        this.setDirty(true);
        this.render();
      }));
      for (const g of groups) {
        menu.addItem((item) => item.setTitle(g.values.length ? g.label : `${g.label} \u2014 \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u043E`).setChecked(g.key === board.groupBy).onClick(() => {
          board.groupBy = g.key;
          this.setDirty(true);
          this.render();
        }));
      }
      menu.showAtMouseEvent(ev);
    });
    const filterWrap = controls.createDiv({ cls: "chronology-toolbar-group chronology-board-filter" });
    const activeCount = Object.keys(this.tableFilters).length;
    const filterBtn = filterWrap.createEl("button", { cls: `chronology-button${activeCount ? " is-active" : ""}`, text: "\u0424\u0438\u043B\u044C\u0442\u0440" });
    for (const g of groups) {
      for (const value of this.filterList(g.key)) {
        const chip = filterWrap.createSpan({ cls: "chronology-board-filter-chip" });
        chip.style.setProperty("--group-color", g.color);
        chip.createSpan({ text: value === FILTER_NONE ? `${g.label}: \u0431\u0435\u0437 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F` : value });
        const x = chip.createSpan({ cls: "chronology-board-filter-chip-x", text: "\xD7" });
        x.setAttr("title", "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u0444\u0438\u043B\u044C\u0442\u0440\u0430");
        x.addEventListener("click", () => {
          this.toggleFilterValue(g.key, value);
          this.render();
        });
      }
    }
    if (activeCount) {
      const mode = filterWrap.createEl("button", { cls: "chronology-text-action", text: board.filterMode === "hide" ? "\u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 \u0441\u043A\u0440\u044B\u0442\u044B" : "\u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 \u043F\u0440\u0438\u0433\u043B\u0443\u0448\u0435\u043D\u044B" });
      mode.setAttr("title", "\u041F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0438\u0442\u044C: \u043F\u0440\u0438\u0433\u043B\u0443\u0448\u0430\u0442\u044C \u0438\u043B\u0438 \u043F\u0440\u044F\u0442\u0430\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u044F, \u043D\u0435 \u043F\u0440\u043E\u0448\u0435\u0434\u0448\u0438\u0435 \u0444\u0438\u043B\u044C\u0442\u0440");
      mode.addEventListener("click", () => {
        board.filterMode = board.filterMode === "hide" ? "dim" : "hide";
        this.render();
      });
      const reset = filterWrap.createEl("button", { cls: "chronology-text-action", text: "\u0441\u0431\u0440\u043E\u0441\u0438\u0442\u044C" });
      reset.addEventListener("click", () => {
        this.tableFilters = {};
        this.boardFilterOpen = false;
        this.render();
      });
    }
    filterBtn.addEventListener("click", () => {
      this.boardFilterOpen = !this.boardFilterOpen;
      this.render();
    });
    if (!this.boardFilterOpen) return;
    const panel = filterWrap.createDiv({ cls: "chronology-board-filter-panel" });
    for (const g of groups) {
      const section = panel.createDiv({ cls: "chronology-board-filter-section" });
      const head = section.createDiv({ cls: "chronology-board-filter-head" });
      head.createSpan({ cls: "chronology-group-swatch", attr: { style: `background:${g.color}` } });
      head.createSpan({ text: g.label });
      if (!g.values.length) {
        section.createDiv({ cls: "chronology-board-filter-empty", text: "\u0432 \u044D\u0442\u043E\u0439 \u043A\u043E\u043B\u043E\u043D\u043A\u0435 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0439" });
        continue;
      }
      const chips = section.createDiv({ cls: "chronology-board-filter-values" });
      const selected = this.filterList(g.key);
      for (const value of [...g.values, FILTER_NONE]) {
        const chip = chips.createSpan({
          cls: `chronology-board-filter-value${selected.includes(value) ? " is-on" : ""}${value === FILTER_NONE ? " is-none" : ""}`,
          text: value === FILTER_NONE ? "\u0431\u0435\u0437 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F" : value
        });
        chip.style.setProperty("--group-color", g.color);
        chip.addEventListener("click", () => {
          this.toggleFilterValue(g.key, value);
          this.render();
        });
      }
    }
    const foot = panel.createDiv({ cls: "chronology-board-filter-foot" });
    foot.createSpan({ text: "\u0412\u043D\u0443\u0442\u0440\u0438 \u043A\u043E\u043B\u043E\u043D\u043A\u0438 \u2014 \u043B\u044E\u0431\u043E\u0435 \u0438\u0437 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0433\u043E, \u043C\u0435\u0436\u0434\u0443 \u043A\u043E\u043B\u043E\u043D\u043A\u0430\u043C\u0438 \u2014 \u0432\u0441\u0451 \u0432\u043C\u0435\u0441\u0442\u0435." });
    const done = foot.createEl("button", { cls: "chronology-button", text: "\u0413\u043E\u0442\u043E\u0432\u043E" });
    done.addEventListener("click", () => {
      this.boardFilterOpen = false;
      this.render();
    });
  }
  // the kind a new thread gets, and how marks are labelled; both stay until changed
  renderBoardThreadPicker(controls) {
    const board = boardState(this.state, this.plugin.getColumns().region);
    const types = threadTypes(this.state);
    const current = threadType(this.state, board.threadType || "leads");
    const wrap = controls.createDiv({ cls: "chronology-toolbar-group chronology-board-pick" });
    const btn = wrap.createEl("button", { cls: "chronology-button chronology-board-pick-btn" });
    btn.setAttr("title", "\u041A\u0430\u043A\u043E\u0439 \u0432\u0438\u0434 \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u043D\u043E\u0432\u0430\u044F \u043D\u0438\u0442\u044C, \u043F\u0440\u043E\u0442\u044F\u043D\u0443\u0442\u0430\u044F \u043D\u0430 \u0434\u043E\u0441\u043A\u0435");
    btn.createSpan({ cls: "chronology-board-pick-label", text: "\u041D\u0438\u0442\u044C" });
    drawSample(btn.createSpan({ cls: "chronology-board-pick-sample" }), current, 30);
    btn.createSpan({ text: current.name });
    btn.addEventListener("click", (ev) => {
      const menu = new import_obsidian10.Menu();
      for (const t of types) {
        menu.addItem((item) => item.setTitle(`${t.name}${t.draw === "mark" ? " \xB7 \u043C\u0435\u0442\u043A\u043E\u0439" : ""}`).setChecked(t.id === current.id).onClick(() => {
          board.threadType = t.id;
          this.render();
        }));
      }
      menu.addSeparator && menu.addSeparator();
      menu.addItem((item) => item.setTitle("\u0412\u0438\u0434\u044B \u043D\u0438\u0442\u0435\u0439\u2026").setIcon("settings").onClick(() => new ThreadTypesModal(this.app, this).open()));
      menu.showAtMouseEvent(ev);
    });
    if (!types.some((t) => t.draw === "mark")) return;
    const labels = Object.fromEntries(MARK_LABELS);
    const mode = board.markLabel && labels[board.markLabel] ? board.markLabel : "year";
    const mb = wrap.createEl("button", { cls: "chronology-button chronology-board-pick-btn" });
    mb.setAttr("title", "\u0427\u0442\u043E \u043F\u0438\u0441\u0430\u0442\u044C \u043D\u0430 \u043C\u0435\u0442\u043A\u0435; \u043F\u043E\u043B\u043D\u043E\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0432\u0441\u043F\u043B\u044B\u0432\u0430\u0435\u0442 \u043F\u0440\u0438 \u043D\u0430\u0432\u0435\u0434\u0435\u043D\u0438\u0438");
    mb.createSpan({ cls: "chronology-board-pick-label", text: "\u041C\u0435\u0442\u043A\u0438" });
    mb.createSpan({ text: labels[mode] });
    mb.addEventListener("click", (ev) => {
      const menu = new import_obsidian10.Menu();
      for (const [value, label] of MARK_LABELS) {
        menu.addItem((item) => item.setTitle(label).setChecked(value === mode).onClick(() => {
          board.markLabel = value;
          this.setDirty(true);
          this.render();
        }));
      }
      menu.showAtMouseEvent(ev);
    });
  }
  createEventOnBoard(year, lane, offset, groupBy = "", kind = "event", parentId = null) {
    const existing = new Set(Object.keys(this.state.events));
    const generated = makeId(existing, existing.size + 1);
    const real = lane && lane !== NO_VALUE && lane !== "\u0411\u0435\u0437 \u0440\u0435\u0433\u0438\u043E\u043D\u0430" ? lane : "";
    const event = { id: generated.id, line: -1, date: String(year), title: "\u041D\u043E\u0432\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435", description: "", tags: {}, parentId: null, relations: [] };
    if (groupBy && real) event.tags[groupBy] = real;
    if (kind === "period") {
      event.kind = "period";
      event.title = "\u041D\u043E\u0432\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434";
    }
    if (parentId && this.state.events[parentId]) event.parentId = parentId;
    this.state.events[event.id] = event;
    const order = [...this.state.order];
    let insertAt = order.findIndex((candidate) => chronologySortValue(this.state.events[candidate], structureOf(this.state)) > year);
    if (insertAt < 0) insertAt = order.length;
    order.splice(insertAt, 0, event.id);
    this.state.order = order;
    if (Number.isFinite(offset)) boardPositions(boardState(this.state, this.plugin.getColumns().region))[event.id] = Math.max(30, offset);
    this.selectedId = event.id;
    this.graphEditorOpen = true;
    this.setDirty(true);
    this.render();
  }
  // The side panel reads like a page about the record: name, when, tags, text, where it lies, what is inside, threads.
  renderGraphEditorPanel(host) {
    const event = this.graphEditorOpen ? this.selectedEvent() : null;
    if (!event) return;
    const structure = structureOf(this.state);
    const isPeriod = isPeriodRecord(event);
    const go = (id) => {
      this.selectedId = id;
      this.graphEditorOpen = true;
      this.boardReveal = id;
      this.render();
    };
    const panel = host.createDiv({ cls: "chronology-editor-panel chr-panel" });
    const head = panel.createDiv({ cls: "chr-panel-head" });
    const kinds = head.createDiv({ cls: "chr-panel-kind" });
    for (const [kind, label] of [["event", "\u0421\u043E\u0431\u044B\u0442\u0438\u0435"], ["period", "\u041F\u0435\u0440\u0438\u043E\u0434"]]) {
      const active = kind === "period" ? isPeriod : !isPeriod;
      const tab = kinds.createEl("button", { text: label, cls: `chr-panel-kind-tab${active ? " is-active" : ""}` });
      tab.setAttr("title", active ? "\u0412\u0438\u0434 \u044D\u0442\u043E\u0439 \u0437\u0430\u043F\u0438\u0441\u0438" : `\u0421\u0434\u0435\u043B\u0430\u0442\u044C ${kind === "period" ? "\u043F\u0435\u0440\u0438\u043E\u0434\u043E\u043C" : "\u0441\u043E\u0431\u044B\u0442\u0438\u0435\u043C"}`);
      tab.addEventListener("click", () => {
        if (!active) this.setRecordKind(event, kind);
      });
    }
    const close = head.createEl("button", { text: "\xD7", cls: "chr-panel-close" });
    close.setAttr("title", "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C");
    close.addEventListener("click", () => {
      this.graphEditorOpen = false;
      this.render();
    });
    const title = panel.createEl("textarea", { cls: "chr-panel-title" });
    title.value = editorText(event.title);
    title.rows = 1;
    const fit = (el, max) => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    };
    setTimeout(() => fit(title, 120), 0);
    title.addEventListener("input", () => {
      fit(title, 120);
      event.title = storageText(title.value);
      this.setDirty(true);
    });
    title.addEventListener("blur", () => this.render());
    const when = panel.createDiv({ cls: "chr-panel-when" });
    const dateLabel = formatDateDisplay(event.date, this.state.calendars, this.state.activeCalendar, structure);
    const dateEl = when.createSpan({ cls: "chr-panel-date", text: dateLabel || "\u0443\u043A\u0430\u0437\u0430\u0442\u044C \u0434\u0430\u0442\u0443" });
    dateEl.setAttr("title", "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0434\u0430\u0442\u0443");
    dateEl.addEventListener("click", () => this.openDateEditor(event));
    const years = eventYears(event, structure);
    if (years) when.createSpan({ cls: "chr-panel-muted", text: yearsText(years) });
    const pencil = when.createSpan({ cls: "chr-panel-icon" });
    (0, import_obsidian10.setIcon)(pencil, "pencil");
    pencil.addEventListener("click", () => this.openDateEditor(event));
    const tags = panel.createDiv({ cls: "chr-panel-tags" });
    for (const group2 of this.state.tagGroups || []) {
      const row = tags.createDiv({ cls: "chr-panel-tag-row" });
      const label = row.createSpan({ cls: "chr-panel-tag-label" });
      label.createSpan({ cls: "chr-panel-dot", attr: { style: `background:${group2.color}` } });
      label.createSpan({ text: group2.name });
      const cell = row.createDiv({ cls: "chronology-region-cell chr-panel-tag-cell" });
      this.renderTagCell(cell, event, group2);
    }
    const desc = panel.createEl("textarea", { cls: "chr-panel-desc", attr: { placeholder: "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435" } });
    desc.value = editorText(event.description);
    setTimeout(() => fit(desc, 420), 0);
    desc.addEventListener("input", () => {
      fit(desc, 420);
      event.description = storageText(desc.value);
      this.setDirty(true);
    });
    const section = (label) => {
      const sec = panel.createDiv({ cls: "chr-panel-section" });
      sec.createDiv({ cls: "chr-panel-section-label", text: label });
      return sec;
    };
    const link = (parent, record, extra = "") => {
      const row = parent.createDiv({ cls: "chr-panel-link-row" });
      const dateText = formatDateDisplay(record.date, this.state.calendars, this.state.activeCalendar, structure) || record.date || "";
      row.createSpan({ cls: "chr-panel-link-date", text: dateText });
      const a = row.createSpan({ cls: `chr-panel-link${isPeriodRecord(record) ? " is-period" : ""}`, text: record.title || "(\u0431\u0435\u0437 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F)" });
      a.addEventListener("click", () => go(record.id));
      if (extra) row.createSpan({ cls: "chr-panel-muted", text: extra });
      return row;
    };
    const place = section("\u041F\u0435\u0440\u0438\u043E\u0434");
    const chain = ancestorsOf(this.state, event.id).map((id) => this.state.events[id]).filter(Boolean).reverse();
    if (chain.length) {
      const path = place.createDiv({ cls: "chr-panel-path" });
      chain.forEach((record, index) => {
        if (index) path.createSpan({ cls: "chr-panel-muted", text: " \u203A " });
        const a = path.createSpan({ cls: `chr-panel-link${isPeriodRecord(record) ? " is-period" : ""}`, text: record.title });
        a.addEventListener("click", () => go(record.id));
      });
    } else {
      place.createDiv({ cls: "chr-panel-muted", text: "\u0412\u043D\u0435 \u043F\u0435\u0440\u0438\u043E\u0434\u043E\u0432." });
    }
    const placeActions = place.createDiv({ cls: "chr-panel-actions" });
    const put = placeActions.createSpan({ cls: "chr-panel-action", text: chain.length ? "\u0441\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434\u2026" : "\u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u0435\u0440\u0438\u043E\u0434\u2026" });
    put.addEventListener("click", () => this.chooseParent());
    if (event.parentId) {
      const out = placeActions.createSpan({ cls: "chr-panel-action", text: "\u0443\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u043F\u0435\u0440\u0438\u043E\u0434\u0430" });
      out.addEventListener("click", () => {
        event.parentId = null;
        this.setDirty(true);
        this.render();
      });
    }
    const own = eventSpan(event.date, structure);
    const hosts = own ? this.state.order.filter((id) => {
      const other = this.state.events[id];
      if (!other || id === event.id || chain.some((c) => c.id === id) || !isPeriodRecord(other)) return false;
      if (wouldCreateCycle(this.state, event.id, id)) return false;
      const s = eventSpan(other.date, structure);
      return s && s.start <= own.start && s.end >= own.end;
    }) : [];
    if (hosts.length) {
      const hint = place.createDiv({ cls: "chr-panel-hint" });
      hint.createSpan({ cls: "chr-panel-muted", text: "\u041F\u0435\u0440\u0438\u043E\u0434\u044B \u0442\u0435\u0445 \u0436\u0435 \u043B\u0435\u0442: " });
      hosts.forEach((id, index) => {
        if (index) hint.createSpan({ cls: "chr-panel-muted", text: ", " });
        const a = hint.createSpan({ cls: "chr-panel-action", text: this.state.events[id].title });
        a.setAttr("title", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u044D\u0442\u043E\u0442 \u043F\u0435\u0440\u0438\u043E\u0434");
        a.addEventListener("click", () => {
          event.parentId = id;
          this.setDirty(true);
          this.render();
        });
      });
    }
    const children = this.state.order.map((id) => this.state.events[id]).filter((c) => c && c.parentId === event.id);
    if (isPeriod || children.length) {
      const inside = section(children.length ? `${children.length} ${eventsWord(children.length)}` : "\u0421\u043E\u0431\u044B\u0442\u0438\u044F");
      if (!children.length) inside.createDiv({ cls: "chr-panel-muted", text: "\u0421\u043E\u0431\u044B\u0442\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442." });
      for (const child of children) {
        const grand = this.state.order.filter((id) => this.state.events[id] && this.state.events[id].parentId === child.id).length;
        link(inside, child, grand ? `\xB7 ${grand} ${eventsWord(grand)}` : "");
      }
      if (isPeriod) {
        const add = inside.createDiv({ cls: "chr-panel-actions" });
        const start = own ? Math.floor(own.start) : 1;
        const lane = this.boardGraph ? this.boardGraph.model.mainRegion(this.boardGraph.model.byId.get(event.id) || { source: event }) : "";
        const groupBy = this.boardGraph ? this.boardGraph.board.groupBy : "";
        const ne = add.createSpan({ cls: "chr-panel-action", text: "+ \u0441\u043E\u0431\u044B\u0442\u0438\u0435" });
        ne.addEventListener("click", () => this.createEventOnBoard(start, lane, null, groupBy, "event", event.id));
        const np = add.createSpan({ cls: "chr-panel-action", text: "+ \u0432\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434" });
        np.addEventListener("click", () => this.createEventOnBoard(start, lane, null, groupBy, "period", event.id));
      }
    }
    const outgoing = (event.relations || []).filter((r) => this.state.events[r.to]);
    const incoming = [];
    for (const other of Object.values(this.state.events)) {
      for (const r of other.relations || []) if (r.to === event.id) incoming.push({ from: other, type: r.type });
    }
    const threads = section("\u041D\u0438\u0442\u0438");
    const group = (label, items, render) => {
      if (!items.length) return;
      threads.createDiv({ cls: "chr-panel-sub", text: label });
      items.forEach(render);
    };
    const removable = (rel) => (row) => {
      const x = row.createSpan({ cls: "chr-panel-x", text: "\xD7" });
      x.setAttr("title", "\u0423\u0431\u0440\u0430\u0442\u044C \u043D\u0438\u0442\u044C");
      x.addEventListener("click", () => {
        event.relations = event.relations.filter((r) => !(r.to === rel.to && r.type === rel.type));
        this.setDirty(true);
        this.render();
      });
    };
    const threadKinds = [...threadTypes(this.state)];
    for (const r of [...outgoing, ...incoming]) if (!threadKinds.some((t) => t.id === r.type)) threadKinds.push(threadType(this.state, r.type));
    for (const t of threadKinds) {
      const out = outgoing.filter((r) => r.type === t.id);
      const inc = incoming.filter((i) => i.type === t.id);
      if (!out.length && !inc.length) continue;
      if (!isDirected(t)) {
        group(t.name, [...out.map((r) => ({ rec: this.state.events[r.to], rel: r })), ...inc.map((i) => ({ rec: i.from }))], ({ rec, rel }) => {
          const row = link(threads, rec);
          if (rel) removable(rel)(row);
        });
      } else if (t.id === "leads") {
        group("\u0412\u0435\u0434\u0451\u0442 \u043A", out, (r) => removable(r)(link(threads, this.state.events[r.to])));
        group("\u0412\u044B\u0442\u0435\u043A\u0430\u0435\u0442 \u0438\u0437", inc, (i) => link(threads, i.from));
      } else {
        group(`${t.name} \u2192`, out, (r) => removable(r)(link(threads, this.state.events[r.to])));
        group(`\u2190 ${t.name}`, inc, (i) => link(threads, i.from));
      }
    }
    if (!outgoing.length && !incoming.length) threads.createDiv({ cls: "chr-panel-muted", text: "\u041D\u0438\u0442\u0435\u0439 \u043D\u0435\u0442. \u041D\u0430 \u0434\u043E\u0441\u043A\u0435 \u0442\u044F\u043D\u0438\u0442\u0435 \u043E\u0442 \u043A\u0440\u0443\u0436\u043A\u0430 \u043D\u0430 \u043A\u0440\u0430\u044E \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438." });
    const addThread = threads.createDiv({ cls: "chr-panel-actions" }).createSpan({ cls: "chr-panel-action", text: "+ \u0441\u0432\u044F\u0437\u0430\u0442\u044C\u2026" });
    addThread.addEventListener("click", () => this.connectEvent());
    const foot = panel.createDiv({ cls: "chr-panel-foot" });
    const del = foot.createSpan({ cls: "chr-panel-delete", text: isPeriod ? "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434" : "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u0435" });
    del.addEventListener("click", () => this.deleteSelectedEvent());
  }
  makeButton(parent, icon, text, callback, extraClass = "", disabled = false) {
    const button = parent.createEl("button", { cls: `chronology-button ${extraClass}`.trim() });
    const iconHost = button.createSpan({ cls: "chronology-button-icon" });
    (0, import_obsidian10.setIcon)(iconHost, icon);
    button.createSpan({ text });
    button.disabled = disabled;
    button.addEventListener("click", callback);
    return button;
  }
  selectedEvent() {
    return this.selectedId && this.state ? this.state.events[this.selectedId] : null;
  }
  familyIdsFor(event) {
    if (!event) return /* @__PURE__ */ new Set();
    const rootId = event.parentId || event.id;
    return /* @__PURE__ */ new Set([rootId, ...descendantsOf(this.state, rootId)]);
  }
  renderSelectionSummary(container) {
    const event = this.selectedEvent();
    if (!event) {
      container.createSpan({ text: "\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u043D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E" });
      return;
    }
    container.createSpan({ cls: "chronology-selection-title", text: `${event.date} \u2014 ${event.title}` });
    if (event.parentId && this.state.events[event.parentId]) {
      const parent = this.state.events[event.parentId];
      const parentLink = container.createEl("button", { text: `\u0447\u0430\u0441\u0442\u044C: ${parent.title}`, cls: "chronology-text-action" });
      parentLink.addEventListener("click", () => this.selectAndReveal(parent.id));
    }
    const children = descendantsOf(this.state, event.id);
    if (children.length > 0) container.createSpan({ cls: "chronology-summary-muted", text: `\u0447\u0430\u0441\u0442\u0435\u0439: ${children.length}` });
    const relations = event.relations || [];
    for (const relation of relations) {
      const target = this.state.events[relation.to];
      if (!target) continue;
      const link = container.createEl("button", { text: `${relationLabel(relation.type, this.state)}: ${target.title}`, cls: "chronology-text-action" });
      link.addEventListener("click", () => this.selectAndReveal(target.id));
    }
  }
  renderEventRow(tbody, event) {
    const row = tbody.createEl("tr", { cls: "chronology-event-row" });
    row.dataset.eventId = event.id;
    if (event.id === this.selectedId) row.addClass("is-selected");
    const selectedFamily = this.familyIdsFor(this.selectedEvent());
    if (selectedFamily.has(event.id)) row.addClass("is-family");
    const warnings = this.state.warnings[event.id] || [];
    if (warnings.length > 0) row.addClass("has-warning");
    row.setAttr("data-event-id", event.id);
    const structureCell = row.createEl("td", { cls: "chronology-structure-cell" });
    const controls = structureCell.createDiv({ cls: "chronology-structure-controls" });
    const selectBox = controls.createEl("input", { type: "checkbox", cls: "chronology-copy-checkbox" });
    selectBox.checked = this.copySelection.has(event.id);
    if (selectBox.checked) row.addClass("is-copy-selected");
    selectBox.setAttr("title", "\u0412\u044B\u0434\u0435\u043B\u0438\u0442\u044C \u0434\u043B\u044F \u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044F (Shift \u2014 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D)");
    selectBox.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      const visible = this.visibleIds || [];
      if (clickEvent.shiftKey && this.lastSelectedId && visible.includes(this.lastSelectedId)) {
        const from = visible.indexOf(this.lastSelectedId);
        const to = visible.indexOf(event.id);
        const [start, end] = from < to ? [from, to] : [to, from];
        for (let index = start; index <= end; index += 1) this.copySelection.add(visible[index]);
        this.applySelectionToRows();
      } else {
        if (selectBox.checked) this.copySelection.add(event.id);
        else this.copySelection.delete(event.id);
        row.toggleClass("is-copy-selected", selectBox.checked);
      }
      this.lastSelectedId = event.id;
      this.renderCopyBar();
    });
    const dateCell = row.createEl("td", { cls: "chronology-date-td" });
    const groupCells = this.visibleTagGroups().map((group) => ({ group, cell: row.createEl("td") }));
    const titleCell = row.createEl("td");
    const descriptionCell = row.createEl("td");
    this.makeDateInput(dateCell, event);
    for (const { group, cell } of groupCells) this.renderTagCell(cell, event, group);
    this.makeInput(titleCell, event, "title", true);
    this.makeInput(descriptionCell, event, "description", true, true);
    row.addEventListener("focusin", () => this.selectWithoutRerender(event.id));
    row.addEventListener("click", (clickEvent) => {
      if (!(clickEvent.target instanceof HTMLInputElement) && !(clickEvent.target instanceof HTMLTextAreaElement) && !(clickEvent.target instanceof HTMLButtonElement)) {
        this.selectWithoutRerender(event.id);
      }
    });
    if (warnings.length > 0 && event.id === this.selectedId) {
      const detailRow = tbody.createEl("tr", { cls: "chronology-warning-detail-row" });
      const detailCell = detailRow.createEl("td");
      detailCell.setAttr("colspan", String(4 + this.visibleTagGroups().length));
      const box = detailCell.createDiv({ cls: "chronology-warning-box" });
      const formal = warnings.filter(isViolationWarning);
      const soft = warnings.filter(isSoftWarning);
      const review = warnings.filter((warning) => !isFormalWarning(warning));
      if (formal.length > 0) {
        box.createEl("strong", { text: "\u041D\u0430\u0440\u0443\u0448\u0435\u043D\u0438\u044F" });
        const list = box.createEl("ul");
        for (const warning of formal) list.createEl("li", { text: warningText(warning) });
      }
      if (soft.length > 0) {
        box.createEl("strong", { text: "\u041F\u043E\u0434 \u0432\u043E\u043F\u0440\u043E\u0441\u043E\u043C" });
        const list = box.createEl("ul", { cls: "chronology-warning-soft-list" });
        for (const warning of soft) list.createEl("li", { text: warningText(warning) });
      }
      if (review.length > 0) {
        box.createEl("strong", { text: "\u041D\u0443\u0436\u043D\u043E \u043F\u0435\u0440\u0435\u0447\u0438\u0442\u0430\u0442\u044C" });
        const list = box.createEl("ul");
        for (const warning of review) list.createEl("li", { text: warningText(warning) });
      }
      const clear = box.createEl("button", { text: "\u0421\u0447\u0438\u0442\u0430\u0442\u044C \u043F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u043D\u044B\u043C", cls: "chronology-button" });
      clear.addEventListener("click", async () => {
        delete this.state.warnings[event.id];
        await this.plugin.writeState(this.sourcePath, this.state);
        this.render();
      });
    }
  }
  makeDateInput(cell, event) {
    const label = formatDateDisplay(event.date, this.state.calendars, this.state.activeCalendar, structureOf(this.state));
    const button = cell.createEl("button", { cls: "chronology-date-button", text: label || "\u0443\u043A\u0430\u0437\u0430\u0442\u044C \u0434\u0430\u0442\u0443" });
    if (!label) button.addClass("is-empty");
    if (event.date && label !== event.date) button.setAttr("title", `\u0412 \u0442\u0430\u0431\u043B\u0438\u0446\u0435: ${event.date}`);
    button.addEventListener("click", () => this.openDateEditor(event));
  }
  openDateEditor(event) {
    new DateEditModal(this.app, {
      text: event.date,
      structure: structureOf(this.state),
      calendar: activeCalendar(this.state),
      onSave: (text) => {
        if (text === event.date) return;
        const apply = (asPeriod) => {
          event.date = text;
          if (asPeriod) event.kind = "period";
          validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
          this.setDirty(true);
          this.repositionByDate(event.id);
          this.render();
        };
        const max = this.maxEventYears();
        const years = isPeriodRecord(event) ? null : eventYears({ date: text }, structureOf(this.state));
        if (years !== null && years > max + 1e-9) {
          new SimpleConfirmModal(
            this.app,
            "\u042D\u0442\u043E \u0443\u0436\u0435 \u043F\u0435\u0440\u0438\u043E\u0434",
            `\xAB${event.title}\xBB \u0441 \u0442\u0430\u043A\u0438\u043C\u0438 \u0434\u0430\u0442\u0430\u043C\u0438 \u0434\u043B\u0438\u0442\u0441\u044F ${yearsText(years)}, \u0430 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u043C\u043E\u0436\u0435\u0442 \u0434\u043B\u0438\u0442\u044C\u0441\u044F \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 ${yearsText(max)}. \u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C \u043F\u0435\u0440\u0438\u043E\u0434\u043E\u043C \u0441 \u044D\u0442\u0438\u043C\u0438 \u0434\u0430\u0442\u0430\u043C\u0438? \u041E\u0442\u043C\u0435\u043D\u0430 \u043E\u0441\u0442\u0430\u0432\u0438\u0442 \u043F\u0440\u0435\u0436\u043D\u0438\u0435 \u0434\u0430\u0442\u044B.`,
            "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434\u043E\u043C",
            () => apply(true)
          ).open();
          return;
        }
        apply(false);
      }
    }).open();
  }
  // switch a record between event and period; a record longer than the limit cannot be an event
  setRecordKind(event, kind) {
    if (kind === "event") {
      const years = eventYears(event, structureOf(this.state));
      if (years !== null && years > this.maxEventYears() + 1e-9) {
        new import_obsidian10.Notice(`\u0421\u043E\u0431\u044B\u0442\u0438\u0435\u043C \u044D\u0442\u043E \u0431\u044B\u0442\u044C \u043D\u0435 \u043C\u043E\u0436\u0435\u0442: \u0434\u043B\u0438\u0442\u0441\u044F ${yearsText(years)}, \u0430 \u043F\u0440\u0435\u0434\u0435\u043B \u2014 ${yearsText(this.maxEventYears())}. \u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043E\u043A\u0440\u0430\u0442\u0438\u0442\u0435 \u0434\u0430\u0442\u044B.`);
        return false;
      }
      delete event.kind;
    } else event.kind = "period";
    validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
    this.setDirty(true);
    this.render();
    return true;
  }
  maxEventYears() {
    const value = this.plugin.settings.maxEventYears;
    return Number.isFinite(value) && value > 0 ? value : MAX_EVENT_YEARS;
  }
  visibleTagGroups() {
    return (this.state.tagGroups || []).filter((group) => group.visible !== false);
  }
  filterValuesOf(event, key) {
    return eventTagValues(event, key);
  }
  passesTableFilters(event) {
    for (const [key, value] of Object.entries(this.tableFilters || {})) {
      if (!(this.state.tagGroups || []).some((group) => group.name === key)) continue;
      const values = this.filterValuesOf(event, key);
      const wanted = Array.isArray(value) ? value : [value === null ? FILTER_NONE : value];
      const ok = wanted.some((w) => w === FILTER_NONE ? values.length === 0 : values.includes(w));
      if (!ok) return false;
    }
    return true;
  }
  renderGroupHeader(header, key, label, color, valuesFn) {
    if (!this.tableFilters) this.tableFilters = {};
    const active = Object.prototype.hasOwnProperty.call(this.tableFilters, key);
    const th = header.createEl("th", { cls: "chronology-header-filterable chronology-group-th" });
    th.style.setProperty("--group-color", color);
    const wrap = th.createDiv({ cls: "chronology-header-filter-wrap" });
    wrap.createSpan({ text: label });
    const button = wrap.createEl("button", { text: active ? "\u25BC" : "\u25BD", cls: `chronology-header-filter-btn${active ? " is-active" : ""}` });
    button.setAttr("title", active ? this.filterList(key).map((v) => v === FILTER_NONE ? "\u0431\u0435\u0437 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F" : v).join(", ") : "\u0424\u0438\u043B\u044C\u0442\u0440");
    button.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      this.openHeaderFilter = this.openHeaderFilter === key ? null : key;
      this.render();
    });
    if (this.openHeaderFilter !== key) return;
    const drop = th.createDiv({ cls: "chronology-header-filter-dropdown" });
    const choose = (value, clear = false) => {
      if (clear) delete this.tableFilters[key];
      else this.tableFilters[key] = value;
      this.openHeaderFilter = null;
      this.render();
    };
    const all = drop.createDiv({ cls: `chronology-header-filter-item${!active ? " is-active" : ""}`, text: `\u0412\u0441\u0435: ${label.toLowerCase()}` });
    all.addEventListener("click", () => choose(null, true));
    for (const value of valuesFn()) {
      const item = drop.createDiv({ cls: `chronology-header-filter-item${active && this.filterList(key).includes(value) ? " is-active" : ""}`, text: value });
      item.addEventListener("click", () => choose(value));
    }
    const empty = drop.createDiv({ cls: `chronology-header-filter-item chronology-header-filter-empty${active && this.filterList(key).includes(FILTER_NONE) ? " is-active" : ""}`, text: "\u2014 \u0431\u0435\u0437 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F" });
    empty.addEventListener("click", () => choose(null));
  }
  renderColumnsBar(content) {
    const bar = content.createDiv({ cls: "chronology-columns-bar" });
    bar.createSpan({ cls: "chronology-columns-label", text: "\u041A\u043E\u043B\u043E\u043D\u043A\u0438:" });
    const cols = this.plugin.getColumns();
    const toggles = (this.state.tagGroups || []).map((group) => ({ label: group.name, color: group.color, visible: group.visible !== false, toggle: () => {
      group.visible = group.visible === false;
    } }));
    for (const item of toggles) {
      const button = bar.createEl("button", { cls: `chronology-column-toggle${item.visible ? "" : " is-off"}` });
      button.createSpan({ cls: "chronology-group-swatch", attr: { style: `background:${item.color}` } });
      button.createSpan({ text: item.label });
      button.setAttr("title", item.visible ? "\u0421\u043A\u0440\u044B\u0442\u044C \u043A\u043E\u043B\u043E\u043D\u043A\u0443 (\u0434\u0430\u043D\u043D\u044B\u0435 \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435)" : "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u043A\u043E\u043B\u043E\u043D\u043A\u0443");
      button.addEventListener("click", async () => {
        item.toggle();
        await this.plugin.writeState(this.sourcePath, this.state);
        this.render();
      });
    }
    const manage = bar.createEl("button", { cls: "chronology-columns-manage", text: "\u0413\u0440\u0443\u043F\u043F\u044B \u0442\u0435\u0433\u043E\u0432\u2026" });
    manage.addEventListener("click", () => {
      new TagGroupsModal(this.app, this, (changedMarkdown) => {
        if (changedMarkdown) this.setDirty(true);
        this.render();
      }).open();
    });
  }
  // Star on the left of a chip: always shown on the main value, on hover on the others.
  renderMainStar(chip, isMain, title, makeMain) {
    const star = chip.createSpan({ cls: `chronology-tag-chip-star${isMain ? " is-main" : ""}`, text: "\u2605" });
    star.setAttr("title", isMain ? "\u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435" : title);
    if (isMain) return;
    star.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      makeMain();
    });
  }
  renderTagCell(cell, event, group) {
    cell.addClass("chronology-region-cell");
    cell.addClass("chronology-tag-cell");
    cell.empty();
    cell.style.setProperty("--group-color", group.color);
    const wrap = cell.createDiv({ cls: "chronology-region-cell-wrap" });
    const values = eventTagValues(event, group.name);
    const setValues = (next) => {
      setEventTagValues(event, group.name, next);
      this.setDirty(true);
      this.renderTagCell(cell, event, group);
    };
    values.forEach((value, index) => {
      const main = group.mainFirst && index === 0;
      const chip = wrap.createDiv({ cls: `chronology-region-chip is-small chronology-tag-chip${main ? " is-main" : ""}` });
      if (group.mainFirst) this.renderMainStar(chip, main, "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0433\u043B\u0430\u0432\u043D\u044B\u043C", () => setValues([value, ...values.filter((item) => item !== value)]));
      const chipName = chip.createSpan({ cls: "chronology-region-chip-name", text: value });
      const notePath = tagValueNote(this.state, group.name, value);
      if (notePath) {
        chip.addClass("is-linked");
        chipName.setAttr("title", `\u041E\u0442\u043A\u0440\u044B\u0442\u044C ${notePath}`);
        chipName.addEventListener("click", (clickEvent) => {
          clickEvent.stopPropagation();
          this.app.workspace.openLinkText(notePath, this.sourcePath || "", clickEvent.ctrlKey || clickEvent.metaKey);
        });
        chipName.addEventListener("mouseover", (mouseEvent) => {
          this.app.workspace.trigger("hover-link", { event: mouseEvent, source: VIEW_TYPE, hoverParent: this, targetEl: chipName, linktext: notePath, sourcePath: this.sourcePath || "" });
        });
      }
      const remove = chip.createSpan({ cls: "chronology-region-chip-remove", text: "\xD7" });
      remove.setAttr("title", "\u0423\u0431\u0440\u0430\u0442\u044C");
      remove.addEventListener("click", (clickEvent) => {
        clickEvent.stopPropagation();
        setValues(values.filter((item) => item !== value));
      });
    });
    const add = wrap.createSpan({ cls: "chronology-region-add", text: "+" });
    add.setAttr("title", `\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C: ${group.name}`);
    add.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      this.openTagPicker(wrap, group, values, setValues);
    });
  }
  openTagPicker(wrap, group, values, setValues) {
    for (const open of document.querySelectorAll(".chronology-region-picker")) open.remove();
    const picker = wrap.createDiv({ cls: "chronology-region-picker" });
    const input = picker.createEl("input", { type: "text", cls: "chronology-region-picker-input", attr: { placeholder: group.name } });
    const list = picker.createDiv({ cls: "chronology-region-picker-list" });
    const pick = (raw) => {
      const error = validateTagValue(raw);
      if (error) {
        new import_obsidian10.Notice(error);
        return;
      }
      picker.remove();
      const value = raw.trim();
      if (!values.includes(value)) setValues([...values, value]);
    };
    const cols = this.plugin.getColumns();
    const renderList = () => {
      list.empty();
      const query = input.value.trim();
      const lower = query.toLowerCase();
      const all = groupValues(this.state, group.name);
      const items = all.filter((value) => !values.includes(value) && value.toLowerCase().includes(lower));
      for (const value of items) {
        const item = list.createDiv({ cls: "chronology-region-picker-item", text: value });
        item.dataset.value = value;
        item.addEventListener("mousedown", (mouseEvent) => {
          mouseEvent.preventDefault();
          pick(value);
        });
      }
      if (query && !all.some((value) => value.toLowerCase() === lower)) {
        const item = list.createDiv({ cls: "chronology-region-picker-item chronology-tag-picker-new", text: `+ \u043D\u043E\u0432\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \xAB${query}\xBB` });
        item.dataset.value = query;
        item.addEventListener("mousedown", (mouseEvent) => {
          mouseEvent.preventDefault();
          pick(query);
        });
      }
      if (!items.length && !query) list.createDiv({ cls: "chronology-region-picker-empty", text: "\u0417\u043D\u0430\u0447\u0435\u043D\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u2014 \u0432\u0432\u0435\u0434\u0438\u0442\u0435 \u043D\u043E\u0432\u043E\u0435" });
      if (query) {
        const others = [];
        for (const other of this.state.tagGroups || []) {
          if (other.name === group.name) continue;
          for (const value of groupValues(this.state, other.name)) if (value.toLowerCase().includes(lower)) others.push(`${value} \u2014 ${other.name}`);
        }
        if (others.length) {
          list.createDiv({ cls: "chronology-tag-picker-note", text: "\u0415\u0441\u0442\u044C \u0432 \u0434\u0440\u0443\u0433\u0438\u0445 \u0433\u0440\u0443\u043F\u043F\u0430\u0445 (\u0441\u044E\u0434\u0430 \u043D\u0435 \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u044E\u0442\u0441\u044F):" });
          for (const text of others.slice(0, 3)) list.createDiv({ cls: "chronology-tag-picker-note", text });
        }
      }
    };
    renderList();
    input.addEventListener("input", renderList);
    input.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key === "Escape") {
        picker.remove();
        return;
      }
      if (keyEvent.key === "Enter") {
        keyEvent.preventDefault();
        const first = list.querySelector(".chronology-region-picker-item");
        if (first) pick(first.dataset.value);
      }
    });
    input.addEventListener("blur", () => window.setTimeout(() => picker.remove(), 150));
    input.focus();
  }
  makeInput(cell, event, field, multiline, description = false, datalistId = null) {
    const element = multiline ? cell.createEl("textarea", { cls: description ? "chronology-cell-input chronology-description-input" : "chronology-cell-input" }) : cell.createEl("input", { type: "text", cls: "chronology-cell-input" });
    if (datalistId && element instanceof HTMLInputElement) element.setAttribute("list", datalistId);
    if (datalistId && element instanceof HTMLTextAreaElement) {
      const fallback = cell.createEl("input", { type: "text", cls: "chronology-cell-input" });
      fallback.setAttribute("list", datalistId);
      fallback.value = editorText(event[field]);
      fallback.addEventListener("input", () => {
        event[field] = storageText(fallback.value);
        this.setDirty(true);
      });
      fallback.addEventListener("keydown", (keyEvent) => {
        if (keyEvent.key === "Enter" && !keyEvent.shiftKey) {
          keyEvent.preventDefault();
          fallback.blur();
        }
      });
      element.remove();
      return;
    }
    element.value = editorText(event[field]);
    const initialValue = event[field];
    let sizer = null;
    if (element instanceof HTMLTextAreaElement) {
      cell.addClass("chronology-fill-cell");
      sizer = cell.createDiv({ cls: `chronology-cell-sizer${description ? " is-description" : ""}` });
      sizer.setAttr("aria-hidden", "true");
      sizer.textContent = `${element.value}\u200B`;
    }
    element.addEventListener("input", () => {
      event[field] = storageText(element.value);
      this.setDirty(true);
      if (sizer) sizer.textContent = `${element.value}\u200B`;
    });
    element.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key === "Enter" && !keyEvent.shiftKey && !description) {
        keyEvent.preventDefault();
        element.blur();
      }
    });
    if (field === "date") {
      element.addEventListener("blur", () => {
        if (event.date !== initialValue) this.repositionEventByDate(event.id);
      });
    }
  }
  // ── Undo: every change that marks the chronology dirty is one step; quick bursts (typing) merge ──
  historySnapshot() {
    const s = this.state;
    const board = s.board ? { ...s.board } : null;
    if (board) delete board.view;
    return JSON.stringify({ events: s.events, order: s.order, tagGroups: s.tagGroups, threadTypes: s.threadTypes, board, collapsedIds: s.collapsedIds || [], warnings: s.warnings || {} });
  }
  resetHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.lastSnapshot = this.state ? this.historySnapshot() : null;
    this.lastPushAt = 0;
  }
  recordHistory() {
    if (!this.state || this.restoringHistory) return;
    if (!this.undoStack) this.resetHistory();
    const snap = this.historySnapshot();
    if (snap === this.lastSnapshot) return;
    const now = Date.now();
    if (now - this.lastPushAt > 800 || !this.undoStack.length) {
      this.undoStack.push(this.lastSnapshot);
      if (this.undoStack.length > 60) this.undoStack.shift();
    }
    this.lastSnapshot = snap;
    this.lastPushAt = now;
    this.redoStack = [];
  }
  restoreHistory(json) {
    const data = JSON.parse(json);
    const view = this.state.board ? this.state.board.view : void 0;
    this.state.events = data.events;
    this.state.order = data.order;
    this.state.tagGroups = data.tagGroups;
    this.state.collapsedIds = data.collapsedIds;
    this.state.warnings = data.warnings;
    if (data.board) this.state.board = { ...data.board, view };
    if (data.threadTypes) this.state.threadTypes = data.threadTypes;
    if (!this.state.events[this.selectedId]) {
      this.selectedId = null;
      this.graphEditorOpen = false;
    }
    this.lastSnapshot = json;
    this.lastPushAt = 0;
    this.restoringHistory = true;
    this.setDirty(true);
    this.restoringHistory = false;
    this.render();
  }
  undo() {
    if (!this.undoStack || !this.undoStack.length) {
      new import_obsidian10.Notice("\u041E\u0442\u043C\u0435\u043D\u044F\u0442\u044C \u043D\u0435\u0447\u0435\u0433\u043E.");
      return;
    }
    this.redoStack.push(this.historySnapshot());
    this.restoreHistory(this.undoStack.pop());
  }
  redo() {
    if (!this.redoStack || !this.redoStack.length) {
      new import_obsidian10.Notice("\u0412\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0442\u044C \u043D\u0435\u0447\u0435\u0433\u043E.");
      return;
    }
    this.undoStack.push(this.historySnapshot());
    this.restoreHistory(this.redoStack.pop());
  }
  setDirty(value) {
    if (value) this.recordHistory();
    this.dirty = value;
    if (this.saveButtonEl) {
      this.saveButtonEl.classList.toggle("is-dirty", value);
    }
  }
  // the order of rows is the order of dates; records with the same start keep their order among themselves
  sortOrderByDate() {
    const structure = structureOf(this.state);
    const key = new Map(this.state.order.map((id) => [id, this.state.events[id] ? chronologySortValue(this.state.events[id], structure) : Number.MAX_SAFE_INTEGER]));
    const sorted = [...this.state.order].sort((a, b) => key.get(a) - key.get(b));
    const changed = sorted.some((id, i) => id !== this.state.order[i]);
    if (changed) this.state.order = sorted;
    return changed;
  }
  repositionEventByDate(id) {
    const event = this.state.events[id];
    if (!event) return;
    const value = chronologySortValue(event, structureOf(this.state));
    const order = this.state.order.filter((candidate) => candidate !== id);
    let insertAt = order.findIndex((candidate) => chronologySortValue(this.state.events[candidate], structureOf(this.state)) > value);
    if (insertAt < 0) insertAt = order.length;
    order.splice(insertAt, 0, id);
    const changed = order.some((candidate, index) => candidate !== this.state.order[index]);
    this.state.order = order;
    if (changed) {
      this.selectedId = id;
      this.setDirty(true);
      this.render();
      requestAnimationFrame(() => {
        const moved = this.containerEl.querySelector(`[data-event-id="${id}"]`);
        if (moved) moved.scrollIntoView({ block: "center" });
      });
    }
  }
  selectWithoutRerender(id) {
    if (!this.state.events[id] || this.selectedId === id) return;
    this.selectedId = id;
    for (const row of this.containerEl.querySelectorAll(".chronology-event-row")) {
      row.classList.toggle("is-selected", row.dataset.eventId === id);
    }
    const summary = this.containerEl.querySelector(".chronology-selection-summary");
    if (summary) {
      summary.empty();
      this.renderSelectionSummary(summary);
    }
  }
  selectAndReveal(id) {
    this.selectedId = id;
    this.render();
    const row = this.containerEl.querySelector(`[data-event-id="${id}"]`);
    if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  addEvent(kind = "event") {
    const existing = new Set(Object.keys(this.state.events));
    const generated = makeId(existing, existing.size + 1);
    const near = this.selectedEvent() ? parseInterval(this.selectedEvent().date, structureOf(this.state)) : null;
    const year = near && Number.isFinite(near.start) ? Math.max(1, Math.floor(near.start)) : 1;
    const event = {
      id: generated.id,
      line: -1,
      date: String(year),
      region: "",
      title: kind === "period" ? "\u041D\u043E\u0432\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434" : "\u041D\u043E\u0432\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435",
      description: "",
      tags: {},
      parentId: null,
      relations: []
    };
    if (kind === "period") event.kind = "period";
    this.state.events[event.id] = event;
    this.state.order.push(event.id);
    this.sortOrderByDate();
    this.selectedId = event.id;
    if (this.displayMode === "graph") this.graphEditorOpen = true;
    this.setDirty(true);
    this.render();
    this.selectAndReveal(event.id);
  }
  deleteSelectedEvent() {
    const event = this.selectedEvent();
    if (!event) return;
    const children = this.state.order.filter((id) => this.state.events[id]?.parentId === event.id);
    new ConfirmDeleteModal(this.app, event, children.length, () => this.performDeleteEvent(event.id)).open();
  }
  performDeleteEvent(id) {
    const event = this.state.events[id];
    if (!event) return;
    const oldIndex = this.state.order.indexOf(id);
    const parentId = event.parentId && this.state.events[event.parentId] ? event.parentId : null;
    for (const candidate of Object.values(this.state.events)) {
      if (candidate.id === id) continue;
      if (candidate.parentId === id) {
        candidate.parentId = parentId;
        addWarning(this.state, candidate.id, "impact.parent-deleted", `\u0423\u0434\u0430\u043B\u0435\u043D\u043E \u0442\u043E, \u0432\u043E \u0447\u0442\u043E \u0432\u0445\u043E\u0434\u0438\u043B\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${event.title}`);
      }
      const hadRelation = (candidate.relations || []).some((relation) => relation.to === id);
      if (hadRelation) {
        candidate.relations = candidate.relations.filter((relation) => relation.to !== id);
        addWarning(this.state, candidate.id, "impact.relation-deleted", `\u0423\u0434\u0430\u043B\u0435\u043D\u043E \u0441\u0432\u044F\u0437\u0430\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${event.title}`);
      }
    }
    if (parentId) addWarning(this.state, parentId, "impact.child-deleted", `\u0423\u0434\u0430\u043B\u0435\u043D\u043E \u0432\u043B\u043E\u0436\u0435\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435: ${event.title}`);
    delete this.state.events[id];
    delete this.state.warnings[id];
    this.state.order = this.state.order.filter((candidate) => candidate !== id);
    const fallbackIndex = Math.max(0, Math.min(oldIndex, this.state.order.length - 1));
    this.selectedId = this.state.order[fallbackIndex] || null;
    this.setDirty(true);
    this.render();
  }
  async save(options = {}) {
    if (!this.state || !this.sourcePath) return;
    if (!options.force && this.fileFingerprint !== null) {
      const target = this.app.vault.getAbstractFileByPath(this.sourcePath);
      if (target) {
        const current = await this.app.vault.read(target);
        const snapshot = markdownRowSnapshot(current, this.plugin.getColumns());
        if (snapshot && snapshot.fingerprint !== this.fileFingerprint) {
          this.sourceMarkdown = current;
          this.pendingImport = {
            parsed: snapshot.parsed,
            diff: compareStateWithParsed(this.state, snapshot.parsed.events)
          };
          if (options.onConflict === "keep-note") {
            await this.plugin.writeState(this.sourcePath, this.state);
            this.baseline = this.snapshotEvents();
            this.dirty = false;
            new import_obsidian10.Notice("\u0417\u0430\u043C\u0435\u0442\u043A\u0430 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0441\u044C \u0432\u043D\u0435 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430: \u0440\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B, \u0442\u0430\u0431\u043B\u0438\u0446\u0430 \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435 \u043D\u0435 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0438\u0441\u0430\u043D\u0430.");
            return;
          }
          this.render();
          new SimpleConfirmModal(
            this.app,
            "\u0417\u0430\u043C\u0435\u0442\u043A\u0430 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0441\u044C \u0432\u043D\u0435 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430",
            "\u0422\u0430\u0431\u043B\u0438\u0446\u0430 \u0432 \u0437\u0430\u043C\u0435\u0442\u043A\u0435 \u043E\u0442\u043B\u0438\u0447\u0430\u0435\u0442\u0441\u044F \u043E\u0442 \u0442\u043E\u0433\u043E, \u0447\u0442\u043E \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440 \u0432\u0438\u0434\u0435\u043B \u043F\u0440\u0438 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0435. \u041F\u0435\u0440\u0435\u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u0442\u043A\u0443 \u0434\u0430\u043D\u043D\u044B\u043C\u0438 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430? \u0412\u043D\u0435\u0448\u043D\u0438\u0435 \u043F\u0440\u0430\u0432\u043A\u0438 \u0441\u0442\u0440\u043E\u043A \u043F\u0440\u043E\u043F\u0430\u0434\u0443\u0442. \u041E\u0442\u043C\u0435\u043D\u0430 \u043E\u0441\u0442\u0430\u0432\u0438\u0442 \u0437\u0430\u043C\u0435\u0442\u043A\u0443 \u043A\u0430\u043A \u0435\u0441\u0442\u044C, \u0438 \u0442\u043E\u0433\u0434\u0430 \u0435\u0451 \u043F\u0440\u0430\u0432\u043A\u0438 \u043C\u043E\u0436\u043D\u043E \u0437\u0430\u0431\u0440\u0430\u0442\u044C \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \xAB\u0412\u0437\u044F\u0442\u044C \u0438\u0437 \u0437\u0430\u043C\u0435\u0442\u043A\u0438\xBB.",
            "\u041F\u0435\u0440\u0435\u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C",
            () => this.save({ force: true })
          ).open();
          return;
        }
      }
    }
    const changedIds = this.changedIds();
    propagateImpact(this.state, changedIds);
    validateTemporalRules(this.state, { maxEventYears: this.plugin.settings.maxEventYears });
    const ordered = this.state.order.map((id) => this.state.events[id]);
    await this.plugin.resolveDataPath(this.sourcePath, { create: true });
    const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
    const currentMarkdown = file ? await this.app.vault.read(file) : "";
    let updatedMarkdown = "";
    let publishError = null;
    try {
      updatedMarkdown = publishChronologyMarkdown(currentMarkdown, ordered, this.plugin.getColumns(), tagLinkMaps(this.state), tagGroupNames(this.state));
    } catch (error) {
      publishError = error;
    }
    const linkMap = tagLinkMaps(this.state);
    const layout = tableLayout(this.plugin.getColumns(), tagGroupNames(this.state));
    for (const event of ordered) {
      event.rawLine = serializeRow(event, linkMap, layout);
      event.rawLayout = layout.key;
      event.sourceSignature = eventSignature(event);
    }
    await this.plugin.writeState(this.sourcePath, this.state);
    if (!publishError) {
      this.sourceMarkdown = updatedMarkdown;
      if (file) await this.app.vault.modify(file, updatedMarkdown);
      else await this.app.vault.create(this.sourcePath, updatedMarkdown);
      const published = markdownRowSnapshot(updatedMarkdown, this.plugin.getColumns());
      this.fileFingerprint = published ? published.fingerprint : null;
      this.pendingImport = null;
    }
    this.baseline = this.snapshotEvents();
    this.dirty = false;
    this.render();
    if (publishError) {
      console.error("Erida chronology: Markdown publication failed", publishError);
      new import_obsidian10.Notice(`\u0420\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B, \u043D\u043E Markdown \u043D\u0435 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D: ${publishError.message}`);
    } else {
      new import_obsidian10.Notice(`\u0425\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430 \u0438 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u0430. \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u0439: ${changedIds.length}.`);
    }
  }
  chooseParent() {
    const event = this.selectedEvent();
    if (!event) return;
    const all = this.state.order.map((id) => this.state.events[id]).filter((candidate) => candidate.id !== event.id && !wouldCreateCycle(this.state, event.id, candidate.id));
    const choices = [...all.filter(isPeriodRecord), ...all.filter((c) => !isPeriodRecord(c))];
    new EventSuggestModal(this.app, choices, (parent) => {
      event.parentId = parent.id;
      this.setDirty(true);
      this.render();
      if (this.displayMode !== "graph") this.selectAndReveal(event.id);
    }, "\u041A\u0443\u0434\u0430 \u0432\u0445\u043E\u0434\u0438\u0442: \u043F\u0435\u0440\u0438\u043E\u0434 \u0438\u043B\u0438 \u043F\u0440\u043E\u0442\u044F\u0436\u0451\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435\u2026").open();
  }
  connectEvent() {
    const event = this.selectedEvent();
    if (!event) return;
    const choices = this.state.order.map((id) => this.state.events[id]).filter((candidate) => candidate.id !== event.id);
    new EventSuggestModal(this.app, choices, (target) => {
      new RelationTypeModal(this.app, (type) => {
        if (type === "part") {
          if (wouldCreateCycle(this.state, event.id, target.id)) {
            new import_obsidian10.Notice("\u0422\u0430\u043A \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u0441\u044F \u0446\u0438\u043A\u043B\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u043C\u0430\u0442\u0440\u0451\u0448\u043A\u0430.");
            return;
          }
          event.parentId = target.id;
          this.setDirty(true);
          this.render();
          return;
        }
        if (!(event.relations || []).some((relation) => relation.to === target.id && relation.type === type)) {
          event.relations.push({ to: target.id, type, behavior: "warn" });
          this.setDirty(true);
          this.render();
          this.selectAndReveal(event.id);
        }
      }, threadTypes(this.state)).open();
    }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0432\u044F\u0437\u0430\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435\u2026").open();
  }
  goToEvent(id) {
    if (!this.state.events[id]) return;
    this.selectedId = id;
    if (this.displayMode === "graph") {
      this.graphEditorOpen = true;
      this.boardReveal = id;
      this.render();
    } else {
      this.selectAndReveal(id);
    }
  }
  jumpTo(query) {
    const normalized = String(query || "").trim().toLowerCase();
    if (!normalized) return;
    const id = this.state.order.find((candidate) => {
      const event = this.state.events[candidate];
      return event.date.toLowerCase().includes(normalized) || event.title.toLowerCase().includes(normalized);
    });
    if (id) this.selectAndReveal(id);
    else new import_obsidian10.Notice("\u0421\u043E\u0431\u044B\u0442\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E.");
  }
};

// src/ui/SettingsTab.js
var import_obsidian11 = require("obsidian");
var ChronologySettingsTab = class extends import_obsidian11.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "FritzMylo's Chronology" });
    containerEl.createEl("h3", { text: "\u041A\u043E\u043B\u043E\u043D\u043A\u0438 \u0442\u0430\u0431\u043B\u0438\u0446\u044B" });
    containerEl.createEl("p", { text: "\u0418\u043C\u0435\u043D\u0430 \u0437\u0430\u0433\u043E\u043B\u043E\u0432\u043A\u043E\u0432 \u0432 Markdown-\u0442\u0430\u0431\u043B\u0438\u0446\u0435. \u041F\u0430\u0440\u0441\u0435\u0440 \u0438\u0449\u0435\u0442 \u0438\u043C\u0435\u043D\u043D\u043E \u044D\u0442\u0438 \u0441\u043B\u043E\u0432\u0430.", cls: "setting-item-description" });
    const colField = (label, key) => {
      new import_obsidian11.Setting(containerEl).setName(label).addText((text) => {
        text.setValue(this.plugin.settings[key]).onChange(async (value) => {
          this.plugin.settings[key] = value.trim() || DEFAULT_SETTINGS[key];
          await this.plugin.saveSettings();
        });
      });
    };
    colField("\u0414\u0430\u0442\u0430", "columnDate");
    colField("\u0420\u0435\u0433\u0438\u043E\u043D \u2014 \u043A\u043E\u043B\u043E\u043D\u043A\u0430-\u0442\u0435\u0433, \u043F\u043E \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u0434\u043E\u0441\u043A\u0430 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E \u0434\u0435\u043B\u0438\u0442 \u043F\u043E\u043B\u043E\u0441\u044B", "columnRegion");
    colField("\u0421\u043E\u0431\u044B\u0442\u0438\u0435", "columnEvent");
    colField("\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435", "columnDescription");
    containerEl.createEl("h3", { text: "\u0421\u043E\u0431\u044B\u0442\u0438\u044F \u0438 \u043F\u0435\u0440\u0438\u043E\u0434\u044B" });
    new import_obsidian11.Setting(containerEl).setName("\u0421\u0430\u043C\u043E\u0435 \u0434\u043B\u0438\u043D\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435, \u043B\u0435\u0442").setDesc("\u0412\u0441\u0451, \u0447\u0442\u043E \u0434\u043B\u0438\u0442\u0441\u044F \u0434\u043E\u043B\u044C\u0448\u0435, \u2014 \u043F\u0435\u0440\u0438\u043E\u0434. \u041F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E 30: \u0432\u043E\u0439\u043D\u0430 \u0434\u043E\u043B\u044C\u0448\u0435 \u043F\u043E\u043A\u043E\u043B\u0435\u043D\u0438\u044F \u2014 \u0443\u0436\u0435 \u0447\u0435\u0440\u0435\u0434\u0430 \u0432\u043E\u0439\u043D. \u041D\u0430 \u0434\u043E\u0441\u043A\u0435 \u043F\u043E\u043B\u043E\u0441\u0430 \u043F\u043E\u0434 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u043E\u0439 \u0437\u0430\u043F\u043E\u043B\u043D\u044F\u0435\u0442 \u0435\u0451 \u0446\u0435\u043B\u0438\u043A\u043E\u043C \u043F\u0440\u0438 \u044D\u0442\u043E\u0439 \u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u0438. \u0414\u0430\u0442\u044B \u0441 \u0442\u043E\u0447\u043D\u043E\u0441\u0442\u044C\u044E \u0434\u043E \u0432\u0435\u043A\u0430 \u0438\u043B\u0438 \u0434\u0435\u0441\u044F\u0442\u0438\u043B\u0435\u0442\u0438\u044F \u043D\u0435 \u0441\u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F \u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C\u044E.").addText((text) => {
      text.setValue(String(this.plugin.settings.maxEventYears ?? 30)).onChange(async (value) => {
        const parsed = parseInt(value, 10);
        this.plugin.settings.maxEventYears = Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
        await this.plugin.saveSettings();
      });
    });
    containerEl.createEl("p", {
      text: `\u0414\u0430\u043D\u043D\u044B\u0435 \u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0432 \u043F\u0430\u043F\u043A\u0435 .chronology (\u0441\u043A\u0440\u044B\u0442\u0430 \u0432 \u043F\u0440\u043E\u0432\u043E\u0434\u043D\u0438\u043A\u0435).`,
      cls: "setting-item-description"
    });
  }
};

// src/main.js
var EridaChronologyEditorPlugin = class extends import_obsidian12.Plugin {
  async onload() {
    const data = await this.loadData() || {};
    this.store = { version: 3, chronologies: {}, ...data };
    this.idCache = /* @__PURE__ */ new Map();
    this.writeChain = Promise.resolve();
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (this.idCache.has(oldPath)) {
        this.idCache.set(file.path, this.idCache.get(oldPath));
        this.idCache.delete(oldPath);
      }
    }));
    this.settings = { ...DEFAULT_SETTINGS, ...this.store.settings || {} };
    this.registerView(VIEW_TYPE, (leaf) => new ChronologyEditorView(leaf, this));
    this.addSettingTab(new ChronologySettingsTab(this.app, this));
    const ribbon = this.addRibbonIcon("table-properties", "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 (\u043F\u0440\u0430\u0432\u044B\u0439 \u0449\u0435\u043B\u0447\u043E\u043A \u2014 \u0432\u044B\u0431\u0440\u0430\u0442\u044C \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E)", () => this.openEditor());
    ribbon.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.showChronologyMenu(event);
    });
    this.registerEvent(
      this.app.workspace.on("file-open", async (file) => {
        if (!file || !file.path.endsWith(".md")) return;
        if (this.suppressAutoSwitch === file.path) {
          this.suppressAutoSwitch = null;
          return;
        }
        const mdView = this.app.workspace.getActiveViewOfType(import_obsidian12.MarkdownView);
        if (!mdView || mdView.file !== file) return;
        const leaf = mdView.leaf;
        try {
          const content = await this.app.vault.cachedRead(file);
          const parsed = content.includes(CHRONOLOGY_BLOCK_START) ? null : parseChronology(content, this.getColumns());
          const isChronology = !parsed || parsed.events.length > 0 && (parsed.tagColumns.includes(this.getColumns().region) || !!this.frontmatterIdFromText(content));
          if (isChronology) {
            await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { sourcePath: file.path } });
          }
        } catch (ignore) {
        }
      })
    );
    this.addCommand({ id: "open-full-editor", name: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u0446\u0435\u043D\u043D\u044B\u0439 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440", callback: () => this.openEditor(this.activeTablePath() || void 0) });
    this.addCommand({ id: "choose-chronology", name: "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E\u2026", callback: () => new ChronologyPickModal(this.app, this.listChronologies(), (path) => this.openEditor(path)).open() });
    this.addCommand({ id: "create-chronology", name: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043D\u043E\u0432\u0443\u044E \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E", callback: () => this.createNewChronology() });
    this.addCommand({ id: "cleanup-orphans", name: "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u043E\u0441\u0438\u0440\u043E\u0442\u0435\u0432\u0448\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435", callback: () => this.cleanupOrphanedData() });
    this.addCommand({
      id: "save-full-editor",
      name: "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u0443\u044E \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044E",
      checkCallback: (checking) => {
        const view = this.getOpenEditor();
        if (!view) return false;
        if (!checking) view.save();
        return true;
      }
    });
  }
  onunload() {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE);
  }
  getColumns() {
    return {
      date: this.settings.columnDate || "\u0414\u0430\u0442\u0430",
      region: this.settings.columnRegion || "\u0420\u0435\u0433\u0438\u043E\u043D",
      event: this.settings.columnEvent || "\u0421\u043E\u0431\u044B\u0442\u0438\u0435",
      description: this.settings.columnDescription || "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435"
    };
  }
  getDataPath(sourcePath) {
    if (!sourcePath) return `${DATA_DIR}/chronology.json`;
    const safe = sourcePath.replace(/\.md$/i, "").replace(/[\\/]/g, "--");
    return `${DATA_DIR}/${safe}.json`;
  }
  makeChronologyId() {
    return `chr-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
  frontmatterIdFromText(content) {
    const block = String(content || "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!block) return null;
    const line = block[1].split(/\r?\n/).find((row) => row.trim().startsWith(`${FRONTMATTER_ID_KEY}:`));
    if (!line) return null;
    const value = line.slice(line.indexOf(":") + 1).trim().replace(/^["']|["']$/g, "");
    return value || null;
  }
  async readChronologyId(file) {
    if (!file) return null;
    if (this.idCache.has(file.path)) return this.idCache.get(file.path);
    const cache = this.app.metadataCache.getFileCache(file);
    let value = cache && cache.frontmatter ? cache.frontmatter[FRONTMATTER_ID_KEY] : null;
    if (!value) value = this.frontmatterIdFromText(await this.app.vault.cachedRead(file));
    if (!value) return null;
    this.idCache.set(file.path, String(value));
    return String(value);
  }
  async writeChronologyId(file, id) {
    if (this.app.fileManager && this.app.fileManager.processFrontMatter) {
      await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
        frontmatter[FRONTMATTER_ID_KEY] = id;
      });
    } else {
      const content = await this.app.vault.read(file);
      await this.app.vault.modify(file, `---
${FRONTMATTER_ID_KEY}: ${id}
---
${content}`);
    }
    this.idCache.set(file.path, id);
  }
  async adoptLegacyData(legacyPath, targetPath) {
    const adapter = this.app.vault.adapter;
    if (legacyPath === targetPath) return;
    if (await adapter.exists(targetPath)) return;
    if (!await adapter.exists(legacyPath)) return;
    await adapter.write(targetPath, await adapter.read(legacyPath));
    await adapter.remove(legacyPath);
  }
  async resolveDataPath(sourcePath, options = {}) {
    const legacyPath = this.getDataPath(sourcePath);
    const file = sourcePath ? this.app.vault.getAbstractFileByPath(sourcePath) : null;
    if (!file) return legacyPath;
    let id = await this.readChronologyId(file);
    if (!id) {
      if (!options.create) return legacyPath;
      id = this.makeChronologyId();
      await this.writeChronologyId(file, id);
    }
    const targetPath = `${DATA_DIR}/${id}.json`;
    await this.adoptLegacyData(legacyPath, targetPath);
    return targetPath;
  }
  liveChronologyIds() {
    const ids = /* @__PURE__ */ new Set();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(file);
      const value = cache && cache.frontmatter ? cache.frontmatter[FRONTMATTER_ID_KEY] : null;
      if (value) ids.add(String(value));
    }
    for (const value of this.idCache.values()) ids.add(String(value));
    return ids;
  }
  async saveSettings() {
    this.store.settings = this.settings;
    await this.saveData(this.store);
  }
  async readState(sourcePath) {
    const path = await this.resolveDataPath(sourcePath);
    const adapter = this.app.vault.adapter;
    if (!await adapter.exists(path)) return null;
    try {
      const original = await adapter.read(path);
      const state = JSON.parse(original);
      const migrated = [
        migrateRelationTypesV2(state),
        migrateWarningObjectsV3(state),
        migrateRegionListV4(state)
      ].some(Boolean);
      const regionMigrated = migrateRegionToTagsV5(state, this.getColumns().region);
      if (regionMigrated) {
        const dir = `${DATA_DIR}/backups`;
        if (!await adapter.exists(dir)) await adapter.mkdir(dir);
        const base = path.split("/").pop().replace(/\.json$/i, "");
        await adapter.write(`${dir}/${base}-\u0434\u043E-\u0440\u0435\u0433\u0438\u043E\u043D\u043E\u0432-\u043A\u0430\u043A-\u0442\u0435\u0433\u043E\u0432.json`, original);
      }
      if (migrated || regionMigrated) {
        state.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await adapter.write(path, JSON.stringify(state, null, 2));
      }
      return state;
    } catch (error) {
      console.error("Erida chronology: cannot read data store", error);
      new import_obsidian12.Notice(`\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C ${path}. Markdown \u043D\u0435 \u0438\u043C\u043F\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u0430\u043D \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E.`);
      throw error;
    }
  }
  writeState(path, state) {
    const run = () => this.writeStateNow(path, state);
    const next = (this.writeChain || Promise.resolve()).then(run, run);
    this.writeChain = next.catch(() => {
    });
    return next;
  }
  async writeStateNow(path, state) {
    state.sourcePath = path;
    state.exportPath = path;
    state.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const dataPath = await this.resolveDataPath(path, { create: true });
    const dir = dataPath.substring(0, dataPath.lastIndexOf("/"));
    const adapter = this.app.vault.adapter;
    if (dir && !await adapter.exists(dir)) await adapter.mkdir(dir);
    await adapter.write(dataPath, JSON.stringify(state, null, 2));
    this.store.version = 3;
    this.store.lastSourcePath = path;
    await this.saveData(this.store);
    return dataPath;
  }
  getOpenEditor() {
    const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    return leaf ? leaf.view : null;
  }
  activeTablePath() {
    const markdownView = this.app.workspace.getActiveViewOfType(import_obsidian12.MarkdownView);
    if (!markdownView || !markdownView.file) return "";
    return parseChronology(markdownView.editor.getValue(), this.getColumns()).events.length > 0 ? markdownView.file.path : "";
  }
  findSourcePath() {
    const exists = (path) => path && this.app.vault.getAbstractFileByPath(path);
    if (exists(this.store.lastSourcePath)) return this.store.lastSourcePath;
    if (exists(this.settings.sourceFilePath)) return this.settings.sourceFilePath;
    const markdownView = this.app.workspace.getActiveViewOfType(import_obsidian12.MarkdownView);
    if (markdownView && markdownView.file && parseChronology(markdownView.editor.getValue(), this.getColumns()).events.length > 0) {
      return markdownView.file.path;
    }
    return "";
  }
  async cleanupOrphanedData() {
    const dir = DATA_DIR;
    const adapter = this.app.vault.adapter;
    if (!await adapter.exists(dir)) {
      new import_obsidian12.Notice("\u041F\u0430\u043F\u043A\u0430 \u0434\u0430\u043D\u043D\u044B\u0445 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430.");
      return;
    }
    const listing = await adapter.list(dir);
    const liveIds = this.liveChronologyIds();
    const orphans = [];
    for (const filePath of listing.files) {
      if (!filePath.endsWith(".json")) continue;
      const name = filePath.split("/").pop().replace(/\.json$/i, "");
      if (liveIds.has(name)) continue;
      try {
        const content = JSON.parse(await adapter.read(filePath));
        const src = content.sourcePath || content.exportPath || "";
        if (!src || !this.app.vault.getAbstractFileByPath(src)) {
          orphans.push({ path: filePath, sourcePath: src, count: content.order ? content.order.length : 0 });
        }
      } catch (ignore) {
        orphans.push({ path: filePath, sourcePath: "", count: 0 });
      }
    }
    if (orphans.length === 0) {
      new import_obsidian12.Notice("\u041E\u0441\u0438\u0440\u043E\u0442\u0435\u0432\u0448\u0438\u0445 \u0444\u0430\u0439\u043B\u043E\u0432 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E.");
      return;
    }
    new ConfirmDeleteModal(
      this.app,
      { title: `\u041E\u0441\u0438\u0440\u043E\u0442\u0435\u0432\u0448\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435: ${orphans.length}`, date: "", region: "" },
      0,
      async () => {
        for (const orphan of orphans) {
          await adapter.remove(orphan.path);
        }
        new import_obsidian12.Notice(`\u0423\u0434\u0430\u043B\u0435\u043D\u043E \u0444\u0430\u0439\u043B\u043E\u0432: ${orphans.length}`);
      }
    ).open();
  }
  async createNewChronology() {
    new CreateChronologyModal(this.app, async (filename) => {
      const path = filename.endsWith(".md") ? filename : `${filename}.md`;
      if (this.app.vault.getAbstractFileByPath(path)) {
        new import_obsidian12.Notice(`\u0424\u0430\u0439\u043B ${path} \u0443\u0436\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442.`);
        return;
      }
      const col = this.getColumns();
      const name = path.replace(/\.md$/i, "").split("/").pop();
      const content = [
        `# ${name}`,
        "",
        CHRONOLOGY_BLOCK_START,
        `| ${col.date} | ${col.region} | ${col.event} | ${col.description} |`,
        "| --- | --- | --- | --- |",
        `| 1 |  | \u041D\u043E\u0432\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 |  |`,
        CHRONOLOGY_BLOCK_END,
        ""
      ].join("\n");
      const dir = path.includes("/") ? path.substring(0, path.lastIndexOf("/")) : "";
      if (dir) {
        try {
          await this.app.vault.createFolder(dir);
        } catch (ignore) {
        }
      }
      await this.app.vault.create(path, content);
      this.settings.sourceFilePath = path;
      await this.saveSettings();
      new import_obsidian12.Notice(`\u0425\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u044F \u0441\u043E\u0437\u0434\u0430\u043D\u0430: ${path}`);
      await this.openEditor();
    }).open();
  }
  // notes that have a chronology id, plus the ones the plugin remembers
  listChronologies() {
    const paths = /* @__PURE__ */ new Set();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(file);
      if (cache && cache.frontmatter && cache.frontmatter[FRONTMATTER_ID_KEY]) paths.add(file.path);
    }
    for (const path of [this.store.lastSourcePath, this.settings.sourceFilePath]) {
      if (path && this.app.vault.getAbstractFileByPath(path)) paths.add(path);
    }
    return [...paths].sort((a, b) => a.localeCompare(b, "ru"));
  }
  showChronologyMenu(event) {
    const menu = new import_obsidian12.Menu();
    const current = this.findSourcePath();
    const paths = this.listChronologies();
    if (!paths.length) {
      menu.addItem((item) => item.setTitle("\u0425\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0439 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E").setDisabled(true));
    }
    for (const path of paths) {
      const file = this.app.vault.getAbstractFileByPath(path);
      const name = file && file.basename ? file.basename : path;
      menu.addItem((item) => item.setTitle(path === current ? `${name} \u2014 \u043E\u0442\u043A\u0440\u043E\u0435\u0442\u0441\u044F \u043F\u043E \u0449\u0435\u043B\u0447\u043A\u0443` : name).setIcon(path === current ? "check" : "file-text").onClick(() => this.openEditor(path)));
    }
    menu.showAtMouseEvent(event);
  }
  async openEditor(chosenPath) {
    const sourcePath = chosenPath || this.findSourcePath();
    if (!sourcePath) {
      new import_obsidian12.Notice("\u0424\u0430\u0439\u043B \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043F\u043B\u0430\u0433\u0438\u043D\u0430 \u0438\u043B\u0438 \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 Markdown-\u0444\u0430\u0439\u043B \u0441 \u0442\u0430\u0431\u043B\u0438\u0446\u0435\u0439 \u0445\u0440\u043E\u043D\u043E\u043B\u043E\u0433\u0438\u0438.");
      return;
    }
    if (!this.settings.sourceFilePath) {
      this.settings.sourceFilePath = sourcePath;
      await this.saveSettings();
    }
    if (this.store.lastSourcePath !== sourcePath) {
      this.store.lastSourcePath = sourcePath;
      await this.saveData(this.store);
    }
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE);
    const already = leaves.find((candidate) => candidate.view && candidate.view.sourcePath === sourcePath);
    if (already) {
      this.app.workspace.revealLeaf(already);
      return;
    }
    let leaf = leaves[0];
    if (leaf && leaf.view && leaf.view.dirty && typeof leaf.view.save === "function") await leaf.view.save();
    if (!leaf) leaf = this.app.workspace.getLeaf(true);
    await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { sourcePath } });
    this.app.workspace.revealLeaf(leaf);
  }
};
