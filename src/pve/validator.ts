import type {
  OutputNodeParams,
  PVEConnection,
  PVEGraph,
  PVENode,
  PVEValidationIssue,
  PVEValidationResult,
} from '../types/pve';
import { getNodeDefinition, isPinStreamCompatible } from './nodeRegistry';

export function findTargetSinkNode(graph: PVEGraph): PVENode | null {
  if (graph.activeExportNodeId) {
    const explicit = graph.nodes.find((n) => n.id === graph.activeExportNodeId);
    if (explicit) return explicit;
  }
  const exportNode = graph.nodes.find((n) => n.type === 'export');
  if (exportNode) return exportNode;
  const outputNode = graph.nodes.find((n) => n.type === 'output');
  if (outputNode) return outputNode;
  return null;
}

export function collectUpstreamNodeIds(graph: PVEGraph, sinkNodeId: string): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [sinkNodeId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const c of graph.connections) {
      if (c.toNodeId === curr && !visited.has(c.fromNodeId)) {
        queue.push(c.fromNodeId);
      }
    }
  }
  return visited;
}

export function detectGraphCycleNodes(graph: PVEGraph): Set<string> {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const c of graph.connections) {
    if (!inDegree.has(c.fromNodeId) || !inDegree.has(c.toNodeId)) continue;
    adj.get(c.fromNodeId)!.push(c.toNodeId);
    inDegree.set(c.toNodeId, (inDegree.get(c.toNodeId) ?? 0) + 1);
  }
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const resolved = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    resolved.add(id);
    for (const nxt of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(nxt) ?? 0) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }
  const cycleNodes = new Set<string>();
  for (const n of graph.nodes) {
    if (!resolved.has(n.id)) cycleNodes.add(n.id);
  }
  return cycleNodes;
}

export function validatePVEGraph(graph: PVEGraph): PVEValidationResult {
  const issues: PVEValidationIssue[] = [];
  const nodeMap = new Map<string, PVENode>(graph.nodes.map((n) => [n.id, n]));
  const sinkNode = findTargetSinkNode(graph);
  const activeUpstream = sinkNode
    ? collectUpstreamNodeIds(graph, sinkNode.id)
    : new Set<string>();

  // 1. Validate connections (dangling endpoints, pin type mismatch, duplicate single input)
  const singleInputWireMap = new Map<string, PVEConnection[]>();
  for (const conn of graph.connections) {
    const fromNode = nodeMap.get(conn.fromNodeId);
    const toNode = nodeMap.get(conn.toNodeId);
    if (!fromNode || !toNode) {
      issues.push({
        id: `val_dangling_${conn.id}`,
        severity: 'error',
        code: 'DANGLING_ENDPOINT',
        message: `Connection "${conn.id}" references a missing source or target node.`,
        connectionId: conn.id,
      });
      continue;
    }

    const fromPin = fromNode.outputs.find((p) => p.id === conn.fromPinId);
    const toPin = toNode.inputs.find((p) => p.id === conn.toPinId);
    if (!fromPin || !toPin) {
      issues.push({
        id: `val_dangling_pin_${conn.id}`,
        severity: 'error',
        code: 'DANGLING_ENDPOINT',
        message: `Connection from "${fromNode.title}" to "${toNode.title}" targets a missing pin (${conn.fromPinId} -> ${conn.toPinId}).`,
        connectionId: conn.id,
        nodeId: toNode.id,
      });
      continue;
    }

    if (!isPinStreamCompatible(fromPin.stream, toPin.stream)) {
      issues.push({
        id: `val_mismatch_${conn.id}`,
        severity: 'error',
        code: 'PIN_TYPE_MISMATCH',
        message: `Incompatible stream types: ${fromNode.title}.${fromPin.label} (${fromPin.stream}) -> ${toNode.title}.${toPin.label} (${toPin.stream}).`,
        connectionId: conn.id,
        nodeId: toNode.id,
      });
    }

    const defTo = getNodeDefinition(toNode.type);
    const registryPin = defTo.inputs.find((p) => p.id === toPin.id);
    const cardinality = toPin.cardinality ?? registryPin?.cardinality ?? 'single';
    if (cardinality !== 'multi') {
      const key = `${toNode.id}:${toPin.id}`;
      const list = singleInputWireMap.get(key) ?? [];
      list.push(conn);
      singleInputWireMap.set(key, list);
    }
  }

  for (const [key, list] of singleInputWireMap.entries()) {
    if (list.length > 1) {
      const [nodeId, pinId] = key.split(':');
      const node = nodeMap.get(nodeId);
      issues.push({
        id: `val_dup_${key}`,
        severity: 'error',
        code: 'DUPLICATE_SINGLE_INPUT',
        message: `Node "${node?.title ?? nodeId}" single input pin "${pinId}" has ${list.length} incoming connections.`,
        nodeId,
        connectionId: list[list.length - 1].id,
      });
    }
  }

  // 2. Cycle detection
  const cycleNodes = detectGraphCycleNodes(graph);
  for (const nodeId of cycleNodes) {
    const node = nodeMap.get(nodeId);
    issues.push({
      id: `val_cycle_${nodeId}`,
      severity: 'error',
      code: 'CYCLE_DETECTED',
      message: `Directed cycle detected involving node "${node?.title ?? nodeId}". Remove feedback loop to evaluate.`,
      nodeId,
    });
  }

  // 3. Per-node checks
  for (const node of graph.nodes) {
    const def = getNodeDefinition(node.type);

    if (def.visibility === 'Deprecated') {
      issues.push({
        id: `val_dep_${node.id}`,
        severity: 'warning',
        code: 'DEPRECATED_NODE',
        message: `"${node.title}" (${def.unrealClass}) is deprecated from UE 5.7 and emits no output in UE 5.9.0. Use "Migrate Legacy 5.7" to convert to Grower / Export.`,
        nodeId: node.id,
      });
    }

    if (def.visibility === 'DebugOnly') {
      issues.push({
        id: `val_dbg_${node.id}`,
        severity: 'warning',
        code: 'DEBUG_ONLY_NODE',
        message: `"${node.title}" (${def.unrealClass}) is a UE 5.9 DebugOnly internal node and is excluded from clean authoring graphs.`,
        nodeId: node.id,
      });
    }

    if (
      def.executionSupport.referenceOnly &&
      def.visibility !== 'Deprecated' &&
      def.visibility !== 'DebugOnly' &&
      activeUpstream.has(node.id)
    ) {
      issues.push({
        id: `val_ref_${node.id}`,
        severity: 'warning',
        code: 'REFERENCE_ONLY_NODE',
        message: `"${node.title}" (${def.unrealClass}) runs in Unreal Editor only; browser preview passes upstream data through without Unreal asset generation.`,
        nodeId: node.id,
      });
    }

    // Check required pins on active upstream nodes (when node is enabled)
    if (node.enabled && activeUpstream.has(node.id)) {
      for (const pin of node.inputs) {
        const regPin = def.inputs.find((p) => p.id === pin.id);
        const isRequired = pin.required ?? regPin?.required ?? false;
        if (!isRequired) continue;
        const hasValidInput = graph.connections.some(
          (c) =>
            c.toNodeId === node.id &&
            c.toPinId === pin.id &&
            nodeMap.has(c.fromNodeId)
        );
        if (!hasValidInput) {
          issues.push({
            id: `val_req_${node.id}_${pin.id}`,
            severity: 'error',
            code: 'MISSING_REQUIRED_INPUT',
            message: `Required input "${pin.label}" (${pin.stream}) on "${node.title}" is disconnected.`,
            nodeId: node.id,
          });
        }
      }
    }
  }

  // 4. Sink / Export checks
  if (!sinkNode) {
    issues.push({
      id: 'val_no_export',
      severity: 'error',
      code: 'DISCONNECTED_EXPORT',
      message: 'Graph has no Export or Output node. Add an Export (PVExportSettings) node.',
    });
  } else {
    const outParams = sinkNode.params as OutputNodeParams;
    const hasMeshOrSkelInput = graph.connections.some(
      (c) =>
        c.toNodeId === sinkNode.id &&
        (c.toPinId === 'in_mesh' || c.toPinId === 'in_skel')
    );
    if (!hasMeshOrSkelInput) {
      issues.push({
        id: `val_sink_disc_${sinkNode.id}`,
        severity: 'warning',
        code: 'DISCONNECTED_EXPORT',
        message: `"${sinkNode.title}" has no Mesh / GrowthData wired into it.`,
        nodeId: sinkNode.id,
      });
    }
    if (
      outParams.dynamicWindEnabled !== false &&
      outParams.exportMeshType === 'StaticMesh'
    ) {
      issues.push({
        id: `val_wind_static_${sinkNode.id}`,
        severity: 'error',
        code: 'DYNAMIC_WIND_REQUIRES_SKELETAL',
        message: `Dynamic Wind requires Export Mesh Type = SkeletalMesh in UE 5.9.0 (StaticMesh strips skeleton root & joint wind simulation data).`,
        nodeId: sinkNode.id,
      });
    }
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    issues,
  };
}
