// PlantUML Component Diagram PEG Grammar
{{
  function allInterfaces(container) {
    return [...container.interfaces, ...container.childContainers.flatMap(allInterfaces)];
  }
}}

Diagram
  = _ startuml? _ elements:ElementList _ enduml? _ {
      const components = [];
      const containers = [];
      const interfaces = [];
      const relations = [];
      const componentMap = new Map();

      function declare(key, c) {
        const known = componentMap.get(key);
        if (!known) {
          componentMap.set(key, c);
          components.push(c);
        } else if (known.implicit && !c.implicit) {
          componentMap.set(key, c);
          components[components.indexOf(known)] = c;
        }
      }

      function ensureComponent(name, isComponent) {
        if (!componentMap.has(name)) {
          const c = { name, alias: null, container: null, implicit: true };
          componentMap.set(name, c);
          components.push(c);
        }
        const known = componentMap.get(name);
        if (known.implicit && isComponent) known.isComponent = true;
      }
      function addRelation({ relation, bracketed }) {
        ensureComponent(relation.left, bracketed.left);
        ensureComponent(relation.right, bracketed.right);
        relations.push(relation);
      }

      for (const el of elements) {
        if (!el) continue;
        if (el.type === "component") {
          const c = el.value;
          declare(c.alias || c.name, c);
        } else if (el.type === "container") {
          containers.push(el.value);
          // Register children as components
          for (const child of el.value.children) {
            declare(child.alias || child.name, child);
          }
          interfaces.push(...allInterfaces(el.value));
          // Collect relations from inside containers
          el.relations.forEach(addRelation);
        } else if (el.type === "interface") {
          interfaces.push(el.value);
        } else if (el.type === "relation") {
          addRelation(el.value);
        }
      }

      return { type: "component", components, containers, interfaces, relations };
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
  / Container
  / InterfaceDecl
  / Relation
  / ComponentDecl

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

// --- Containers: package, node, cloud, database, folder, frame ---
Container
  = kind:ContainerKind __ name:ContainerName alias:ContainerAlias? _ "{" _ body:ContainerBody _ "}" {
      return {
        type: "container",
        relations: body.relations,
        value: {
          kind,
          name,
          alias,
          children: body.children,
          childContainers: body.childContainers,
          interfaces: body.interfaces
        }
      };
    }

ContainerKind
  = "package"   { return "package"; }
  / "node"      { return "node"; }
  / "cloud"     { return "cloud"; }
  / "database"  { return "database"; }
  / "folder"    { return "folder"; }
  / "frame"     { return "frame"; }
  / "rectangle" { return "rectangle"; }

ContainerName
  = QuotedString
  / Identifier

ContainerAlias
  = __ "as" __ alias:Identifier { return alias; }

ContainerBody
  = elements:(ContainerElement _)* {
      const parsed = elements.map(e => e[0]);
      const children = [];
      const childContainers = [];
      const interfaces = [];
      const relations = [];
      const childMap = new Map();
      function declareChild(key, c) {
        const known = childMap.get(key);
        if (!known) {
          childMap.set(key, c);
          children.push(c);
        } else if (known.implicit && !c.implicit) {
          childMap.set(key, c);
          children[children.indexOf(known)] = c;
        }
      }
      function ensureChild(name) {
        if (!childMap.has(name)) {
          const c = { name, alias: null, container: null, implicit: true };
          childMap.set(name, c);
          children.push(c);
        }
      }
      for (const el of parsed) {
        if (!el) continue;
        if (el.type === "component") {
          declareChild(el.value.alias || el.value.name, el.value);
        } else if (el.type === "container") {
          childContainers.push(el.value);
          for (const child of el.value.children) {
            declareChild(child.alias || child.name, child);
          }
          relations.push(...el.relations);
        } else if (el.type === "interface") {
          interfaces.push(el.value);
        } else if (el.type === "relation") {
          ensureChild(el.value.relation.left);
          ensureChild(el.value.relation.right);
          relations.push(el.value);
        }
      }
      return { children, childContainers, interfaces, relations };
    }

ContainerElement
  = Comment { return null; }
  / Container
  / InterfaceDecl
  / Relation
  / ComponentDecl

// --- Component declarations ---
ComponentDecl
  = "component" __ name:QuotedString __ "as" __ alias:Identifier {
      return {
        type: "component",
        value: { name, alias, container: null }
      };
    }
  / "component" __ name:Identifier {
      return {
        type: "component",
        value: { name, alias: null, container: null }
      };
    }
  / "[" name:$([^\]]+) "]" {
      return {
        type: "component",
        value: { name: name.trim(), alias: null, container: null }
      };
    }

// --- Interface declarations ---
InterfaceDecl
  = "interface" __ name:QuotedString __ "as" __ alias:Identifier {
      return {
        type: "interface",
        value: { name, alias }
      };
    }
  / "interface" __ name:Identifier {
      return {
        type: "interface",
        value: { name, alias: null }
      };
    }
  / "()" __ name:QuotedString __ "as" __ alias:Identifier {
      return {
        type: "interface",
        value: { name, alias }
      };
    }
  / "()" __ name:QuotedString {
      return {
        type: "interface",
        value: { name, alias: null }
      };
    }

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
            label: label || null,
            ...((left.isInterface || right.isInterface) && {
              interfaceEnds: [left.isInterface && "left", right.isInterface && "right"].filter(Boolean)
            })
          },
          bracketed: { left: left.isComponent, right: right.isComponent }
        }
      };
    }

RelationTarget
  = "[" name:$([^\]]+) "]" { return { name: name.trim(), isComponent: true }; }
  / "()" _ name:QuotedString { return { name, isComponent: false, isInterface: true }; }
  / name:Identifier { return { name, isComponent: false }; }

RelationArrow
  = "..>" { return "dependency"; }
  / "<.." { return "dependency"; }
  / "-->" { return "directed"; }
  / "<--" { return "directed"; }
  / "->" { return "directed"; }
  / "<-" { return "directed"; }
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
