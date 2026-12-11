import * as xb from 'xrblocks';
import type {
  GrowerNodeParams,
  PointScatterNodeParams,
  PresetNodeParams,
  PVEGeneratedTree,
  PVEGraph,
  PVENode,
  PVENodeType,
  PVEPinStreamType,
  StudioLightingMood,
  ViewportRenderMode,
} from './types/pve';
import {
  cloneGraph,
  createPVENode,
  getPresetById,
  PVE_PRESETS,
} from './pve/presets';
import { getNodeDefinition, isPinStreamCompatible } from './pve/nodeRegistry';
import { migrateLegacy57PresetGraph } from './pve/migration';
import { evaluatePVEGraph, topologicalSortNodes } from './pve/evaluator';
import {
  exportTreeToGLB,
  parsePVEFile,
  serializePVEFile,
  triggerBlobDownload,
} from './export/pveExporter';
import { buildZipBlob } from './ue5/zipBuilder';
import { generateUE5PluginFiles } from './ue5/pluginGenerator';
import { TreeStudioScene } from './xr/TreeStudioScene';
import {
  NodeGraphEditor,
  type WireSpawnContext,
} from './ui/NodeGraphEditor';
import { StudioUI, type StudioViewTab } from './ui/StudioUI';

class PVEStudioApp {
  private graph: PVEGraph;
  private generatedTree!: PVEGeneratedTree;
  private selectedNodeId = 'n_grower';
  private viewTab: StudioViewTab = 'viewport';
  private renderMode: ViewportRenderMode = 'pbr';
  private lightingMood: StudioLightingMood = 'studio';
  private evalCount = 0;

  private sceneScript: TreeStudioScene;
  private ui: StudioUI;
  private nodeGraphEditor: NodeGraphEditor;

  constructor() {
    this.graph = cloneGraph(PVE_PRESETS[0].graph);

    this.sceneScript = new TreeStudioScene({
      onCyclePreset: () => this.cyclePreset(),
      onRandomizeSeed: () => this.randomizeSeed(),
      onSelectRenderMode: (mode) => this.selectRenderMode(mode),
      onCameraSpeedChange: (lvl) =>
        this.ui.showToast(`UE5 Fly Camera Speed: ${lvl} / 8`),
    });

    const mountRoot = document.getElementById('root') ?? document.body;
    this.ui = new StudioUI(mountRoot, {
      onSelectPreset: (id) => this.loadPreset(id),
      onRandomizeSeed: () => this.randomizeSeed(),
      onSwitchViewTab: (tab) => this.switchViewTab(tab),
      onSelectNode: (nodeId) => this.selectNode(nodeId),
      onUpdateNodeParams: (nodeId, updater) =>
        this.updateNodeParams(nodeId, updater),
      onToggleNodeEnabled: (nodeId, enabled) =>
        this.toggleNodeEnabled(nodeId, enabled),
      onSelectRenderMode: (mode) => this.selectRenderMode(mode),
      onSelectLightingMood: (mood) => this.selectLightingMood(mood),
      onSelectCameraPreset: (preset) =>
        this.sceneScript.setCameraPreset(preset),
      onToggleWind: (enabled) => this.sceneScript.setWindEnabled(enabled),
      onToggleScaleRef: (visible) =>
        this.sceneScript.setScaleReferenceVisible(visible),
      onToggleSpatialCard: (visible) =>
        this.sceneScript.setSpatialCardVisible(visible),
      onToggleGameView: (enabled) => this.setGameView(enabled),
      onExportPVE: () => this.exportPVE(),
      onImportPVEFile: (file) => void this.importPVEFile(file),
      onExportGLB: () => void this.exportGLB(),
      onDownloadUE5Plugin: () => this.downloadUE5Plugin(),
      onEnterXR: () => void this.enterXR(),
      onMigrateLegacy57: () => this.migrateLegacy57Graph(),
    });

    this.nodeGraphEditor = new NodeGraphEditor({
      onSelectNode: (nodeId) => this.selectNode(nodeId),
      onToggleNodeEnabled: (nodeId, enabled) =>
        this.toggleNodeEnabled(nodeId, enabled),
      onMoveNode: (nodeId, x, y) => {
        const node = this.graph.nodes.find((n) => n.id === nodeId);
        if (node) {
          node.position.x = x;
          node.position.y = y;
        }
      },
      onAddNode: (type, pos) => this.addNode(type, pos),
      onAddNodeAndConnect: (type, pos, wireCtx) =>
        this.addNodeAndConnect(type, pos, wireCtx),
      onDuplicateNode: (nodeId) => this.duplicateNode(nodeId),
      onDeleteNode: (nodeId) => this.deleteNode(nodeId),
      onConnectPins: (fromNodeId, fromPinId, toNodeId, toPinId, stream) =>
        this.connectPins(fromNodeId, fromPinId, toNodeId, toPinId, stream),
      onDeleteConnection: (connectionId) =>
        this.deleteConnection(connectionId),
      onAutoLayout: () => this.autoLayoutGraph(),
      onMigrateLegacy57: () => this.migrateLegacy57Graph(),
    });
    this.ui.workspace.appendChild(this.nodeGraphEditor.element);
    this.bindKeyboardShortcuts();
  }

  async start(): Promise<void> {
    const options = new xb.Options();
    options.enableSimulator = false;
    options.xrButton.enabled = false;
    options.reticles.enabled = true;
    options.setAppTitle('PVE Studio — UE 5.9.0 Procedural Vegetation');
    options.setAppDescription(
      'Node-based Procedural Vegetation Editor & Unreal Engine 5.9.0 Source Importer Plugin'
    );

    xb.add(this.sceneScript);
    this.reevaluate(true);
    await xb.init(options);

    // Re-apply once WebGL renderer is initialized
    this.sceneScript.applyTree(this.generatedTree);
    this.sceneScript.setLightingMood(this.lightingMood);
    void this.detectXRSupport();
  }

  private bindKeyboardShortcuts(): void {
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;

      // Global Export Shortcuts
      if (mod && e.code === 'KeyS') {
        e.preventDefault();
        this.exportPVE();
        return;
      }
      if (mod && e.code === 'KeyE') {
        e.preventDefault();
        void this.exportGLB();
        return;
      }

      // Tab switches Viewport <-> PVE Node Graph
      if (e.code === 'Tab' && !mod && !e.altKey) {
        e.preventDefault();
        this.switchViewTab(this.viewTab === 'viewport' ? 'graph' : 'viewport');
        return;
      }

      // Hotkeys window toggle (H or ?)
      if (!mod && !e.altKey && (e.code === 'KeyH' || e.key === '?')) {
        e.preventDefault();
        this.ui.toggleShortcutsWindow();
        return;
      }

      if (e.code === 'Escape') {
        this.ui.toggleShortcutsWindow(false);
        this.nodeGraphEditor.closeNodePicker();
        return;
      }

      // Graph-specific UE5 shortcuts
      if (this.viewTab === 'graph') {
        if (mod && e.code === 'KeyD') {
          e.preventDefault();
          this.nodeGraphEditor.duplicateSelected();
          return;
        }
        if ((e.code === 'Delete' || e.code === 'Backspace') && !mod) {
          e.preventDefault();
          this.nodeGraphEditor.deleteSelection();
          return;
        }
        if (e.code === 'KeyB' && !mod && !e.altKey) {
          e.preventDefault();
          const node = this.graph.nodes.find((n) => n.id === this.selectedNodeId);
          if (
            node &&
            node.type !== 'preset' &&
            node.type !== 'output' &&
            node.type !== 'export'
          ) {
            this.toggleNodeEnabled(node.id, !node.enabled);
          }
          return;
        }
        if (e.code === 'KeyF' && !mod && !e.altKey) {
          e.preventDefault();
          this.nodeGraphEditor.fitToView();
          return;
        }
      }

      // Viewport-specific UE5 shortcuts (ignore while RMB-flying)
      if (this.viewTab === 'viewport' && !this.sceneScript.isRightMouseFlyActive()) {
        if (e.altKey && !mod) {
          const modeMap: Record<string, ViewportRenderMode> = {
            Digit1: 'pbr',
            Digit2: 'skeleton',
            Digit3: 'windWeights',
            Digit4: 'foliageMask',
          };
          const mode = modeMap[e.code];
          if (mode) {
            e.preventDefault();
            this.selectRenderMode(mode);
            this.ui.showToast(`UE5 View Mode: ${mode}`);
            return;
          }
        }

        if (!mod && !e.altKey) {
          const camMap: Record<string, 'hero' | 'crown' | 'trunk' | 'top'> = {
            Digit1: 'hero',
            Digit2: 'crown',
            Digit3: 'trunk',
            Digit4: 'top',
          };
          const camPreset = camMap[e.code];
          if (camPreset) {
            e.preventDefault();
            this.sceneScript.setCameraPreset(camPreset);
            return;
          }

          if (e.code === 'KeyF') {
            e.preventDefault();
            this.sceneScript.setCameraPreset('hero');
            this.ui.showToast('Focused camera on tree (F)');
            return;
          }

          if (e.code === 'KeyG') {
            e.preventDefault();
            this.setGameView(!this.sceneScript.isGameView());
            return;
          }
        }
      }
    });
  }

  private setGameView(enabled: boolean): void {
    this.sceneScript.setGameView(enabled);
    this.ui.setGameViewActive(enabled);
    this.ui.root.dataset.gameView = String(enabled);
    this.ui.showToast(
      enabled ? 'UE5 Game View: ON (G)' : 'UE5 Game View: OFF (G)'
    );
  }

  private addNode(type: PVENodeType, pos: { x: number; y: number }): void {
    const newNode = createPVENode(type, pos);
    this.graph.nodes.push(newNode);
    this.selectedNodeId = newNode.id;
    this.reevaluate(true);
    this.ui.showToast(`Added ${newNode.title} node`);
  }

  private addNodeAndConnect(
    type: PVENodeType,
    pos: { x: number; y: number },
    wireCtx: WireSpawnContext
  ): void {
    const newNode = createPVENode(type, pos);
    this.graph.nodes.push(newNode);
    this.selectedNodeId = newNode.id;

    if (wireCtx.direction === 'fromOutput') {
      const targetPin = newNode.inputs.find((p) =>
        isPinStreamCompatible(wireCtx.stream, p.stream)
      );
      if (targetPin) {
        this.connectPins(
          wireCtx.nodeId,
          wireCtx.pinId,
          newNode.id,
          targetPin.id,
          wireCtx.stream
        );
        return;
      }
    } else {
      const srcPin = newNode.outputs.find((p) =>
        isPinStreamCompatible(p.stream, wireCtx.stream)
      );
      if (srcPin) {
        this.connectPins(
          newNode.id,
          srcPin.id,
          wireCtx.nodeId,
          wireCtx.pinId,
          srcPin.stream
        );
        return;
      }
    }

    this.reevaluate(true);
    this.ui.showToast(`Added ${newNode.title} node`);
  }

  private duplicateNode(nodeId: string): void {
    const src = this.graph.nodes.find((n) => n.id === nodeId);
    if (!src) return;
    if (src.type === 'export' || src.type === 'output') {
      this.ui.showToast('Export / Output sink nodes cannot be duplicated.');
      return;
    }
    const copy = JSON.parse(JSON.stringify(src)) as PVENode;
    copy.id = `n_${src.type}_${Date.now().toString(36).slice(-4)}_${Math.floor(
      Math.random() * 90 + 10
    )}`;
    copy.position = { x: src.position.x + 48, y: src.position.y + 48 };
    this.graph.nodes.push(copy);
    this.selectedNodeId = copy.id;
    this.reevaluate(true);
    this.ui.showToast(`Duplicated ${copy.title}`);
  }

  private deleteNode(nodeId: string): void {
    const idx = this.graph.nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) return;
    const node = this.graph.nodes[idx];
    const sinkCount = this.graph.nodes.filter(
      (n) => n.type === 'export' || n.type === 'output'
    ).length;
    if ((node.type === 'export' || node.type === 'output') && sinkCount <= 1) {
      this.ui.showToast('Graph must retain at least one Export / Output node.');
      return;
    }
    this.graph.nodes.splice(idx, 1);
    this.graph.connections = this.graph.connections.filter(
      (c) => c.fromNodeId !== nodeId && c.toNodeId !== nodeId
    );
    if (this.selectedNodeId === nodeId) {
      this.selectedNodeId =
        this.graph.nodes.find((n) => n.type === 'grower')?.id ??
        this.graph.nodes[0]?.id ??
        '';
    }
    this.reevaluate(true);
    this.ui.showToast(`Deleted ${node.title}`);
  }

  private wouldCreateCycle(fromNodeId: string, toNodeId: string): boolean {
    if (fromNodeId === toNodeId) return true;
    const adj = new Map<string, string[]>();
    for (const c of this.graph.connections) {
      const list = adj.get(c.fromNodeId) ?? [];
      list.push(c.toNodeId);
      adj.set(c.fromNodeId, list);
    }
    const stack = [toNodeId];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === fromNodeId) return true;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const nxt of adj.get(cur) ?? []) {
        stack.push(nxt);
      }
    }
    return false;
  }

  private connectPins(
    fromNodeId: string,
    fromPinId: string,
    toNodeId: string,
    toPinId: string,
    stream: PVEPinStreamType
  ): void {
    if (this.wouldCreateCycle(fromNodeId, toNodeId)) {
      this.ui.showToast('Cycle detected — connection blocked.');
      return;
    }

    const toNode = this.graph.nodes.find((n) => n.id === toNodeId);
    const toPin = toNode?.inputs.find((p) => p.id === toPinId);
    const regPin = toNode
      ? getNodeDefinition(toNode.type).inputs.find((p) => p.id === toPinId)
      : undefined;
    const isMulti = (toPin?.cardinality ?? regPin?.cardinality) === 'multi';

    if (toPin && !isPinStreamCompatible(stream, toPin.stream)) {
      this.ui.showToast(`Incompatible streams: ${stream} -> ${toPin.stream}`);
      return;
    }

    if (isMulti) {
      // Remove only identical duplicate connection
      this.graph.connections = this.graph.connections.filter(
        (c) =>
          !(
            c.fromNodeId === fromNodeId &&
            c.fromPinId === fromPinId &&
            c.toNodeId === toNodeId &&
            c.toPinId === toPinId
          )
      );
    } else {
      // Single incoming link per single-cardinality input pin
      this.graph.connections = this.graph.connections.filter(
        (c) => !(c.toNodeId === toNodeId && c.toPinId === toPinId)
      );
    }

    this.graph.connections.push({
      id: `c_${Date.now().toString(36).slice(-4)}_${Math.floor(
        Math.random() * 900 + 100
      )}`,
      fromNodeId,
      fromPinId,
      toNodeId,
      toPinId,
      stream,
    });
    this.reevaluate(true);
    this.ui.showToast(`Connected ${stream} stream`);
  }

  private deleteConnection(connectionId: string): void {
    const before = this.graph.connections.length;
    this.graph.connections = this.graph.connections.filter(
      (c) => c.id !== connectionId
    );
    if (this.graph.connections.length !== before) {
      this.reevaluate(true);
      this.ui.showToast('Disconnected wire');
    }
  }

  private autoLayoutGraph(): void {
    const ordered = topologicalSortNodes(this.graph);
    const depthMap = new Map<string, number>();
    for (const n of ordered) {
      let maxParentDepth = -1;
      for (const c of this.graph.connections) {
        if (c.toNodeId === n.id) {
          maxParentDepth = Math.max(maxParentDepth, depthMap.get(c.fromNodeId) ?? 0);
        }
      }
      depthMap.set(n.id, maxParentDepth + 1);
    }

    const colBuckets = new Map<number, PVENode[]>();
    for (const n of ordered) {
      const col = depthMap.get(n.id) ?? 0;
      const list = colBuckets.get(col) ?? [];
      list.push(n);
      colBuckets.set(col, list);
    }

    for (const [col, nodes] of colBuckets.entries()) {
      nodes.forEach((n, rowIdx) => {
        n.position.x = 40 + col * 270;
        n.position.y = 70 + rowIdx * 185;
      });
    }

    this.reevaluate(true);
    this.nodeGraphEditor.fitToView();
    this.ui.showToast('Auto-arranged PVE node graph');
  }

  private migrateLegacy57Graph(): void {
    const res = migrateLegacy57PresetGraph(this.graph);
    this.graph = res.graph;
    if (!this.graph.nodes.some((n) => n.id === this.selectedNodeId)) {
      this.selectedNodeId =
        this.graph.nodes.find((n) => n.type === 'grower')?.id ??
        this.graph.nodes[0]?.id ??
        '';
    }
    this.reevaluate(true);
    this.sceneScript.setCameraPreset('hero');
    this.ui.showToast(
      res.migrated
        ? `Migrated ${res.notes.length} legacy 5.7 node(s) to UE 5.9.0.`
        : 'Graph is already UE 5.9.0 compatible.'
    );
  }

  private async detectXRSupport(): Promise<void> {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr?.isSessionSupported) return;
    try {
      const arOk = await xr.isSessionSupported('immersive-ar');
      const vrOk = !arOk && (await xr.isSessionSupported('immersive-vr'));
      this.ui.setXRSupported(arOk || vrOk);
    } catch {
      this.ui.setXRSupported(false);
    }
  }

  private async enterXR(): Promise<void> {
    try {
      await xb.core.webXRSessionManager?.startSession();
    } catch (error) {
      this.ui.showToast(
        error instanceof Error ? error.message : 'Unable to start WebXR session.'
      );
    }
  }

  private reevaluate(rebuildGraphView = false): void {
    this.generatedTree = evaluatePVEGraph(this.graph);
    this.evalCount += 1;
    this.sceneScript.applyTree(this.generatedTree);
    this.ui.update(this.graph, this.generatedTree, this.selectedNodeId);

    if (rebuildGraphView) {
      this.nodeGraphEditor.render(
        this.graph,
        this.selectedNodeId,
        this.generatedTree.stats.nodeMetrics,
        this.generatedTree.validation
      );
    } else {
      this.nodeGraphEditor.updateMetrics(this.generatedTree.stats.nodeMetrics);
    }

    this.syncRootAttributes();
  }

  private syncRootAttributes(): void {
    const root = this.ui.root;
    root.dataset.preset = this.generatedTree.presetMeta.presetId;
    root.dataset.evalCount = String(this.evalCount);
    root.dataset.renderMode = this.renderMode;
    root.dataset.viewTab = this.viewTab;
    root.dataset.nodeCount = String(this.graph.nodes.length);
    root.dataset.connCount = String(this.graph.connections.length);
    root.dataset.bones = String(this.generatedTree.stats.totalBones);
    root.dataset.triangles = String(this.generatedTree.stats.totalTriangles);
    root.dataset.validationValid = String(
      this.generatedTree.validation?.valid ?? true
    );
  }

  private loadPreset(presetId: string): void {
    const preset = getPresetById(presetId);
    this.graph = cloneGraph(preset.graph);
    if (!this.graph.nodes.some((n) => n.id === this.selectedNodeId)) {
      this.selectedNodeId =
        this.graph.nodes.find((n) => n.type === 'grower')?.id ??
        this.graph.nodes[0]?.id ??
        '';
    }
    this.reevaluate(true);
    this.sceneScript.setCameraPreset('hero');
    this.ui.showToast(`Loaded preset: ${preset.name}`);
  }

  private cyclePreset(): void {
    const idx = PVE_PRESETS.findIndex((p) => p.id === this.graph.presetId);
    const next = PVE_PRESETS[(idx + 1) % PVE_PRESETS.length];
    this.loadPreset(next.id);
  }

  private randomizeSeed(): void {
    const nextSeed = Math.floor(1000 + Math.random() * 89000);
    const presetNode = this.graph.nodes.find((n) => n.type === 'preset');
    if (presetNode) {
      (presetNode.params as PresetNodeParams).seed = nextSeed;
    }
    for (const n of this.graph.nodes) {
      if (n.type === 'grower') {
        (n.params as GrowerNodeParams).seed = nextSeed;
      } else if (n.type === 'pointScatter') {
        (n.params as PointScatterNodeParams).seed = nextSeed;
      }
    }
    this.reevaluate(false);
    this.ui.showToast(`Regenerated seed #${nextSeed}`);
  }

  private switchViewTab(tab: StudioViewTab): void {
    this.viewTab = tab;
    this.ui.setViewTab(tab);
    this.nodeGraphEditor.setVisible(tab === 'graph');
    this.syncRootAttributes();
  }

  private selectNode(nodeId: string): void {
    this.selectedNodeId = nodeId;
    this.nodeGraphEditor.updateSelection(nodeId);
    this.ui.setInspectorOpen(true);
    this.ui.update(this.graph, this.generatedTree, this.selectedNodeId);
  }

  private updateNodeParams(
    nodeId: string,
    updater: (node: PVENode) => void
  ): void {
    const node = this.graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    updater(node);
    this.generatedTree = evaluatePVEGraph(this.graph);
    this.evalCount += 1;
    this.sceneScript.applyTree(this.generatedTree);
    this.nodeGraphEditor.updateMetrics(this.generatedTree.stats.nodeMetrics);
    this.syncRootAttributes();

    // Refresh live metrics without rebuilding active input elements mid-drag
    const metricEls = this.ui.root.querySelectorAll('.metric-value');
    const s = this.generatedTree.stats;
    const vals = [
      `${s.totalBones} / ${s.reducedBones}`,
      s.totalTriangles.toLocaleString(),
      String(s.naniteClusterEstimate),
      `${s.treeHeightMeters.toFixed(2)} m`,
      String(s.foliageInstances),
      `${s.evaluationMs.toFixed(1)} ms`,
    ];
    metricEls.forEach((el, idx) => {
      if (vals[idx] !== undefined) el.textContent = vals[idx];
    });

    const inspSummary = this.ui.root.querySelector('.node-inspection-summary');
    const insp = this.generatedTree.nodeInspections?.[nodeId];
    if (inspSummary && insp) {
      inspSummary.textContent = insp.summary;
    }
  }

  private toggleNodeEnabled(nodeId: string, enabled: boolean): void {
    const node = this.graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.enabled = enabled;
    this.reevaluate(true);
  }

  private selectRenderMode(mode: ViewportRenderMode): void {
    this.renderMode = mode;
    this.ui.setRenderModeActive(mode);
    this.sceneScript.setRenderMode(mode);
    this.syncRootAttributes();
  }

  private selectLightingMood(mood: StudioLightingMood): void {
    this.lightingMood = mood;
    this.ui.setLightingMoodActive(mood);
    this.sceneScript.setLightingMood(mood);
  }

  private exportPVE(): void {
    const json = serializePVEFile(this.generatedTree);
    const filename = `${this.generatedTree.presetMeta.presetId}_${this.generatedTree.presetMeta.seed}.pve`;
    triggerBlobDownload(
      new Blob([json], { type: 'application/json' }),
      filename
    );
    this.ui.showToast(`Exported ${filename} (UE 5.9.0 Z-Up cm)`);
  }

  private async importPVEFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const importedGraph = parsePVEFile(text);
      this.graph = cloneGraph(importedGraph);
      this.selectedNodeId =
        this.graph.nodes.find((n) => n.type === 'grower')?.id ??
        this.graph.nodes[1]?.id ??
        this.graph.nodes[0]?.id ??
        '';
      this.reevaluate(true);
      this.sceneScript.setCameraPreset('hero');
      this.ui.showToast(`Imported ${file.name} (UE 5.9.0 migrated)`);
    } catch (error) {
      this.ui.showToast(
        error instanceof Error ? error.message : 'Failed to parse .pve file.'
      );
    }
  }

  private async exportGLB(): Promise<void> {
    const group = this.sceneScript.getTreeGroup();
    if (!group) return;
    const filename = `${this.generatedTree.presetMeta.presetId}_${this.generatedTree.presetMeta.seed}.glb`;
    await exportTreeToGLB(group, filename);
    this.ui.showToast(`Exported ${filename}`);
  }

  private downloadUE5Plugin(): void {
    const files = generateUE5PluginFiles();
    const zipBlob = buildZipBlob(
      files.map((f) => ({ path: f.path, content: f.content }))
    );
    triggerBlobDownload(zipBlob, 'PVEStudioImporter_UE5_9_Plugin.zip');
    this.ui.showToast(
      `Downloaded PVEStudioImporter_UE5_9_Plugin.zip (${files.length} files — no Visual Studio build required)`
    );
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new PVEStudioApp();
  void app.start();
});
