import type { ExcalidrawElementSkeleton } from "../types.js";
import type {
  ComponentDiagramAST,
  ComponentContainer,
  ComponentNode,
  ComponentRelationType,
} from "../parser/types.js";
import type { DiagramTheme } from "../theme/types.js";
import { createRect, createText, createArrow, createEllipse } from "../elements.js";
import { layoutGraph, type Box, type LayoutNode } from "@drawhaus/helpers";
import { arrangeContainers, bundleRelations, relationPaths } from "./containers.js";

// ── Layout constants ────────────────────────────────────────────

const CHAR_WIDTH = 9.5;
const LINE_HEIGHT = 22;
const PADDING_X = 20;
const PADDING_Y = 12;
const MIN_WIDTH = 130;
const MIN_HEIGHT = 36;
const INTERFACE_SIZE = 20;
const EMPTY_CONTAINER_HEIGHT = 60;

// ── Public API ──────────────────────────────────────────────────

export function mapComponentDiagram(
  ast: ComponentDiagramAST,
  theme: DiagramTheme,
): ExcalidrawElementSkeleton[] {
  const skeletons: ExcalidrawElementSkeleton[] = [];

  // An interface with the name of a component gets an id that no name can have.
  const components = new Map(ast.components.map((c) => [keyOf(c), c]));
  const interfaces = new Set(ast.interfaces.map(keyOf));
  const isShared = (name: string) => {
    const component = components.get(name);
    return interfaces.has(name) && component && (!component.implicit || component.isComponent);
  };
  const idOfInterface = (name: string) => (isShared(name) ? `"]()${name}` : name);
  const relations = ast.relations.map((relation) => {
    const { left, right, interfaceEnds = [] } = relation;
    return {
      ...relation,
      left: interfaceEnds.includes("left") ? idOfInterface(left) : left,
      right: interfaceEnds.includes("right") ? idOfInterface(right) : right,
    };
  });

  // What the layout places: components and interfaces, by the name that relations use
  const items = new Map<string, { name: string; isInterface: boolean }>();
  for (const [key, { name }] of components) items.set(key, { name, isInterface: false });
  for (const one of ast.interfaces) {
    const id = idOfInterface(keyOf(one));
    if (!items.get(id)?.isInterface) items.set(id, { name: one.name, isInterface: true });
  }
  // A name that is only in a relation, without brackets, can be the one of a container.
  for (const container of ast.containers.flatMap(withNested)) {
    const name = keyOf(container);
    const component = components.get(name);
    if (component?.implicit && !component.isComponent && !interfaces.has(name)) items.delete(name);
  }

  const first = new Set<unknown>([...ast.components, ...ast.interfaces]);
  const containers = arrangeContainers<ComponentContainer>(
    ast.containers,
    {
      keyOf,
      nestedOf: (container) => container.childContainers,
      childrenOf: (container) => [
        ...ownChildren(container).map((child) => ({
          name: keyOf(child),
          implicit: child.implicit,
          isRepeated: !first.has(child) || Boolean(items.get(keyOf(child))?.isInterface),
        })),
        ...container.interfaces.map((child) => ({
          name: idOfInterface(keyOf(child)),
          isRepeated: !first.has(child),
        })),
      ],
    },
    new Set(items.keys()),
  );

  // Measure nodes
  const nodeDimensions = new Map<string, { width: number; height: number }>();
  for (const [id, { name, isInterface }] of items) {
    const width = name.length * CHAR_WIDTH;
    nodeDimensions.set(
      id,
      isInterface
        ? { width: Math.max(width, INTERFACE_SIZE), height: INTERFACE_SIZE + LINE_HEIGHT }
        : { width: Math.max(width + PADDING_X * 2, MIN_WIDTH), height: MIN_HEIGHT },
    );
  }

  // Build layout graph
  const layoutNodes: LayoutNode[] = [...items.keys()].map((id) => ({
    id,
    ...nodeDimensions.get(id)!,
  }));
  for (const { id, item } of containers.empty) {
    const width = Math.max(titleOf(item).length * CHAR_WIDTH + PADDING_X * 2, MIN_WIDTH);
    layoutNodes.push({ id, width, height: EMPTY_CONTAINER_HEIGHT });
  }

  const bundles = bundleRelations(relations, containers);
  const edges = bundles.flatMap(({ edge }) => edge ?? []);

  const layout = layoutGraph(layoutNodes, edges, "TB", 60, 80, containers.parents);

  const elementIds = new Map<string, string>();
  const boxes = new Map<string, Box>(layout.nodes);

  // Render containers first (as background rectangles)
  for (const container of containers.all) {
    const box = layout.nodes.get(container.id)!;
    const els = renderContainer(container.item, box, theme);
    skeletons.push(...els);
    const key = keyOf(container.item);
    if (containers.byName.get(key) === container) {
      boxes.set(key, box);
      elementIds.set(key, els[0].id!);
    }
  }

  // Render each component/interface

  for (const [id, { name, isInterface }] of items) {
    const pos = layout.nodes.get(id);
    if (!pos) continue;

    if (isInterface) {
      const x = pos.x + (pos.width - INTERFACE_SIZE) / 2;
      const el = createEllipse({
        x,
        y: pos.y,
        width: INTERFACE_SIZE,
        height: INTERFACE_SIZE,
        backgroundColor: theme.componentInterface.fill,
        strokeColor: theme.componentInterface.stroke,
      });
      elementIds.set(id, el.id!);
      // An arrow from below ends under the name, not in it.
      boxes.set(id, { x, y: pos.y, width: INTERFACE_SIZE, height: pos.height });
      skeletons.push(el);

      skeletons.push(
        createText({
          x: x + INTERFACE_SIZE / 2,
          y: pos.y + INTERFACE_SIZE + 4,
          text: name,
          fontSize: theme.memberText.fontSize,
          color: theme.memberText.color,
          textAlign: "center",
        }),
      );
    } else {
      const dim = nodeDimensions.get(id)!;

      const rect = createRect({
        x: pos.x,
        y: pos.y,
        width: dim.width,
        height: dim.height,
        backgroundColor: theme.component.fill,
        strokeColor: theme.component.stroke,
        strokeStyle: theme.component.strokeStyle,
        roundness: 4,
      });
      elementIds.set(id, rect.id!);
      skeletons.push(rect);

      skeletons.push(
        createText({
          x: pos.x + dim.width / 2,
          y: pos.y + PADDING_Y,
          text: name,
          fontSize: theme.headerText.fontSize,
          color: theme.headerText.color,
          textAlign: "center",
        }),
      );
    }
  }

  // Render relations
  const paths = relationPaths(relations, bundles, containers, layout, boxes);
  for (let i = 0; i < relations.length; i++) {
    const rel = relations[i];
    const points = paths[i];
    if (points.length === 0) continue;

    const { strokeStyle, isDependency } = getArrowStyle(rel.relationType);
    const arrowTheme = isDependency ? theme.dependencyArrow : theme.arrow;

    skeletons.push(
      createArrow({
        points,
        label: rel.label ?? undefined,
        endArrowhead: rel.relationType === "association" ? null : "arrow",
        strokeStyle,
        strokeColor: arrowTheme.stroke,
        strokeWidth: arrowTheme.strokeWidth,
        startId: elementIds.get(rel.left),
        endId: elementIds.get(rel.right),
      }),
    );
  }

  return skeletons;
}

// ── Container rendering ─────────────────────────────────────────

function renderContainer(
  container: ComponentContainer,
  { x, y, width, height }: Box,
  theme: DiagramTheme,
): ExcalidrawElementSkeleton[] {
  const skeletons: ExcalidrawElementSkeleton[] = [];

  // Container rectangle
  skeletons.push(
    createRect({
      x,
      y,
      width,
      height,
      backgroundColor: theme.componentContainer.fill,
      strokeColor: theme.componentContainer.stroke,
      strokeStyle: theme.componentContainer.strokeStyle,
    }),
  );

  // Container label with kind prefix
  skeletons.push(
    createText({
      x: x + PADDING_X,
      y: y + 6,
      text: titleOf(container),
      fontSize: theme.stereotypeText.fontSize,
      color: theme.stereotypeText.color,
      textAlign: "left",
    }),
  );

  return skeletons;
}

// ── Helpers ─────────────────────────────────────────────────────

function keyOf({ alias, name }: { alias: string | null; name: string }): string {
  return alias ?? name;
}

function withNested(container: ComponentContainer): ComponentContainer[] {
  return [container, ...container.childContainers.flatMap(withNested)];
}

/** The parser also lists in a container what is in the ones that it holds. */
function ownChildren({ children, childContainers }: ComponentContainer): ComponentNode[] {
  const nested = new Set(childContainers.flatMap((one) => one.children));
  return children.filter((child) => !nested.has(child));
}

function titleOf({ kind, name }: ComponentContainer): string {
  return kind === "rectangle" ? name : `«${kind}» ${name}`;
}

function getArrowStyle(relationType: ComponentRelationType): {
  strokeStyle: "solid" | "dashed";
  isDependency: boolean;
} {
  switch (relationType) {
    case "dependency":
      return { strokeStyle: "dashed", isDependency: true };
    case "directed":
    case "provided":
    case "required":
      return { strokeStyle: "solid", isDependency: false };
    case "association":
    default:
      return { strokeStyle: "solid", isDependency: false };
  }
}
