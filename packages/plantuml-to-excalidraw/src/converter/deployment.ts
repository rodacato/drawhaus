import type { ExcalidrawElementSkeleton } from "../types.js";
import type { DeploymentDiagramAST, DeploymentNode, DeploymentNodeKind } from "../parser/types.js";
import type { DiagramTheme, ShapeStyle } from "../theme/types.js";
import { createRect, createText, createArrow } from "../elements.js";
import { layoutGraph, type Box, type LayoutNode } from "@drawhaus/helpers";
import { arrangeContainers, bundleRelations, relationPaths } from "./containers.js";

// ── Layout constants ────────────────────────────────────────────

const CHAR_WIDTH = 9.5;
const PADDING_X = 20;
const PADDING_Y = 12;
const MIN_WIDTH = 120;
const MIN_HEIGHT = 36;
const STEREOTYPE_HEIGHT = 52;
const EMPTY_CONTAINER_HEIGHT = 60;

// ── Public API ──────────────────────────────────────────────────

export function mapDeploymentDiagram(
  ast: DeploymentDiagramAST,
  theme: DiagramTheme,
): ExcalidrawElementSkeleton[] {
  const skeletons: ExcalidrawElementSkeleton[] = [];

  // Flatten all leaf nodes for layout
  const leafNodes = new Map<string, DeploymentNode>();
  const containerNodes: DeploymentNode[] = [];

  for (const node of ast.nodes) {
    collectNodes(node, leafNodes, containerNodes);
  }

  // A node that a relation named before the container was declared
  for (const { name } of containerNodes) {
    const leaf = leafNodes.get(name);
    if (leaf?.implicit && !leaf.isComponent) leafNodes.delete(name);
  }
  const containers = arrangeContainers(
    ast.nodes.filter((node) => node.children.length > 0),
    {
      keyOf: (node) => node.name,
      nestedOf: (node) => node.children.filter((child) => child.children.length > 0),
      childrenOf: (node) =>
        node.children
          .filter((child) => child.children.length === 0)
          .map((child) => ({
            name: child.name,
            implicit: child.implicit,
            isRepeated: leafNodes.get(child.name) !== child,
          })),
    },
    new Set(leafNodes.keys()),
  );

  // Also ensure nodes from relations are in the leaf set
  for (const rel of ast.relations) {
    if (!leafNodes.has(rel.left) && !containers.byName.has(rel.left)) {
      leafNodes.set(rel.left, {
        kind: "node",
        name: rel.left,
        label: null,
        children: [],
      });
    }
    if (!leafNodes.has(rel.right) && !containers.byName.has(rel.right)) {
      leafNodes.set(rel.right, {
        kind: "node",
        name: rel.right,
        label: null,
        children: [],
      });
    }
  }

  // Measure nodes
  const nodeDimensions = new Map<string, { width: number; height: number }>();
  for (const [name, node] of leafNodes) {
    const displayName = node.label ?? name;
    const hasStereotype = getKindLabel(node.kind) !== null;
    const width = Math.max(displayName.length * CHAR_WIDTH + PADDING_X * 2, MIN_WIDTH);
    const height = hasStereotype ? STEREOTYPE_HEIGHT : MIN_HEIGHT;
    nodeDimensions.set(name, { width, height });
  }

  // Build layout
  const layoutNodes: LayoutNode[] = [...leafNodes.keys()].map((id) => ({
    id,
    ...nodeDimensions.get(id)!,
  }));
  for (const { id, item } of containers.empty) {
    const width = Math.max(titleOf(item).length * CHAR_WIDTH + PADDING_X * 2, MIN_WIDTH);
    layoutNodes.push({ id, width, height: EMPTY_CONTAINER_HEIGHT });
  }

  const bundles = bundleRelations(ast.relations, containers);
  const edges = bundles.flatMap(({ edge }) => edge ?? []);

  const layout = layoutGraph(layoutNodes, edges, "TB", 60, 80, containers.parents);

  const elementIds = new Map<string, string>();
  const boxes = new Map<string, Box>(layout.nodes);

  // Render containers (bottom to top: largest first)
  for (const container of containers.all) {
    const { name } = container.item;
    const box = layout.nodes.get(container.id)!;
    const els = renderContainer(container.item, box, theme);
    skeletons.push(...els);
    if (containers.byName.get(name) === container) {
      boxes.set(name, box);
      elementIds.set(name, els[0].id!);
    }
  }

  // Render leaf nodes

  for (const [name, node] of leafNodes) {
    const pos = layout.nodes.get(name);
    if (!pos) continue;

    const displayName = node.label ?? name;
    const dim = nodeDimensions.get(name)!;
    const style = getNodeStyle(node.kind, theme);

    const rect = createRect({
      x: pos.x,
      y: pos.y,
      width: dim.width,
      height: dim.height,
      backgroundColor: style.fill,
      strokeColor: style.stroke,
      strokeStyle: style.strokeStyle,
      roundness: 4,
    });
    elementIds.set(name, rect.id!);
    skeletons.push(rect);

    // Stereotype label above name if it's a special kind
    const kindLabel = getKindLabel(node.kind);
    if (kindLabel) {
      skeletons.push(
        createText({
          x: pos.x + dim.width / 2,
          y: pos.y + 8,
          text: `«${kindLabel}»`,
          fontSize: theme.stereotypeText.fontSize,
          color: theme.stereotypeText.color,
          textAlign: "center",
        }),
      );
      skeletons.push(
        createText({
          x: pos.x + dim.width / 2,
          y: pos.y + 28,
          text: displayName,
          fontSize: theme.headerText.fontSize,
          color: theme.headerText.color,
          textAlign: "center",
        }),
      );
    } else {
      skeletons.push(
        createText({
          x: pos.x + dim.width / 2,
          y: pos.y + PADDING_Y,
          text: displayName,
          fontSize: theme.headerText.fontSize,
          color: theme.headerText.color,
          textAlign: "center",
        }),
      );
    }
  }

  // Render relations
  const paths = relationPaths(ast.relations, bundles, containers, layout, boxes);
  for (let i = 0; i < ast.relations.length; i++) {
    const rel = ast.relations[i];
    const points = paths[i];
    if (points.length === 0) continue;

    const isDep = rel.relationType === "dependency";
    const arrowTheme = isDep ? theme.dependencyArrow : theme.arrow;

    skeletons.push(
      createArrow({
        points,
        label: rel.label ?? undefined,
        endArrowhead: rel.relationType === "association" ? null : "arrow",
        strokeStyle: isDep ? "dashed" : "solid",
        strokeColor: arrowTheme.stroke,
        strokeWidth: arrowTheme.strokeWidth,
        startId: elementIds.get(rel.left),
        endId: elementIds.get(rel.right),
      }),
    );
  }

  return skeletons;
}

// ── Node collection ─────────────────────────────────────────────

function collectNodes(
  node: DeploymentNode,
  leafNodes: Map<string, DeploymentNode>,
  containerNodes: DeploymentNode[],
): void {
  if (node.children.length > 0) {
    containerNodes.push(node);
    for (const child of node.children) {
      collectNodes(child, leafNodes, containerNodes);
    }
    return;
  }
  const known = leafNodes.get(node.name);
  if (!known || (known.implicit && !node.implicit)) leafNodes.set(node.name, node);
  else if (known.implicit && node.isComponent) known.isComponent = true;
}

// ── Container rendering ─────────────────────────────────────────

function renderContainer(
  container: DeploymentNode,
  { x, y, width, height }: Box,
  theme: DiagramTheme,
): ExcalidrawElementSkeleton[] {
  const skeletons: ExcalidrawElementSkeleton[] = [];

  skeletons.push(
    createRect({
      x,
      y,
      width,
      height,
      backgroundColor: theme.deploymentContainer.fill,
      strokeColor: theme.deploymentContainer.stroke,
      strokeStyle: theme.deploymentContainer.strokeStyle,
    }),
  );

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

function titleOf(container: DeploymentNode): string {
  const kindLabel = getKindLabel(container.kind);
  return `${kindLabel ? `«${kindLabel}» ` : ""}${container.label ?? container.name}`;
}

// ── Styling ─────────────────────────────────────────────────────

function getNodeStyle(kind: DeploymentNodeKind, theme: DiagramTheme): ShapeStyle {
  switch (kind) {
    case "database":
      return theme.deploymentDatabase;
    case "artifact":
    case "card":
    case "storage":
      return theme.deploymentArtifact;
    case "cloud":
    case "folder":
    case "frame":
    case "package":
    case "rectangle":
      return theme.deploymentContainer;
    default:
      return theme.deploymentNode;
  }
}

function getKindLabel(kind: DeploymentNodeKind): string | null {
  switch (kind) {
    case "artifact":
      return "artifact";
    case "cloud":
      return "cloud";
    case "database":
      return "database";
    case "folder":
      return "folder";
    case "frame":
      return "frame";
    case "queue":
      return "queue";
    case "stack":
      return "stack";
    case "storage":
      return "storage";
    case "card":
      return "card";
    case "agent":
      return "agent";
    case "person":
      return "person";
    case "node":
    case "component":
    case "package":
    case "rectangle":
    case "actor":
      return null;
  }
}
