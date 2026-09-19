"use strict";

const {
  Plugin,
  ItemView,
  MarkdownView,
  FuzzySuggestModal,
  Modal,
  Notice,
  setIcon,
  PluginSettingTab,
  Setting
} = require("obsidian");

const VIEW_TYPE = "fritzmylo-chronology-editor";
const DEFAULT_SETTINGS = {
  sourceFilePath: "",
  graphNodeStyle: "dot",
  graphGapYears: 100,
  columnDate: "Дата",
  columnRegion: "Регион",
  columnEvent: "Событие",
  columnDescription: "Описание"
};
const DATA_DIR = ".chronology";
const FRONTMATTER_ID_KEY = "chronology-id";
const CHRONOLOGY_BLOCK_START = "<!-- fritzmylo-chronology:start -->";
const CHRONOLOGY_BLOCK_END = "<!-- fritzmylo-chronology:end -->";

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
  state.migrations = { ...(state.migrations || {}), simplifiedRelationTypesV2: true };
  return changed;
}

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
  return String(value || "")
    .replace(/^\*\*/, "")
    .replace(/\*\*$/, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseChronology(markdown, columns = null) {
  const col = columns || { date: "Дата", region: "Регион", event: "Событие", description: "Описание" };
  const lines = markdown.split(/\r?\n/);
  let headerLine = -1;
  let separatorLine = -1;
  const events = [];
  for (let line = 0; line < lines.length; line += 1) {
    const cells = splitMarkdownRow(lines[line]);
    if (!cells || cells.length !== 4) continue;
    if (headerLine < 0) {
      const normalized = cells.map(normalizeTitle);
      if (
        normalized[0] === col.date &&
        normalized[1] === col.region &&
        normalized[2] === col.event &&
        normalized[3] === col.description
      ) headerLine = line;
      continue;
    }
    if (separatorLine < 0) {
      if (isSeparatorRow(cells)) separatorLine = line;
      continue;
    }
    const event = {
      line,
      date: cells[0].replace(/<br\s*\/?>/gi, " ").trim(),
      region: stripRegionLinks(cells[1].replace(/<br\s*\/?>/gi, " ")).trim(),
      title: normalizeTitle(cells[2]),
      description: cells[3].trim(),
      rawLine: lines[line]
    };
    event.sourceSignature = eventSignature(event);
    events.push(event);
  }
  return { events, lines, headerLine, separatorLine };
}

function eventSignature(event) {
  return [event.date, event.region, event.title, event.description]
    .map((value) => String(value || "").replace(/\s+/g, " ").trim())
    .join("\u241f");
}

function comparableText(value) {
  return String(value || "")
    .replace(/\\\|/g, "|")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/^\*\*/, "")
    .replace(/\*\*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function comparableSignature(event) {
  return [event.date, event.region, event.title, event.description]
    .map(comparableText)
    .join("\u241f");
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
  const exactBuckets = new Map();
  const titleBuckets = new Map();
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

  const titleCountInFile = new Map();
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
    const found = available.find((id) => unusedIds.has(id) && (
      comparableText(priorEvents[id].date) === comparableText(parsed.date) ||
      comparableText(priorEvents[id].title) === comparableText(parsed.title)
    ));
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
      relations: oldEvent ? oldEvent.relations || [] : []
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
      updatedAt: new Date().toISOString()
    },
    changedIds,
    newIds,
    removedIds: Array.from(unusedIds)
  };
}

function reconcileState(previous, parsedEvents) {
  const result = reconcile(previous, parsedEvents);
  const carried = { ...(previous || {}) };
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

function markdownRowSnapshot(markdown, columns) {
  const parsed = parseChronology(markdown, columns);
  if (parsed.headerLine < 0 || parsed.separatorLine < 0) return null;
  return { parsed, fingerprint: parsed.events.map(comparableSignature).join("\u241e") };
}

function compareStateWithParsed(state, parsedEvents) {
  const counts = new Map();
  for (const id of state.order) {
    if (!state.events[id]) continue;
    const signature = comparableSignature(state.events[id]);
    counts.set(signature, (counts.get(signature) || 0) + 1);
  }
  let onlyInFile = 0;
  for (const event of parsedEvents) {
    const signature = comparableSignature(event);
    const left = counts.get(signature) || 0;
    if (left > 0) counts.set(signature, left - 1);
    else onlyInFile += 1;
  }
  let onlyInState = 0;
  for (const left of counts.values()) onlyInState += left;
  return { onlyInFile, onlyInState, divergent: onlyInFile > 0 || onlyInState > 0 };
}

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

function regionLinkMap(state) {
  const map = new Map();
  for (const region of (state && state.regions) || []) {
    if (region.notePath) map.set(region.name, region.notePath);
  }
  return map;
}

function regionCellForPublish(value, linkMap) {
  if (!linkMap || linkMap.size === 0) return value;
  return joinRegionCell(splitRegionCell(value).map((name) => (linkMap.has(name) ? `[[${name}]]` : name)));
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
  const found = new Set();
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

function migrateRegionListV4(state) {
  if (!state || Array.isArray(state.regions)) return false;
  state.regions = [];
  syncRegionsFromEvents(state);
  return true;
}

function countRegionEvents(state, name) {
  let count = 0;
  for (const event of Object.values(state.events || {})) {
    if (splitRegionCell(event.region).includes(name)) count += 1;
  }
  return count;
}

function validateRegionName(state, name, currentId) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return "Имя региона не может быть пустым.";
  if (/[,;|]/.test(trimmed)) return "В имени региона нельзя использовать запятую, точку с запятой и вертикальную черту.";
  if ((state.regions || []).some((region) => region.name === trimmed && region.id !== currentId)) {
    return "Регион с таким именем уже есть.";
  }
  return null;
}

function renameRegionEverywhere(state, from, to) {
  let touched = 0;
  for (const event of Object.values(state.events || {})) {
    const parts = splitRegionCell(event.region);
    if (!parts.includes(from)) continue;
    event.region = joinRegionCell(parts.map((part) => (part === from ? to : part)));
    touched += 1;
  }
  const graph = state.regionGraph || {};
  if (graph[from]) {
    graph[to] = graph[from];
    delete graph[from];
  }
  for (const [key, list] of Object.entries(graph)) {
    graph[key] = (list || []).map((name) => (name === from ? to : name));
  }
  const positions = state.regionNodePositions || {};
  if (positions[from]) {
    positions[to] = positions[from];
    delete positions[from];
  }
  const record = (state.regions || []).find((region) => region.name === from);
  if (record) record.name = to;
  return touched;
}

function removeRegionEverywhere(state, name) {
  let touched = 0;
  for (const event of Object.values(state.events || {})) {
    const parts = splitRegionCell(event.region);
    if (!parts.includes(name)) continue;
    event.region = joinRegionCell(parts.filter((part) => part !== name));
    touched += 1;
  }
  const graph = state.regionGraph || {};
  delete graph[name];
  for (const [key, list] of Object.entries(graph)) {
    graph[key] = (list || []).filter((item) => item !== name);
  }
  if (state.regionNodePositions) delete state.regionNodePositions[name];
  state.regions = (state.regions || []).filter((region) => region.name !== name);
  return touched;
}

function descendantsOf(state, rootId) {
  const result = [];
  const queue = [rootId];
  const visited = new Set([rootId]);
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
  const visited = new Set([childId]);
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
      addWarning(state, ancestorId, "impact.nested-changed", `Изменено вложенное событие: ${changed.title}`);
    }
    for (const descendantId of descendantsOf(state, changedId)) {
      addWarning(state, descendantId, "impact.parent-changed", `Изменено родительское событие: ${changed.title}`);
    }
    for (const relation of changed.relations || []) {
      if (state.events[relation.to]) {
        addWarning(state, relation.to, "impact.relation-changed", `Изменено связанное событие: ${changed.title}`);
      }
    }
    for (const candidate of Object.values(state.events)) {
      if ((candidate.relations || []).some((relation) => relation.to === changedId)) {
        addWarning(state, candidate.id, "impact.relation-changed", `Изменено связанное событие: ${changed.title}`);
      }
    }
  }
}

function parseInterval(dateText) {
  const match = String(dateText || "").trim().match(/^(-?\d+)\s*(?:[-–—]\s*(-?\d+))?/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] === undefined ? start : Number(match[2]);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

function formatYear(year, calendars, activeId) {
  if (!calendars || !activeId) return String(year);
  const cal = calendars.find((c) => c.id === activeId);
  if (!cal) return String(year);
  const fwd = (cal.forwardEras || []).slice().sort((a, b) => b.startYear - a.startYear);
  for (const era of fwd) {
    if (year >= era.startYear) {
      const ey = year - era.startYear + (cal.zeroYear ? 0 : 1);
      return `${ey} ${era.suffix}`;
    }
  }
  if (cal.backwardEra && fwd.length > 0) {
    const pivot = Math.min(...fwd.map((e) => e.startYear));
    const ey = cal.zeroYear ? pivot - year - 1 : pivot - year;
    return `${ey} ${cal.backwardEra.suffix}`;
  }
  return String(year);
}

function parseCalendarDate(input, calendars, activeId) {
  const trimmed = String(input || "").trim();
  if (calendars && activeId) {
    const cal = calendars.find((c) => c.id === activeId);
    if (cal) {
      const fwd = cal.forwardEras || [];
      for (const era of fwd) {
        if (era.suffix && trimmed.endsWith(era.suffix.trim())) {
          const num = parseInt(trimmed, 10);
          if (Number.isFinite(num)) return era.startYear + num - (cal.zeroYear ? 0 : 1);
        }
      }
      if (cal.backwardEra && cal.backwardEra.suffix && trimmed.endsWith(cal.backwardEra.suffix.trim())) {
        const num = parseInt(trimmed, 10);
        const pivot = fwd.length > 0 ? Math.min(...fwd.map((e) => e.startYear)) : 0;
        if (Number.isFinite(num)) return cal.zeroYear ? pivot - num - 1 : pivot - num;
      }
    }
  }
  const match = trimmed.match(/^(-?\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

function formatDateDisplay(dateStr, calendars, activeId) {
  const interval = parseInterval(dateStr);
  if (!interval) return dateStr;
  const start = formatYear(interval.start, calendars, activeId);
  if (interval.start === interval.end) return start;
  const end = formatYear(interval.end, calendars, activeId);
  return `${start} \u2013 ${end}`;
}

function eventsWord(count) {
  const abs = Math.abs(count) % 100;
  const tail = abs % 10;
  if (abs > 10 && abs < 20) return "событий";
  if (tail === 1) return "событие";
  if (tail >= 2 && tail <= 4) return "события";
  return "событий";
}

function yearsWord(count) {
  const abs = Math.abs(count) % 100;
  const tail = abs % 10;
  if (abs > 10 && abs < 20) return "лет";
  if (tail === 1) return "год";
  if (tail >= 2 && tail <= 4) return "года";
  return "лет";
}

function eraOrderProblems(calendar) {
  const eras = (calendar && calendar.forwardEras) || [];
  const problems = [];
  for (let index = 1; index < eras.length; index += 1) {
    const previous = eras[index - 1];
    const current = eras[index];
    if ((current.startYear || 0) <= (previous.startYear || 0)) {
      problems.push(`${calendar.name}: «${current.name || "эра"}» начинается не позже предыдущей «${previous.name || "эра"}»`);
    }
  }
  return problems;
}

function relationLabel(type) {
  if (type === "leads") return "ведёт к";
  return "пересматривать вместе";
}

function legacyFormalWarningText(message) {
  const text = String(message || "");
  return (
    text.startsWith("Событие выходит за границы") ||
    text.includes("выходит за временные границы процесса") ||
    text.startsWith("Нарушена связь:") ||
    text.startsWith("Нарушена связь с") ||
    text.startsWith("Событие должно находиться внутри") ||
    text.endsWith("вышло за временные границы")
  );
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

function migrateWarningObjectsV3(state) {
  if (!state || state.migrations?.warningObjectsV3) return false;
  for (const [id, items] of Object.entries(state.warnings || {})) {
    if (!Array.isArray(items)) {
      delete state.warnings[id];
      continue;
    }
    state.warnings[id] = items.map((item) => (
      item && typeof item === "object" && item.code
        ? item
        : makeWarning(warningCode(item), warningText(item))
    ));
  }
  state.migrations = { ...(state.migrations || {}), warningObjectsV3: true };
  return true;
}

function clearFormalWarnings(state) {
  for (const [id, warnings] of Object.entries(state.warnings || {})) {
    const remaining = (warnings || []).filter((warning) => !isFormalWarning(warning));
    if (remaining.length > 0) state.warnings[id] = remaining;
    else delete state.warnings[id];
  }
}

function validateTemporalRules(state) {
  clearFormalWarnings(state);
  for (const event of Object.values(state.events)) {
    const own = parseInterval(event.date);
    if (!own) {
      const raw = String(event.date || "").trim();
      addWarning(state, event.id, "formal.date-unparsed", raw
        ? `Дата «${raw}» не разобрана: нужен год или диапазон годов. Событие уходит в конец хронологии.`
        : "Дата не указана: событие уходит в конец хронологии.");
    }
    if (event.parentId && state.events[event.parentId]) {
      const child = own;
      const parent = parseInterval(state.events[event.parentId].date);
      if (child && parent && (child.start < parent.start || child.end > parent.end)) {
        addWarning(state, event.id, "formal.child-outside-parent", `Событие выходит за границы «${state.events[event.parentId].title}»`);
        addWarning(state, event.parentId, "formal.parent-child-outside", `«${event.title}» выходит за временные границы процесса`);
      }
    }
    for (const relation of event.relations || []) {
      const target = state.events[relation.to];
      const left = own;
      const right = target ? parseInterval(target.date) : null;
      if (!target || !left || !right) continue;
      if (relation.type === "leads" && left.start > right.start) {
        addWarning(state, event.id, "formal.cause-after-effect", `Нарушена связь: причина начинается позже следствия «${target.title}»`);
        addWarning(state, target.id, "formal.relation-broken", `Нарушена связь с «${event.title}»`);
      }
    }
  }
}

function chronologySortValue(event) {
  const interval = parseInterval(event.date);
  return interval ? interval.start : Number.MAX_SAFE_INTEGER;
}

function escapeCell(value) {
  return String(value || "")
    .replace(/\r?\n/g, "<br>")
    .replace(/(^|[^\\])\|/g, "$1\\|")
    .trim();
}

function editorText(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, "\n");
}

function storageText(value) {
  return String(value || "").replace(/\r?\n/g, "<br>");
}

function serializeRow(event, linkMap = null) {
  const regionText = regionCellForPublish(event.region, linkMap);
  if (event.rawLine && event.sourceSignature === eventSignature(event)) {
    const cells = splitMarkdownRow(event.rawLine);
    if (cells && cells.length === 4 && comparableText(cells[1]) === comparableText(regionText)) return event.rawLine;
  }
  return `| ${escapeCell(event.date)} | ${escapeCell(regionText)} | **${escapeCell(event.title)}** | ${escapeCell(event.description)} |`;
}

function replaceChronologyRows(markdown, orderedEvents) {
  const parsed = parseChronology(markdown);
  if (parsed.headerLine < 0 || parsed.separatorLine < 0) throw new Error("Таблица хронологии не найдена");
  const newline = markdown.includes("\r\n") ? "\r\n" : "\n";
  let endLine = parsed.separatorLine + 1;
  while (endLine < parsed.lines.length) {
    const cells = splitMarkdownRow(parsed.lines[endLine]);
    if (!cells || cells.length !== 4) break;
    endLine += 1;
  }
  const output = [
    ...parsed.lines.slice(0, parsed.separatorLine + 1),
    ...orderedEvents.map(serializeRow),
    ...parsed.lines.slice(endLine)
  ];
  return output.join(newline);
}

function createChronologyBlock(orderedEvents, columns = null, linkMap = null) {
  const col = columns || { date: "Дата", region: "Регион", event: "Событие", description: "Описание" };
  return [
    CHRONOLOGY_BLOCK_START,
    `| ${col.date} | ${col.region} | ${col.event} | ${col.description} |`,
    "| --- | --- | --- | --- |",
    ...orderedEvents.map((event) => serializeRow(event, linkMap)),
    CHRONOLOGY_BLOCK_END
  ];
}

function createChronologyMarkdown(orderedEvents, columns = null, linkMap = null) {
  return [
    "# Chronology",
    "",
    ...createChronologyBlock(orderedEvents, columns, linkMap),
    ""
  ].join("\n");
}

function findFourColumnTable(lines) {
  for (let headerLine = 0; headerLine < lines.length - 1; headerLine += 1) {
    const header = splitMarkdownRow(lines[headerLine]);
    const separator = splitMarkdownRow(lines[headerLine + 1]);
    if (!header || header.length !== 4 || !isSeparatorRow(separator) || separator.length !== 4) continue;
    let endLine = headerLine + 2;
    while (endLine < lines.length) {
      const cells = splitMarkdownRow(lines[endLine]);
      if (!cells || cells.length !== 4) break;
      endLine += 1;
    }
    return { headerLine, endLine };
  }
  return null;
}

function publishChronologyMarkdown(markdown, orderedEvents, columns = null, linkMap = null) {
  if (!markdown) return createChronologyMarkdown(orderedEvents, columns, linkMap);
  const newline = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.split(/\r?\n/);
  const startLines = [];
  const endLines = [];
  lines.forEach((line, index) => {
    if (line.trim() === CHRONOLOGY_BLOCK_START) startLines.push(index);
    if (line.trim() === CHRONOLOGY_BLOCK_END) endLines.push(index);
  });
  if (startLines.length === 1 && endLines.length === 1 && startLines[0] < endLines[0]) {
    return [
      ...lines.slice(0, startLines[0]),
      ...createChronologyBlock(orderedEvents, columns, linkMap),
      ...lines.slice(endLines[0] + 1)
    ].join(newline);
  }
  if (startLines.length > 0 || endLines.length > 0) {
    throw new Error("Повреждены маркеры таблицы хронологии: нужен ровно один start и один end.");
  }
  const table = findFourColumnTable(lines);
  if (!table) {
    throw new Error("В экспортном файле не найден исходный четырёхколоночный блок для установки маркеров.");
  }
  return [
    ...lines.slice(0, table.headerLine),
    ...createChronologyBlock(orderedEvents, columns, linkMap),
    ...lines.slice(table.endLine)
  ].join(newline);
}

function buildGraphEdges(state) {
  const edges = [];
  const seen = new Set();
  for (const event of Object.values(state.events)) {
    if (event.parentId && state.events[event.parentId]) {
      const key = `part:${event.parentId}:${event.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push({ from: event.parentId, to: event.id, type: "part", label: "часть" });
      }
    }
    for (const relation of event.relations || []) {
      if (!state.events[relation.to]) continue;
      const key = `${relation.type}:${event.id}:${relation.to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: event.id, to: relation.to, type: relation.type, label: relationLabel(relation.type) });
    }
  }
  return edges;
}

function collectGraphNodeIds(state, selectedId, scope = "neighbors", depth = 1) {
  const edges = buildGraphEdges(state);
  if (!selectedId || !state.events[selectedId]) return [];
  if (scope === "all") return [...state.order];
  if (scope === "process") {
    const ancestors = ancestorsOf(state, selectedId);
    const rootId = ancestors.length > 0 ? ancestors[ancestors.length - 1] : selectedId;
    const family = new Set([rootId, ...descendantsOf(state, rootId)]);
    return state.order.filter((id) => family.has(id));
  }
  const adjacency = new Map();
  for (const edge of edges) {
    if (!adjacency.has(edge.from)) adjacency.set(edge.from, new Set());
    if (!adjacency.has(edge.to)) adjacency.set(edge.to, new Set());
    adjacency.get(edge.from).add(edge.to);
    adjacency.get(edge.to).add(edge.from);
  }
  const visited = new Set([selectedId]);
  let frontier = [selectedId];
  for (let level = 0; level < Math.max(1, depth); level += 1) {
    const next = [];
    for (const id of frontier) {
      for (const neighbor of adjacency.get(id) || []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          next.push(neighbor);
        }
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }
  return state.order.filter((id) => visited.has(id));
}

function relationGraphLayout(ids, edges, selectedId) {
  const count = Math.max(ids.length, 1);
  const width = Math.max(900, Math.ceil(Math.sqrt(count)) * 320);
  const height = Math.max(560, Math.ceil(count / 4) * 150);
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.min(width, height) * 0.34;
  const positions = {};
  ids.forEach((id, index) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    positions[id] = {
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius
    };
  });
  if (positions[selectedId]) positions[selectedId] = { x: centerX, y: centerY };
  const relevantEdges = edges.filter((edge) => positions[edge.from] && positions[edge.to]);
  for (let iteration = 0; iteration < 140; iteration += 1) {
    const delta = Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0 }]));
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const left = positions[ids[i]];
        const right = positions[ids[j]];
        let dx = left.x - right.x;
        let dy = left.y - right.y;
        const distance = Math.max(30, Math.hypot(dx, dy));
        dx /= distance;
        dy /= distance;
        const force = Math.min(12, 16000 / (distance * distance));
        delta[ids[i]].x += dx * force;
        delta[ids[i]].y += dy * force;
        delta[ids[j]].x -= dx * force;
        delta[ids[j]].y -= dy * force;
      }
    }
    for (const edge of relevantEdges) {
      const from = positions[edge.from];
      const to = positions[edge.to];
      let dx = to.x - from.x;
      let dy = to.y - from.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      dx /= distance;
      dy /= distance;
      const force = (distance - 270) * 0.018;
      delta[edge.from].x += dx * force;
      delta[edge.from].y += dy * force;
      delta[edge.to].x -= dx * force;
      delta[edge.to].y -= dy * force;
    }
    for (const id of ids) {
      if (id === selectedId) {
        positions[id].x += (centerX - positions[id].x) * 0.2;
        positions[id].y += (centerY - positions[id].y) * 0.2;
        continue;
      }
      positions[id].x = Math.max(130, Math.min(width - 130, positions[id].x + delta[id].x));
      positions[id].y = Math.max(55, Math.min(height - 55, positions[id].y + delta[id].y));
    }
  }
  return { positions, width, height };
}

function timeGraphLayout(ids, state) {
  const nodeWidth = 220;
  const dated = ids
    .map((id) => ({ id, year: chronologySortValue(state.events[id]) }))
    .sort((left, right) => left.year - right.year || left.id.localeCompare(right.id));
  const finiteYears = dated.map((item) => item.year).filter(Number.isFinite).filter((year) => year < Number.MAX_SAFE_INTEGER);
  const minYear = finiteYears.length > 0 ? Math.min(...finiteYears) : 0;
  const maxYear = finiteYears.length > 0 ? Math.max(...finiteYears) : minYear + 1;
  const span = Math.max(1, maxYear - minYear);
  const width = Math.max(1400, Math.min(6400, 360 + span * 1.35));
  const lanes = [];
  const positions = {};
  for (const item of dated) {
    const plotYear = Number.isFinite(item.year) && item.year < Number.MAX_SAFE_INTEGER ? item.year : maxYear;
    const x = 130 + ((plotYear - minYear) / span) * (width - 260);
    let lane = lanes.findIndex((lastX) => x - lastX > nodeWidth + 30);
    if (lane < 0) {
      lane = lanes.length;
      lanes.push(x);
    } else lanes[lane] = x;
    positions[item.id] = { x, y: 75 + lane * 105 };
  }
  return { positions, width, height: Math.max(420, 150 + lanes.length * 105), minYear, maxYear };
}

function graphAxisStep(pxPerYear) {
  const candidates = [1, 2, 5, 10, 25, 50, 100, 200, 500, 1000, 2000];
  for (const step of candidates) {
    if (step * pxPerYear >= 80) return step;
  }
  return candidates[candidates.length - 1];
}

function occupiedYears(state, gapThreshold) {
  const probe = chronologyTimeScale(state, 1, gapThreshold);
  return {
    years: probe.segments.reduce((sum, segment) => sum + (segment.to - segment.from), 0) || 1,
    breaks: probe.breaks.length
  };
}

function densityPxPerYear(state, count, nodeStyle, gapThreshold) {
  const { years, breaks } = occupiedYears(state, gapThreshold);
  const perNode = nodeStyle === "rect" ? 320 : 260;
  const wanted = Math.max(360 + years * 1.35, count * perNode);
  const maxWidth = 16000 - breaks * 54;
  return Math.max(0.5, Math.min(wanted, maxWidth) / years);
}

function chronologyTimeScale(state, pxPerYear, gapThreshold = 100) {
  const margin = 130;
  const breakWidth = 54;
  const intervals = Object.values(state.events)
    .map((event) => parseInterval(event.date))
    .filter(Boolean)
    .sort((left, right) => left.start - right.start);
  const price = Math.max(0.02, pxPerYear || 1);
  if (intervals.length === 0) {
    return {
      segments: [{ from: 0, to: 1, x: margin }],
      minYear: 0,
      maxYear: 1,
      pxPerYear: price,
      width: margin * 2 + price,
      yearToX: () => margin,
      xToYear: () => 0,
      breaks: []
    };
  }
  const merged = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    const threshold = gapThreshold > 0 ? gapThreshold : Number.POSITIVE_INFINITY;
    if (last && interval.start - last.to <= threshold) {
      last.to = Math.max(last.to, interval.end);
    } else {
      merged.push({ from: interval.start, to: Math.max(interval.end, interval.start) });
    }
  }
  const grid = 25;
  const rounded = [];
  for (const segment of merged) {
    const from = Math.floor(segment.from / grid) * grid;
    const to = Math.ceil(segment.to / grid) * grid;
    const last = rounded[rounded.length - 1];
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else rounded.push({ from, to: Math.max(to, from + grid) });
  }
  merged.length = 0;
  merged.push(...rounded);
  const segments = [];
  const breaks = [];
  let cursor = margin;
  for (let index = 0; index < merged.length; index += 1) {
    const segment = { from: merged[index].from, to: merged[index].to, x: cursor };
    cursor += (segment.to - segment.from) * price;
    segments.push(segment);
    if (index < merged.length - 1) {
      breaks.push({ x: cursor, width: breakWidth, skipped: merged[index + 1].from - segment.to, after: segment.to });
      cursor += breakWidth;
    }
  }
  const yearToX = (year) => {
    if (year <= segments[0].from) return segments[0].x;
    for (const segment of segments) {
      if (year <= segment.to) return segment.x + (year - segment.from) * price;
    }
    const last = segments[segments.length - 1];
    return last.x + (last.to - last.from) * price;
  };
  const xToYear = (x) => {
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      const end = segment.x + (segment.to - segment.from) * price;
      if (x <= end) return segment.from + Math.max(0, x - segment.x) / price;
    }
    const last = segments[segments.length - 1];
    return last.to;
  };
  return {
    segments,
    breaks,
    minYear: merged[0].from,
    maxYear: merged[merged.length - 1].to,
    pxPerYear: price,
    width: cursor + margin,
    yearToX,
    xToYear
  };
}

function hybridGraphLayout(ids, state, previousPositions = {}, nodeStyle = "dot", scale = null) {
  const timeScale = scale || chronologyTimeScale(state, 1.35, 100);
  const minYear = timeScale.minYear;
  const maxYear = timeScale.maxYear;
  const width = timeScale.width;
  const height = Math.max(1400, Math.ceil(ids.length / 5) * 110 + 260) + 600;
  const yearX = (year) => timeScale.yearToX(year);

  const idSet = new Set(ids);
  const allEdges = buildGraphEdges(state);
  const adjacency = new Map();
  for (const id of ids) adjacency.set(id, []);
  for (const edge of allEdges) {
    if (idSet.has(edge.from) && idSet.has(edge.to)) {
      adjacency.get(edge.from).push(edge.to);
      adjacency.get(edge.to).push(edge.from);
    }
  }

  const sorted = [...ids].sort((a, b) => {
    const ia = parseInterval(state.events[a].date);
    const ib = parseInterval(state.events[b].date);
    return (ia ? ia.start : Number.MAX_SAFE_INTEGER) - (ib ? ib.start : Number.MAX_SAFE_INTEGER);
  });

  const positions = {};
  const constraints = {};

  for (const id of sorted) {
    const interval = parseInterval(state.events[id].date) || { start: minYear, end: maxYear };
    const xMin = yearX(interval.start);
    const xMax = yearX(interval.end);
    const cached = previousPositions[id];
    positions[id] = {
      x: xMin,
      y: cached ? Math.max(48, Math.min(height - 90, cached.y)) : 0,
      vx: 0,
      vy: 0,
      fixed: false
    };
    constraints[id] = { xMin, xMax, exact: interval.start === interval.end };
  }

  const fresh = sorted.filter((id) => !previousPositions[id]);
  if (fresh.length > 0) {
    const preAnchors = computeRegionLayout(ids, state, positions, height);
    const layerWidth = 320;
    const layers = new Map();
    for (const id of fresh) {
      const li = Math.floor(positions[id].x / layerWidth);
      if (!layers.has(li)) layers.set(li, []);
      layers.get(li).push(id);
    }
    const layerKeys = [...layers.keys()].sort((a, b) => a - b);

    const spread = Math.max(1, height - 200);
    for (const key of layerKeys) {
      const bucket = layers.get(key);
      bucket.forEach((id, i) => {
        const anchor = preAnchors && preAnchors.anchors ? preAnchors.anchors[id] : null;
        positions[id].y = anchor
          ? anchor.y
          : 100 + ((i + 0.5) / bucket.length) * spread * ((bucket.length > 1) ? 1 : 0.5);
      });
    }

    const cachedNeighborY = (id) => {
      const ns = adjacency.get(id) || [];
      const ys = ns.map((n) => positions[n].y).filter((v) => v > 0);
      return ys;
    };

    for (let pass = 0; pass < 8; pass += 1) {
      const keys = pass % 2 === 0 ? layerKeys : [...layerKeys].reverse();
      for (const key of keys) {
        const bucket = layers.get(key);
        for (const id of bucket) {
          const ys = cachedNeighborY(id);
          const anchor = preAnchors && preAnchors.anchors ? preAnchors.anchors[id] : null;
          if (ys.length > 0 && anchor) {
            const neighborY = ys.reduce((s, v) => s + v, 0) / ys.length;
            positions[id].y = neighborY * 0.3 + anchor.y * 0.7;
          } else if (ys.length > 0) {
            positions[id].y = ys.reduce((s, v) => s + v, 0) / ys.length;
          } else if (anchor) {
            positions[id].y = anchor.y;
          }
        }
        bucket.sort((a, b) => positions[a].y - positions[b].y);
        const minGap = 60;
        for (let i = 1; i < bucket.length; i += 1) {
          const prev = positions[bucket[i - 1]];
          const cur = positions[bucket[i]];
          if (cur.y - prev.y < minGap) cur.y = prev.y + minGap;
        }
        const last = positions[bucket[bucket.length - 1]];
        if (last && last.y > height - 90) {
          const overflow = last.y - (height - 90);
          for (const id of bucket) positions[id].y = Math.max(48, positions[id].y - overflow);
        }
      }
    }
  }

  resolveGraphCollisions(ids, positions, width, height, 14, nodeStyle, true);

  let lowest = 0;
  for (const id of ids) lowest = Math.max(lowest, positions[id].y);
  const usedHeight = Math.max(600, lowest + 280);

  return {
    positions,
    constraints,
    width,
    height: usedHeight,
    minYear,
    maxYear,
    nodeStyle,
    scale: timeScale,
    freshLayout: fresh.length > ids.length * 0.5
  };
}

function computeRegionLayout(nodeIds, state, positions, height) {
  const eventRegions = (id) => String(state.events[id].region || "").split(/[,;]/).map((r) => r.trim()).filter(Boolean);

  const regionSet = new Set();
  for (const id of nodeIds) for (const r of eventRegions(id)) regionSet.add(r);
  const regions = [...regionSet];
  if (regions.length === 0) return { anchors: {}, clusterList: [], latitudes: new Map() };

  const graph = state.regionGraph || {};
  const hasManualGraph = Object.keys(graph).some((k) => (graph[k] || []).length > 0);
  const editorPositions = state.regionNodePositions || {};
  const hasEditorPositions = Object.keys(editorPositions).some((k) => regionSet.has(k));

  let orderedRegions;
  if (hasEditorPositions) {
    orderedRegions = [...regions].sort((a, b) => {
      const ya = editorPositions[a] ? editorPositions[a].y : 9999;
      const yb = editorPositions[b] ? editorPositions[b].y : 9999;
      return ya - yb;
    });
  } else if (hasManualGraph) {
    let start = regions[0];
    let best = -1;
    for (const r of regions) {
      const count = (graph[r] || []).filter((n) => regionSet.has(n)).length;
      if (count > best) { best = count; start = r; }
    }
    const visited = new Set([start]);
    const queue = [start];
    orderedRegions = [];
    while (queue.length > 0) {
      const cur = queue.shift();
      orderedRegions.push(cur);
      const neighbors = (graph[cur] || []).filter((n) => regionSet.has(n) && !visited.has(n));
      neighbors.sort((a, b) => ((graph[a] || []).length) - ((graph[b] || []).length));
      for (const n of neighbors) { visited.add(n); queue.push(n); }
    }
    for (const r of regions) if (!visited.has(r)) orderedRegions.push(r);
  } else {
    orderedRegions = [...regions];
  }

  const regionWeight = new Map();
  for (const region of orderedRegions) {
    regionWeight.set(region, nodeIds.filter((id) => eventRegions(id).includes(region)).length);
  }
  const totalWeight = [...regionWeight.values()].reduce((s, w) => s + w, 0) || 1;

  const pad = 120;
  const usable = Math.max(1, height - pad * 2);
  const latitudes = new Map();
  let cumulative = 0;
  for (const region of orderedRegions) {
    const w = regionWeight.get(region);
    latitudes.set(region, pad + ((cumulative + w / 2) / totalWeight) * usable);
    cumulative += w;
  }

  const clusterGap = 420;
  const clusterList = [];
  for (const region of regions) {
    const members = nodeIds
      .filter((id) => eventRegions(id).includes(region))
      .map((id) => ({ id, x: positions[id] ? positions[id].x : 0 }))
      .sort((a, b) => a.x - b.x);
    const clusters = [];
    for (const m of members) {
      const last = clusters[clusters.length - 1];
      if (last && m.x - last.maxX <= clusterGap) {
        last.ids.push(m.id);
        last.sumX += m.x;
        last.maxX = m.x;
        last.minX = Math.min(last.minX, m.x);
      } else {
        clusters.push({ ids: [m.id], sumX: m.x, maxX: m.x, minX: m.x });
      }
    }
    for (const c of clusters) {
      if (c.ids.length >= 2) {
        clusterList.push({ region, ids: [...c.ids], y: latitudes.get(region), count: c.ids.length });
      }
    }
  }

  const anchors = {};
  for (const id of nodeIds) {
    const rs = eventRegions(id);
    if (rs.length === 0) continue;
    let sumY = 0;
    const myX = positions[id] ? positions[id].x : 0;
    let maxLocalDensity = 0;
    for (const r of rs) {
      sumY += latitudes.get(r) || height / 2;
      let localCount = 0;
      for (const otherId of nodeIds) {
        if (otherId === id) continue;
        if (!eventRegions(otherId).includes(r)) continue;
        const otherX = positions[otherId] ? positions[otherId].x : 0;
        if (Math.abs(otherX - myX) <= 300) localCount++;
      }
      maxLocalDensity = Math.max(maxLocalDensity, localCount);
    }
    const halfHeight = Math.max(50, (maxLocalDensity + 1) * 45);
    anchors[id] = { y: sumY / rs.length, x: null, halfHeight };
  }
  return { anchors, clusterList, latitudes };
}

function resolveGraphCollisions(ids, positions, width, height, iterations = 8, nodeStyle = "dot", verticalOnly = false) {
  const requiredX = nodeStyle === "rect" ? 186 : 40;
  const requiredY = nodeStyle === "rect" ? 58 : 35;
  let remaining = 0;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    remaining = 0;
    for (let leftIndex = 0; leftIndex < ids.length; leftIndex += 1) {
      const left = positions[ids[leftIndex]];
      if (!left) continue;
      for (let rightIndex = leftIndex + 1; rightIndex < ids.length; rightIndex += 1) {
        const right = positions[ids[rightIndex]];
        if (!right) continue;
        let dx = right.x - left.x;
        let dy = right.y - left.y;
        const overlapX = requiredX - Math.abs(dx);
        const overlapY = requiredY - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        remaining += 1;
        if (dx === 0) dx = rightIndex % 2 === 0 ? 0.01 : -0.01;
        if (dy === 0) dy = (leftIndex + rightIndex) % 2 === 0 ? 0.01 : -0.01;
        let preferVertical = verticalOnly || overlapY <= overlapX * 0.55;
        const leftShare = left.fixed ? 0 : right.fixed ? 1 : 0.5;
        const rightShare = right.fixed ? 0 : left.fixed ? 1 : 0.5;
        const verticalDirection = dy >= 0 ? 1 : -1;
        const verticalCorrection = overlapY + 1.5;
        const verticalRoom = verticalDirection > 0
          ? (left.fixed ? 0 : left.y - 44) + (right.fixed ? 0 : height - 86 - right.y)
          : (left.fixed ? 0 : height - 86 - left.y) + (right.fixed ? 0 : right.y - 44);
        if (!verticalOnly && verticalRoom < verticalCorrection * 0.95) preferVertical = false;
        if (preferVertical) {
          if (!left.fixed) left.y -= verticalDirection * verticalCorrection * leftShare;
          if (!right.fixed) right.y += verticalDirection * verticalCorrection * rightShare;
          const slideL = Math.sign(left.vx) || (dx >= 0 ? -1 : 1);
          const slideR = Math.sign(right.vx) || (dx >= 0 ? 1 : -1);
          if (!left.fixed) { left.vy = 0; left.vx += slideL * 0.6; }
          if (!right.fixed) { right.vy = 0; right.vx += slideR * 0.6; }
        } else {
          const direction = dx >= 0 ? 1 : -1;
          const correction = overlapX + 1.5;
          if (!left.fixed) left.x -= direction * correction * leftShare;
          if (!right.fixed) right.x += direction * correction * rightShare;
          const slideL = Math.sign(left.vy) || (dy >= 0 ? -1 : 1);
          const slideR = Math.sign(right.vy) || (dy >= 0 ? 1 : -1);
          if (!left.fixed) { left.vx = 0; left.vy += slideL * 0.6; }
          if (!right.fixed) { right.vx = 0; right.vy += slideR * 0.6; }
        }
        if (!verticalOnly) {
          left.x = Math.max(10, Math.min(width - 10, left.x));
          right.x = Math.max(10, Math.min(width - 10, right.x));
        }
        left.y = Math.max(10, Math.min(height - 50, left.y));
        right.y = Math.max(10, Math.min(height - 50, right.y));
      }
    }
    if (remaining === 0) break;
  }
  return remaining;
}

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function wrapGraphTitle(title, limit = 28) {
  const words = String(title || "").split(/\s+/);
  const lines = [""];
  for (const word of words) {
    const current = lines[lines.length - 1];
    if (current && `${current} ${word}`.length > limit && lines.length < 2) lines.push(word);
    else lines[lines.length - 1] = current ? `${current} ${word}` : word;
  }
  if (lines[1] && lines[1].length > limit + 5) lines[1] = `${lines[1].slice(0, limit + 2)}…`;
  return lines;
}

function rectEdgePoint(cx, cy, tx, ty, hw, hh) {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  if (absDx * hh > absDy * hw) {
    const sign = dx > 0 ? 1 : -1;
    return { x: cx + sign * hw, y: cy + (dy / absDx) * hw };
  } else {
    const sign = dy > 0 ? 1 : -1;
    return { x: cx + (dx / absDy) * hh, y: cy + sign * hh };
  }
}

class EventSuggestModal extends FuzzySuggestModal {
  constructor(app, events, onChoose, placeholder = "Выберите событие…") {
    super(app);
    this.events = events;
    this.onChoose = onChoose;
    this.setPlaceholder(placeholder);
  }
  getItems() { return this.events; }
  getItemText(event) { return `${event.date} — ${event.title}`; }
  onChooseItem(event) { this.onChoose(event); }
}

class RelationTypeModal extends Modal {
  constructor(app, onChoose) {
    super(app);
    this.onChoose = onChoose;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: "Что должна означать связь?" });
    const choices = [
      ["leads", "Ведёт к выбранному событию"],
      ["review", "Пересматривать вместе"],
      ["part", "Сделать частью (вложить)"]
    ];
    for (const [value, label] of choices) {
      const button = this.contentEl.createEl("button", { text: label, cls: "chronology-modal-choice" });
      button.addEventListener("click", () => {
        this.close();
        this.onChoose(value);
      });
    }
  }
  onClose() { this.contentEl.empty(); }
}

class ConfirmDeleteModal extends Modal {
  constructor(app, event, childCount, onConfirm) {
    super(app);
    this.event = event;
    this.childCount = childCount;
    this.onConfirm = onConfirm;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: `Удалить «${this.event.title}»?` });
    this.contentEl.createEl("p", {
      text: this.childCount > 0
        ? `Событие будет удалено. Его частей: ${this.childCount}; они останутся и поднимутся на уровень выше.`
        : "Событие будет удалено из редактора и из Markdown при сохранении."
    });
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    const cancel = actions.createEl("button", { text: "Отмена", cls: "chronology-button" });
    cancel.addEventListener("click", () => this.close());
    const remove = actions.createEl("button", { text: "Удалить", cls: "chronology-button chronology-delete-confirm" });
    remove.addEventListener("click", () => {
      this.close();
      this.onConfirm();
    });
  }
  onClose() { this.contentEl.empty(); }
}

class ChronologyEditorView extends ItemView {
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
    this.copySelection = new Set();
    this.lastSelectedId = null;
    this.visibleIds = [];
    this.showAllStructure = false;
    this.displayMode = "table";
    this.graphScope = "neighbors";
    this.graphDepth = 1;
    this.graphAction = null;
    this.graphSourceId = null;
    this.graphZoom = 1;
    this.graphScroll = { left: 0, top: 0 };
    this.graphPositions = {};
    this.graphSimulationFrame = null;
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return this.sourcePath ? `Хронология: ${this.sourcePath.split("/").pop().replace(/\.md$/i, "")}` : "Хронология"; }
  getIcon() { return "table-properties"; }
  getState() { return { sourcePath: this.sourcePath }; }

  async setState(state) {
    if (state && state.sourcePath) {
      this.sourcePath = state.sourcePath;
      await this.loadSource();
    }
  }

  async onOpen() {
    this.containerEl.addClass("chronology-editor-host");
    this.registerDomEvent(this.containerEl, "keydown", (event) => {
      const pressed = (code, latin, cyrillic) => (
        event.code === code
        || event.key.toLowerCase() === latin
        || event.key.toLowerCase() === cyrillic
      );
      if ((event.ctrlKey || event.metaKey) && pressed("KeyS", "s", "ы")) {
        event.preventDefault();
        this.save();
      } else if ((event.ctrlKey || event.metaKey) && pressed("KeyC", "c", "с") && this.copySelection.size > 0) {
        const target = event.target;
        const inField = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        const ownText = window.getSelection && String(window.getSelection() || "").length > 0;
        if (!(inField && target.type !== "checkbox") && !ownText) {
          event.preventDefault();
          this.copySelectedEvents();
        }
      } else if (event.key === "Escape" && this.graphAction) {
        event.preventDefault();
        this.cancelGraphAction();
      } else if (event.key === "Delete" && this.selectedId) {
        const target = event.target;
        const inField = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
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
    this.stopGraphSimulation();
    if (this.dirty) await this.save({ onConflict: "keep-note" });
  }

  async loadSource() {
    const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
    const stored = await this.plugin.readState(this.sourcePath);
    if (stored && stored.events && Array.isArray(stored.order)) {
      this.state = stored;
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
          new Notice(`Таблица в заметке расходится с данными редактора: строк только в заметке ${diff.onlyInFile}, только в редакторе ${diff.onlyInState}.`);
        }
      }
    } else {
      if (!file) {
        this.renderError(`Для первого импорта не найден файл: ${this.sourcePath}`);
        return;
      }
      this.sourceMarkdown = await this.app.vault.read(file);
      const parsed = parseChronology(this.sourceMarkdown, this.plugin.getColumns());
      if (parsed.events.length === 0) {
        const c = this.plugin.getColumns();
        this.renderError(`В файле не найдена таблица с колонками ${c.date}, ${c.region}, ${c.event}, ${c.description}. Имена колонок настраиваются в параметрах плагина.`);
        return;
      }
      const result = reconcileState({ sourcePath: this.sourcePath }, parsed.events);
      this.state = result.state;
      this.state.importedFrom = this.sourcePath;
      this.state.exportPath = this.sourcePath;
      syncRegionsFromEvents(this.state);
      const dataPath = await this.plugin.writeState(this.sourcePath, this.state);
      const imported = markdownRowSnapshot(this.sourceMarkdown, this.plugin.getColumns());
      this.fileFingerprint = imported ? imported.fingerprint : null;
      this.pendingImport = null;
      new Notice(`Импортировано событий: ${this.state.order.length}. Рабочие данные сохранены в ${dataPath}.`);
    }
    this.state.sourcePath = this.sourcePath;
    this.state.exportPath = this.sourcePath;
    this.baseline = this.snapshotEvents();
    this.selectedId = this.selectedId && this.state.events[this.selectedId] ? this.selectedId : this.state.order[0];
    this.dirty = false;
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
    this.copyBarEl.createSpan({ cls: "chronology-copy-bar-text", text: `Выбрано ${count} ${eventsWord(count)}` });
    const copy = this.copyBarEl.createEl("button", { cls: "chronology-button", text: "Копировать" });
    copy.addEventListener("click", () => this.copySelectedEvents());
    const clear = this.copyBarEl.createEl("button", { cls: "chronology-button", text: "Снять выделение" });
    clear.addEventListener("click", () => {
      this.copySelection.clear();
      this.applySelectionToRows();
      this.renderCopyBar();
    });
  }

  async copySelectedEvents() {
    const cols = this.plugin.getColumns();
    const order = (this.visibleIds && this.visibleIds.length > 0) ? this.visibleIds : this.state.order;
    const ids = order.filter((id) => this.copySelection.has(id) && this.state.events[id]);
    if (ids.length === 0) return;
    const lines = [
      `| ${cols.date} | ${cols.region} | ${cols.event} | ${cols.description} |`,
      "| --- | --- | --- | --- |",
      ...ids.map((id) => {
        const event = this.state.events[id];
        const date = formatDateDisplay(event.date, this.state.calendars, this.state.activeCalendar);
        return `| ${escapeCell(date)} | ${escapeCell(event.region)} | ${escapeCell(event.title)} | ${escapeCell(event.description)} |`;
      })
    ];
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      new Notice(`Скопировано в буфер: ${ids.length} ${eventsWord(ids.length)}.`);
    } catch (error) {
      console.error(error);
      new Notice("Буфер обмена недоступен, скопировать не удалось.");
    }
  }

  async applyPendingImport() {
    if (!this.pendingImport) return;
    const result = reconcileState(this.state, this.pendingImport.parsed.events);
    this.state = result.state;
    this.state.sourcePath = this.sourcePath;
    this.state.exportPath = this.sourcePath;
    syncRegionsFromEvents(this.state);
    propagateImpact(this.state, result.changedIds);
    validateTemporalRules(this.state);
    await this.plugin.writeState(this.sourcePath, this.state);
    this.baseline = this.snapshotEvents();
    this.dirty = false;
    this.pendingImport = null;
    const snapshot = markdownRowSnapshot(this.sourceMarkdown, this.plugin.getColumns());
    this.fileFingerprint = snapshot ? snapshot.fingerprint : null;
    if (!this.state.events[this.selectedId]) this.selectedId = this.state.order[0];
    this.graphPositions = {};
    this.render();
    new Notice(`Взято из заметки: новых ${result.newIds.length}, изменённых ${result.changedIds.length}, пропавших ${result.removedIds.length}, оборванных связей снято ${result.droppedLinks}.`);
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
    content.createEl("p", { text: "Откройте Markdown-хронологию и вызовите команду «Открыть полноценный редактор»." });
  }

  renderError(message) {
    const content = this.containerEl.children[1];
    content.empty();
    content.createEl("p", { text: message, cls: "chronology-error" });
  }

  render() {
    if (!this.state) return this.renderEmpty();
    this.stopGraphSimulation();
    const content = this.containerEl.children[1];
    const previousViewport = content.querySelector(".chronology-graph-viewport");
    if (previousViewport) {
      this.graphScroll = {
        left: previousViewport.scrollLeft,
        top: previousViewport.scrollTop
      };
    }
    const prevGrid = content.querySelector(".chronology-grid-scroll");
    if (prevGrid) this.tableScroll = prevGrid.scrollTop;
    content.empty();
    content.addClass("chronology-editor-view");

    const toolbar = content.createDiv({ cls: "chronology-toolbar-main" });
    const left = toolbar.createDiv({ cls: "chronology-toolbar-group" });
    const viewSwitch = left.createDiv({ cls: "chronology-view-switch" });
    const tableButton = this.makeButton(viewSwitch, "table-2", "Таблица", () => {
      this.displayMode = "table";
      this.render();
    }, this.displayMode === "table" ? "is-active" : "");
    tableButton.setAttr("aria-pressed", String(this.displayMode === "table"));
    const graphButton = this.makeButton(viewSwitch, "share-2", "Граф", () => {
      this.displayMode = "graph";
      this.render();
    }, this.displayMode === "graph" ? "is-active" : "");
    graphButton.setAttr("aria-pressed", String(this.displayMode === "graph"));
    this.makeButton(left, "plus", "Событие", () => this.addEvent());
    this.saveButtonEl = this.makeButton(left, "save", "Сохранить", () => this.save(), this.dirty ? "is-dirty" : "");
    this.makeButton(left, "file-text", "Заметка", () => this.openSourceNote());
    if (this.displayMode === "table") {
      this.makeButton(left, "corner-down-right", "Поместить в…", () => this.chooseParent(), "", !this.selectedId);
      this.makeButton(left, "unlink", "Убрать из процесса", () => this.clearParent(), "", !this.selectedEvent()?.parentId);
      this.makeButton(left, "git-branch", "Связать…", () => this.connectEvent(), "", !this.selectedId);
      this.makeButton(left, "trash-2", "Удалить", () => this.deleteSelectedEvent(), "chronology-delete-button", !this.selectedId);
    }

    const right = toolbar.createDiv({ cls: "chronology-toolbar-group chronology-toolbar-right" });
    const jumpWrap = right.createDiv({ cls: "chronology-jump-wrap" });
    const jump = jumpWrap.createEl("input", { type: "text", placeholder: "Год или событие", cls: "chronology-jump" });
    const dropdown = jumpWrap.createDiv({ cls: "chronology-jump-dropdown" });
    const updateDropdown = () => {
      dropdown.empty();
      const normalized = jump.value.trim().toLowerCase();
      if (!normalized) {
        dropdown.removeClass("is-open");
        return;
      }
      const matches = this.state.order
        .filter((id) => {
          const ev = this.state.events[id];
          return ev.date.toLowerCase().includes(normalized) || ev.title.toLowerCase().includes(normalized);
        })
        .slice(0, 10);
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
    if (this.displayMode === "table") {
      const orderButton = this.makeButton(right, "list-tree", this.tableStructureOrder ? "Структура" : "Хронология", () => {
        this.tableStructureOrder = !this.tableStructureOrder;
        this.render();
      }, this.tableStructureOrder ? "is-active" : "");
      orderButton.setAttr("aria-pressed", String(!!this.tableStructureOrder));
    }
    const cals = this.state.calendars || [];
    if (cals.length > 0) {
      const calSelect = right.createEl("select", { cls: "chronology-calendar-select" });
      calSelect.createEl("option", { text: "Абсолютные даты", value: "" });
      for (const cal of cals) calSelect.createEl("option", { text: cal.name, value: cal.id });
      calSelect.value = this.state.activeCalendar || "";
      calSelect.addEventListener("change", async () => {
        this.state.activeCalendar = calSelect.value || null;
        await this.plugin.writeState(this.sourcePath, this.state);
        this.render();
      });
    }
    this.makeButton(right, "calendar", "Календари", () => {
      new CalendarEditorModal(this.app, this.state, this.plugin, this.sourcePath, () => this.render()).open();
    });

    const warningsWrap = right.createDiv({ cls: "chronology-warnings-wrap" });
    const warningCount = Object.values(this.state.warnings).reduce((sum, items) => sum + items.length, 0);
    const warningsBtn = this.makeButton(warningsWrap, "triangle-alert", `Проверки: ${warningCount}`, () => {
      this.warningsPanelOpen = !this.warningsPanelOpen;
      this.render();
    }, `${warningCount ? "has-warnings" : ""}${this.warningsPanelOpen ? " is-active" : ""}`, warningCount === 0);
    warningsBtn.setAttr("aria-pressed", String(!!this.warningsPanelOpen));

    if (this.warningsPanelOpen && warningCount > 0) {
      const wPanel = warningsWrap.createDiv({ cls: "chronology-warnings-panel" });
      const wHead = wPanel.createDiv({ cls: "chronology-warnings-head" });
      wHead.createSpan({ text: `Предупреждения: ${warningCount}`, cls: "chronology-editor-panel-title" });
      const clearAll = wHead.createEl("button", { text: "Снять все пометки", cls: "chronology-button" });
      clearAll.setAttr("title", "Снимает пометки «изменено связанное». Формальные нарушения останутся, пока не исправлены даты.");
      clearAll.addEventListener("click", async () => {
        for (const [wid, items] of Object.entries(this.state.warnings)) {
          const remaining = (items || []).filter(isFormalWarning);
          if (remaining.length > 0) this.state.warnings[wid] = remaining;
          else delete this.state.warnings[wid];
        }
        await this.plugin.writeState(this.sourcePath, this.state);
        this.render();
      });
      const wList = wPanel.createDiv({ cls: "chronology-warnings-list" });
      for (const [wid, items] of Object.entries(this.state.warnings)) {
        const ev = this.state.events[wid];
        if (!ev || !items || items.length === 0) continue;
        for (const message of items) {
          const row = wList.createDiv({ cls: `chronology-warnings-row${isFormalWarning(message) ? " is-formal" : ""}` });
          const linkBtn = row.createEl("button", { text: `${ev.date} — ${ev.title}`, cls: "chronology-text-action" });
          linkBtn.addEventListener("click", () => this.goToEvent(wid));
          row.createSpan({ text: warningText(message), cls: "chronology-warnings-message" });
          const dismiss = row.createEl("button", { text: "×", cls: "chronology-editor-remove" });
          dismiss.setAttr("title", isFormalWarning(message) ? "Формальное нарушение вернётся при проверке, если даты не исправлены" : "Снять пометку");
          dismiss.addEventListener("click", async () => {
            this.state.warnings[wid] = (this.state.warnings[wid] || []).filter((m) => m !== message);
            if (this.state.warnings[wid].length === 0) delete this.state.warnings[wid];
            await this.plugin.writeState(this.sourcePath, this.state);
            this.render();
          });
        }
      }
    }

    if (this.pendingImport) {
      const bar = content.createDiv({ cls: "chronology-import-bar" });
      bar.createSpan({
        cls: "chronology-import-bar-text",
        text: `Заметка правилась вне редактора: строк только в заметке ${this.pendingImport.diff.onlyInFile}, только в редакторе ${this.pendingImport.diff.onlyInState}. При импорте матрёшка, связи и календари сохраняются.`
      });
      const take = bar.createEl("button", { text: "Взять из заметки", cls: "chronology-button" });
      take.addEventListener("click", () => this.applyPendingImport());
      const keep = bar.createEl("button", { text: "Оставить данные редактора", cls: "chronology-button" });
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
    const scroller = content.createDiv({ cls: "chronology-grid-scroll" });
    const table = scroller.createEl("table", { cls: "chronology-grid" });
    const colgroup = table.createEl("colgroup");
    colgroup.createEl("col", { cls: "chronology-col-structure" });
    colgroup.createEl("col", { cls: "chronology-col-date" });
    colgroup.createEl("col", { cls: "chronology-col-region" });
    colgroup.createEl("col", { cls: "chronology-col-title" });
    colgroup.createEl("col", { cls: "chronology-col-description" });
    const thead = table.createEl("thead");
    const header = thead.createEl("tr");
    const cols = this.plugin.getColumns();
    const selectTh = header.createEl("th", { cls: "chronology-select-th" });
    const selectAll = selectTh.createEl("input", { type: "checkbox", cls: "chronology-copy-checkbox" });
    selectAll.setAttr("title", "Выделить все показанные события");
    selectAll.addEventListener("click", () => {
      for (const id of this.visibleIds) {
        if (selectAll.checked) this.copySelection.add(id);
        else this.copySelection.delete(id);
      }
      this.applySelectionToRows();
      this.renderCopyBar();
    });
    header.createEl("th", { text: cols.date });
    const regionTh = header.createEl("th", { cls: "chronology-header-filterable" });
    const regionThWrap = regionTh.createDiv({ cls: "chronology-header-filter-wrap" });
    regionThWrap.createSpan({ text: cols.region });
    const regionFilterBtn = regionThWrap.createEl("button", {
      text: this.tableRegionFilter ? "▼" : "▽",
      cls: `chronology-header-filter-btn${this.tableRegionFilter ? " is-active" : ""}`
    });
    regionFilterBtn.setAttr("title", this.tableRegionFilter || "Фильтр");
    regionFilterBtn.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      this.showRegionHeaderFilter = !this.showRegionHeaderFilter;
      this.render();
    });
    if (this.showRegionHeaderFilter) {
      const allRegions = new Set();
      for (const ev of Object.values(this.state.events)) {
        for (const r of String(ev.region || "").split(/[,;]/).map((s) => s.trim()).filter(Boolean)) allRegions.add(r);
      }
      const filterDrop = regionTh.createDiv({ cls: "chronology-header-filter-dropdown" });
      const allItem = filterDrop.createDiv({ cls: `chronology-header-filter-item${!this.tableRegionFilter ? " is-active" : ""}` });
      allItem.setText(`Все ${cols.region.toLowerCase()}`);
      allItem.addEventListener("click", () => {
        this.tableRegionFilter = null;
        this.showRegionHeaderFilter = false;
        this.render();
      });
      for (const r of [...allRegions].sort()) {
        const item = filterDrop.createDiv({ cls: `chronology-header-filter-item${this.tableRegionFilter === r ? " is-active" : ""}` });
        item.setText(r);
        item.addEventListener("click", () => {
          this.tableRegionFilter = r;
          this.showRegionHeaderFilter = false;
          this.render();
        });
      }
    }
    header.createEl("th", { text: cols.event });
    header.createEl("th", { text: cols.description });
    const tbody = table.createEl("tbody");

    const regionSuggestions = new Set();
    for (const region of this.state.regions || []) regionSuggestions.add(region.name);
    for (const ev of Object.values(this.state.events)) {
      for (const r of splitRegionCell(ev.region)) regionSuggestions.add(r);
    }
    const datalist = table.createEl("datalist", { attr: { id: "chronology-region-datalist" } });
    for (const r of [...regionSuggestions].sort()) datalist.createEl("option", { value: r });

    if (!this.state.collapsedIds) this.state.collapsedIds = [];
    const collapsedSet = new Set(this.tableStructureOrder ? this.state.collapsedIds.filter((id) => this.state.events[id]) : []);
    const hiddenIds = new Set();
    if (this.tableStructureOrder) {
      for (const cid of collapsedSet) {
        for (const did of descendantsOf(this.state, cid)) hiddenIds.add(did);
      }
    }

    let displayOrder;
    if (this.tableStructureOrder) {
      displayOrder = [];
      const appendWithChildren = (id) => {
        displayOrder.push(id);
        for (const cid of this.state.order) {
          if (this.state.events[cid].parentId === id) appendWithChildren(cid);
        }
      };
      for (const id of this.state.order) {
        if (!this.state.events[id].parentId) appendWithChildren(id);
      }
      for (const id of this.state.order) {
        if (!displayOrder.includes(id)) displayOrder.push(id);
      }
    } else {
      displayOrder = this.state.order;
    }

    this.visibleIds = [];
    for (const id of displayOrder) {
      if (hiddenIds.has(id)) continue;
      const event = this.state.events[id];
      if (this.tableRegionFilter) {
        const regions = String(event.region || "").split(/[,;]/).map((s) => s.trim());
        if (!regions.includes(this.tableRegionFilter)) continue;
      }
      this.visibleIds.push(id);
      const depth = this.tableStructureOrder ? ancestorsOf(this.state, id).length : 0;
      const hasChildren = this.tableStructureOrder && this.state.order.some((cid) => this.state.events[cid].parentId === id);
      this.renderEventRow(tbody, event, { depth, hasChildren, collapsed: collapsedSet.has(id) });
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
      new Notice("Заметка не найдена.");
      return;
    }
    if (this.dirty) await this.save();
    this.plugin.suppressAutoSwitch = this.sourcePath;
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
  }

  openRegionNote(name, newLeaf) {
    const record = (this.state.regions || []).find((region) => region.name === name);
    if (!record || !record.notePath) return false;
    this.app.workspace.openLinkText(record.notePath, this.sourcePath || "", newLeaf);
    return true;
  }

  repositionByDate(id) {
    const event = this.state.events[id];
    if (!event) return false;
    const interval = parseInterval(event.date);
    if (!interval) return false;
    const previous = this.state.order;
    if (previous.indexOf(id) < 0) return false;
    const rest = previous.filter((other) => other !== id);
    let insertAt = rest.length;
    for (let index = 0; index < rest.length; index += 1) {
      const other = parseInterval(this.state.events[rest[index]].date);
      if (!other) continue;
      if (other.start > interval.start || (other.start === interval.start && other.end > interval.end)) {
        insertAt = index;
        break;
      }
    }
    rest.splice(insertAt, 0, id);
    if (rest.every((other, index) => other === previous[index])) return false;
    this.state.order = rest;
    return true;
  }

  async toggleCollapse(id) {
    if (!this.state.collapsedIds) this.state.collapsedIds = [];
    const idx = this.state.collapsedIds.indexOf(id);
    if (idx >= 0) this.state.collapsedIds.splice(idx, 1);
    else this.state.collapsedIds.push(id);
    await this.plugin.writeState(this.sourcePath, this.state);
    const scrollEl = this.contentEl;
    const gridScroll = scrollEl.querySelector(".chronology-grid-scroll");
    const savedContent = scrollEl.scrollTop;
    const savedGrid = gridScroll ? gridScroll.scrollTop : 0;
    this.render();
    requestAnimationFrame(() => {
      scrollEl.scrollTop = savedContent;
      const newGrid = this.contentEl.querySelector(".chronology-grid-scroll");
      if (newGrid) newGrid.scrollTop = savedGrid;
    });
  }

  renderGraph(content) {
    const controls = content.createDiv({ cls: "chronology-graph-controls" });
    const scopeGroup = controls.createDiv({ cls: "chronology-toolbar-group" });
    scopeGroup.createSpan({ text: "Показывать:" });
    const scopeButton = (label, scope, icon) => {
      const button = this.makeButton(scopeGroup, icon, label, () => {
        this.graphScope = scope;
        if (scope === "neighbors") this.graphDepth = 1;
        this.render();
      }, this.graphScope === scope ? "is-active" : "");
      button.setAttr("aria-pressed", String(this.graphScope === scope));
    };
    scopeButton("Соседей", "neighbors", "scan-search");
    this.makeButton(scopeGroup, "circle-plus", `Раскрыть ещё (${this.graphDepth})`, () => {
      this.graphScope = "neighbors";
      this.graphDepth += 1;
      this.render();
    });
    scopeButton("Весь процесс", "process", "network");
    scopeButton("Все события", "all", "waypoints");

    const actionGroup = controls.createDiv({ cls: "chronology-toolbar-group chronology-graph-actions" });
    if (this.graphAction) {
      const source = this.state.events[this.graphSourceId];
      actionGroup.createSpan({
        cls: "chronology-graph-action-hint",
        text: `${this.graphAction === "parent" ? "Сделать частью" : "Связать"}: ${source ? source.title : "событие"} → выберите второй узел`
      });
      this.makeButton(actionGroup, "x", "Отмена", () => this.cancelGraphAction());
    } else {
      this.makeButton(actionGroup, "git-branch", "Связать узлы", () => this.startGraphAction("relation"), "", !this.selectedId);
      this.makeButton(actionGroup, "corner-down-right", "Сделать частью", () => this.startGraphAction("parent"), "", !this.selectedId);
    }

    const zoomGroup = controls.createDiv({ cls: "chronology-toolbar-group chronology-graph-zoom" });
    this.makeButton(zoomGroup, "minus", "", () => this.changeGraphZoom(-0.15), "", this.graphZoom <= this.minGraphZoom() + 0.001);
    zoomGroup.createSpan({ text: `${Math.round(this.graphZoom * 100)}%`, cls: "chronology-graph-zoom-value" });
    this.makeButton(zoomGroup, "plus", "", () => this.changeGraphZoom(0.15), "", this.graphZoom >= 2.9);
    this.makeButton(zoomGroup, "maximize", "100%", () => {
      this.graphZoom = 1;
      this.render();
    });
    const currentStyle = this.plugin.settings.graphNodeStyle || "dot";
    this.makeButton(zoomGroup, currentStyle === "rect" ? "circle" : "square", currentStyle === "rect" ? "Карточки" : "Точки", () => {
      this.plugin.settings.graphNodeStyle = currentStyle === "rect" ? "dot" : "rect";
      this.plugin.saveSettings();
      this.graphPositions = {};
      this.render();
    });
    const clusterWrap = zoomGroup.createDiv({ cls: "chronology-warnings-wrap" });
    const clustersBtn = this.makeButton(clusterWrap, "box-select", "Кластеры", () => {
      this.showClusterMenu = !this.showClusterMenu;
      this.render();
    }, (this.showRegionClusters || this.showRegionBands) ? "is-active" : "");
    if (this.showClusterMenu) {
      const menu = clusterWrap.createDiv({ cls: "chronology-warnings-panel", attr: { style: "width:180px;padding:6px 8px" } });
      const makeLine = (label, key) => {
        const row = menu.createDiv({ cls: "chronology-cluster-menu-row" });
        const cb = row.createEl("input", { type: "checkbox" });
        cb.checked = !!this[key];
        cb.addEventListener("change", () => { this[key] = cb.checked; this.render(); });
        row.createEl("label", { text: label });
      };
      makeLine("Кластеры", "showRegionClusters");
      makeLine("Полосы регионов", "showRegionBands");
    }
    this.makeButton(zoomGroup, "refresh-cw", "Пересчитать", () => {
      if (Object.keys(this.graphPositions).length > 0) {
        new SimpleConfirmModal(this.app,
          "Пересчитать раскладку?",
          "Все ручные позиции узлов будут сброшены. Раскладка построится заново.",
          "Пересчитать",
          () => { this.graphPositions = {}; this.render(); }
        ).open();
      } else {
        this.graphPositions = {};
        this.render();
      }
    });
    this.makeButton(zoomGroup, "map", "Регионы", () => {
      new RegionGraphModal(this.app, this.state, this.plugin, this.sourcePath, () => {
        this.graphPositions = {};
        this.setDirty(true);
        this.render();
      }).open();
    });

    const nodeIds = collectGraphNodeIds(this.state, this.selectedId, this.graphScope, this.graphDepth);
    const allEdges = buildGraphEdges(this.state);
    const nodeSet = new Set(nodeIds);
    const edges = allEdges.filter((edge) => nodeSet.has(edge.from) && nodeSet.has(edge.to));
    const graphArea = content.createDiv({ cls: "chronology-graph-area" });
    const graphBody = graphArea.createDiv({ cls: "chronology-graph-body" });
    const viewport = graphBody.createDiv({ cls: `chronology-graph-viewport${this.graphAction ? " is-connecting" : ""}` });
    this.graphAxisBar = graphArea.createDiv({ cls: "chronology-time-axis-bar" });
    viewport.addEventListener("scroll", () => {
      if (this.updateAxisBar) this.updateAxisBar();
      if (this.updateGapLabels) this.updateGapLabels();
    });
    this.graphInfoPanel = content.createDiv({ cls: "chronology-info-panel" });
    this.graphInfoPanel.addEventListener("mouseenter", () => {
      if (this.graphInfoTimeout) { clearTimeout(this.graphInfoTimeout); this.graphInfoTimeout = null; }
    });
    this.graphInfoPanel.addEventListener("mouseleave", () => {
      this.graphInfoTimeout = setTimeout(() => {
        if (this.graphInfoPanel) this.graphInfoPanel.removeClass("is-visible");
      }, 350);
    });
    if (nodeIds.length === 1 && edges.length === 0) {
      viewport.createEl("p", {
        text: "У выбранного события пока нет матрёшки или явных связей. Создайте их кнопками «Поместить в…» или «Связать…».",
        cls: "chronology-graph-empty"
      });
    }
    this.renderGraphSvg(viewport, nodeIds, edges);
    viewport.addEventListener("dblclick", (dblEvent) => {
      if (dblEvent.target.closest(".chronology-graph-node")) return;
      const svg = viewport.querySelector(".chronology-graph-svg");
      if (!svg) return;
      const point = svg.createSVGPoint();
      point.x = dblEvent.clientX;
      point.y = dblEvent.clientY;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const local = point.matrixTransform(matrix.inverse());
      const lw = Number(svg.getAttribute("data-layout-width"));
      const minYear = Number(svg.getAttribute("data-min-year"));
      const maxYear = Number(svg.getAttribute("data-max-year"));
      const span = (maxYear - minYear) || 1;
      const year = Math.round(minYear + ((local.x - 130) / (lw - 260)) * span);
      this.createEventOnGraph(year, local.x, local.y);
    });
    this.renderGraphEditorPanel(graphBody);
    this.enableGraphPanning(viewport);
    const savedScroll = { ...this.graphScroll };
    requestAnimationFrame(() => {
      viewport.scrollLeft = savedScroll.left;
      viewport.scrollTop = savedScroll.top;
      if (this.updateAxisBar) this.updateAxisBar();
      if (this.updateGapLabels) this.updateGapLabels();
    });

    const legend = content.createDiv({ cls: "chronology-graph-legend" });
    legend.createSpan({ cls: "chronology-legend-item is-part", text: "часть процесса" });
    legend.createSpan({ cls: "chronology-legend-item is-leads", text: "ведёт к" });
    legend.createSpan({ cls: "chronology-legend-item is-review", text: "пересмотреть вместе" });
    legend.createSpan({ cls: "chronology-legend-item is-warning", text: "нарушение или проверка" });
  }

  createEventOnGraph(year, x, y) {
    const existing = new Set(Object.keys(this.state.events));
    const generated = makeId(existing, existing.size + 1);
    const event = {
      id: generated.id,
      line: -1,
      date: String(year),
      region: "",
      title: "Новое событие",
      description: "",
      parentId: null,
      relations: []
    };
    this.state.events[event.id] = event;
    const order = [...this.state.order];
    let insertAt = order.findIndex((candidate) => chronologySortValue(this.state.events[candidate]) > year);
    if (insertAt < 0) insertAt = order.length;
    order.splice(insertAt, 0, event.id);
    this.state.order = order;
    this.graphPositions[event.id] = { x, y };
    this.selectedId = event.id;
    this.graphEditorOpen = true;
    this.setDirty(true);
    this.render();
  }

  renderGraphEditorPanel(host) {
    const event = this.graphEditorOpen ? this.selectedEvent() : null;
    if (!event) return;
    const panel = host.createDiv({ cls: "chronology-editor-panel" });
    const head = panel.createDiv({ cls: "chronology-editor-panel-head" });
    head.createSpan({ text: "Событие", cls: "chronology-editor-panel-title" });
    const closeBtn = head.createEl("button", { text: "×", cls: "chronology-editor-panel-close" });
    closeBtn.addEventListener("click", () => {
      this.graphEditorOpen = false;
      this.render();
    });

    const field = (label, key, multiline = false) => {
      const wrap = panel.createDiv({ cls: "chronology-editor-field" });
      wrap.createEl("label", { text: label });
      const input = multiline
        ? wrap.createEl("textarea", { cls: `chronology-cell-input chronology-editor-panel-input${key === "description" ? "" : " chronology-editor-short-textarea"}` })
        : wrap.createEl("input", { type: "text", cls: "chronology-cell-input chronology-editor-panel-input" });
      input.value = editorText(event[key]);
      if (input instanceof HTMLTextAreaElement) {
        const autoSize = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, key === "description" ? 360 : 80) + "px"; };
        setTimeout(autoSize, 0);
        input.addEventListener("input", autoSize);
      }
      input.addEventListener("input", () => {
        event[key] = storageText(input.value);
        this.setDirty(true);
      });
      input.addEventListener("blur", () => {
        if (key === "date") {
          this.repositionEventByDate(event.id);
          delete this.graphPositions[event.id];
          this.render();
        } else if (key === "title") {
          this.render();
        }
      });
      return input;
    };

    const dateWrap = panel.createDiv({ cls: "chronology-editor-field" });
    dateWrap.createEl("label", { text: "Дата" });
    const cals = this.state.calendars || [];
    const activeCal = cals.find((c) => c.id === this.state.activeCalendar);
    const interval = parseInterval(event.date);
    let panelRangeMode = interval && interval.start !== interval.end;

    const panelGetEraInfo = (absYear) => {
      if (!activeCal) return { eraYear: String(absYear), eraKey: "", suffix: "" };
      const fwd = (activeCal.forwardEras || []).slice().sort((a, b) => b.startYear - a.startYear);
      for (const era of fwd) {
        if (absYear >= era.startYear) {
          return { eraYear: String(absYear - era.startYear + (activeCal.zeroYear ? 0 : 1)), eraKey: `fwd-${(activeCal.forwardEras || []).indexOf(era)}`, suffix: era.suffix };
        }
      }
      if (activeCal.backwardEra && fwd.length > 0) {
        const pivot = Math.min(...fwd.map((e) => e.startYear));
        return { eraYear: String(activeCal.zeroYear ? pivot - absYear - 1 : pivot - absYear), eraKey: "back", suffix: activeCal.backwardEra.suffix };
      }
      return { eraYear: String(absYear), eraKey: "", suffix: "" };
    };
    const panelToAbsolute = (num, eraKey) => {
      if (!activeCal || !eraKey) return num;
      if (eraKey === "back" && activeCal.backwardEra) {
        const pivot = Math.min(...(activeCal.forwardEras || []).map((e) => e.startYear));
        return activeCal.zeroYear ? pivot - num - 1 : pivot - num;
      }
      const match = eraKey.match(/^fwd-(\d+)$/);
      if (match) {
        const era = (activeCal.forwardEras || [])[parseInt(match[1], 10)];
        if (era) return era.startYear + num - (activeCal.zeroYear ? 0 : 1);
      }
      return num;
    };

    const panelBuildRow = (container, absYear, label) => {
      const row = container.createDiv({ cls: "chronology-editor-date-row" });
      const badge = row.createEl("span", { cls: "chronology-date-mode-badge", text: label || "•" });
      badge.addEventListener("click", () => {
        panelRangeMode = !panelRangeMode;
        if (!panelRangeMode) {
          const abs = parseInterval(event.date);
          if (abs) event.date = String(abs.start);
          this.setDirty(true);
        }
        panelRebuild();
      });
      const info = panelGetEraInfo(absYear);
      const currentKey = { value: info.eraKey };
      const numInput = row.createEl("input", { type: "text", cls: "chronology-cell-input chronology-editor-panel-input" });
      numInput.value = info.eraYear;
      numInput.style.flex = "1";
      if (activeCal) {
        const eraContainer = row.createDiv({ cls: "chronology-date-era-panel" });
        const eraLabel = eraContainer.createEl("span", { cls: "chronology-date-era-panel-label", text: info.suffix || "" });
        const eraDropdown = eraContainer.createDiv({ cls: "chronology-date-era-dropdown" });
        eraLabel.addEventListener("click", () => {
          eraDropdown.empty();
          const makeItem = (text, key) => {
            const item = eraDropdown.createDiv({ cls: "chronology-date-era-item" });
            if (currentKey.value === key) item.addClass("is-active");
            item.textContent = text;
            item.addEventListener("click", (me) => {
              me.stopPropagation();
              currentKey.value = key;
              eraLabel.textContent = text;
              eraDropdown.removeClass("is-open");
              panelSave();
            });
          };
          if (activeCal.backwardEra) makeItem(activeCal.backwardEra.suffix, "back");
          for (let ei = 0; ei < (activeCal.forwardEras || []).length; ei += 1) {
            makeItem(activeCal.forwardEras[ei].suffix, `fwd-${ei}`);
          }
          eraDropdown.toggleClass("is-open", !eraDropdown.hasClass("is-open"));
        });
      }
      return { numInput, getAbsolute: () => {
        const num = parseInt(numInput.value, 10);
        return Number.isFinite(num) ? panelToAbsolute(num, currentKey.value) : null;
      }};
    };

    let panelStartRow = null;
    let panelEndRow = null;
    const panelSave = () => {
      if (!panelStartRow) return;
      const raw = panelStartRow.numInput.value.trim();
      if (!panelRangeMode && raw.match(/^\d+\s*[-\u2013\u2014]\s*\d+$/)) {
        const parts = raw.split(/[-\u2013\u2014]/).map((p) => parseInt(p.trim(), 10));
        if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          event.date = `${Math.min(parts[0], parts[1])}-${Math.max(parts[0], parts[1])}`;
          panelRangeMode = true;
          this.setDirty(true);
          panelRebuild();
          return;
        }
      }
      const s = panelStartRow.getAbsolute();
      if (s === null) return;
      if (panelRangeMode && panelEndRow) {
        const e = panelEndRow.getAbsolute();
        if (e !== null && e !== s) event.date = `${Math.min(s, e)}-${Math.max(s, e)}`;
        else event.date = String(s);
      } else {
        event.date = String(s);
      }
      this.setDirty(true);
      if (this.repositionByDate(event.id)) this.render();
    };

    const dateContainer = dateWrap.createDiv();
    const panelRebuild = () => {
      dateContainer.empty();
      const ci = parseInterval(event.date);
      const sa = ci ? ci.start : 0;
      const ea = ci ? ci.end : sa;
      panelStartRow = panelBuildRow(dateContainer, sa, panelRangeMode ? "от" : "");
      panelStartRow.numInput.addEventListener("blur", panelSave);
      if (panelRangeMode) {
        panelEndRow = panelBuildRow(dateContainer, ea, "до");
        panelEndRow.numInput.addEventListener("blur", panelSave);
      } else {
        panelEndRow = null;
      }
    };
    panelRebuild();

    const regionWrap = panel.createDiv({ cls: "chronology-editor-field" });
    regionWrap.createEl("label", { text: "Регион" });
    const regionHost = regionWrap.createDiv({ cls: "chronology-region-cell chronology-region-cell-panel" });
    this.renderRegionCell(regionHost, event);
    field("Название", "title", true);
    field("Описание", "description", true);

    const parentWrap = panel.createDiv({ cls: "chronology-editor-field" });
    parentWrap.createEl("label", { text: "Часть процесса" });
    if (event.parentId && this.state.events[event.parentId]) {
      const parentRow = parentWrap.createDiv({ cls: "chronology-editor-relation-row" });
      const parentBtn = parentRow.createEl("button", { text: this.state.events[event.parentId].title, cls: "chronology-text-action" });
      parentBtn.addEventListener("click", () => {
        this.goToEvent(event.parentId);
      });
      const removeParent = parentRow.createEl("button", { text: "×", cls: "chronology-editor-remove" });
      removeParent.setAttr("title", "Убрать из процесса");
      removeParent.addEventListener("click", () => {
        event.parentId = null;
        this.setDirty(true);
        this.render();
      });
    } else {
      const setParentBtn = parentWrap.createEl("button", { text: "Поместить в…", cls: "chronology-button" });
      setParentBtn.addEventListener("click", () => this.chooseParent());
    }

    const relWrap = panel.createDiv({ cls: "chronology-editor-field" });
    relWrap.createEl("label", { text: "Связи" });
    const rels = (event.relations || []).filter((r) => this.state.events[r.to]);
    for (const rel of rels) {
      const relRow = relWrap.createDiv({ cls: "chronology-editor-relation-row" });
      const relBtn = relRow.createEl("button", { text: `${relationLabel(rel.type)} \u2192 ${this.state.events[rel.to].title}`, cls: "chronology-text-action" });
      relBtn.addEventListener("click", () => {
        this.goToEvent(rel.to);
      });
      const removeRel = relRow.createEl("button", { text: "×", cls: "chronology-editor-remove" });
      removeRel.setAttr("title", "Удалить связь");
      removeRel.addEventListener("click", () => {
        event.relations = event.relations.filter((r) => !(r.to === rel.to && r.type === rel.type));
        this.setDirty(true);
        this.render();
      });
    }
    const incoming = [];
    for (const other of Object.values(this.state.events)) {
      for (const r of other.relations || []) {
        if (r.to === event.id) incoming.push({ from: other, type: r.type });
      }
    }
    for (const inc of incoming) {
      const relRow = relWrap.createDiv({ cls: "chronology-editor-relation-row is-incoming" });
      const relBtn = relRow.createEl("button", { text: `${inc.from.title} \u2192 ${relationLabel(inc.type)}`, cls: "chronology-text-action" });
      relBtn.addEventListener("click", () => {
        this.goToEvent(inc.from.id);
      });
    }
    const addRelBtn = relWrap.createEl("button", { text: "Связать…", cls: "chronology-button" });
    addRelBtn.addEventListener("click", () => this.connectEvent());

    const footer = panel.createDiv({ cls: "chronology-editor-panel-footer" });
    const deleteBtn = footer.createEl("button", { text: "Удалить событие", cls: "chronology-button chronology-delete-button" });
    deleteBtn.addEventListener("click", () => this.deleteSelectedEvent());
  }

  renderGraphSvg(container, nodeIds, edges) {
    const nodeStyle = this.plugin.settings.graphNodeStyle || "dot";
    const gapYears = Number(this.plugin.settings.graphGapYears) || 100;
    const price = densityPxPerYear(this.state, nodeIds.length, nodeStyle, gapYears);
    const scale = chronologyTimeScale(this.state, price, gapYears);
    const layout = hybridGraphLayout(nodeIds, this.state, this.graphPositions, nodeStyle, scale);
    this.graphScale = scale;

    const edgeCounts = {};
    for (const id of nodeIds) edgeCounts[id] = 0;
    for (const edge of edges) {
      if (edgeCounts[edge.from] !== undefined) edgeCounts[edge.from]++;
      if (edgeCounts[edge.to] !== undefined) edgeCounts[edge.to]++;
    }
    const nodeRadii = {};
    for (const id of nodeIds) {
      const childCount = nodeIds.filter((cid) => this.state.events[cid].parentId === id).length;
      const weight = 1 + childCount * 0.3 + edgeCounts[id] * 0.15;
      nodeRadii[id] = nodeStyle === "rect" ? 89 : Math.round(Math.min(24, 8 + weight * 4));
    }
    layout.nodeRadii = nodeRadii;
    layout.edgeCounts = edgeCounts;
    const regionLayout = computeRegionLayout(nodeIds, this.state, layout.positions, layout.height);
    layout.regionAnchors = regionLayout ? regionLayout.anchors : null;
    layout.clusterList = regionLayout ? regionLayout.clusterList : [];
    layout.regionLatitudes = regionLayout ? regionLayout.latitudes : null;

    const hw = nodeStyle === "rect" ? 89 : 16;
    const hh = nodeStyle === "rect" ? 27 : 16;
    const edgeElements = [];
    const edgeLabelElements = [];
    const nodeElements = {};
    const svg = svgElement("svg", {
      class: "chronology-graph-svg",
      viewBox: `0 0 ${layout.width} ${layout.height}`,
      "data-layout-width": layout.width,
      "data-layout-height": layout.height,
      "data-min-year": layout.minYear,
      "data-max-year": layout.maxYear,
      role: "img",
      "aria-label": "Граф связей событий хронологии"
    });
    const applyCanvasSize = (zoom) => {
      svg.style.width = `${Math.round(layout.width * zoom)}px`;
      svg.style.height = `${Math.round(layout.height * zoom)}px`;
      svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
    };
    this.applyGraphCanvasSize = applyCanvasSize;
    this.graphLayoutSize = { width: layout.width, height: layout.height };
    const floorZoom = (() => {
      const byHeight = (container.clientHeight || 0) / layout.height;
      const byWidth = (container.clientWidth || 0) / layout.width;
      return Math.max(0.05, Math.min(3, Math.max(byHeight, byWidth)));
    })();
    if (this.graphZoom < floorZoom) this.graphZoom = floorZoom;
    applyCanvasSize(this.graphZoom || 1);
    container.appendChild(svg);
    this.graphGapLabels = [];
    this.updateGapLabels = () => {
      const zoom = this.graphZoom || 1;
      const middle = (container.scrollTop + container.clientHeight / 2) / zoom;
      for (const item of this.graphGapLabels) {
        const y = Math.max(60, middle);
        item.element.setAttribute("y", y);
        item.element.setAttribute("transform", `rotate(-90 ${item.centre} ${y})`);
      }
    };
    for (const gap of layout.scale.breaks) {
      svg.appendChild(svgElement("rect", {
        x: gap.x,
        y: 0,
        width: gap.width,
        height: "100%",
        class: "chronology-graph-gap"
      }));
      svg.appendChild(svgElement("line", {
        x1: gap.x + 0.5,
        y1: 0,
        x2: gap.x + 0.5,
        y2: "100%",
        class: "chronology-graph-gap-edge"
      }));
      svg.appendChild(svgElement("line", {
        x1: gap.x + gap.width - 0.5,
        y1: 0,
        x2: gap.x + gap.width - 0.5,
        y2: "100%",
        class: "chronology-graph-gap-edge"
      }));
      const centre = gap.x + gap.width / 2;
      const caption = svgElement("text", {
        x: centre,
        y: 240,
        class: "chronology-graph-gap-label",
        "text-anchor": "middle",
        transform: `rotate(-90 ${centre} 240)`
      });
      caption.textContent = `пропущено ${gap.skipped} ${yearsWord(gap.skipped)}`;
      svg.appendChild(caption);
      this.graphGapLabels.push({ element: caption, centre });
    }

    const defs = svgElement("defs");
    const marker = svgElement("marker", {
      id: "chronology-graph-arrow",
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "5",
      markerHeight: "5",
      orient: "auto-start-reverse"
    });
    marker.appendChild(svgElement("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "chronology-arrow-head" }));
    defs.appendChild(marker);
    svg.appendChild(defs);

    if (this.showRegionBands && layout.regionLatitudes) {
      const eventRegions = (id) => String(this.state.events[id].region || "").split(/[,;]/).map((r) => r.trim()).filter(Boolean);
      const orderedRegions = [...layout.regionLatitudes.keys()];
      const colors = ["#e74c3c", "#3498db", "#2ecc71", "#f39c12", "#9b59b6", "#1abc9c", "#e67e22", "#34495e", "#e91e63", "#00bcd4", "#8bc34a", "#ff5722"];
      const sampleStep = 150;
      const window = 280;
      const pad = 40;
      const usableH = layout.height - pad * 2;
      const samples = [];
      for (let sx = 0; sx <= layout.width; sx += sampleStep) samples.push(sx);

      const bandData = samples.map((sx) => {
        const weights = new Map();
        for (const region of orderedRegions) {
          let count = 0;
          for (const nid of nodeIds) {
            if (!eventRegions(nid).includes(region)) continue;
            const ex = layout.positions[nid] ? layout.positions[nid].x : 0;
            if (Math.abs(ex - sx) <= window) count++;
          }
          weights.set(region, count);
        }
        const total = [...weights.values()].reduce((s, w) => s + w, 0) || 1;
        let y = pad;
        const bands = new Map();
        for (const region of orderedRegions) {
          const w = weights.get(region) || 0;
          if (w === 0) continue;
          const h = (w / total) * usableH;
          bands.set(region, { top: y, bottom: y + h });
          y += h;
        }
        return { x: sx, bands };
      });

      let ci = 0;
      for (const region of orderedRegions) {
        const color = colors[ci % colors.length];
        ci++;
        const segments = [];
        let current = null;
        for (const sample of bandData) {
          const band = sample.bands.get(region);
          if (band) {
            if (!current) current = [];
            current.push({ x: sample.x, top: band.top, bottom: band.bottom });
          } else {
            if (current && current.length >= 2) segments.push(current);
            current = null;
          }
        }
        if (current && current.length >= 2) segments.push(current);

        for (const seg of segments) {
          const upper = seg.map((p) => `${p.x},${p.top}`);
          const lower = [...seg].reverse().map((p) => `${p.x},${p.bottom}`);
          svg.appendChild(svgElement("polygon", {
            points: [...upper, ...lower].join(" "),
            class: "chronology-region-debug-band",
            fill: color,
            stroke: color
          }));
          const mid = seg[Math.floor(seg.length / 2)];
          const bandLabel = svgElement("text", {
            x: mid.x,
            y: (mid.top + mid.bottom) / 2 + 4,
            class: "chronology-region-debug-label",
            fill: color,
            "text-anchor": "middle"
          });
          bandLabel.textContent = region;
          svg.appendChild(bandLabel);
        }
      }
    }

    if (this.showRegionClusters && layout.regionLatitudes && layout.regionAnchors) {
      const eventRegions2 = (id) => String(this.state.events[id].region || "").split(/[,;]/).map((r) => r.trim()).filter(Boolean);
      const colors2 = ["#e74c3c", "#3498db", "#2ecc71", "#f39c12", "#9b59b6", "#1abc9c", "#e67e22", "#34495e", "#e91e63", "#00bcd4", "#8bc34a", "#ff5722"];
      let ci = 0;
      for (const [region, lat] of layout.regionLatitudes) {
        const color = colors2[ci % colors2.length];
        ci++;
        const members = nodeIds.filter((id) => eventRegions2(id).includes(region)).map((id) => ({
          x: layout.positions[id] ? layout.positions[id].x : 0,
          hh: layout.regionAnchors[id] ? layout.regionAnchors[id].halfHeight : 50
        })).sort((a, b) => a.x - b.x);
        if (members.length === 0) continue;
        const upper = members.map((m) => `${m.x},${lat - m.hh}`);
        const lower = [...members].reverse().map((m) => `${m.x},${lat + m.hh}`);
        const band = svgElement("polygon", {
          points: [...upper, ...lower].join(" "),
          class: "chronology-region-debug-band",
          fill: color,
          stroke: color
        });
        svg.appendChild(band);
        const debugLabel = svgElement("text", { x: members[0].x - 10, y: lat - members[0].hh - 8, class: "chronology-region-debug-label", fill: color });
        debugLabel.textContent = region;
        svg.appendChild(debugLabel);
      }
    }

    if (this.showRegionClusters && layout.clusterList && layout.clusterList.length > 0) {
      this.clusterRects = [];
      for (const cluster of layout.clusterList) {
        const rect = svgElement("rect", { x: 0, y: 0, width: 0, height: 0, rx: 30, ry: 30, class: "chronology-region-cluster" });
        svg.appendChild(rect);
        const clusterLabel = svgElement("text", { x: 0, y: 0, class: "chronology-region-cluster-label", "text-anchor": "middle" });
        clusterLabel.textContent = `${cluster.region} (${cluster.count})`;
        svg.appendChild(clusterLabel);
        this.clusterRects.push({ cluster, rect, label: clusterLabel });
      }
      const updateClusterRects = () => {
        for (const item of this.clusterRects) {
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const cid of item.cluster.ids) {
            const p = layout.positions[cid];
            if (!p) continue;
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
          }
          if (minX === Infinity) continue;
          const padX = 90, padY = 60;
          item.rect.setAttribute("x", minX - padX);
          item.rect.setAttribute("y", minY - padY);
          item.rect.setAttribute("width", (maxX - minX) + padX * 2);
          item.rect.setAttribute("height", (maxY - minY) + padY * 2);
          item.label.setAttribute("x", (minX + maxX) / 2);
          item.label.setAttribute("y", minY - padY - 8);
        }
      };
      updateClusterRects();
      this.updateClusterRects = updateClusterRects;
    } else {
      this.clusterRects = null;
      this.updateClusterRects = null;
    }

    for (const edge of edges) {
      const from = layout.positions[edge.from];
      const to = layout.positions[edge.to];
      if (!from || !to) continue;
      const warnings = [
        ...(this.state.warnings[edge.from] || []),
        ...(this.state.warnings[edge.to] || [])
      ];
      const formal = warnings.some(isFormalWarning);
      const pending = warnings.length > 0;
      const edgeClass = `chronology-graph-edge is-${edge.type}${formal ? " is-formal-warning" : pending ? " is-pending" : ""}`;
      const fromHw = nodeStyle === "rect" ? 89 : (nodeRadii[edge.from] || 14) + 2;
      const fromHh = nodeStyle === "rect" ? 27 : fromHw;
      const toHw = nodeStyle === "rect" ? 89 : (nodeRadii[edge.to] || 14) + 2;
      const toHh = nodeStyle === "rect" ? 27 : toHw;
      const edgeStart = rectEdgePoint(from.x, from.y, to.x, to.y, fromHw, fromHh);
      const edgeEnd = rectEdgePoint(to.x, to.y, from.x, from.y, toHw, toHh);
      const line = svgElement("line", {
        x1: edgeStart.x,
        y1: edgeStart.y,
        x2: edgeEnd.x,
        y2: edgeEnd.y,
        class: edgeClass
      });
      if (edge.type !== "part" && edge.type !== "review") line.setAttribute("marker-end", "url(#chronology-graph-arrow)");
      const edgeTitle = svgElement("title");
      edgeTitle.textContent = `${this.state.events[edge.from].title} — ${edge.label} → ${this.state.events[edge.to].title}${edge.type !== "part" ? "\nCtrl+клик — удалить связь" : ""}`;
      line.appendChild(edgeTitle);
      svg.appendChild(line);
      const hitLine = svgElement("line", {
        x1: edgeStart.x,
        y1: edgeStart.y,
        x2: edgeEnd.x,
        y2: edgeEnd.y,
        class: "chronology-graph-edge-hit"
      });
      hitLine.addEventListener("pointerdown", (downEvent) => {
        if (!downEvent.ctrlKey && !downEvent.metaKey) return;
        downEvent.stopPropagation();
        downEvent.preventDefault();
        this.removeEdge(edge);
      });
      svg.appendChild(hitLine);
      edgeElements.push({ edge, element: line, hitElement: hitLine });

      if (nodeIds.length <= 24) {
        const label = svgElement("text", {
          x: (from.x + to.x) / 2,
          y: (from.y + to.y) / 2 - 5,
          class: `chronology-edge-label is-${edge.type}`,
          "text-anchor": "middle"
        });
        label.textContent = edge.label;
        svg.appendChild(label);
        edgeLabelElements.push({ edge, element: label });
      }
    }

    for (const id of nodeIds) {
      const event = this.state.events[id];
      const position = layout.positions[id];
      if (!event || !position) continue;
      const warnings = this.state.warnings[id] || [];
      const formal = warnings.some(isFormalWarning);
      const children = descendantsOf(this.state, id);
      const group = svgElement("g", {
        class: `chronology-graph-node${id === this.selectedId ? " is-selected" : ""}${id === this.graphSourceId ? " is-link-source" : ""}${children.length > 0 ? " is-process" : ""}${warnings.length > 0 ? " has-warning" : ""}${formal ? " has-formal-warning" : ""}`,
        transform: `translate(${position.x} ${position.y})`,
        role: "button",
        tabindex: "0"
      });
      nodeElements[id] = group;
      const titleElement = svgElement("title");
      titleElement.textContent = `${event.date} — ${event.title}\n${event.region}${warnings.length ? `\n${warnings.map(warningText).join("\n")}` : ""}`;
      group.appendChild(titleElement);
      const r = nodeRadii[id] || 14;
      if (nodeStyle === "rect") {
        group.appendChild(svgElement("rect", { x: -85, y: -23, width: 170, height: 46, rx: 5, ry: 5 }));
        const dateText = svgElement("text", { x: -75, y: -6, class: "chronology-node-date" });
        dateText.textContent = formatDateDisplay(event.date, this.state.calendars, this.state.activeCalendar);
        group.appendChild(dateText);
        const titleText = svgElement("text", { x: -75, y: 12, class: "chronology-node-title" });
        titleText.textContent = event.title.length > 20 ? event.title.slice(0, 18) + "…" : event.title;
        group.appendChild(titleText);
        if (warnings.length > 0) {
          const warning = svgElement("text", { x: 75, y: -6, class: "chronology-node-warning", "text-anchor": "end" });
          warning.textContent = `⚠${warnings.length}`;
          group.appendChild(warning);
        }
      } else {
        group.appendChild(svgElement("circle", { cx: 0, cy: 0, r }));
        const nodeLabel = svgElement("text", { x: 0, y: r + 14, class: "chronology-node-label", "text-anchor": "middle" });
        nodeLabel.textContent = event.title.length > 22 ? event.title.slice(0, 20) + "…" : event.title;
        group.appendChild(nodeLabel);
        if (warnings.length > 0) {
          group.appendChild(svgElement("circle", { cx: 10, cy: -10, r: 4, class: "chronology-node-warning-dot" }));
        }
      }
      let dragPointer = null;
      let dragStartX = 0;
      let dragStartY = 0;
      let dragged = false;
      let altLink = false;
      let altLine = null;
      group.addEventListener("pointerdown", (pointerEvent) => {
        if (pointerEvent.button !== 0 || this.graphAction) return;
        pointerEvent.stopPropagation();
        dragPointer = pointerEvent.pointerId;
        this.graphInteracting = true;
        if (this.graphInfoShowTimeout) { clearTimeout(this.graphInfoShowTimeout); this.graphInfoShowTimeout = null; }
        if (this.graphInfoPanel) this.graphInfoPanel.removeClass("is-visible");
        dragStartX = pointerEvent.clientX;
        dragStartY = pointerEvent.clientY;
        dragged = false;
        altLink = pointerEvent.altKey;
        if (altLink) {
          altLine = svgElement("line", { x1: position.x, y1: position.y, x2: position.x, y2: position.y, class: "chronology-graph-edge is-linking" });
          svg.appendChild(altLine);
        } else {
          position.fixed = true;
          group.addClass("is-dragging");
        }
        group.setPointerCapture(dragPointer);
      });
      group.addEventListener("pointermove", (pointerEvent) => {
        if (pointerEvent.pointerId !== dragPointer) return;
        if (Math.hypot(pointerEvent.clientX - dragStartX, pointerEvent.clientY - dragStartY) > 3) dragged = true;
        const point = svg.createSVGPoint();
        point.x = pointerEvent.clientX;
        point.y = pointerEvent.clientY;
        const matrix = svg.getScreenCTM();
        if (!matrix) return;
        const local = point.matrixTransform(matrix.inverse());
        if (altLink) {
          if (altLine) {
            altLine.setAttribute("x2", local.x);
            altLine.setAttribute("y2", local.y);
          }
          return;
        }
        position.x = Math.max(10, Math.min(layout.width - 10, local.x));
        position.y = Math.max(10, Math.min(layout.height - 50, local.y));
        position.vx = 0;
        position.vy = 0;
        this.reheatGraphSimulation();
      });
      const stopNodeDrag = (pointerEvent) => {
        if (pointerEvent.pointerId !== dragPointer) return;
        if (altLink) {
          if (altLine) { altLine.remove(); altLine = null; }
          const targetEl = document.elementFromPoint(pointerEvent.clientX, pointerEvent.clientY);
          const targetGroup = targetEl ? targetEl.closest(".chronology-graph-node") : null;
          let targetId = null;
          if (targetGroup) {
            for (const [nid, el] of Object.entries(nodeElements)) {
              if (el === targetGroup) { targetId = nid; break; }
            }
          }
          if (targetId && targetId !== id) {
            this.createRelationBetween(id, targetId);
          }
          altLink = false;
        } else {
          position.fixed = false;
          group.removeClass("is-dragging");
        }
        if (group.hasPointerCapture(dragPointer)) group.releasePointerCapture(dragPointer);
        dragPointer = null;
        this.graphInteracting = false;
        this.reheatGraphSimulation();
      };
      group.addEventListener("pointerup", stopNodeDrag);
      group.addEventListener("pointercancel", stopNodeDrag);
      group.addEventListener("click", () => {
        if (dragged) {
          dragged = false;
          return;
        }
        if (this.graphAction) this.handleGraphTarget(id);
        else {
          this.selectedId = id;
          this.graphEditorOpen = true;
          this.render();
        }
      });
      group.addEventListener("keydown", (eventKey) => {
        if (eventKey.key === "Enter" || eventKey.key === " ") {
          eventKey.preventDefault();
          if (this.graphAction) this.handleGraphTarget(id);
          else {
            this.selectedId = id;
            this.render();
          }
        }
      });
      group.addEventListener("mouseenter", (hoverEvent) => {
        if (this.graphInfoTimeout) { clearTimeout(this.graphInfoTimeout); this.graphInfoTimeout = null; }
        for (const item of edgeElements) {
          if (item.edge.from === id || item.edge.to === id) item.element.classList.add("is-highlighted");
        }
        group.classList.add("is-hovered");
        if (this.graphInfoShowTimeout) { clearTimeout(this.graphInfoShowTimeout); this.graphInfoShowTimeout = null; }
        if (!this.graphInteracting) {
        this.graphInfoShowTimeout = setTimeout(() => {
        const panel = this.graphInfoPanel;
        if (panel) {
          panel.empty();
          panel.addClass("is-visible");
          const cr = panel.parentElement.getBoundingClientRect();
          let px = hoverEvent.clientX - cr.left + 16;
          let py = hoverEvent.clientY - cr.top - 8;
          if (px + 270 > cr.width) px = hoverEvent.clientX - cr.left - 276;
          if (py < 0) py = 4;
          panel.style.left = px + "px";
          panel.style.top = py + "px";
          panel.createEl("div", { cls: "chronology-info-date", text: formatDateDisplay(event.date, this.state.calendars, this.state.activeCalendar) });
          panel.createEl("div", { cls: "chronology-info-title", text: event.title });
          if (event.region) panel.createEl("div", { cls: "chronology-info-region", text: event.region });
          if (event.description) panel.createEl("div", { cls: "chronology-info-desc", text: editorText(event.description) });
          const hw = this.state.warnings[id] || [];
          if (hw.length > 0) {
            const wDiv = panel.createDiv({ cls: "chronology-info-warnings" });
            for (const w of hw) wDiv.createEl("div", { text: warningText(w), cls: "chronology-info-warn" });
          }
          const hr = (event.relations || []).filter((r) => this.state.events[r.to]);
          if (hr.length > 0) {
            const rDiv = panel.createDiv({ cls: "chronology-info-relations" });
            for (const rel of hr) rDiv.createEl("div", { text: `${relationLabel(rel.type)} \u2192 ${this.state.events[rel.to].title}`, cls: "chronology-info-rel" });
          }
          if (event.parentId && this.state.events[event.parentId]) {
            panel.createEl("div", { cls: "chronology-info-parent", text: `\u0427\u0430\u0441\u0442\u044c: ${this.state.events[event.parentId].title}` });
          }
        }
        }, 280);
        }
      });
      group.addEventListener("mouseleave", () => {
        if (this.graphInfoShowTimeout) { clearTimeout(this.graphInfoShowTimeout); this.graphInfoShowTimeout = null; }
        for (const item of edgeElements) item.element.classList.remove("is-highlighted");
        group.classList.remove("is-hovered");
        this.graphInfoTimeout = setTimeout(() => {
          if (this.graphInfoPanel) this.graphInfoPanel.removeClass("is-visible");
        }, 350);
      });
      svg.appendChild(group);
    }
    if (nodeIds.length > 0 && this.graphAxisBar) {
      const axisBar = this.graphAxisBar;
      const lw = layout.width;
      const lMin = layout.minYear;
      const lMax = layout.maxYear;
      const lSpan = (lMax - lMin) || 1;
      this.updateAxisBar = () => {
        axisBar.empty();
        const vw = container.clientWidth;
        if (vw <= 0) return;
        const scale = this.graphScale;
        if (!scale) return;
        const zoom = this.graphZoom;
        const left = container.scrollLeft / zoom;
        const step = graphAxisStep(scale.pxPerYear * zoom);
        const axisSvg = svgElement("svg", { viewBox: `0 0 ${vw} 40` });
        axisSvg.style.width = vw + "px";
        axisSvg.style.height = "40px";
        axisSvg.appendChild(svgElement("line", { x1: 0, y1: 20, x2: vw, y2: 20, class: "chronology-time-axis" }));
        for (const segment of scale.segments) {
          const first = Math.ceil(segment.from / step) * step;
          for (let year = first; year <= segment.to; year += step) {
            const x = (scale.yearToX(year) - left) * zoom;
            if (x < -60 || x > vw + 60) continue;
            axisSvg.appendChild(svgElement("line", { x1: x, y1: 15, x2: x, y2: 25, class: "chronology-time-axis" }));
            const label = svgElement("text", { x, y: 36, class: "chronology-time-label", "text-anchor": "middle" });
            label.textContent = formatYear(year, this.state.calendars, this.state.activeCalendar);
            axisSvg.appendChild(label);
          }
        }
        for (const gap of scale.breaks) {
          const x = (gap.x + gap.width / 2 - left) * zoom;
          if (x < -60 || x > vw + 60) continue;
          axisSvg.appendChild(svgElement("line", { x1: x, y1: 14, x2: x, y2: 26, class: "chronology-time-axis is-gap" }));
        }
        axisBar.appendChild(axisSvg);
      };
      this.updateAxisBar();
    }
    this.startGraphSimulation(layout, nodeIds, edges, nodeElements, edgeElements, edgeLabelElements);
  }

  startGraphSimulation(layout, nodeIds, edges, nodeElements, edgeElements, edgeLabelElements) {
    this.stopGraphSimulation();
    const simulation = {
      layout,
      nodeIds,
      edges,
      nodeElements,
      edgeElements,
      edgeLabelElements,
      alpha: layout.freshLayout ? 0.35 : 1,
      collisionSettleFrames: 0
    };
    this.graphSimulation = simulation;

    const clusterBoxes = [];
    const computeClusterBoxes = () => {
      clusterBoxes.length = 0;
      if (!layout.clusterList) return;
      for (const cluster of layout.clusterList) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const cid of cluster.ids) {
          const p = layout.positions[cid];
          if (!p) continue;
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        }
        if (minX === Infinity) continue;
        clusterBoxes.push({ cluster, minX: minX - 60, maxX: maxX + 60, minY: minY - 45, maxY: maxY + 45 });
      }
    };

    const applyClusterRepulsion = (alpha) => {
      computeClusterBoxes();
      for (let a = 0; a < clusterBoxes.length; a += 1) {
        for (let b = a + 1; b < clusterBoxes.length; b += 1) {
          const A = clusterBoxes[a];
          const B = clusterBoxes[b];
          if (A.cluster.region === B.cluster.region) continue;
          const overlapX = Math.min(A.maxX, B.maxX) - Math.max(A.minX, B.minX);
          const overlapY = Math.min(A.maxY, B.maxY) - Math.max(A.minY, B.minY);
          if (overlapX <= 0 || overlapY <= 0) continue;
          const heightA = A.maxY - A.minY;
          const heightB = B.maxY - B.minY;
          const allowed = Math.min(heightA, heightB) * 0.35;
          if (overlapY <= allowed) continue;
          const excess = overlapY - allowed;
          const centerA = (A.minY + A.maxY) / 2;
          const centerB = (B.minY + B.maxY) / 2;
          const dir = centerA <= centerB ? 1 : -1;
          const push = Math.min(excess, 60) * 0.045 * alpha;
          for (const cid of A.cluster.ids) {
            const p = layout.positions[cid];
            if (p && !p.fixed) p.vy -= dir * push;
          }
          for (const cid of B.cluster.ids) {
            const p = layout.positions[cid];
            if (p && !p.fixed) p.vy += dir * push;
          }
        }
      }
    };

    const step = () => {
      this.graphSimulationFrame = null;
      if (this.graphSimulation !== simulation) return;
      const { positions, constraints, width, height } = layout;
      const alpha = simulation.alpha;

      for (const id of nodeIds) {
        const node = positions[id];
        const constraint = constraints[id];
        if (!node || node.fixed) continue;
        if (constraint.exact) {
          node.vx += (constraint.xMin - node.x) * 0.028 * alpha;
        } else if (node.x < constraint.xMin) {
          node.vx += (constraint.xMin - node.x) * 0.04 * alpha;
        } else if (node.x > constraint.xMax) {
          node.vx += (constraint.xMax - node.x) * 0.04 * alpha;
        } else {
          node.vx += ((constraint.xMin + constraint.xMax) / 2 - node.x) * 0.0007 * alpha;
        }
        const anchor = layout.regionAnchors ? layout.regionAnchors[id] : null;
        if (anchor) {
          const bandTop = anchor.y - anchor.halfHeight;
          const bandBottom = anchor.y + anchor.halfHeight;
          if (node.y < bandTop || node.y > bandBottom) {
            const target = node.y < bandTop ? bandTop : bandBottom;
            const dist = Math.abs(target - node.y);
            const ec = (layout.edgeCounts && layout.edgeCounts[id]) || 0;
            const t = Math.min(1, dist / 400);
            const basePull = layout.freshLayout
              ? 0.005 + t * t * 0.04
              : 0.001 + t * t * 0.025;
            const pull = basePull / (1 + ec * 0.3);
            node.vy += (target - node.y) * pull * alpha;
          }
        }
      }

      for (let leftIndex = 0; leftIndex < nodeIds.length; leftIndex += 1) {
        const left = positions[nodeIds[leftIndex]];
        for (let rightIndex = leftIndex + 1; rightIndex < nodeIds.length; rightIndex += 1) {
          const right = positions[nodeIds[rightIndex]];
          let dx = right.x - left.x;
          let dy = right.y - left.y;
          if (dx === 0 && dy === 0) {
            dx = (rightIndex % 2 ? 1 : -1) * 0.01;
            dy = 0.01;
          }
          const distance = Math.max(1, Math.hypot(dx, dy));
          if (distance < 400) {
            const force = ((400 - distance) / 400) * 0.3 * alpha;
            const fx = (dx / distance) * force;
            const fy = (dy / distance) * force;
            if (!left.fixed) { left.vx -= fx; left.vy -= fy; }
            if (!right.fixed) { right.vx += fx; right.vy += fy; }
          }
        }
      }

      for (const edge of edges) {
        const from = positions[edge.from];
        const to = positions[edge.to];
        if (!from || !to) continue;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const desired = edge.type === "part" ? 205 : edge.type === "inside" ? 220 : edge.type === "leads" ? 235 : 255;
        const strength = edge.type === "part" ? 0.018 : edge.type === "inside" ? 0.008 : edge.type === "leads" ? 0.006 : edge.type === "continues" ? 0.005 : edge.type === "review" ? 0.004 : 0.003;
        const force = (distance - desired) * strength * alpha;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force * 0.1;
        if (!from.fixed) { from.vx += fx; from.vy += fy; }
        if (!to.fixed) { to.vx -= fx; to.vy -= fy; }
      }

      for (const id of nodeIds) {
        const node = positions[id];
        if (!node.fixed) {
          node.vx = 0;
          node.vy *= 0.72;
          node.x = constraints[id] ? constraints[id].xMin : node.x;
          node.y = Math.max(10, Math.min(height - 50, node.y + node.vy));
        }
      }
      const remainingCollisions = resolveGraphCollisions(nodeIds, positions, width, height, alpha > 0.15 ? 10 : 16, layout.nodeStyle, true);
      for (const id of nodeIds) {
        const node = positions[id];
        this.graphPositions[id] = { x: node.x, y: node.y };
        const element = nodeElements[id];
        if (element) element.setAttribute("transform", `translate(${node.x} ${node.y})`);
      }

      for (const item of edgeElements) {
        const from = positions[item.edge.from];
        const to = positions[item.edge.to];
        if (!from || !to) continue;
        const fR = layout.nodeRadii || {};
        const fHw = layout.nodeStyle === "rect" ? 89 : (fR[item.edge.from] || 14) + 2;
        const fHh = layout.nodeStyle === "rect" ? 27 : fHw;
        const tHw = layout.nodeStyle === "rect" ? 89 : (fR[item.edge.to] || 14) + 2;
        const tHh = layout.nodeStyle === "rect" ? 27 : tHw;
        const eStart = rectEdgePoint(from.x, from.y, to.x, to.y, fHw, fHh);
        const eEnd = rectEdgePoint(to.x, to.y, from.x, from.y, tHw, tHh);
        item.element.setAttribute("x1", eStart.x);
        item.element.setAttribute("y1", eStart.y);
        item.element.setAttribute("x2", eEnd.x);
        item.element.setAttribute("y2", eEnd.y);
        if (item.hitElement) {
          item.hitElement.setAttribute("x1", eStart.x);
          item.hitElement.setAttribute("y1", eStart.y);
          item.hitElement.setAttribute("x2", eEnd.x);
          item.hitElement.setAttribute("y2", eEnd.y);
        }
      }
      for (const item of edgeLabelElements) {
        const from = positions[item.edge.from];
        const to = positions[item.edge.to];
        if (!from || !to) continue;
        item.element.setAttribute("x", (from.x + to.x) / 2);
        item.element.setAttribute("y", (from.y + to.y) / 2 - 5);
      }
      simulation.alpha *= 0.972;
      if (this.updateClusterRects) this.updateClusterRects();
      if (simulation.alpha <= 0.018 && remainingCollisions > 0) simulation.collisionSettleFrames += 1;
      else if (remainingCollisions === 0) simulation.collisionSettleFrames = 0;
      const stillSettlingCollisions = remainingCollisions > 0 && simulation.collisionSettleFrames < 90;
      if (simulation.alpha > 0.018 || stillSettlingCollisions || nodeIds.some((id) => positions[id].fixed)) {
        this.graphSimulationFrame = requestAnimationFrame(step);
      }
    };

    simulation.step = step;
    this.graphSimulationFrame = requestAnimationFrame(step);
  }

  fitGraphCanvasHeight(layout, nodeIds) {
    const svg = this.contentEl.querySelector(".chronology-graph-svg");
    if (!svg || !layout) return;
    const viewport = this.contentEl.querySelector(".chronology-graph-viewport");
    let lowest = 0;
    for (const id of nodeIds) {
      const node = layout.positions[id];
      if (node) lowest = Math.max(lowest, node.y);
    }
    const floor = viewport ? viewport.clientHeight / (this.graphZoom || 1) : 0;
    const next = Math.max(600, floor, Math.round(lowest + 120));
    if (Math.abs(next - layout.height) < 24) return;
    layout.height = next;
    svg.setAttribute("viewBox", `0 0 ${layout.width} ${next}`);
    svg.setAttribute("data-layout-height", next);
    svg.style.height = `${Math.round(next * this.graphZoom)}px`;
    if (this.updateGapLabels) this.updateGapLabels();
  }

  reheatGraphSimulation() {
    const simulation = this.graphSimulation;
    if (!simulation) return;
    simulation.alpha = Math.max(simulation.alpha, 0.48);
    if (this.graphSimulationFrame === null) this.graphSimulationFrame = requestAnimationFrame(simulation.step);
  }

  stopGraphSimulation() {
    if (this.graphSimulationFrame !== null) cancelAnimationFrame(this.graphSimulationFrame);
    this.graphSimulationFrame = null;
    this.graphSimulation = null;
  }

  enableGraphPanning(viewport) {
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    viewport.addEventListener("pointerdown", (event) => {
      const overNode = event.target.closest?.(".chronology-graph-node");
      const leftOnBackground = event.button === 0 && !overNode;
      const middleAnywhere = event.button === 1;
      if (!leftOnBackground && !middleAnywhere) return;
      event.preventDefault();
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      startLeft = viewport.scrollLeft;
      startTop = viewport.scrollTop;
      viewport.addClass("is-panning");
      viewport.setPointerCapture(pointerId);
    });

    viewport.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointerId) return;
      viewport.scrollLeft = startLeft - (event.clientX - startX);
      viewport.scrollTop = startTop - (event.clientY - startY);
    });

    const stopPanning = (event) => {
      if (event.pointerId !== pointerId) return;
      this.graphScroll = { left: viewport.scrollLeft, top: viewport.scrollTop };
      viewport.removeClass("is-panning");
      if (viewport.hasPointerCapture(pointerId)) viewport.releasePointerCapture(pointerId);
      pointerId = null;
    };
    viewport.addEventListener("pointerup", stopPanning);
    viewport.addEventListener("pointercancel", stopPanning);
    viewport.addEventListener("scroll", () => {
      this.graphScroll = { left: viewport.scrollLeft, top: viewport.scrollTop };
    }, { passive: true });
    viewport.addEventListener("wheel", (event) => {
      event.preventDefault();
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      const factor = Math.exp(-delta * 0.0015);
      const nextZoom = Math.max(this.minGraphZoom(), Math.min(3, this.graphZoom * factor));
      if (Math.abs(nextZoom - this.graphZoom) < 0.001) return;
      this.zoomGraphAt(viewport, nextZoom, event.clientX, event.clientY);
    }, { passive: false });
  }

  zoomGraphAt(viewport, nextZoom, clientX, clientY) {
    const svg = viewport.querySelector(".chronology-graph-svg");
    if (!svg) return;
    const oldZoom = this.graphZoom;
    const bounds = viewport.getBoundingClientRect();
    const anchorX = clientX - bounds.left;
    const anchorY = clientY - bounds.top;
    const worldX = (viewport.scrollLeft + anchorX) / oldZoom;
    const worldY = (viewport.scrollTop + anchorY) / oldZoom;
    this.graphZoom = nextZoom;
    if (this.applyGraphCanvasSize) this.applyGraphCanvasSize(nextZoom);
    const zoomValue = this.containerEl.querySelector(".chronology-graph-zoom-value");
    if (zoomValue) zoomValue.textContent = `${Math.round(nextZoom * 100)}%`;
    requestAnimationFrame(() => {
      viewport.scrollLeft = worldX * nextZoom - anchorX;
      viewport.scrollTop = worldY * nextZoom - anchorY;
      this.graphScroll = { left: viewport.scrollLeft, top: viewport.scrollTop };
      if (this.updateAxisBar) this.updateAxisBar();
      if (this.updateGapLabels) this.updateGapLabels();
    });
  }

  makeButton(parent, icon, text, callback, extraClass = "", disabled = false) {
    const button = parent.createEl("button", { cls: `chronology-button ${extraClass}`.trim() });
    const iconHost = button.createSpan({ cls: "chronology-button-icon" });
    setIcon(iconHost, icon);
    button.createSpan({ text });
    button.disabled = disabled;
    button.addEventListener("click", callback);
    return button;
  }

  selectedEvent() {
    return this.selectedId && this.state ? this.state.events[this.selectedId] : null;
  }

  startGraphAction(action) {
    if (!this.selectedId) return;
    this.graphAction = action;
    this.graphSourceId = this.selectedId;
    this.render();
  }

  cancelGraphAction() {
    this.graphAction = null;
    this.graphSourceId = null;
    this.render();
  }

  minGraphZoom() {
    const viewport = this.contentEl.querySelector(".chronology-graph-viewport");
    const size = this.graphLayoutSize;
    if (!viewport || !size) return 0.25;
    const byHeight = viewport.clientHeight / size.height;
    const byWidth = viewport.clientWidth / size.width;
    return Math.max(0.05, Math.min(3, Math.max(byHeight, byWidth)));
  }

  changeGraphZoom(delta) {
    const floor = this.minGraphZoom();
    this.graphZoom = Math.max(floor, Math.min(3, Math.round((this.graphZoom + delta) * 20) / 20));
    this.render();
  }

  handleGraphTarget(targetId) {
    const sourceId = this.graphSourceId;
    const action = this.graphAction;
    if (!sourceId || !this.state.events[sourceId] || !this.state.events[targetId]) return this.cancelGraphAction();
    if (sourceId === targetId) {
      new Notice("Выберите другое событие.");
      return;
    }
    const source = this.state.events[sourceId];
    if (action === "parent") {
      if (wouldCreateCycle(this.state, sourceId, targetId)) {
        new Notice("Так получится циклическая матрёшка.");
        return;
      }
      source.parentId = targetId;
      this.graphAction = null;
      this.graphSourceId = null;
      this.selectedId = sourceId;
      this.setDirty(true);
      this.render();
      return;
    }
    new RelationTypeModal(this.app, (type) => {
      if (!(source.relations || []).some((relation) => relation.to === targetId && relation.type === type)) {
        source.relations.push({ to: targetId, type, behavior: "warn" });
        this.setDirty(true);
      }
      this.graphAction = null;
      this.graphSourceId = null;
      this.selectedId = sourceId;
      this.render();
    }).open();
  }

  familyIdsFor(event) {
    if (!event) return new Set();
    const rootId = event.parentId || event.id;
    return new Set([rootId, ...descendantsOf(this.state, rootId)]);
  }

  renderSelectionSummary(container) {
    const event = this.selectedEvent();
    if (!event) {
      container.createSpan({ text: "Событие не выбрано" });
      return;
    }
    container.createSpan({ cls: "chronology-selection-title", text: `${event.date} — ${event.title}` });
    if (event.parentId && this.state.events[event.parentId]) {
      const parent = this.state.events[event.parentId];
      const parentLink = container.createEl("button", { text: `часть: ${parent.title}`, cls: "chronology-text-action" });
      parentLink.addEventListener("click", () => this.selectAndReveal(parent.id));
    }
    const children = descendantsOf(this.state, event.id);
    if (children.length > 0) container.createSpan({ cls: "chronology-summary-muted", text: `частей: ${children.length}` });
    const relations = event.relations || [];
    for (const relation of relations) {
      const target = this.state.events[relation.to];
      if (!target) continue;
      const link = container.createEl("button", { text: `${relationLabel(relation.type)}: ${target.title}`, cls: "chronology-text-action" });
      link.addEventListener("click", () => this.selectAndReveal(target.id));
    }
  }

  renderEventRow(tbody, event, options = {}) {
    const { depth = 0, hasChildren = false, collapsed = false } = options;
    const row = tbody.createEl("tr", { cls: "chronology-event-row" });
    row.dataset.eventId = event.id;
    if (event.id === this.selectedId) row.addClass("is-selected");
    if (depth > 0) {
      row.addClass("is-nested");
      row.style.setProperty("--nest-depth", String(depth));
    }
    const selectedFamily = this.familyIdsFor(this.selectedEvent());
    if (selectedFamily.has(event.id)) row.addClass("is-family");
    const warnings = this.state.warnings[event.id] || [];
    if (warnings.length > 0) row.addClass("has-warning");

    row.setAttr("data-event-id", event.id);
    const structureCell = row.createEl("td", { cls: "chronology-structure-cell" });
    const controls = structureCell.createDiv({ cls: "chronology-structure-controls" });
    if (depth > 0) controls.createSpan({ cls: "chronology-nest-indent", attr: { style: `width: ${depth * 18}px` } });
    const selectBox = controls.createEl("input", { type: "checkbox", cls: "chronology-copy-checkbox" });
    selectBox.checked = this.copySelection.has(event.id);
    if (selectBox.checked) row.addClass("is-copy-selected");
    selectBox.setAttr("title", "Выделить для копирования (Shift — диапазон)");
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
    if (hasChildren) {
      const toggle = controls.createEl("button", { text: collapsed ? "▸" : "▾", cls: "chronology-marker chronology-collapse-toggle" });
      toggle.setAttr("title", collapsed ? "Развернуть части" : "Свернуть части");
      toggle.addEventListener("click", (clickEvent) => {
        clickEvent.stopPropagation();
        this.toggleCollapse(event.id);
      });
    }
    this.renderDragHandle(controls, row, event);
    if (this.tableStructureOrder) this.renderStructureMarker(structureCell, event, selectedFamily);
    const dateCell = row.createEl("td", { cls: "chronology-date-td" });
    const regionCell = row.createEl("td");
    const titleCell = row.createEl("td");
    const descriptionCell = row.createEl("td");
    this.makeDateInput(dateCell, event);
    this.renderRegionCell(regionCell, event);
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
      detailCell.setAttr("colspan", "5");
      const box = detailCell.createDiv({ cls: "chronology-warning-box" });
      const formal = warnings.filter(isFormalWarning);
      const review = warnings.filter((warning) => !isFormalWarning(warning));
      if (formal.length > 0) {
        box.createEl("strong", { text: "Нарушения" });
        const list = box.createEl("ul");
        for (const warning of formal) list.createEl("li", { text: warningText(warning) });
      }
      if (review.length > 0) {
        box.createEl("strong", { text: "Нужно перечитать" });
        const list = box.createEl("ul");
        for (const warning of review) list.createEl("li", { text: warningText(warning) });
      }
      const clear = box.createEl("button", { text: "Считать проверенным", cls: "chronology-button" });
      clear.addEventListener("click", async () => {
        delete this.state.warnings[event.id];
        await this.plugin.writeState(this.sourcePath, this.state);
        this.render();
      });
    }
  }

  renderDragHandle(cell, row, event) {
    const handle = cell.createEl("span", { text: "⠿", cls: "chronology-drag-handle" });
    handle.setAttr("draggable", "true");
    handle.setAttr("title", "Перетащить событие");
    handle.addEventListener("dragstart", (dragEvent) => {
      this.draggedEventId = event.id;
      dragEvent.dataTransfer.effectAllowed = "move";
      dragEvent.dataTransfer.setData("text/plain", event.id);
      row.addClass("is-dragging-row");
    });
    handle.addEventListener("dragend", () => {
      this.draggedEventId = null;
      row.removeClass("is-dragging-row");
      for (const candidate of this.containerEl.querySelectorAll(".chronology-event-row")) {
        candidate.removeClass("is-drop-before", "is-drop-after");
      }
    });
    row.addEventListener("dragover", (dragEvent) => {
      const sourceId = this.draggedEventId;
      if (!sourceId || sourceId === event.id) return;
      dragEvent.preventDefault();
      dragEvent.dataTransfer.dropEffect = "move";
      const before = dragEvent.clientY < row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
      row.toggleClass("is-drop-before", before);
      row.toggleClass("is-drop-after", !before);
    });
    row.addEventListener("dragleave", () => row.removeClass("is-drop-before", "is-drop-after"));
    row.addEventListener("drop", (dragEvent) => {
      dragEvent.preventDefault();
      const sourceId = this.draggedEventId || dragEvent.dataTransfer.getData("text/plain");
      if (!sourceId || sourceId === event.id || !this.state.events[sourceId]) return;
      const before = dragEvent.clientY < row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
      this.moveEventRelative(sourceId, event.id, before);
    });
  }

  renderStructureMarker(cell, event, selectedFamily) {
    const children = this.state.order.filter((id) => this.state.events[id] && this.state.events[id].parentId === event.id);
    let text = "";
    let label = "";
    if (children.length > 0) {
      text = "◆";
      label = `Крупный процесс: ${children.length} частей`;
    } else if (event.parentId) {
      const siblings = this.state.order.filter((id) => this.state.events[id] && this.state.events[id].parentId === event.parentId);
      text = siblings[siblings.length - 1] === event.id ? "└●" : "├●";
      label = `Часть: ${this.state.events[event.parentId] ? this.state.events[event.parentId].title : "неизвестный процесс"}`;
    } else if ((event.relations || []).length > 0) {
      text = "◇";
      label = "Есть внешние связи";
    }
    if (text) {
      const marker = cell.createEl("button", { text, cls: "chronology-marker" });
      marker.setAttr("aria-label", label);
      marker.setAttr("title", label);
      marker.addEventListener("click", () => this.selectAndReveal(event.id));
    }
    if ((this.state.warnings[event.id] || []).length > 0) {
      const warning = cell.createEl("button", { text: "⚠", cls: "chronology-marker chronology-warning-marker" });
      warning.setAttr("aria-label", "Требует проверки");
      warning.addEventListener("click", () => this.selectAndReveal(event.id));
    }
  }

  makeDateInput(cell, event) {
    const cals = this.state.calendars || [];
    const activeId = this.state.activeCalendar;
    const activeCal = cals.find((c) => c.id === activeId);

    const getEraInfo = (absYear) => {
      if (!activeCal) return { eraYear: String(absYear), eraKey: "", suffix: "" };
      const fwd = (activeCal.forwardEras || []).slice().sort((a, b) => b.startYear - a.startYear);
      for (let i = 0; i < fwd.length; i += 1) {
        if (absYear >= fwd[i].startYear) {
          const ey = absYear - fwd[i].startYear + (activeCal.zeroYear ? 0 : 1);
          return { eraYear: String(ey), eraKey: `fwd-${(activeCal.forwardEras || []).indexOf(fwd[i])}`, suffix: fwd[i].suffix };
        }
      }
      if (activeCal.backwardEra && fwd.length > 0) {
        const pivot = Math.min(...fwd.map((e) => e.startYear));
        const ey = activeCal.zeroYear ? pivot - absYear - 1 : pivot - absYear;
        return { eraYear: String(ey), eraKey: "back", suffix: activeCal.backwardEra.suffix };
      }
      return { eraYear: String(absYear), eraKey: "", suffix: "" };
    };

    const toAbsolute = (num, eraKey) => {
      if (!activeCal || !eraKey) return num;
      if (eraKey === "back" && activeCal.backwardEra) {
        const pivot = Math.min(...(activeCal.forwardEras || []).map((e) => e.startYear));
        return activeCal.zeroYear ? pivot - num - 1 : pivot - num;
      }
      const match = eraKey.match(/^fwd-(\d+)$/);
      if (match) {
        const era = (activeCal.forwardEras || [])[parseInt(match[1], 10)];
        if (era) return era.startYear + num - (activeCal.zeroYear ? 0 : 1);
      }
      return num;
    };

    const interval = parseInterval(event.date);
    const isRange = interval && interval.start !== interval.end;
    let rangeMode = isRange;

    const buildRow = (absYear, labelText) => {
      const row = cell.createDiv({ cls: "chronology-date-row" });
      const modeBadge = document.createElement("input");
      modeBadge.type = "text";
      modeBadge.className = "chronology-date-mode-btn";
      modeBadge.readOnly = true;
      modeBadge.value = labelText || "•";
      modeBadge.setAttribute("title", "Клик = переключить точная/период");
      modeBadge.addEventListener("click", (e) => {
        e.stopImmediatePropagation();
        rangeMode = !rangeMode;
        if (!rangeMode) {
          const abs = parseInterval(event.date);
          if (abs) event.date = String(abs.start);
          this.setDirty(true);
        }
        rebuild();
      });
      row.appendChild(modeBadge);
      const info = getEraInfo(absYear);
      const currentKey = { value: info.eraKey };
      const numInput = row.createEl("input", { type: "text", cls: "chronology-date-number" });
      numInput.value = info.eraYear;
      numInput.addEventListener("keydown", (ke) => { if (ke.key === "Enter") { ke.preventDefault(); numInput.blur(); } });
      if (activeCal) {
        const eraInput = row.createEl("input", { type: "text", cls: "chronology-date-era-input" });
        eraInput.readOnly = true;
        eraInput.value = info.suffix || "";
        const eraDropdown = cell.createDiv({ cls: "chronology-date-era-dropdown" });
        eraInput.addEventListener("click", (e) => {
          e.stopImmediatePropagation();
          eraDropdown.empty();
          const makeItem = (text, key) => {
            const item = eraDropdown.createDiv({ cls: "chronology-date-era-item" });
            if (currentKey.value === key) item.addClass("is-active");
            item.textContent = text;
            item.addEventListener("click", (me) => {
              me.stopImmediatePropagation();
              currentKey.value = key;
              eraInput.value = text;
              eraDropdown.removeClass("is-open");
              saveAll();
            });
          };
          if (activeCal.backwardEra) makeItem(activeCal.backwardEra.suffix, "back");
          for (let ei = 0; ei < (activeCal.forwardEras || []).length; ei += 1) {
            makeItem(activeCal.forwardEras[ei].suffix, `fwd-${ei}`);
          }
          eraDropdown.toggleClass("is-open", !eraDropdown.hasClass("is-open"));
        });
      }
      return { numInput, getAbsolute: () => {
        const num = parseInt(numInput.value, 10);
        return Number.isFinite(num) ? toAbsolute(num, currentKey.value) : null;
      }};
    };

    let startRow = null;
    let endRow = null;

    const saveAll = () => {
      if (!startRow) return;
      const raw = startRow.numInput.value.trim();
      if (!rangeMode && raw.match(/^\d+\s*[-\u2013\u2014]\s*\d+$/)) {
        const parts = raw.split(/[-\u2013\u2014]/).map((p) => parseInt(p.trim(), 10));
        if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          event.date = `${Math.min(parts[0], parts[1])}-${Math.max(parts[0], parts[1])}`;
          rangeMode = true;
          this.setDirty(true);
          if (this.repositionByDate(event.id)) {
            this.render();
            return;
          }
          rebuild();
          return;
        }
      }
      const s = startRow.getAbsolute();
      if (s === null) return;
      if (rangeMode && endRow) {
        const e = endRow.getAbsolute();
        if (e !== null && e !== s) {
          event.date = `${Math.min(s, e)}-${Math.max(s, e)}`;
        } else {
          event.date = String(s);
        }
      } else {
        event.date = String(s);
      }
      this.setDirty(true);
      if (this.repositionByDate(event.id)) this.render();
    };

    const rebuild = () => {
      cell.empty();
      const currentInterval = parseInterval(event.date);
      const startAbs = currentInterval ? currentInterval.start : 0;
      const endAbs = currentInterval ? currentInterval.end : startAbs;
      startRow = buildRow(startAbs, rangeMode ? "от" : "");
      startRow.numInput.addEventListener("blur", saveAll);

      if (rangeMode) {
        endRow = buildRow(endAbs, "до");
        endRow.numInput.addEventListener("blur", saveAll);
      } else {
        endRow = null;
      }
    };
    rebuild();
  }
  
  renderRegionCell(cell, event) {
    cell.addClass("chronology-region-cell");
    cell.empty();
    const wrap = cell.createDiv({ cls: "chronology-region-cell-wrap" });
    const names = splitRegionCell(event.region);
    const setNames = (next) => {
      event.region = joinRegionCell(next);
      this.setDirty(true);
      this.renderRegionCell(cell, event);
    };
    for (const name of names) {
      const record = (this.state.regions || []).find((region) => region.name === name);
      const linked = !!(record && record.notePath);
      const chip = wrap.createDiv({ cls: `chronology-region-chip is-small${linked ? " is-linked" : ""}` });
      const chipName = chip.createSpan({ cls: "chronology-region-chip-name", text: name });
      if (linked) {
        chipName.setAttr("title", `Открыть ${record.notePath}`);
        chipName.addEventListener("click", (clickEvent) => {
          clickEvent.stopPropagation();
          this.openRegionNote(name, clickEvent.ctrlKey || clickEvent.metaKey);
        });
        chipName.addEventListener("mouseover", (mouseEvent) => {
          this.app.workspace.trigger("hover-link", {
            event: mouseEvent,
            source: VIEW_TYPE,
            hoverParent: this,
            targetEl: chipName,
            linktext: record.notePath,
            sourcePath: this.sourcePath || ""
          });
        });
      }
      const remove = chip.createSpan({ cls: "chronology-region-chip-remove", text: "×" });
      remove.setAttr("title", "Убрать регион");
      remove.addEventListener("click", () => setNames(names.filter((item) => item !== name)));
    }
    const add = wrap.createSpan({ cls: "chronology-region-add", text: "+" });
    add.setAttr("title", "Добавить регион");
    add.addEventListener("click", () => this.openRegionPicker(wrap, event, names, setNames));
  }

  openRegionPicker(wrap, event, names, setNames) {
    for (const open of document.querySelectorAll(".chronology-region-picker")) open.remove();
    const picker = wrap.createDiv({ cls: "chronology-region-picker" });
    const input = picker.createEl("input", { type: "text", cls: "chronology-region-picker-input", attr: { placeholder: "Регион" } });
    const list = picker.createDiv({ cls: "chronology-region-picker-list" });
    const pick = (name) => {
      picker.remove();
      if (!names.includes(name)) setNames([...names, name]);
    };
    const renderList = () => {
      list.empty();
      const query = input.value.trim().toLowerCase();
      const items = (this.state.regions || [])
        .map((region) => region.name)
        .filter((name) => !names.includes(name) && name.toLowerCase().includes(query))
        .sort((a, b) => a.localeCompare(b, "ru"));
      for (const name of items) {
        const item = list.createDiv({ cls: "chronology-region-picker-item", text: name });
        item.addEventListener("mousedown", (mouseEvent) => {
          mouseEvent.preventDefault();
          pick(name);
        });
      }
      if (items.length === 0) list.createDiv({ cls: "chronology-region-picker-empty", text: "Ничего не найдено" });
    };
    renderList();
    const footer = picker.createDiv({ cls: "chronology-region-picker-footer" });
    const addNew = footer.createSpan({ cls: "chronology-region-picker-add", text: "Добавить регион…" });
    addNew.addEventListener("mousedown", (mouseEvent) => {
      mouseEvent.preventDefault();
      picker.remove();
      const before = new Set((this.state.regions || []).map((region) => region.name));
      new RegionGraphModal(this.app, this.state, this.plugin, this.sourcePath, () => {
        const created = (this.state.regions || []).map((region) => region.name).filter((name) => !before.has(name));
        if (created.length === 1 && !names.includes(created[0])) setNames([...names, created[0]]);
        else this.render();
      }).open();
    });
    input.addEventListener("input", renderList);
    input.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key === "Escape") {
        picker.remove();
        return;
      }
      if (keyEvent.key === "Enter") {
        keyEvent.preventDefault();
        const first = list.querySelector(".chronology-region-picker-item");
        if (first) pick(first.textContent);
      }
    });
    input.addEventListener("blur", () => window.setTimeout(() => picker.remove(), 150));
    input.focus();
  }

  makeInput(cell, event, field, multiline, description = false, datalistId = null) {
    const element = multiline
      ? cell.createEl("textarea", { cls: description ? "chronology-cell-input chronology-description-input" : "chronology-cell-input" })
      : cell.createEl("input", { type: "text", cls: "chronology-cell-input" });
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
        if (keyEvent.key === "Enter" && !keyEvent.shiftKey) { keyEvent.preventDefault(); fallback.blur(); }
      });
      element.remove();
      return;
    }
    element.value = editorText(event[field]);
    const initialValue = event[field];
    if (element instanceof HTMLTextAreaElement) this.resizeTextarea(element);
    element.addEventListener("input", () => {
      event[field] = storageText(element.value);
      this.setDirty(true);
      if (element instanceof HTMLTextAreaElement) this.resizeTextarea(element);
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

  resizeTextarea(textarea) {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 38), 360)}px`;
  }

  setDirty(value) {
    this.dirty = value;
    if (this.saveButtonEl) {
      this.saveButtonEl.classList.toggle("is-dirty", value);
    }
  }

  moveEventRelative(sourceId, targetId, before) {
    const order = this.state.order.filter((id) => id !== sourceId);
    const targetIndex = order.indexOf(targetId);
    if (targetIndex < 0) return;
    order.splice(targetIndex + (before ? 0 : 1), 0, sourceId);
    this.state.order = order;
    this.selectedId = sourceId;
    this.setDirty(true);
    this.render();
    requestAnimationFrame(() => {
      const moved = this.containerEl.querySelector(`[data-event-id="${sourceId}"]`);
      if (moved) moved.scrollIntoView({ block: "center" });
    });
  }

  repositionEventByDate(id) {
    const event = this.state.events[id];
    if (!event) return;
    const value = chronologySortValue(event);
    const order = this.state.order.filter((candidate) => candidate !== id);
    let insertAt = order.findIndex((candidate) => chronologySortValue(this.state.events[candidate]) > value);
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

  addEvent() {
    const existing = new Set(Object.keys(this.state.events));
    const generated = makeId(existing, existing.size + 1);
    const event = {
      id: generated.id,
      line: -1,
      date: "0000",
      region: "",
      title: "Новое событие",
      description: "",
      parentId: null,
      relations: []
    };
    this.state.events[event.id] = event;
    this.state.order.push(event.id);
    this.selectedId = event.id;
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
        addWarning(this.state, candidate.id, `Удалён родительский процесс: ${event.title}`);
      }
      const hadRelation = (candidate.relations || []).some((relation) => relation.to === id);
      if (hadRelation) {
        candidate.relations = candidate.relations.filter((relation) => relation.to !== id);
        addWarning(this.state, candidate.id, `Удалено связанное событие: ${event.title}`);
      }
    }
    if (parentId) addWarning(this.state, parentId, `Удалено вложенное событие: ${event.title}`);
    delete this.state.events[id];
    delete this.state.warnings[id];
    delete this.graphPositions[id];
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
            new Notice("Заметка правилась вне редактора: рабочие данные сохранены, таблица в заметке не перезаписана.");
            return;
          }
          this.render();
          new SimpleConfirmModal(
            this.app,
            "Заметка правилась вне редактора",
            "Таблица в заметке отличается от того, что редактор видел при загрузке. Перезаписать заметку данными редактора? Внешние правки строк пропадут. Отмена оставит заметку как есть, и тогда её правки можно забрать кнопкой «Взять из заметки».",
            "Перезаписать",
            () => this.save({ force: true })
          ).open();
          return;
        }
      }
    }
    const changedIds = this.changedIds();
    propagateImpact(this.state, changedIds);
    validateTemporalRules(this.state);
    const ordered = this.state.order.map((id) => this.state.events[id]);
    await this.plugin.resolveDataPath(this.sourcePath, { create: true });
    const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
    const currentMarkdown = file ? await this.app.vault.read(file) : "";
    let updatedMarkdown = "";
    let publishError = null;
    try {
      updatedMarkdown = publishChronologyMarkdown(currentMarkdown, ordered, this.plugin.getColumns(), regionLinkMap(this.state));
    } catch (error) {
      publishError = error;
    }
    const linkMap = regionLinkMap(this.state);
    for (const event of ordered) {
      event.rawLine = serializeRow(event, linkMap);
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
      new Notice(`Рабочие данные сохранены, но Markdown не опубликован: ${publishError.message}`);
    } else {
      new Notice(`Хронология сохранена и опубликована. Изменено событий: ${changedIds.length}.`);
    }
  }

  chooseParent() {
    const event = this.selectedEvent();
    if (!event) return;
    const choices = this.state.order
      .map((id) => this.state.events[id])
      .filter((candidate) => candidate.id !== event.id && !wouldCreateCycle(this.state, event.id, candidate.id));
    new EventSuggestModal(this.app, choices, (parent) => {
      event.parentId = parent.id;
      this.setDirty(true);
      this.render();
      this.selectAndReveal(event.id);
    }, "Выберите крупный процесс…").open();
  }

  clearParent() {
    const event = this.selectedEvent();
    if (!event || !event.parentId) return;
    event.parentId = null;
    this.setDirty(true);
    this.render();
    this.selectAndReveal(event.id);
  }

  connectEvent() {
    const event = this.selectedEvent();
    if (!event) return;
    const choices = this.state.order.map((id) => this.state.events[id]).filter((candidate) => candidate.id !== event.id);
    new EventSuggestModal(this.app, choices, (target) => {
      new RelationTypeModal(this.app, (type) => {
        if (!(event.relations || []).some((relation) => relation.to === target.id && relation.type === type)) {
          event.relations.push({ to: target.id, type, behavior: "warn" });
          this.setDirty(true);
          this.render();
          this.selectAndReveal(event.id);
        }
      }).open();
    }, "Выберите связанное событие…").open();
  }

  removeEdge(edge) {
    if (edge.type === "part") {
      const child = this.state.events[edge.to];
      if (child && child.parentId === edge.from) {
        child.parentId = null;
        this.setDirty(true);
        new Notice(`«${child.title}» убрано из процесса`);
        this.render();
      }
      return;
    }
    const source = this.state.events[edge.from];
    if (!source) return;
    source.relations = (source.relations || []).filter((r) => !(r.to === edge.to && r.type === edge.type));
    this.setDirty(true);
    new Notice("Связь удалена");
    this.render();
  }

  createRelationBetween(fromId, toId) {
    const source = this.state.events[fromId];
    const target = this.state.events[toId];
    if (!source || !target) return;
    new RelationTypeModal(this.app, (type) => {
      if (type === "part") {
        if (wouldCreateCycle(this.state, fromId, toId)) {
          new Notice("Циклическая матрёшка.");
          return;
        }
        source.parentId = toId;
        this.setDirty(true);
        new Notice(`«${source.title}» теперь часть «${target.title}»`);
        this.render();
        return;
      }
      if ((source.relations || []).some((r) => r.to === toId && r.type === type)) {
        new Notice("Такая связь уже есть");
        return;
      }
      source.relations = [...(source.relations || []), { to: toId, type, behavior: "warn" }];
      this.setDirty(true);
      new Notice(`Связь: ${source.title} — ${relationLabel(type)} → ${target.title}`);
      this.render();
    }).open();
  }

  goToEvent(id) {
    if (!this.state.events[id]) return;
    this.selectedId = id;
    if (this.displayMode === "graph") {
      const visible = collectGraphNodeIds(this.state, this.selectedId, this.graphScope, this.graphDepth);
      if (!visible.includes(id)) this.graphScope = "all";
      this.graphEditorOpen = true;
      this.render();
      requestAnimationFrame(() => {
        const viewport = this.containerEl.querySelector(".chronology-graph-viewport");
        const pos = this.graphPositions[id];
        if (viewport && pos) {
          viewport.scrollLeft = pos.x * this.graphZoom - viewport.clientWidth / 2;
          viewport.scrollTop = pos.y * this.graphZoom - viewport.clientHeight / 2;
          if (this.updateAxisBar) this.updateAxisBar();
        }
      });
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
    else new Notice("Событие не найдено.");
  }

  jumpToNextWarning() {
    const warningIds = this.state.order.filter((id) => (this.state.warnings[id] || []).length > 0);
    if (warningIds.length === 0) return;
    const currentIndex = warningIds.indexOf(this.selectedId);
    const nextId = warningIds[(currentIndex + 1) % warningIds.length];
    this.selectAndReveal(nextId);
  }
}

module.exports = class EridaChronologyEditorPlugin extends Plugin {
  async onload() {
    const data = (await this.loadData()) || {};
    this.store = { version: 3, chronologies: {}, ...data };
    this.idCache = new Map();
    this.writeChain = Promise.resolve();
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (this.idCache.has(oldPath)) {
        this.idCache.set(file.path, this.idCache.get(oldPath));
        this.idCache.delete(oldPath);
      }
    }));
    this.settings = { ...DEFAULT_SETTINGS, ...(this.store.settings || {}) };
    this.registerView(VIEW_TYPE, (leaf) => new ChronologyEditorView(leaf, this));

    this.addSettingTab(new ChronologySettingsTab(this.app, this));
    this.addRibbonIcon("table-properties", "Открыть редактор хронологии", () => this.openEditor());
    this.registerEvent(
      this.app.workspace.on("file-open", async (file) => {
        if (!file || !file.path.endsWith(".md")) return;
        if (this.suppressAutoSwitch === file.path) {
          this.suppressAutoSwitch = null;
          return;
        }
        const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!mdView || mdView.file !== file) return;
        const leaf = mdView.leaf;
        try {
          const content = await this.app.vault.cachedRead(file);
          const isChronology = content.includes(CHRONOLOGY_BLOCK_START)
            || parseChronology(content, this.getColumns()).events.length > 0;
          if (isChronology) {
            await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { sourcePath: file.path } });
          }
        } catch (ignore) {}
      })
    );
    this.addCommand({ id: "open-full-editor", name: "Открыть полноценный редактор", callback: () => this.openEditor() });
    this.addCommand({ id: "create-chronology", name: "Создать новую хронологию", callback: () => this.createNewChronology() });
    this.addCommand({ id: "cleanup-orphans", name: "Очистить осиротевшие данные", callback: () => this.cleanupOrphanedData() });
    this.addCommand({
      id: "save-full-editor",
      name: "Сохранить открытую хронологию",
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
      date: this.settings.columnDate || "Дата",
      region: this.settings.columnRegion || "Регион",
      event: this.settings.columnEvent || "Событие",
      description: this.settings.columnDescription || "Описание"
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
    const line = block[1]
      .split(/\r?\n/)
      .find((row) => row.trim().startsWith(`${FRONTMATTER_ID_KEY}:`));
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
      await this.app.vault.modify(file, `---\n${FRONTMATTER_ID_KEY}: ${id}\n---\n${content}`);
    }
    this.idCache.set(file.path, id);
  }

  async adoptLegacyData(legacyPath, targetPath) {
    const adapter = this.app.vault.adapter;
    if (legacyPath === targetPath) return;
    if (await adapter.exists(targetPath)) return;
    if (!(await adapter.exists(legacyPath))) return;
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
    const ids = new Set();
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
    if (!(await adapter.exists(path))) return null;
    try {
      const state = JSON.parse(await adapter.read(path));
      const migrated = [
        migrateRelationTypesV2(state),
        migrateWarningObjectsV3(state),
        migrateRegionListV4(state)
      ].some(Boolean);
      if (migrated) {
        state.updatedAt = new Date().toISOString();
        await adapter.write(path, JSON.stringify(state, null, 2));
      }
      return state;
    } catch (error) {
      console.error("Erida chronology: cannot read data store", error);
      new Notice(`Не удалось прочитать ${path}. Markdown не импортирован повторно.`);
      throw error;
    }
  }

  writeState(path, state) {
    const run = () => this.writeStateNow(path, state);
    const next = (this.writeChain || Promise.resolve()).then(run, run);
    this.writeChain = next.catch(() => {});
    return next;
  }

  async writeStateNow(path, state) {
    state.sourcePath = path;
    state.exportPath = path;
    state.updatedAt = new Date().toISOString();
    const dataPath = await this.resolveDataPath(path, { create: true });
    const dir = dataPath.substring(0, dataPath.lastIndexOf("/"));
    const adapter = this.app.vault.adapter;
    if (dir && !(await adapter.exists(dir))) await adapter.mkdir(dir);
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

  findSourcePath() {
    if (this.settings.sourceFilePath && this.app.vault.getAbstractFileByPath(this.settings.sourceFilePath)) {
      return this.settings.sourceFilePath;
    }
    const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (markdownView && markdownView.file && parseChronology(markdownView.editor.getValue(), this.getColumns()).events.length > 0) {
      return markdownView.file.path;
    }
    if (this.store.lastSourcePath && this.app.vault.getAbstractFileByPath(this.store.lastSourcePath)) {
      return this.store.lastSourcePath;
    }
    return "";
  }

  async cleanupOrphanedData() {
    const dir = DATA_DIR;
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(dir))) {
      new Notice("Папка данных не найдена.");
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
      new Notice("Осиротевших файлов не найдено.");
      return;
    }
    new ConfirmDeleteModal(this.app,
      { title: `Осиротевшие данные: ${orphans.length}`, date: "", region: "" },
      0,
      async () => {
        for (const orphan of orphans) {
          await adapter.remove(orphan.path);
        }
        new Notice(`Удалено файлов: ${orphans.length}`);
      }
    ).open();
  }

  async createNewChronology() {
    new CreateChronologyModal(this.app, async (filename) => {
      const path = filename.endsWith(".md") ? filename : `${filename}.md`;
      if (this.app.vault.getAbstractFileByPath(path)) {
        new Notice(`Файл ${path} уже существует.`);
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
        `| 0 |  | Новое событие |  |`,
        CHRONOLOGY_BLOCK_END,
        ""
      ].join("\n");
      const dir = path.includes("/") ? path.substring(0, path.lastIndexOf("/")) : "";
      if (dir) {
        try { await this.app.vault.createFolder(dir); } catch (ignore) {}
      }
      await this.app.vault.create(path, content);
      this.settings.sourceFilePath = path;
      await this.saveSettings();
      new Notice(`Хронология создана: ${path}`);
      await this.openEditor();
    }).open();
  }

  async openEditor() {
    const sourcePath = this.findSourcePath();
    if (!sourcePath) {
      new Notice("Файл хронологии не указан. Откройте настройки плагина или откройте Markdown-файл с таблицей хронологии.");
      return;
    }
    if (!this.settings.sourceFilePath) {
      this.settings.sourceFilePath = sourcePath;
      await this.saveSettings();
    }
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) leaf = this.app.workspace.getLeaf(true);
    await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { sourcePath } });
    this.app.workspace.revealLeaf(leaf);
  }
};

class NoteSuggestModal extends FuzzySuggestModal {
  constructor(app, onChoose) {
    super(app);
    this.onChoose = onChoose;
    this.setPlaceholder("Выберите заметку…");
  }
  getItems() { return this.app.vault.getMarkdownFiles(); }
  getItemText(file) { return file.path; }
  onChooseItem(file) { this.onChoose(file); }
}

class RegionGraphModal extends Modal {
  constructor(app, state, plugin, sourcePath, onSave) {
    super(app);
    this.state = state;
    this.plugin = plugin;
    this.sourcePath = sourcePath;
    this.onSave = onSave;
    this.tab = "list";
  }

  onOpen() {
    this.modalEl.style.width = "680px";
    if (!this.state.regionGraph) this.state.regionGraph = {};
    if (!this.state.regionNodePositions) this.state.regionNodePositions = {};
    if (!Array.isArray(this.state.regions)) this.state.regions = [];
    syncRegionsFromEvents(this.state);
    this.contentEl.createEl("h3", { text: "Регионы" });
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
        cls: `chronology-button${this.tab === key ? " is-active" : ""}`
      });
      button.setAttr("aria-pressed", String(this.tab === key));
      button.addEventListener("click", () => {
        this.tab = key;
        this.renderTabs();
        this.renderBody();
      });
    };
    tab("Список", "list");
    tab("Соседство", "graph");
  }

  renderBody() {
    this.bodyEl.empty();
    if (this.tab === "list") this.renderListTab(this.bodyEl);
    else this.renderGraphTab(this.bodyEl);
  }

  sortedRegions() {
    return [...this.state.regions].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }

  renderListTab(host) {
    const list = host.createDiv({ cls: "chronology-region-list" });
    const regions = this.sortedRegions();
    if (regions.length === 0) {
      list.createEl("p", { text: "Регионов пока нет. Добавьте первый или впишите его в событие." });
    }
    for (const region of regions) {
      const row = list.createDiv({ cls: "chronology-region-row" });

      const chip = row.createDiv({ cls: "chronology-region-chip" });
      const nameEl = chip.createSpan({ cls: "chronology-region-chip-name", text: region.name });
      nameEl.setAttr("title", "Нажмите, чтобы переименовать");

      const commitName = async (next) => {
        const trimmed = String(next || "").trim();
        if (trimmed === region.name) return false;
        const error = validateRegionName(this.state, trimmed, region.id);
        if (error) {
          new Notice(error);
          return false;
        }
        const touched = renameRegionEverywhere(this.state, region.name, trimmed);
        await this.persist();
        new Notice(`Переименовано. Затронуто событий: ${touched}.`);
        this.renderBody();
        return true;
      };

      nameEl.addEventListener("click", () => {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "chronology-region-chip-input";
        input.value = region.name;
        nameEl.replaceWith(input);
        input.focus();
        input.select();
        let done = false;
        const finish = async (save) => {
          if (done) return;
          done = true;
          if (save && await commitName(input.value)) return;
          this.renderBody();
        };
        input.addEventListener("blur", () => finish(true));
        input.addEventListener("keydown", (keyEvent) => {
          if (keyEvent.key === "Enter") finish(true);
          if (keyEvent.key === "Escape") finish(false);
        });
      });

      const count = countRegionEvents(this.state, region.name);
      row.createSpan({ cls: "chronology-region-count", text: count === 1 ? "1 событие" : `${count} событий` });

      const noteWrap = row.createDiv({ cls: "chronology-region-note" });
      const noteButton = noteWrap.createSpan({
        cls: `chronology-region-note-link${region.notePath ? " is-linked" : ""}`,
        text: region.notePath ? region.notePath.split("/").pop().replace(/\.md$/i, "") : "привязать заметку"
      });
      const bindNote = () => {
        new NoteSuggestModal(this.app, async (file) => {
          region.notePath = file.path;
          await this.persist();
          this.renderBody();
        }).open();
      };
      noteButton.setAttr("title", region.notePath || "Привязать заметку");
      noteButton.addEventListener("click", () => {
        if (!region.notePath) {
          bindNote();
          return;
        }
        this.close();
        this.app.workspace.openLinkText(region.notePath, this.sourcePath || "", false);
      });
      if (region.notePath) {
        const rebind = noteWrap.createSpan({ cls: "chronology-region-rebind", text: "…" });
        rebind.setAttr("title", "Сменить заметку");
        rebind.addEventListener("click", bindNote);
        const clearNote = noteWrap.createSpan({ cls: "chronology-region-unlink", text: "×" });
        clearNote.setAttr("title", "Отвязать заметку");
        clearNote.addEventListener("click", async () => {
          region.notePath = "";
          await this.persist();
          this.renderBody();
        });
      }

      const remove = chip.createEl("button", { cls: "chronology-region-chip-remove", text: "×" });
      remove.setAttr("title", "Удалить регион");
      remove.addEventListener("click", () => {
        const doRemove = async () => {
          const touched = removeRegionEverywhere(this.state, region.name);
          await this.persist();
          new Notice(`Регион удалён. Затронуто событий: ${touched}.`);
          this.renderBody();
        };
        if (count === 0) {
          doRemove();
          return;
        }
        new SimpleConfirmModal(
          this.app,
          `Удалить регион «${region.name}»?`,
          `Он стоит в ${count} событиях и будет из них убран, а его связи в соседстве пропадут.`,
          "Удалить",
          doRemove
        ).open();
      });
    }

    const actions = host.createDiv({ cls: "chronology-modal-actions" });
    const add = actions.createEl("button", { cls: "chronology-button", text: "Добавить регион" });
    add.addEventListener("click", async () => {
      let name = "Новый регион";
      let index = 2;
      while (this.state.regions.some((r) => r.name === name)) {
        name = `Новый регион ${index}`;
        index += 1;
      }
      this.state.regions.push({ id: makeRegionId(this.state.regions), name, notePath: "" });
      await this.persist();
      this.renderBody();
      for (const nameEl of this.bodyEl.querySelectorAll(".chronology-region-chip-name")) {
        if (nameEl.textContent === name) {
          nameEl.click();
          break;
        }
      }
    });
    const close = actions.createEl("button", { cls: "chronology-button", text: "Закрыть" });
    close.addEventListener("click", () => {
      this.close();
      this.onSave();
    });
  }

  renderGraphTab(host) {
    const regions = this.sortedRegions().map((region) => region.name);
    const graph = this.state.regionGraph;
    const positions = this.state.regionNodePositions;

    const W = 640, H = 460;
    const cols = Math.max(1, Math.ceil(Math.sqrt(regions.length)));
    for (let i = 0; i < regions.length; i += 1) {
      if (!positions[regions[i]]) {
        positions[regions[i]] = {
          x: 80 + (i % cols) * (W - 160) / Math.max(1, cols - 1),
          y: 60 + Math.floor(i / cols) * 70
        };
      }
    }

    host.createEl("p", { text: "Alt+тяни между регионами = связь. Ctrl+клик по линии = удалить. Тяни узел = переместить." });

    const svgNS = "http://www.w3.org/2000/svg";
    const svgEl = (tag, attrs) => {
      const el = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
      return el;
    };

    const svg = svgEl("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: "border:1px solid var(--background-modifier-border);border-radius:6px;background:var(--background-secondary);cursor:default" });
    host.appendChild(svg);

    const edgeLayer = svgEl("g");
    const nodeLayer = svgEl("g");
    svg.appendChild(edgeLayer);
    svg.appendChild(nodeLayer);

    let linkLine = null;

    const redraw = () => {
      edgeLayer.innerHTML = "";
      const drawn = new Set();
      for (const [a, neighbors] of Object.entries(graph)) {
        for (const b of neighbors) {
          const key = [a, b].sort().join("|");
          if (drawn.has(key) || !positions[a] || !positions[b]) continue;
          drawn.add(key);
          const line = svgEl("line", { x1: positions[a].x, y1: positions[a].y, x2: positions[b].x, y2: positions[b].y, stroke: "var(--interactive-accent)", "stroke-width": 2, "stroke-opacity": 0.5 });
          edgeLayer.appendChild(line);
          const hit = svgEl("line", { x1: positions[a].x, y1: positions[a].y, x2: positions[b].x, y2: positions[b].y, stroke: "transparent", "stroke-width": 14, cursor: "pointer" });
          hit.addEventListener("pointerdown", (pe) => {
            if (!pe.ctrlKey && !pe.metaKey) return;
            pe.stopPropagation();
            graph[a] = (graph[a] || []).filter((x) => x !== b);
            graph[b] = (graph[b] || []).filter((x) => x !== a);
            redraw();
            this.persist();
          });
          edgeLayer.appendChild(hit);
        }
      }
    };

    for (const region of regions) {
      const g = svgEl("g", { transform: `translate(${positions[region].x} ${positions[region].y})`, cursor: "grab", "data-region": region });
      const eventCount = countRegionEvents(this.state, region);
      const r = Math.max(12, Math.min(28, 8 + eventCount * 1.5));
      g.appendChild(svgEl("circle", { cx: 0, cy: 0, r, fill: "var(--background-modifier-border)", stroke: "var(--text-muted)", "stroke-width": 1.5 }));
      const label = svgEl("text", { x: 0, y: r + 14, "text-anchor": "middle", fill: "var(--text-normal)", "font-size": "11px", "font-family": "var(--font-interface)", "pointer-events": "none" });
      label.textContent = region;
      g.appendChild(label);

      let dragging = null;
      let altDrag = false;
      let moved = false;
      g.addEventListener("pointerdown", (pe) => {
        if (pe.button !== 0) return;
        pe.stopPropagation();
        dragging = pe.pointerId;
        altDrag = pe.altKey;
        moved = false;
        g.setPointerCapture(dragging);
        if (altDrag) {
          linkLine = svgEl("line", { x1: positions[region].x, y1: positions[region].y, x2: positions[region].x, y2: positions[region].y, stroke: "var(--interactive-accent)", "stroke-width": 2, "stroke-dasharray": "4 3" });
          svg.appendChild(linkLine);
        }
      });
      g.addEventListener("pointermove", (pe) => {
        if (pe.pointerId !== dragging) return;
        const pt = svg.createSVGPoint();
        pt.x = pe.clientX;
        pt.y = pe.clientY;
        const m = svg.getScreenCTM();
        if (!m) return;
        const local = pt.matrixTransform(m.inverse());
        if (altDrag && linkLine) {
          linkLine.setAttribute("x2", local.x);
          linkLine.setAttribute("y2", local.y);
        } else {
          moved = true;
          positions[region].x = Math.max(30, Math.min(W - 30, local.x));
          positions[region].y = Math.max(20, Math.min(H - 30, local.y));
          g.setAttribute("transform", `translate(${positions[region].x} ${positions[region].y})`);
          redraw();
        }
      });
      const stopDrag = (pe) => {
        if (pe.pointerId !== dragging) return;
        if (g.hasPointerCapture(dragging)) g.releasePointerCapture(dragging);
        if (altDrag && linkLine) {
          linkLine.remove();
          linkLine = null;
          const targetEl = document.elementFromPoint(pe.clientX, pe.clientY);
          const targetG = targetEl ? targetEl.closest("g[data-region]") : null;
          const target = targetG ? targetG.getAttribute("data-region") : null;
          if (target && target !== region && positions[target]) {
            if (!graph[region]) graph[region] = [];
            if (!graph[target]) graph[target] = [];
            if (!graph[region].includes(target)) {
              graph[region].push(target);
              graph[target].push(region);
            }
            redraw();
            this.persist();
          }
          altDrag = false;
        } else if (moved) {
          this.persist();
        }
        dragging = null;
      };
      g.addEventListener("pointerup", stopDrag);
      g.addEventListener("pointercancel", stopDrag);
      nodeLayer.appendChild(g);
    }
    redraw();

    const actions = host.createDiv({ cls: "chronology-modal-actions" });
    actions.createEl("button", { text: "Сбросить связи", cls: "chronology-button" }).addEventListener("click", async () => {
      this.state.regionGraph = {};
      await this.persist();
      this.renderBody();
    });
    actions.createEl("button", { text: "Закрыть", cls: "chronology-button" }).addEventListener("click", () => {
      this.close();
      this.onSave();
    });
  }

  onClose() { this.contentEl.empty(); }
}

class CalendarEditorModal extends Modal {
  constructor(app, state, plugin, sourcePath, onSave) {
    super(app);
    this.state = state;
    this.plugin = plugin;
    this.sourcePath = sourcePath;
    this.onSave = onSave;
  }
  onOpen() {
    if (!this.state.calendars) this.state.calendars = [];
    this.contentEl.createEl("h3", { text: "Календари" });
    this.listEl = this.contentEl.createDiv();
    this.renderList();
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    actions.createEl("button", { text: "+ Календарь", cls: "chronology-button" }).addEventListener("click", () => {
      this.state.calendars.push({
        id: "cal-" + Date.now(),
        name: "Новый календарь",
        zeroYear: false,
        backwardEra: null,
        forwardEras: [{ name: "Новая эра", suffix: "н.э.", startYear: 1 }]
      });
      this.renderList();
    });
    actions.createEl("button", { text: "Сохранить", cls: "chronology-button" }).addEventListener("click", async () => {
      const problems = this.state.calendars.flatMap(eraOrderProblems);
      if (problems.length > 0) {
        new Notice(`Эры идут не по возрастанию, сохранение отменено.\n${problems.join("\n")}`);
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
      nameInput.addEventListener("input", () => { cal.name = nameInput.value; });
      const removeBtn = head.createEl("button", { text: "×", cls: "chronology-editor-remove" });
      removeBtn.addEventListener("click", () => {
        this.state.calendars = this.state.calendars.filter((c) => c.id !== cal.id);
        if (this.state.activeCalendar === cal.id) this.state.activeCalendar = null;
        this.renderList();
      });

      const zeroRow = card.createDiv({ cls: "chronology-calendar-option" });
      const zeroCb = zeroRow.createEl("input", { type: "checkbox" });
      zeroCb.checked = !!cal.zeroYear;
      zeroCb.addEventListener("change", () => { cal.zeroYear = zeroCb.checked; });
      zeroRow.createEl("label", { text: "Эры начинаются с нулевого года" });

      card.createEl("div", { text: "Обратная эра (необязательно)", cls: "chronology-calendar-section-label" });
      if (cal.backwardEra) {
        const bRow = card.createDiv({ cls: "chronology-calendar-era-row" });
        const bName = bRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: cal.backwardEra.name || "" });
        bName.placeholder = "Название";
        bName.addEventListener("input", () => { cal.backwardEra.name = bName.value; });
        const bSuf = bRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: cal.backwardEra.suffix || "" });
        bSuf.placeholder = "Суффикс";
        bSuf.style.width = "80px";
        bSuf.addEventListener("input", () => { cal.backwardEra.suffix = bSuf.value; });
        bRow.createEl("button", { text: "×", cls: "chronology-editor-remove" }).addEventListener("click", () => {
          cal.backwardEra = null;
          this.renderList();
        });
      } else {
        card.createEl("button", { text: "+ Обратная эра", cls: "chronology-button" }).addEventListener("click", () => {
          cal.backwardEra = { name: "До эпохи", suffix: "до э." };
          this.renderList();
        });
      }

      card.createEl("div", { text: "Прямые эры", cls: "chronology-calendar-section-label" });
      for (let ei = 0; ei < (cal.forwardEras || []).length; ei += 1) {
        const era = cal.forwardEras[ei];
        const next = cal.forwardEras[ei + 1];
        const span = next ? (next.startYear || 0) - (era.startYear || 0) : null;
        const broken = span !== null && span <= 0;
        const eRow = card.createDiv({ cls: `chronology-calendar-era-row${broken ? " is-conflict" : ""}` });
        const handle = eRow.createSpan({ cls: "chronology-drag-handle chronology-era-drag", text: "⠿" });
        handle.setAttr("draggable", "true");
        handle.setAttr("title", "Перетащить эру");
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
        eName.placeholder = "Название";
        eName.addEventListener("input", () => { era.name = eName.value; });
        const eSuf = eRow.createEl("input", { type: "text", cls: "chronology-cell-input", value: era.suffix || "" });
        eSuf.placeholder = "Суффикс";
        eSuf.style.width = "80px";
        eSuf.addEventListener("input", () => { era.suffix = eSuf.value; });
        const eStart = eRow.createEl("input", { type: "number", cls: "chronology-cell-input", value: String(era.startYear || 0) });
        eStart.placeholder = "Начало";
        eStart.style.width = "80px";
        eStart.addEventListener("input", () => { era.startYear = parseInt(eStart.value, 10) || 0; });
        eStart.addEventListener("blur", () => this.renderList());
        const lengthEl = eRow.createSpan({ cls: `chronology-era-length${broken ? " is-conflict" : ""}` });
        if (span !== null) lengthEl.setText(broken ? "конфликт дат" : `${span} ${yearsWord(span)}`);
        eRow.createEl("button", { text: "×", cls: "chronology-editor-remove" }).addEventListener("click", () => {
          cal.forwardEras.splice(ei, 1);
          this.renderList();
        });
      }
      card.createEl("button", { text: "+ Эра", cls: "chronology-button" }).addEventListener("click", () => {
        if (!cal.forwardEras) cal.forwardEras = [];
        const lastEnd = cal.forwardEras.length > 0 ? cal.forwardEras[cal.forwardEras.length - 1].startYear + 500 : 1;
        cal.forwardEras.push({ name: "Новая эра", suffix: "э.", startYear: lastEnd });
        this.renderList();
      });
    }
    if (this.state.calendars.length === 0) {
      this.listEl.createEl("p", { text: "Нет календарей. Даты отображаются как абсолютные числа.", cls: "setting-item-description" });
    }
  }
  onClose() { this.contentEl.empty(); }
}

class SimpleConfirmModal extends Modal {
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
    actions.createEl("button", { text: "Отмена", cls: "chronology-button" }).addEventListener("click", () => this.close());
    actions.createEl("button", { text: this.confirmText, cls: "chronology-button" }).addEventListener("click", () => { this.close(); this.onConfirm(); });
  }
  onClose() { this.contentEl.empty(); }
}

class CreateChronologyModal extends Modal {
  constructor(app, onConfirm) {
    super(app);
    this.onConfirm = onConfirm;
  }
  onOpen() {
    this.contentEl.createEl("h3", { text: "Создать хронологию" });
    this.contentEl.createEl("p", { text: "Укажите путь к новому Markdown-файлу внутри vault." });
    const input = this.contentEl.createEl("input", { type: "text", value: "Chronology.md" });
    input.style.width = "100%";
    input.style.marginBottom = "12px";
    input.addClass("chronology-cell-input");
    const actions = this.contentEl.createDiv({ cls: "chronology-modal-actions" });
    const cancel = actions.createEl("button", { text: "Отмена", cls: "chronology-button" });
    cancel.addEventListener("click", () => this.close());
    const create = actions.createEl("button", { text: "Создать", cls: "chronology-button" });
    create.addEventListener("click", () => {
      const val = input.value.trim();
      if (val) { this.close(); this.onConfirm(val); }
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { const val = input.value.trim(); if (val) { this.close(); this.onConfirm(val); } }
    });
    setTimeout(() => input.select(), 50);
  }
  onClose() { this.contentEl.empty(); }
}

class ChronologySettingsTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "FritzMylo's Chronology" });

    containerEl.createEl("h3", { text: "Колонки таблицы" });
    containerEl.createEl("p", { text: "Имена заголовков в Markdown-таблице. Парсер ищет именно эти слова.", cls: "setting-item-description" });
    const colField = (label, key) => {
      new Setting(containerEl).setName(label).addText((text) => {
        text.setValue(this.plugin.settings[key]).onChange(async (value) => {
          this.plugin.settings[key] = value.trim() || DEFAULT_SETTINGS[key];
          await this.plugin.saveSettings();
        });
      });
    };
    new Setting(containerEl)
      .setName("Сжимать пустые промежутки длиннее, лет")
      .setDesc("Годы без событий свыше этого числа заменяются разломом с подписью. 0 — не сжимать.")
      .addText((text) => {
        text.setValue(String(this.plugin.settings.graphGapYears ?? 100)).onChange(async (value) => {
          const parsed = parseInt(value, 10);
          this.plugin.settings.graphGapYears = Number.isFinite(parsed) && parsed >= 0 ? parsed : 100;
          await this.plugin.saveSettings();
        });
      });

    colField("Дата", "columnDate");
    colField("Регион", "columnRegion");
    colField("Событие", "columnEvent");
    colField("Описание", "columnDescription");

    containerEl.createEl("p", {
      text: `Данные хранятся в папке .chronology (скрыта в проводнике).`,
      cls: "setting-item-description"
    });
  }
}
