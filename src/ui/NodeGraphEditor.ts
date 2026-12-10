import type {
  PVEConnection,
  PVEGraph,
  PVENode,
  PVENodeType,
  PVEPinStreamType,
} from '../types/pve';

export interface NodeGraphEditorCallbacks {
  onSelectNode: (nodeId: string) => void;
  onToggleNodeEnabled: (nodeId: string, enabled: boolean) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onAddNode: (type: PVENodeType, position: { x: number; y: number }) => void;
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
}

const NODE_WIDTH = 208;
const NODE_HEADER_HEIGHT = 40;
const PIN_ROW_START_Y = 58;
const PIN_ROW_HEIGHT = 22;

const STREAM_COLORS: Record<PVEPinStreamType, string> = {
  recipe: '#38bdf8',
  skeleton: '#34d399',
  mesh: '#fbbf24',
  foliagePalette: '#a78bfa',
  foliageInstances: '#4ade80',
  output: '#f472b6',
};

const CATEGORY_CLASS: Record<PVENode['category'], string> = {
  Input: 'cat-input',
  Growth: 'cat-growth',
  Modifier: 'cat-modifier',
  Mesh: 'cat-mesh',
  Foliage: 'cat-foliage',
  Output: 'cat-output',
};

const ADDABLE_NODE_TYPES: { type: PVENodeType; label: string; group: string }[] = [
  { type: 'twist', label: 'Twist & Noise', group: 'Modifier' },
  { type: 'scale', label: 'PVE Scale', group: 'Modifier' },
  { type: 'gravity', label: 'PVE Gravity', group: 'Modifier' },
  { type: 'carve', label: 'PVE Carve', group: 'Modifier' },
  { type: 'grafter', label: 'Graft Distributor', group: 'Growth' },
  { type: 'grower', label: 'PVE Grower', group: 'Growth' },
  { type: 'meshBuilder', label: 'Mesh Builder', group: 'Mesh' },
  { type: 'foliagePalette', label: 'Foliage Palette', group: 'Foliage' },
  { type: 'foliageDistributor', label: 'Foliage Distributor', group: 'Foliage' },
];

const PROTECTED_TYPES = new Set<PVENodeType>(['preset', 'output']);

export class NodeGraphEditor {
  readonly element: HTMLElement;
  private viewportEl: HTMLElement;
  private stageEl: HTMLElement;
  private svgEl: SVGSVGElement;
  private previewPathEl: SVGPathElement;
  private nodesLayerEl: HTMLElement;
  private zoomLabelEl: HTMLElement;
  private addNodeSelect: HTMLSelectElement;
  private contextMenuEl: HTMLElement;

  private graph: PVEGraph | null = null;
  private selectedNodeId = 'n_grower';
  private selectedConnectionId: string | null = null;
  private nodeMetrics: Record<string, string> = {};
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
    nodeId: string;
    pinId: string;
    stream: PVEPinStreamType;
    x: number;
    y: number;
  } | null = null;

  constructor(private callbacks: NodeGraphEditorCallbacks) {
    this.element = document.createElement('section');
    this.element.className = 'node-graph-view hidden';
    this.element.setAttribute('aria-label', 'PVE Node Graph Editor');

    const toolbar = document.createElement('div');
    toolbar.className = 'graph-toolbar';

    const leftTools = document.createElement('div');
    leftTools.className = 'graph-toolbar-controls';

    this.addNodeSelect = document.createElement('select');
    this.addNodeSelect.className = 'studio-select graph-add-select';
    this.addNodeSelect.setAttribute('aria-label', 'Select node type to add');
    for (const item of ADDABLE_NODE_TYPES) {
      const opt = document.createElement('option');
      opt.value = item.type;
      opt.textContent = `+ ${item.label} (${item.group})`;
      this.addNodeSelect.appendChild(opt);
    }

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'studio-btn studio-btn-sm studio-btn-primary';
    addBtn.textContent = 'Add Node';
    addBtn.addEventListener('click', () => {
      const center = this.getViewportCenterGraphCoords();
      this.callbacks.onAddNode(this.addNodeSelect.value as PVENodeType, center);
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

    leftTools.append(this.addNodeSelect, addBtn, dupBtn, delBtn, layoutBtn);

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

    this.viewportEl = document.createElement('div');
    this.viewportEl.className = 'graph-viewport';

    this.stageEl = document.createElement('div');
    this.stageEl.className = 'graph-stage';

    this.svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgEl.setAttribute('class', 'graph-wires-svg');
    this.svgEl.setAttribute('width', '2800');
    this.svgEl.setAttribute('height', '1600');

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

    // UE5 Right-Click Context Menu for spawning nodes at cursor
    this.contextMenuEl = this.buildContextMenu();
    this.viewportEl.appendChild(this.contextMenuEl);

    const legend = document.createElement('div');
    legend.className = 'graph-legend';
    const streams: { label: string; stream: PVEPinStreamType }[] = [
      { label: 'Recipe', stream: 'recipe' },
      { label: 'Skeleton', stream: 'skeleton' },
      { label: 'Swept Mesh', stream: 'mesh' },
      { label: 'Foliage Palette', stream: 'foliagePalette' },
      { label: 'Foliage Instances', stream: 'foliageInstances' },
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
      'RMB: Context Menu / Pan · Drag Pin→Pin: Wire · Alt+Click Pin/Wire: Break Link · Del: Remove · Ctrl+D: Duplicate';
    legend.appendChild(hintSpan);

    this.element.append(toolbar, this.viewportEl, legend);
    this.bindPointerEvents();
    this.applyTransform();
  }

  private buildContextMenu(): HTMLElement {
    const menu = document.createElement('div');
    menu.className = 'graph-context-menu hidden';
    menu.setAttribute('role', 'menu');

    const hdr = document.createElement('div');
    hdr.className = 'graph-context-header';
    hdr.textContent = 'Add PVE Node';
    menu.appendChild(hdr);

    for (const item of ADDABLE_NODE_TYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'graph-context-item';
      btn.setAttribute('role', 'menuitem');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = item.label;
      const grpSpan = document.createElement('span');
      grpSpan.className = 'graph-context-cat';
      grpSpan.textContent = item.group;
      btn.append(nameSpan, grpSpan);
      btn.addEventListener('click', () => {
        const x = Number(menu.dataset.graphX || 480);
        const y = Number(menu.dataset.graphY || 220);
        menu.classList.add('hidden');
        this.callbacks.onAddNode(item.type, { x, y });
      });
      menu.appendChild(btn);
    }
    return menu;
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle('hidden', !visible);
    this.contextMenuEl.classList.add('hidden');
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
    nodeMetrics: Record<string, string>
  ): void {
    this.graph = graph;
    this.selectedNodeId = selectedNodeId;
    this.nodeMetrics = nodeMetrics;

    this.nodesLayerEl.innerHTML = '';
    this.nodeEls.clear();

    for (const node of graph.nodes) {
      const card = this.createNodeElement(node);
      this.nodeEls.set(node.id, card);
      this.nodesLayerEl.appendChild(card);
    }

    this.renderWires();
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
      maxY = Math.max(maxY, n.position.y + 135);
    }

    const contentW = Math.max(300, maxX - minX + 90);
    const contentH = Math.max(200, maxY - minY + 90);
    const fitZoom = Math.min(
      1.05,
      Math.max(
        0.42,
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
    this.zoom = Number(Math.min(1.5, Math.max(0.35, nextZoom)).toFixed(2));
    this.applyTransform();
  }

  private applyTransform(): void {
    this.stageEl.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.zoomLabelEl.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  private createNodeElement(node: PVENode): HTMLElement {
    const card = document.createElement('article');
    card.className = `pve-node ${CATEGORY_CLASS[node.category]} ${
      node.id === this.selectedNodeId ? 'selected' : ''
    } ${!node.enabled ? 'bypassed' : ''}`;
    card.dataset.nodeId = node.id;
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

    if (!PROTECTED_TYPES.has(node.type)) {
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
      this.contextMenuEl.classList.add('hidden');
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
        const pinEl = document.createElement('button');
        pinEl.type = 'button';
        pinEl.className = 'pve-pin pve-pin-in';
        pinEl.dataset.nodeId = node.id;
        pinEl.dataset.pinId = inPin.id;
        pinEl.dataset.pinDir = 'in';
        pinEl.dataset.stream = inPin.stream;
        pinEl.title = `Input (${inPin.stream}) — Drop wire here or Alt+Click to break link`;

        const dot = document.createElement('span');
        dot.className = 'pve-pin-dot';
        dot.style.backgroundColor = STREAM_COLORS[inPin.stream];
        const lbl = document.createElement('span');
        lbl.textContent = inPin.label;
        pinEl.append(dot, lbl);

        pinEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (e.altKey) {
            this.breakConnectionsForPin(node.id, inPin.id, false);
          } else if (
            this.wiringFrom &&
            this.wiringFrom.stream === inPin.stream &&
            this.wiringFrom.nodeId !== node.id
          ) {
            this.callbacks.onConnectPins(
              this.wiringFrom.nodeId,
              this.wiringFrom.pinId,
              node.id,
              inPin.id,
              inPin.stream
            );
            this.finishWiring();
          }
        });

        pinEl.addEventListener('pointerup', (e) => {
          if (
            this.wiringFrom &&
            this.wiringFrom.stream === inPin.stream &&
            this.wiringFrom.nodeId !== node.id
          ) {
            e.stopPropagation();
            this.callbacks.onConnectPins(
              this.wiringFrom.nodeId,
              this.wiringFrom.pinId,
              node.id,
              inPin.id,
              inPin.stream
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
        pinEl.title = `Output (${outPin.stream}) — Drag to compatible input pin or Alt+Click to break`;

        const lbl = document.createElement('span');
        lbl.textContent = outPin.label;
        const dot = document.createElement('span');
        dot.className = 'pve-pin-dot';
        dot.style.backgroundColor = STREAM_COLORS[outPin.stream];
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
            nodeId: node.id,
            pinId: outPin.id,
            stream: outPin.stream,
            x: coords.x,
            y: coords.y,
          };
          this.previewPathEl.setAttribute('stroke', STREAM_COLORS[outPin.stream]);
          this.previewPathEl.style.display = 'block';
          this.updatePreviewWire(coords.x, coords.y);
          this.highlightCompatiblePins(outPin.stream, node.id);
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
    footer.appendChild(metric);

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
    stream: PVEPinStreamType | null,
    excludeNodeId?: string
  ): void {
    const pins = this.nodesLayerEl.querySelectorAll<HTMLElement>(
      '.pve-pin-in'
    );
    for (const pin of pins) {
      const ok =
        stream !== null &&
        pin.dataset.stream === stream &&
        pin.dataset.nodeId !== excludeNodeId;
      pin.classList.toggle('compatible-target', ok);
    }
  }

  private updatePreviewWire(toX: number, toY: number): void {
    if (!this.wiringFrom) return;
    const x1 = this.wiringFrom.x;
    const y1 = this.wiringFrom.y;
    const dx = Math.max(48, Math.abs(toX - x1) * 0.48);
    this.previewPathEl.setAttribute(
      'd',
      `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${toX - dx} ${toY}, ${toX} ${toY}`
    );
  }

  private finishWiring(): void {
    this.wiringFrom = null;
    this.previewPathEl.style.display = 'none';
    this.highlightCompatiblePins(null);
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
        isSelected ? '#ffffff' : STREAM_COLORS[conn.stream]
      );
      path.setAttribute(
        'stroke-width',
        isSelected ? '3.8' : active ? '2.4' : '1.6'
      );
      path.setAttribute('stroke-opacity', active || isSelected ? '0.92' : '0.35');
      if (!active && !isSelected) {
        path.setAttribute('stroke-dasharray', '5 5');
      }

      // Wide clickable hit path for wire selection / Alt+Click delete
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
      this.contextMenuEl.style.left = `${Math.min(
        rect.width - 210,
        Math.max(8, e.clientX - rect.left)
      )}px`;
      this.contextMenuEl.style.top = `${Math.min(
        rect.height - 290,
        Math.max(8, e.clientY - rect.top)
      )}px`;
      this.contextMenuEl.dataset.graphX = String(Math.round(g.x));
      this.contextMenuEl.dataset.graphY = String(Math.round(g.y));
      this.contextMenuEl.classList.remove('hidden');
    });

    this.viewportEl.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.graph-context-menu')) return;
      this.contextMenuEl.classList.add('hidden');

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
        const targetPin = (e.target as HTMLElement | null)?.closest<HTMLElement>(
          '.pve-pin-in'
        );
        if (
          targetPin &&
          targetPin.dataset.nodeId &&
          targetPin.dataset.pinId &&
          targetPin.dataset.stream === this.wiringFrom.stream &&
          targetPin.dataset.nodeId !== this.wiringFrom.nodeId
        ) {
          this.callbacks.onConnectPins(
            this.wiringFrom.nodeId,
            this.wiringFrom.pinId,
            targetPin.dataset.nodeId,
            targetPin.dataset.pinId,
            this.wiringFrom.stream
          );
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
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.06 : 0.06;
        this.setZoom(this.zoom + delta);
      },
      { passive: false }
    );
  }
}
