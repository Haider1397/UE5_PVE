import type {
  PVEConnection,
  PVEGraph,
  PVENode,
  PVENodeType,
  PVEPinStreamType,
  PVEValidationResult,
} from '../types/pve';
import {
  getNodeDefinition,
  getStreamLabel,
  isPinStreamCompatible,
  queryNodePickerEntries,
  type PVENodeDefinition,
} from '../pve/nodeRegistry';

export interface WireSpawnContext {
  direction: 'fromOutput' | 'fromInput';
  nodeId: string;
  pinId: string;
  stream: PVEPinStreamType;
}

export interface NodeGraphEditorCallbacks {
  onSelectNode: (nodeId: string) => void;
  onToggleNodeEnabled: (nodeId: string, enabled: boolean) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onAddNode: (type: PVENodeType, position: { x: number; y: number }) => void;
  onAddNodeAndConnect?: (
    type: PVENodeType,
    position: { x: number; y: number },
    wireCtx: WireSpawnContext
  ) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onConnectPins: (
    fromNodeId: string,
    fromPinId: string,
    toNodeId: string,
    toPinId: string,
    stream: PVEPinStreamType
  ) => void;
  onDeleteConnection: (connectionId: string) => void;
  onAutoLayout: () => void;
  onMigrateLegacy57?: () => void;
}

const NODE_WIDTH = 220;
const NODE_HEADER_HEIGHT = 44;
const PIN_ROW_START_Y = 62;
const PIN_ROW_HEIGHT = 22;

const STREAM_COLORS: Record<PVEPinStreamType, string> = {
  recipe: '#38bdf8',
  pcgPoints: '#22d3ee',
  growthData: '#34d399',
  skeleton: '#34d399',
  graftPalette: '#f97316',
  foliagePalette: '#a78bfa',
  foliageInstances: '#4ade80',
  mesh: '#fbbf24',
  plantProfile: '#fb7185',
  trunkTexture: '#d97706',
  settings: '#c084fc',
  growerParams: '#60a5fa',
  output: '#f472b6',
};

const CATEGORY_CLASS: Record<PVENode['category'], string> = {
  Input: 'cat-input',
  Growth: 'cat-growth',
  Modifier: 'cat-modifier',
  Mesh: 'cat-mesh',
  Foliage: 'cat-foliage',
  Output: 'cat-output',
  Settings: 'cat-settings',
  Utility: 'cat-utility',
  Debug: 'cat-debug',
  Deprecated: 'cat-deprecated',
};

function getExecBadgeLabel(def: PVENodeDefinition): { text: string; cls: string } {
  if (def.visibility === 'Deprecated') return { text: '5.7 Dep', cls: 'exec-dep' };
  if (def.visibility === 'DebugOnly') return { text: 'Debug', cls: 'exec-dbg' };
  if (def.visibility === 'StudioCompatibility' && !def.executionSupport.mappedToUnreal) {
    return { text: 'Studio', cls: 'exec-studio' };
  }
  if (def.executionSupport.referenceOnly) {
    return { text: 'UE5 Ref', cls: 'exec-ref' };
  }
  return { text: 'UE5+Web', cls: 'exec-full' };
}

export class NodeGraphEditor {
  readonly element: HTMLElement;
  private viewportEl: HTMLElement;
  private stageEl: HTMLElement;
  private svgEl: SVGSVGElement;
  private previewPathEl: SVGPathElement;
  private nodesLayerEl: HTMLElement;
  private zoomLabelEl: HTMLElement;
  private validationBarEl: HTMLElement;

  // Searchable, pin-filtered Node Picker popover
  private pickerEl: HTMLElement;
  private pickerTitleEl: HTMLElement;
  private pickerSearchEl: HTMLInputElement;
  private pickerListEl: HTMLElement;
  private includeDebugChk!: HTMLInputElement;
  private includeDeprecatedChk!: HTMLInputElement;
  private pendingWireCtx: WireSpawnContext | null = null;
  private pickerGraphX = 480;
  private pickerGraphY = 220;

  private graph: PVEGraph | null = null;
  private selectedNodeId = 'n_grower';
  private selectedConnectionId: string | null = null;
  private nodeMetrics: Record<string, string> = {};
  private validation: PVEValidationResult | null = null;
  private nodeEls = new Map<string, HTMLElement>();

  private panX = 24;
  private panY = 36;
  private zoom = 0.78;

  private isPanning = false;
  private panStartX = 0;
  private panStartY = 0;
  private dragNodeId: string | null = null;
  private dragStartMouseX = 0;
  private dragStartMouseY = 0;
  private dragStartNodeX = 0;
  private dragStartNodeY = 0;

  // Interactive pin wiring state
  private wiringFrom: {
    direction: 'fromOutput' | 'fromInput';
    nodeId: string;
    pinId: string;
    stream: PVEPinStreamType;
    x: number;
    y: number;
    startClientX: number;
    startClientY: number;
  } | null = null;

  constructor(private callbacks: NodeGraphEditorCallbacks) {
    this.element = document.createElement('section');
    this.element.className = 'node-graph-view hidden';
    this.element.setAttribute('aria-label', 'PVE Node Graph Editor');

    const toolbar = document.createElement('div');
    toolbar.className = 'graph-toolbar';

    const leftTools = document.createElement('div');
    leftTools.className = 'graph-toolbar-controls';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'studio-btn studio-btn-sm studio-btn-primary';
    addBtn.textContent = '+ Add Node…';
    addBtn.title = 'Open searchable UE 5.9 Node Picker (or Right-Click canvas)';
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const center = this.getViewportCenterGraphCoords();
      this.openNodePicker(16, 12, center.x, center.y, null);
    });

    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'studio-btn studio-btn-sm';
    dupBtn.textContent = 'Duplicate (Ctrl+D)';
    dupBtn.addEventListener('click', () => {
      if (this.selectedNodeId) this.callbacks.onDuplicateNode(this.selectedNodeId);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'studio-btn studio-btn-sm';
    delBtn.textContent = 'Delete (Del)';
    delBtn.addEventListener('click', () => this.deleteSelection());

    const layoutBtn = document.createElement('button');
    layoutBtn.type = 'button';
    layoutBtn.className = 'studio-btn studio-btn-sm';
    layoutBtn.textContent = 'Auto Layout';
    layoutBtn.addEventListener('click', () => this.callbacks.onAutoLayout());

    leftTools.append(addBtn, dupBtn, delBtn, layoutBtn);

    const rightControls = document.createElement('div');
    rightControls.className = 'graph-toolbar-controls';

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'studio-btn studio-btn-sm';
    zoomOutBtn.textContent = '−';
    zoomOutBtn.setAttribute('aria-label', 'Zoom out graph');
    zoomOutBtn.addEventListener('click', () => this.setZoom(this.zoom - 0.1));

    this.zoomLabelEl = document.createElement('span');
    this.zoomLabelEl.className = 'graph-zoom-label';
    this.zoomLabelEl.textContent = '78%';

    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'studio-btn studio-btn-sm';
    zoomInBtn.textContent = '+';
    zoomInBtn.setAttribute('aria-label', 'Zoom in graph');
    zoomInBtn.addEventListener('click', () => this.setZoom(this.zoom + 0.1));

    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.className = 'studio-btn studio-btn-sm';
    fitBtn.textContent = 'Fit (F)';
    fitBtn.addEventListener('click', () => this.fitToView());

    rightControls.append(zoomOutBtn, this.zoomLabelEl, zoomInBtn, fitBtn);
    toolbar.append(leftTools, rightControls);

    // Validation & Legacy Migration bar
    this.validationBarEl = document.createElement('div');
    this.validationBarEl.className = 'graph-validation-bar';

    this.viewportEl = document.createElement('div');
    this.viewportEl.className = 'graph-viewport';

    this.stageEl = document.createElement('div');
    this.stageEl.className = 'graph-stage';

    this.svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgEl.setAttribute('class', 'graph-wires-svg');
    this.svgEl.setAttribute('width', '3200');
    this.svgEl.setAttribute('height', '1800');

    this.previewPathEl = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'path'
    );
    this.previewPathEl.setAttribute('fill', 'none');
    this.previewPathEl.setAttribute('stroke', '#38bdf8');
    this.previewPathEl.setAttribute('stroke-width', '2.5');
    this.previewPathEl.setAttribute('stroke-dasharray', '6 4');
    this.previewPathEl.style.display = 'none';

    this.nodesLayerEl = document.createElement('div');
    this.nodesLayerEl.className = 'graph-nodes-layer';

    this.stageEl.append(this.svgEl, this.nodesLayerEl);
    this.viewportEl.append(this.stageEl);

    // Searchable & pin-filtered Node Picker popover
    const picker = this.buildNodePicker();
    this.pickerEl = picker.el;
    this.pickerTitleEl = picker.titleEl;
    this.pickerSearchEl = picker.searchEl;
    this.pickerListEl = picker.listEl;
    this.viewportEl.appendChild(this.pickerEl);

    const legend = document.createElement('div');
    legend.className = 'graph-legend';
    const streams: { label: string; stream: PVEPinStreamType }[] = [
      { label: 'GrowthData / Skeleton', stream: 'growthData' },
      { label: 'Mesh', stream: 'mesh' },
      { label: 'PCG Points', stream: 'pcgPoints' },
      { label: 'Graft Palette', stream: 'graftPalette' },
      { label: 'Foliage Palette', stream: 'foliagePalette' },
      { label: 'Foliage Instances', stream: 'foliageInstances' },
      { label: 'Typed Settings', stream: 'settings' },
    ];
    for (const item of streams) {
      const chip = document.createElement('span');
      chip.className = 'graph-legend-item';
      const swatch = document.createElement('span');
      swatch.className = 'graph-legend-swatch';
      swatch.style.backgroundColor = STREAM_COLORS[item.stream];
      const txt = document.createElement('span');
      txt.textContent = item.label;
      chip.append(swatch, txt);
      legend.appendChild(chip);
    }
    const hintSpan = document.createElement('span');
    hintSpan.className = 'graph-legend-hint';
    hintSpan.textContent =
      'RMB / Drop Wire on Empty Canvas: Node Picker · Alt+Click Pin/Wire: Break · Del: Remove · B: Bypass';
    legend.appendChild(hintSpan);

    this.element.append(toolbar, this.validationBarEl, this.viewportEl, legend);
    this.bindPointerEvents();
    this.applyTransform();
  }

  private buildNodePicker(): {
    el: HTMLElement;
    titleEl: HTMLElement;
    searchEl: HTMLInputElement;
    listEl: HTMLElement;
  } {
    const el = document.createElement('div');
    el.className = 'node-picker-popover hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'UE 5.9 Node Picker');

    const hdr = document.createElement('div');
    hdr.className = 'node-picker-header';
    const titleEl = document.createElement('span');
    titleEl.className = 'node-picker-title';
    titleEl.textContent = 'Add UE 5.9 PVE Node';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'studio-btn studio-btn-sm';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.closeNodePicker());
    hdr.append(titleEl, closeBtn);

    const searchEl = document.createElement('input');
    searchEl.type = 'search';
    searchEl.className = 'node-picker-search';
    searchEl.placeholder = 'Search 53 PVE nodes or UPV* class…';
    searchEl.setAttribute('aria-label', 'Filter UE 5.9 nodes');
    searchEl.addEventListener('input', () => this.populateNodePickerList());
    searchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.closeNodePicker();
      } else if (e.key === 'Enter') {
        const firstBtn = this.pickerListEl.querySelector<HTMLButtonElement>(
          '.node-picker-item'
        );
        firstBtn?.click();
      }
    });

    const flagsRow = document.createElement('div');
    flagsRow.className = 'node-picker-flags';

    const mkFlag = (labelText: string): { label: HTMLElement; chk: HTMLInputElement } => {
      const label = document.createElement('label');
      label.className = 'node-picker-flag';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.addEventListener('change', () => this.populateNodePickerList());
      const span = document.createElement('span');
      span.textContent = labelText;
      label.append(chk, span);
      return { label, chk };
    };

    const dbgFlag = mkFlag('Debug (4)');
    const depFlag = mkFlag('Deprecated 5.7 (2)');
    this.includeDebugChk = dbgFlag.chk;
    this.includeDeprecatedChk = depFlag.chk;
    flagsRow.append(dbgFlag.label, depFlag.label);

    const listEl = document.createElement('div');
    listEl.className = 'node-picker-list';

    el.append(hdr, searchEl, flagsRow, listEl);
    return { el, titleEl, searchEl, listEl };
  }

  private openNodePicker(
    localX: number,
    localY: number,
    graphX: number,
    graphY: number,
    wireCtx: WireSpawnContext | null
  ): void {
    this.pendingWireCtx = wireCtx;
    this.pickerGraphX = Math.round(graphX);
    this.pickerGraphY = Math.round(graphY);
    this.pickerSearchEl.value = '';

    if (wireCtx) {
      const streamLbl = getStreamLabel(wireCtx.stream);
      this.pickerTitleEl.textContent =
        wireCtx.direction === 'fromOutput'
          ? `Compatible Receivers (${streamLbl})`
          : `Compatible Sources (${streamLbl})`;
    } else {
      this.pickerTitleEl.textContent = 'Add UE 5.9 PVE Node';
    }

    const rect = this.viewportEl.getBoundingClientRect();
    const maxLeft = Math.max(8, (rect.width || 600) - 310);
    const maxTop = Math.max(8, (rect.height || 500) - 360);
    this.pickerEl.style.left = `${Math.min(maxLeft, Math.max(8, localX))}px`;
    this.pickerEl.style.top = `${Math.min(maxTop, Math.max(8, localY))}px`;
    this.pickerEl.classList.remove('hidden');
    this.populateNodePickerList();
    requestAnimationFrame(() => this.pickerSearchEl.focus());
  }

  closeNodePicker(): void {
    this.pickerEl.classList.add('hidden');
    this.pendingWireCtx = null;
  }

  private populateNodePickerList(): void {
    const entries = queryNodePickerEntries({
      search: this.pickerSearchEl.value,
      includeDebug: this.includeDebugChk.checked,
      includeDeprecated: this.includeDeprecatedChk.checked,
      filterCompatibleWithStream: this.pendingWireCtx?.stream,
      filterDirection: this.pendingWireCtx?.direction,
    });

    this.pickerListEl.innerHTML = '';
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'node-picker-empty';
      empty.textContent = 'No matching UE 5.9 nodes.';
      this.pickerListEl.appendChild(empty);
      return;
    }

    for (const def of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'node-picker-item';
      btn.dataset.nodeType = def.studioType;

      const main = document.createElement('div');
      main.className = 'node-picker-item-main';
      const title = document.createElement('span');
      title.className = 'node-picker-item-name';
      title.textContent = def.displayName;
      const cls = document.createElement('span');
      cls.className = 'node-picker-item-class';
      cls.textContent = def.unrealClass;
      main.append(title, cls);

      const meta = document.createElement('div');
      meta.className = 'node-picker-item-meta';
      const cat = document.createElement('span');
      cat.className = 'graph-context-cat';
      cat.textContent = def.category;
      const exec = getExecBadgeLabel(def);
      const badge = document.createElement('span');
      badge.className = `exec-badge ${exec.cls}`;
      badge.textContent = exec.text;
      meta.append(cat, badge);

      btn.append(main, meta);
      btn.addEventListener('click', () => {
        const ctx = this.pendingWireCtx;
        const pos = { x: this.pickerGraphX, y: this.pickerGraphY };
        this.closeNodePicker();
        if (ctx && this.callbacks.onAddNodeAndConnect) {
          this.callbacks.onAddNodeAndConnect(def.studioType, pos, ctx);
        } else {
          this.callbacks.onAddNode(def.studioType, pos);
        }
      });

      this.pickerListEl.appendChild(btn);
    }
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle('hidden', !visible);
    this.closeNodePicker();
    if (visible) {
      this.fitToView();
    }
  }

  isVisible(): boolean {
    return !this.element.classList.contains('hidden');
  }

  deleteSelection(): void {
    if (this.selectedConnectionId) {
      const id = this.selectedConnectionId;
      this.selectedConnectionId = null;
      this.callbacks.onDeleteConnection(id);
      return;
    }
    if (this.selectedNodeId) {
      this.callbacks.onDeleteNode(this.selectedNodeId);
    }
  }

  duplicateSelected(): void {
    if (this.selectedNodeId) {
      this.callbacks.onDuplicateNode(this.selectedNodeId);
    }
  }

  render(
    graph: PVEGraph,
    selectedNodeId: string,
    nodeMetrics: Record<string, string>,
    validation?: PVEValidationResult
  ): void {
    this.graph = graph;
    this.selectedNodeId = selectedNodeId;
    this.nodeMetrics = nodeMetrics;
    if (validation !== undefined) {
      this.validation = validation;
    }

    this.renderValidationBar();

    this.nodesLayerEl.innerHTML = '';
    this.nodeEls.clear();

    const errorNodeIds = new Set(
      (this.validation?.errors ?? []).map((i) => i.nodeId).filter(Boolean)
    );
    const warnNodeIds = new Set(
      (this.validation?.warnings ?? []).map((i) => i.nodeId).filter(Boolean)
    );
    const sinkCount = graph.nodes.filter(
      (n) => n.type === 'export' || n.type === 'output'
    ).length;

    for (const node of graph.nodes) {
      const isSoleSink =
        sinkCount <= 1 && (node.type === 'export' || node.type === 'output');
      const card = this.createNodeElement(
        node,
        errorNodeIds.has(node.id),
        warnNodeIds.has(node.id),
        isSoleSink
      );
      this.nodeEls.set(node.id, card);
      this.nodesLayerEl.appendChild(card);
    }

    this.renderWires();
  }

  private renderValidationBar(): void {
    this.validationBarEl.innerHTML = '';
    const v = this.validation;
    const hasLegacy57 =
      this.graph?.nodes.some(
        (n) => n.type === 'presetLoader' || n.type === 'importer' || n.type === 'output'
      ) ?? false;

    const statusPill = document.createElement('span');
    if (!v || (v.errors.length === 0 && v.warnings.length === 0)) {
      statusPill.className = 'val-status-pill ok';
      statusPill.textContent = 'UE 5.9 Graph Valid';
    } else if (v.errors.length > 0) {
      statusPill.className = 'val-status-pill err';
      statusPill.textContent = `${v.errors.length} Error${
        v.errors.length > 1 ? 's' : ''
      }${v.warnings.length > 0 ? ` · ${v.warnings.length} Warn` : ''}`;
    } else {
      statusPill.className = 'val-status-pill warn';
      statusPill.textContent = `${v.warnings.length} Warning${
        v.warnings.length > 1 ? 's' : ''
      }`;
    }
    this.validationBarEl.appendChild(statusPill);

    const issues = v?.issues ?? [];
    const shown = issues.slice(0, 3);
    for (const issue of shown) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `val-issue-chip ${issue.severity}`;
      chip.textContent = issue.message;
      chip.title = issue.message;
      if (issue.nodeId) {
        chip.addEventListener('click', () => {
          this.callbacks.onSelectNode(issue.nodeId!);
          this.centerOnNode(issue.nodeId!);
        });
      }
      this.validationBarEl.appendChild(chip);
    }
    if (issues.length > 3) {
      const more = document.createElement('span');
      more.className = 'val-more-count';
      more.textContent = `+${issues.length - 3} more`;
      this.validationBarEl.appendChild(more);
    }

    if (hasLegacy57 && this.callbacks.onMigrateLegacy57) {
      const migBtn = document.createElement('button');
      migBtn.type = 'button';
      migBtn.className = 'studio-btn studio-btn-sm studio-btn-accent val-migrate-btn';
      migBtn.textContent = 'Migrate Legacy 5.7 → 5.9';
      migBtn.title =
        'Convert deprecated 5.7 PresetLoader / Importer / Output nodes to UE 5.9 Grower & Export';
      migBtn.addEventListener('click', () => this.callbacks.onMigrateLegacy57?.());
      this.validationBarEl.appendChild(migBtn);
    }
  }

  centerOnNode(nodeId: string): void {
    const node = this.graph?.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const rect = this.viewportEl.getBoundingClientRect();
    if (rect.width < 60) return;
    this.panX = Math.round(rect.width * 0.5 - (node.position.x + NODE_WIDTH * 0.5) * this.zoom);
    this.panY = Math.round(rect.height * 0.5 - (node.position.y + 70) * this.zoom);
    this.applyTransform();
  }

  updateSelection(selectedNodeId: string): void {
    this.selectedNodeId = selectedNodeId;
    this.selectedConnectionId = null;
    for (const [id, el] of this.nodeEls.entries()) {
      el.classList.toggle('selected', id === selectedNodeId);
    }
    this.renderWires();
  }

  updateMetrics(nodeMetrics: Record<string, string>): void {
    this.nodeMetrics = nodeMetrics;
    for (const [id, el] of this.nodeEls.entries()) {
      const badge = el.querySelector('.pve-node-metric');
      if (badge) {
        badge.textContent = nodeMetrics[id] || 'Active';
      }
    }
  }

  fitToView(): void {
    if (!this.graph || this.graph.nodes.length === 0) return;
    const rect = this.viewportEl.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) {
      this.panX = 24;
      this.panY = 36;
      this.zoom = 0.72;
      this.applyTransform();
      return;
    }

    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of this.graph.nodes) {
      minX = Math.min(minX, n.position.x);
      minY = Math.min(minY, n.position.y);
      maxX = Math.max(maxX, n.position.x + NODE_WIDTH);
      maxY = Math.max(maxY, n.position.y + 150);
    }

    const contentW = Math.max(300, maxX - minX + 90);
    const contentH = Math.max(200, maxY - minY + 90);
    const fitZoom = Math.min(
      1.05,
      Math.max(
        0.38,
        Math.min(rect.width / contentW, rect.height / contentH) * 0.9
      )
    );
    this.zoom = Number(fitZoom.toFixed(2));
    this.panX = Math.round(
      (rect.width - contentW * this.zoom) * 0.5 - minX * this.zoom + 35
    );
    this.panY = Math.round(
      (rect.height - contentH * this.zoom) * 0.5 - minY * this.zoom + 35
    );
    this.applyTransform();
  }

  private getViewportCenterGraphCoords(): { x: number; y: number } {
    const rect = this.viewportEl.getBoundingClientRect();
    const cx = (rect.width * 0.5 - this.panX) / this.zoom - NODE_WIDTH * 0.5;
    const cy = (rect.height * 0.5 - this.panY) / this.zoom - 60;
    return { x: Math.round(cx), y: Math.round(cy) };
  }

  private screenToGraph(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.viewportEl.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.panX) / this.zoom,
      y: (clientY - rect.top - this.panY) / this.zoom,
    };
  }

  private setZoom(nextZoom: number): void {
    this.zoom = Number(Math.min(1.5, Math.max(0.32, nextZoom)).toFixed(2));
    this.applyTransform();
  }

  private applyTransform(): void {
    this.stageEl.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.zoomLabelEl.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  private createNodeElement(
    node: PVENode,
    hasError: boolean,
    hasWarning: boolean,
    isSoleSink: boolean
  ): HTMLElement {
    const def = getNodeDefinition(node.type);
    const card = document.createElement('article');
    card.className = `pve-node ${CATEGORY_CLASS[node.category] ?? 'cat-utility'} ${
      node.id === this.selectedNodeId ? 'selected' : ''
    } ${!node.enabled ? 'bypassed' : ''} ${hasError ? 'has-error' : hasWarning ? 'has-warning' : ''}`;
    card.dataset.nodeId = node.id;
    card.dataset.nodeType = node.type;
    card.style.left = `${node.position.x}px`;
    card.style.top = `${node.position.y}px`;
    card.style.width = `${NODE_WIDTH}px`;

    const header = document.createElement('div');
    header.className = 'pve-node-header';

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'pve-node-select-btn';
    selectBtn.setAttribute('aria-label', `Select ${node.title} node`);
    selectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onSelectNode(node.id);
    });

    const titleWrap = document.createElement('div');
    titleWrap.className = 'pve-node-title-wrap';
    const titleEl = document.createElement('div');
    titleEl.className = 'pve-node-title';
    titleEl.textContent = node.title;
    const subEl = document.createElement('div');
    subEl.className = 'pve-node-subtitle';
    subEl.textContent = node.subtitle;
    titleWrap.append(titleEl, subEl);
    selectBtn.appendChild(titleWrap);
    header.appendChild(selectBtn);

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'pve-node-header-actions';

    if (!isSoleSink && node.type !== 'preset') {
      const bypassBtn = document.createElement('button');
      bypassBtn.type = 'button';
      bypassBtn.className = `pve-node-toggle ${node.enabled ? 'on' : 'off'}`;
      bypassBtn.textContent = node.enabled ? 'ON' : 'OFF';
      bypassBtn.title = node.enabled ? 'Bypass node (B)' : 'Enable node (B)';
      bypassBtn.setAttribute(
        'aria-label',
        `${node.enabled ? 'Bypass' : 'Enable'} ${node.title}`
      );
      bypassBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onToggleNodeEnabled(node.id, !node.enabled);
      });
      actionsWrap.appendChild(bypassBtn);
    }

    if (!isSoleSink) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'pve-node-del';
      delBtn.textContent = '×';
      delBtn.title = 'Delete node (Del)';
      delBtn.setAttribute('aria-label', `Delete ${node.title}`);
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onDeleteNode(node.id);
      });
      actionsWrap.appendChild(delBtn);
    }
    header.appendChild(actionsWrap);

    header.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('.pve-node-header-actions')) return;
      this.closeNodePicker();
      this.dragNodeId = node.id;
      this.dragStartMouseX = e.clientX;
      this.dragStartMouseY = e.clientY;
      this.dragStartNodeX = node.position.x;
      this.dragStartNodeY = node.position.y;
      this.callbacks.onSelectNode(node.id);
      e.stopPropagation();
    });

    const body = document.createElement('div');
    body.className = 'pve-node-body';

    const rowCount = Math.max(node.inputs.length, node.outputs.length);
    for (let i = 0; i < rowCount; i++) {
      const row = document.createElement('div');
      row.className = 'pve-pin-row';

      const inPin = node.inputs[i];
      if (inPin) {
        const regIn = def.inputs.find((p) => p.id === inPin.id);
        const isMulti = (inPin.cardinality ?? regIn?.cardinality) === 'multi';

        const pinEl = document.createElement('button');
        pinEl.type = 'button';
        pinEl.className = `pve-pin pve-pin-in ${isMulti ? 'pve-pin-multi' : ''}`;
        pinEl.dataset.nodeId = node.id;
        pinEl.dataset.pinId = inPin.id;
        pinEl.dataset.pinDir = 'in';
        pinEl.dataset.stream = inPin.stream;
        pinEl.title = `Input (${inPin.stream}${isMulti ? ', multi' : ''}) — Drag/Drop wire or Alt+Click to break`;

        const dot = document.createElement('span');
        dot.className = 'pve-pin-dot';
        dot.style.backgroundColor = STREAM_COLORS[inPin.stream] ?? '#94a3b8';
        const lbl = document.createElement('span');
        lbl.textContent = inPin.label;
        pinEl.append(dot, lbl);

        pinEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          if (e.altKey) {
            this.breakConnectionsForPin(node.id, inPin.id, false);
            return;
          }
          const coords = this.getPinWorldCoords(node, inPin.id, false);
          this.wiringFrom = {
            direction: 'fromInput',
            nodeId: node.id,
            pinId: inPin.id,
            stream: inPin.stream,
            x: coords.x,
            y: coords.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
          };
          this.previewPathEl.setAttribute(
            'stroke',
            STREAM_COLORS[inPin.stream] ?? '#38bdf8'
          );
          this.previewPathEl.style.display = 'block';
          this.updatePreviewWire(coords.x, coords.y);
          this.highlightCompatiblePins('fromInput', inPin.stream, node.id);
        });

        pinEl.addEventListener('pointerup', (e) => {
          if (
            this.wiringFrom &&
            this.wiringFrom.direction === 'fromOutput' &&
            isPinStreamCompatible(this.wiringFrom.stream, inPin.stream) &&
            this.wiringFrom.nodeId !== node.id
          ) {
            e.stopPropagation();
            this.callbacks.onConnectPins(
              this.wiringFrom.nodeId,
              this.wiringFrom.pinId,
              node.id,
              inPin.id,
              this.wiringFrom.stream
            );
            this.finishWiring();
          }
        });

        row.appendChild(pinEl);
      } else {
        row.appendChild(document.createElement('div'));
      }

      const outPin = node.outputs[i];
      if (outPin) {
        const pinEl = document.createElement('button');
        pinEl.type = 'button';
        pinEl.className = 'pve-pin pve-pin-out';
        pinEl.dataset.nodeId = node.id;
        pinEl.dataset.pinId = outPin.id;
        pinEl.dataset.pinDir = 'out';
        pinEl.dataset.stream = outPin.stream;
        pinEl.title = `Output (${outPin.stream}) — Drag to compatible pin or empty canvas`;

        const lbl = document.createElement('span');
        lbl.textContent = outPin.label;
        const dot = document.createElement('span');
        dot.className = 'pve-pin-dot';
        dot.style.backgroundColor = STREAM_COLORS[outPin.stream] ?? '#94a3b8';
        pinEl.append(lbl, dot);

        pinEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          if (e.altKey) {
            this.breakConnectionsForPin(node.id, outPin.id, true);
            return;
          }
          const coords = this.getPinWorldCoords(node, outPin.id, true);
          this.wiringFrom = {
            direction: 'fromOutput',
            nodeId: node.id,
            pinId: outPin.id,
            stream: outPin.stream,
            x: coords.x,
            y: coords.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
          };
          this.previewPathEl.setAttribute(
            'stroke',
            STREAM_COLORS[outPin.stream] ?? '#38bdf8'
          );
          this.previewPathEl.style.display = 'block';
          this.updatePreviewWire(coords.x, coords.y);
          this.highlightCompatiblePins('fromOutput', outPin.stream, node.id);
        });

        pinEl.addEventListener('pointerup', (e) => {
          if (
            this.wiringFrom &&
            this.wiringFrom.direction === 'fromInput' &&
            isPinStreamCompatible(outPin.stream, this.wiringFrom.stream) &&
            this.wiringFrom.nodeId !== node.id
          ) {
            e.stopPropagation();
            this.callbacks.onConnectPins(
              node.id,
              outPin.id,
              this.wiringFrom.nodeId,
              this.wiringFrom.pinId,
              outPin.stream
            );
            this.finishWiring();
          }
        });

        row.appendChild(pinEl);
      }
      body.appendChild(row);
    }

    const footer = document.createElement('button');
    footer.type = 'button';
    footer.className = 'pve-node-footer';
    footer.addEventListener('click', () => this.callbacks.onSelectNode(node.id));
    const metric = document.createElement('span');
    metric.className = 'pve-node-metric';
    metric.textContent = this.nodeMetrics[node.id] || node.category;
    const exec = getExecBadgeLabel(def);
    const execPill = document.createElement('span');
    execPill.className = `exec-badge ${exec.cls}`;
    execPill.textContent = exec.text;
    footer.append(metric, execPill);

    card.append(header, body, footer);
    return card;
  }

  private breakConnectionsForPin(
    nodeId: string,
    pinId: string,
    isOutput: boolean
  ): void {
    if (!this.graph) return;
    const matches = this.graph.connections.filter((c: PVEConnection) =>
      isOutput
        ? c.fromNodeId === nodeId && c.fromPinId === pinId
        : c.toNodeId === nodeId && c.toPinId === pinId
    );
    for (const c of matches) {
      this.callbacks.onDeleteConnection(c.id);
    }
  }

  private highlightCompatiblePins(
    direction: 'fromOutput' | 'fromInput' | null,
    stream: PVEPinStreamType | null,
    excludeNodeId?: string
  ): void {
    const inPins = this.nodesLayerEl.querySelectorAll<HTMLElement>('.pve-pin-in');
    for (const pin of inPins) {
      const targetStream = pin.dataset.stream as PVEPinStreamType | undefined;
      const ok =
        direction === 'fromOutput' &&
        stream !== null &&
        targetStream !== undefined &&
        isPinStreamCompatible(stream, targetStream) &&
        pin.dataset.nodeId !== excludeNodeId;
      pin.classList.toggle('compatible-target', ok);
    }

    const outPins = this.nodesLayerEl.querySelectorAll<HTMLElement>('.pve-pin-out');
    for (const pin of outPins) {
      const srcStream = pin.dataset.stream as PVEPinStreamType | undefined;
      const ok =
        direction === 'fromInput' &&
        stream !== null &&
        srcStream !== undefined &&
        isPinStreamCompatible(srcStream, stream) &&
        pin.dataset.nodeId !== excludeNodeId;
      pin.classList.toggle('compatible-target', ok);
    }
  }

  private updatePreviewWire(toX: number, toY: number): void {
    if (!this.wiringFrom) return;
    const x1 = this.wiringFrom.x;
    const y1 = this.wiringFrom.y;
    const dx = Math.max(48, Math.abs(toX - x1) * 0.48);
    if (this.wiringFrom.direction === 'fromOutput') {
      this.previewPathEl.setAttribute(
        'd',
        `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${toX - dx} ${toY}, ${toX} ${toY}`
      );
    } else {
      this.previewPathEl.setAttribute(
        'd',
        `M ${toX} ${toY} C ${toX + dx} ${toY}, ${x1 - dx} ${y1}, ${x1} ${y1}`
      );
    }
  }

  private finishWiring(): void {
    this.wiringFrom = null;
    this.previewPathEl.style.display = 'none';
    this.highlightCompatiblePins(null, null);
  }

  private getPinWorldCoords(
    node: PVENode,
    pinId: string,
    isOutput: boolean
  ): { x: number; y: number } {
    const list = isOutput ? node.outputs : node.inputs;
    const index = Math.max(
      0,
      list.findIndex((p) => p.id === pinId)
    );
    return {
      x: node.position.x + (isOutput ? NODE_WIDTH : 0),
      y:
        node.position.y +
        NODE_HEADER_HEIGHT +
        (PIN_ROW_START_Y - NODE_HEADER_HEIGHT) +
        index * PIN_ROW_HEIGHT,
    };
  }

  private renderWires(): void {
    if (!this.graph) return;
    this.svgEl.innerHTML = '';

    const nodeMap = new Map(this.graph.nodes.map((n) => [n.id, n]));
    for (const conn of this.graph.connections) {
      const fromNode = nodeMap.get(conn.fromNodeId);
      const toNode = nodeMap.get(conn.toNodeId);
      if (!fromNode || !toNode) continue;

      const p1 = this.getPinWorldCoords(fromNode, conn.fromPinId, true);
      const p2 = this.getPinWorldCoords(toNode, conn.toPinId, false);
      const dx = Math.max(48, Math.abs(p2.x - p1.x) * 0.48);
      const d = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;

      const isSelected = conn.id === this.selectedConnectionId;
      const active = fromNode.enabled && toNode.enabled;

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute(
        'stroke',
        isSelected ? '#ffffff' : (STREAM_COLORS[conn.stream] ?? '#94a3b8')
      );
      path.setAttribute(
        'stroke-width',
        isSelected ? '3.8' : active ? '2.4' : '1.6'
      );
      path.setAttribute('stroke-opacity', active || isSelected ? '0.92' : '0.35');
      if (!active && !isSelected) {
        path.setAttribute('stroke-dasharray', '5 5');
      }

      const hitPath = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'path'
      );
      hitPath.setAttribute('d', d);
      hitPath.setAttribute('fill', 'none');
      hitPath.setAttribute('stroke', 'transparent');
      hitPath.setAttribute('stroke-width', '14');
      hitPath.style.pointerEvents = 'stroke';
      hitPath.style.cursor = 'pointer';
      hitPath.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.altKey) {
          this.callbacks.onDeleteConnection(conn.id);
        } else {
          this.selectedConnectionId = conn.id;
          this.renderWires();
        }
      });

      this.svgEl.append(path, hitPath);
    }

    this.svgEl.appendChild(this.previewPathEl);
  }

  private bindPointerEvents(): void {
    let rmbMoved = false;
    let rmbDownX = 0;
    let rmbDownY = 0;

    this.viewportEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (rmbMoved) return;
      const rect = this.viewportEl.getBoundingClientRect();
      const g = this.screenToGraph(e.clientX, e.clientY);
      this.openNodePicker(
        e.clientX - rect.left,
        e.clientY - rect.top,
        g.x,
        g.y,
        null
      );
    });

    this.viewportEl.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.node-picker-popover')) return;
      this.closeNodePicker();

      if ((e.target as HTMLElement).closest('.pve-node')) return;

      this.selectedConnectionId = null;
      this.renderWires();

      if (e.button === 2 || e.button === 1 || e.button === 0) {
        this.isPanning = true;
        this.panStartX = e.clientX - this.panX;
        this.panStartY = e.clientY - this.panY;
        rmbDownX = e.clientX;
        rmbDownY = e.clientY;
        rmbMoved = false;
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.wiringFrom) {
        const g = this.screenToGraph(e.clientX, e.clientY);
        this.updatePreviewWire(g.x, g.y);
        return;
      }

      if (this.dragNodeId && this.graph) {
        const dx = (e.clientX - this.dragStartMouseX) / this.zoom;
        const dy = (e.clientY - this.dragStartMouseY) / this.zoom;
        const nx = Math.round(this.dragStartNodeX + dx);
        const ny = Math.round(this.dragStartNodeY + dy);
        const node = this.graph.nodes.find((n) => n.id === this.dragNodeId);
        const el = this.nodeEls.get(this.dragNodeId);
        if (node && el) {
          node.position.x = nx;
          node.position.y = ny;
          el.style.left = `${nx}px`;
          el.style.top = `${ny}px`;
          this.renderWires();
        }
      } else if (this.isPanning) {
        if (Math.hypot(e.clientX - rmbDownX, e.clientY - rmbDownY) > 6) {
          rmbMoved = true;
        }
        this.panX = Math.round(e.clientX - this.panStartX);
        this.panY = Math.round(e.clientY - this.panStartY);
        this.applyTransform();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.wiringFrom) {
        const w = this.wiringFrom;
        const target = e.target as HTMLElement | null;

        if (w.direction === 'fromOutput') {
          const targetPin = target?.closest<HTMLElement>('.pve-pin-in');
          const targetStream = targetPin?.dataset.stream as PVEPinStreamType | undefined;
          if (
            targetPin &&
            targetPin.dataset.nodeId &&
            targetPin.dataset.pinId &&
            targetStream &&
            isPinStreamCompatible(w.stream, targetStream) &&
            targetPin.dataset.nodeId !== w.nodeId
          ) {
            this.callbacks.onConnectPins(
              w.nodeId,
              w.pinId,
              targetPin.dataset.nodeId,
              targetPin.dataset.pinId,
              w.stream
            );
            this.finishWiring();
            return;
          }
        } else {
          const targetPin = target?.closest<HTMLElement>('.pve-pin-out');
          const srcStream = targetPin?.dataset.stream as PVEPinStreamType | undefined;
          if (
            targetPin &&
            targetPin.dataset.nodeId &&
            targetPin.dataset.pinId &&
            srcStream &&
            isPinStreamCompatible(srcStream, w.stream) &&
            targetPin.dataset.nodeId !== w.nodeId
          ) {
            this.callbacks.onConnectPins(
              targetPin.dataset.nodeId,
              targetPin.dataset.pinId,
              w.nodeId,
              w.pinId,
              srcStream
            );
            this.finishWiring();
            return;
          }
        }

        // If dragged >= 12px onto empty canvas (not onto a node), open pin-filtered Node Picker
        const dragDist = Math.hypot(e.clientX - w.startClientX, e.clientY - w.startClientY);
        if (dragDist >= 12 && !target?.closest('.pve-node')) {
          const rect = this.viewportEl.getBoundingClientRect();
          if (
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom
          ) {
            const g = this.screenToGraph(e.clientX, e.clientY);
            this.openNodePicker(
              e.clientX - rect.left,
              e.clientY - rect.top,
              g.x,
              g.y,
              {
                direction: w.direction,
                nodeId: w.nodeId,
                pinId: w.pinId,
                stream: w.stream,
              }
            );
          }
        }

        this.finishWiring();
      }

      if (this.dragNodeId && this.graph) {
        const node = this.graph.nodes.find((n) => n.id === this.dragNodeId);
        if (node) {
          this.callbacks.onMoveNode(node.id, node.position.x, node.position.y);
        }
      }
      this.dragNodeId = null;
      this.isPanning = false;
    });

    this.viewportEl.addEventListener(
      'wheel',
      (e) => {
        if ((e.target as HTMLElement | null)?.closest('.node-picker-list')) {
          return;
        }
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.06 : 0.06;
        this.setZoom(this.zoom + delta);
      },
      { passive: false }
    );
  }
}
