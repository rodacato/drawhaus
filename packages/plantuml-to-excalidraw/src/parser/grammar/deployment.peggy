// PlantUML Deployment Diagram PEG Grammar

Diagram
  = _ startuml? _ elements:ElementList _ enduml? _ {
      const nodes = [];
      const relations = [];
      const nodeMap = new Map();

      function ensureNode(name, isComponent) {
        if (!nodeMap.has(name)) {
          const n = { kind: "node", name, label: null, children: [], implicit: true };
          nodeMap.set(name, n);
          nodes.push(n);
        }
        const known = nodeMap.get(name);
        if (known.implicit && isComponent) known.isComponent = true;
      }
      function addRelation({ relation, bracketed }) {
        ensureNode(relation.left, bracketed.left);
        ensureNode(relation.right, bracketed.right);
        relations.push(relation);
      }

      function registerNested(node) {
        const known = nodeMap.get(node.name);
        if (!known || (known.implicit && !node.implicit)) nodeMap.set(node.name, node);
        for (const child of node.children) {
          registerNested(child);
        }
      }

      for (const el of elements) {
        if (!el) continue;
        if (el.type === "node") {
          const known = nodeMap.get(el.value.name);
          if (!known || known.implicit) {
            nodeMap.set(el.value.name, el.value);
            // A relation outside of the containers can have named it before.
            const place = nodes.indexOf(known);
            nodes.splice(place < 0 ? nodes.length : place, place < 0 ? 0 : 1, el.value);
            // Register nested children so relations can find them
            for (const child of el.value.children) {
              registerNested(child);
            }
          } else {
            // Merge children into existing node
            const existing = known;
            if (el.value.children.length > 0 && existing.children.length === 0) {
              existing.kind = el.value.kind;
            }
            existing.children = [...existing.children, ...el.value.children];
            el.value.children.forEach(registerNested);
            if (el.value.label) existing.label = el.value.label;
          }
        } else if (el.type === "relation") {
          addRelation(el.value);
        }
        if (el.relations) el.relations.forEach(addRelation);
      }

      return { type: "deployment", nodes, relations };
    }

startuml = "@startuml" (!EOL .)* EOL
enduml   = "@enduml" (!EOL .)*

ElementList
  = elements:(Element _)* {
      return elements.map(e => e[0]);
    }

Element
  = Comment { return null; }
  / SkinParam { return null; }
  / HideDirective { return null; }
  / Relation
  / NodeDecl

// --- Comments ---
Comment
  = "'" (!EOL .)* EOL?
  / "/'" (!("'/") .)* "'/"

// --- Directives we ignore ---
SkinParam
  = "skinparam" __ (!("{" / EOL) .)* _ "{" (!"}" .)* "}"
  / "skinparam" __ (!EOL .)* EOL?

HideDirective
  = "hide" __ (!EOL .)* EOL?

// --- Node declarations ---
NodeDecl
  = kind:NodeKind __ label:QuotedString __ "as" __ name:Identifier _ "{" _ body:NodeBody _ "}" {
      return {
        type: "node",
        relations: body.relations,
        value: { kind, name, label, children: body.children }
      };
    }
  / kind:NodeKind __ label:QuotedString __ "as" __ name:Identifier {
      return {
        type: "node",
        value: { kind, name, label, children: [] }
      };
    }
  / kind:NodeKind __ name:NodeName _ "{" _ body:NodeBody _ "}" {
      return {
        type: "node",
        relations: body.relations,
        value: { kind, name, label: null, children: body.children }
      };
    }
  / kind:NodeKind __ name:NodeName {
      return {
        type: "node",
        value: { kind, name, label: null, children: [] }
      };
    }

NodeKind
  = "artifact"  { return "artifact"; }
  / "cloud"     { return "cloud"; }
  / "component" { return "component"; }
  / "database"  { return "database"; }
  / "folder"    { return "folder"; }
  / "frame"     { return "frame"; }
  / "node"      { return "node"; }
  / "package"   { return "package"; }
  / "queue"     { return "queue"; }
  / "rectangle" { return "rectangle"; }
  / "stack"     { return "stack"; }
  / "storage"   { return "storage"; }
  / "card"      { return "card"; }
  / "agent"     { return "agent"; }
  / "actor"     { return "actor"; }
  / "person"    { return "person"; }

NodeName
  = QuotedString
  / Identifier

NodeBody
  = elements:(NodeBodyElement _)* {
      const parsed = elements.map(e => e[0]);
      const children = [];
      const relations = [];
      const declared = new Set(parsed.filter((el) => el && el.type === "node").map((el) => el.value.name));
      const named = new Map();
      function nameChild(name, isComponent) {
        if (declared.has(name)) return;
        const child = named.get(name) ?? { kind: "node", name, label: null, children: [], implicit: true };
        if (isComponent) child.isComponent = true;
        named.set(name, child);
      }
      for (const el of parsed) {
        if (!el) continue;
        if (el.type === "node") {
          children.push(el.value);
          if (el.relations) relations.push(...el.relations);
        } else if (el.type === "relation") {
          const { relation, bracketed } = el.value;
          nameChild(relation.left, bracketed.left);
          nameChild(relation.right, bracketed.right);
          relations.push(el.value);
        }
      }
      return { children: [...children, ...named.values()], relations };
    }

NodeBodyElement
  = Comment { return null; }
  / Relation
  / NodeDecl

// --- Relations ---
Relation
  = left:RelationTarget _ arrow:RelationArrow _ right:RelationTarget label:RelationLabel? {
      return {
        type: "relation",
        value: {
          relation: {
            left: left.name,
            right: right.name,
            relationType: arrow,
            label: label || null
          },
          bracketed: { left: left.isComponent, right: right.isComponent }
        }
      };
    }

RelationTarget
  = "[" name:$([^\]]+) "]" { return { name: name.trim(), isComponent: true }; }
  / name:Identifier { return { name, isComponent: false }; }

RelationArrow
  = "..>" { return "dependency"; }
  / "<.." { return "dependency"; }
  / "-->" { return "directed"; }
  / "<--" { return "directed"; }
  / "->" { return "directed"; }
  / "<-" { return "directed"; }
  / "~~" { return "association"; }
  / ".." { return "dependency"; }
  / "--" { return "association"; }
  / "-" { return "association"; }

RelationLabel
  = _ ":" _ label:$([^\n\r]+) { return label.trim(); }

// --- Quoted string ---
QuotedString
  = '"' text:$([^"]*) '"' { return text; }

// --- Identifier ---
Identifier
  = $([A-Za-z_][A-Za-z0-9_]*)

// --- Whitespace ---
_  = [ \t\n\r]*
__ = [ \t]+
EOL = "\r\n" / "\n" / "\r"
