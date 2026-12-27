export const normalizedTag = tag => tag.replace(/^#/, '').toLocaleLowerCase();

export function compileSearch(filter, mode) {
 const terms = [...new Set(filter.toLocaleLowerCase().split(',').map(s => s.trim()).filter(Boolean))];
 const names = mode === 'tag' ? [] : terms.filter(term => !term.startsWith('#'));
 const tags = mode === 'name' ? [] : terms.map(normalizedTag);
 const matchesTag = tag => tags.some(term => tag.includes(term));
 return {
  matchesTag,
  matches(node) {
   if (!terms.length) return true;
   if (names.length) {
    const name = node.name.toLocaleLowerCase();
    if (names.some(term => name.includes(term))) return true;
   }
   return tags.length > 0 && node.tags.some(tag => matchesTag(normalizedTag(tag)));
  },
  labels(node) {
   if (!terms.length) return node.tags.slice(0, 2);
   return tags.length ? node.tags.filter(tag => matchesTag(normalizedTag(tag))) : [];
  }
 };
}

// Preserve original sidebar labels while grouping links case-insensitively.
export function indexTags(nodes, search, pinned) {
 const counts = new Map(), groups = new Map();
 for (const node of nodes) {
  const seen = new Set();
  for (const label of new Set(node.tags)) {
   counts.set(label, (counts.get(label) || 0) + 1);
   const tag = normalizedTag(label);
   if (seen.has(tag)) continue;
   seen.add(tag);
   if (!pinned.has(tag) && !search.matchesTag(tag)) continue;
   if (!groups.has(tag)) groups.set(tag, []);
   groups.get(tag).push(node);
  }
 }
 return {counts, groups};
}

function pairsFor(groups) {
 const pairs = [], byStart = new Map();
 for (const [tag, members] of groups) {
  for (let i = 0; i < members.length; i++) {
   for (let j = i + 1; j < members.length; j++) {
    let a = members[i], b = members[j];
    if (a.id > b.id) [a, b] = [b, a];
    if (!byStart.has(a)) byStart.set(a, new Map());
    const ends = byStart.get(a);
    if (!ends.has(b)) {
     const pair = {a, b, tags: []};
     ends.set(b, pair);
     pairs.push(pair);
    }
    ends.get(b).tags.push(tag);
   }
  }
 }
 return pairs;
}

function coordinates({a, b, offset}) {
 if (!offset) return {x1:a.x, y1:a.y, x2:b.x, y2:b.y};
 const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
 const dx = -(b.y - a.y) / distance * offset;
 const dy = (b.x - a.x) / distance * offset;
 return {x1:a.x + dx, y1:a.y + dy, x2:b.x + dx, y2:b.y + dy};
}

// Keep references only for the lifetime of this render. Each link has two SVG
// lines (outline and stroke) and is reachable from either endpoint.
export function renderEdges(svg, groups, color, escape) {
 const incident = new Map(), markup = [], links = [];
 for (const {a, b, tags} of pairsFor(groups)) {
  for (let i = 0; i < tags.length; i++) {
   const tag = tags[i];
   const link = {a, b, offset:(i - (tags.length - 1) / 2) * 6};
   const {x1, y1, x2, y2} = coordinates(link);
   const attrs = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
   markup.push(`<line class="edge-outline" ${attrs}/><line data-edge-tag="${escape(tag)}" ${attrs} style="stroke:${color(tag)}"/>`);
   links.push(link);
   for (const node of [a,b]) {
    if (!incident.has(node.id)) incident.set(node.id, []);
    incident.get(node.id).push(link);
   }
  }
 }
 svg.innerHTML = markup.join('');
 const lines = svg.children;
 links.forEach((link, i) => {
  link.outline = lines[2*i];
  link.stroke = lines[2*i+1];
 });
 return id => {
  for (const link of incident.get(id) || []) {
   const coords = coordinates(link);
   for (const key in coords) {
    link.outline.setAttribute(key, coords[key]);
    link.stroke.setAttribute(key, coords[key]);
   }
  }
 };
}
