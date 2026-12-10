import type {
  BarkStyle,
  CarveMode,
  CarveNodeParams,
  FoliageDistributionMethod,
  FoliageDistributorNodeParams,
  FoliagePaletteNodeParams,
  GrafterNodeParams,
  GravityNodeParams,
  GrowerNodeParams,
  LeafShape,
  MeshBuilderNodeParams,
  OutputNodeParams,
  PhyllotaxyMode,
  PresetNodeParams,
  PVEGeneratedTree,
  PVEGraph,
  PVENode,
  ScaleNodeParams,
  StudioLightingMood,
  TwistNodeParams,
  ViewportRenderMode,
} from '../types/pve';
import { PVE_PRESETS } from '../pve/presets';
import type { CameraPresetId } from '../xr/TreeStudioScene';
import {
  generateUE5PluginFiles,
  type UE5PluginFile,
} from '../ue5/pluginGenerator';
import { serializePVEFile } from '../export/pveExporter';

export type StudioViewTab = 'viewport' | 'graph' | 'ue5';

export interface StudioUICallbacks {
  onSelectPreset: (presetId: string) => void;
  onRandomizeSeed: () => void;
  onSwitchViewTab: (tab: StudioViewTab) => void;
  onSelectNode: (nodeId: string) => void;
  onUpdateNodeParams: (nodeId: string, updater: (node: PVENode) => void) => void;
  onToggleNodeEnabled: (nodeId: string, enabled: boolean) => void;
  onSelectRenderMode: (mode: ViewportRenderMode) => void;
  onSelectLightingMood: (mood: StudioLightingMood) => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onToggleWind: (enabled: boolean) => void;
  onToggleScaleRef: (visible: boolean) => void;
  onToggleSpatialCard: (visible: boolean) => void;
  onToggleGameView?: (enabled: boolean) => void;
  onExportPVE: () => void;
  onImportPVEFile: (file: File) => void;
  onExportGLB: () => void;
  onDownloadUE5Plugin: () => void;
  onEnterXR: () => void;
}

export class StudioUI {
  readonly root: HTMLElement;
  readonly workspace: HTMLElement;
  private presetSelect: HTMLSelectElement;
  private tabButtons = new Map<StudioViewTab, HTMLButtonElement>();
  private renderModeButtons = new Map<ViewportRenderMode, HTMLButtonElement>();
  private moodButtons = new Map<StudioLightingMood, HTMLButtonElement>();
  private windToggleBtn!: HTMLButtonElement;
  private scaleToggleBtn!: HTMLButtonElement;
  private xrCardToggleBtn!: HTMLButtonElement;
  private gameViewToggleBtn!: HTMLButtonElement;
  private hotkeysBtn!: HTMLButtonElement;
  private enterXRBtn!: HTMLButtonElement;

  private inspectorPanel!: HTMLElement;
  private inspectorBody!: HTMLElement;
  private inspectorToggleBtn!: HTMLButtonElement;
  private nodeSelectorStrip!: HTMLElement;
  private metricsGrid!: HTMLElement;
  private bottomDock!: HTMLElement;
  private dockBody!: HTMLElement;
  private dockCollapseBtn!: HTMLButtonElement;
  private shortcutsWindow!: HTMLElement;

  private ue5ModalEl!: HTMLElement;
  private ue5FileListEl!: HTMLElement;
  private ue5CodeEl!: HTMLElement;
  private ue5FilePathEl!: HTMLElement;
  private ue5CopyBtn!: HTMLButtonElement;

  private toastEl!: HTMLElement;
  private toastTimer: number | null = null;

  private inspectorOpen = true;
  private dockCollapsed = false;
  private shortcutsOpen = false;
  private currentTab: StudioViewTab = 'viewport';
  private ue5Files: UE5PluginFile[] = generateUE5PluginFiles();
  private activeUe5FileKey = this.ue5Files[0].path;
  private latestTree?: PVEGeneratedTree;
  private selectedNodeId = 'n_grower';
  private windEnabled = true;
  private scaleRefVisible = false;
  private spatialCardVisible = false;
  private gameViewActive = false;

  constructor(
    mountTarget: HTMLElement,
    private callbacks: StudioUICallbacks
  ) {
    this.root = document.createElement('div');
    this.root.id = 'studio-root';
    this.root.className = 'studio-root';

    this.workspace = document.createElement('div');
    this.workspace.className = 'studio-workspace';

    const topBar = this.buildTopBar();
    this.presetSelect = topBar.presetSelect;
    this.inspectorPanel = this.buildInspectorPanel();
    this.bottomDock = this.buildBottomDock();
    this.shortcutsWindow = this.buildShortcutsWindow();
    this.ue5ModalEl = this.buildUE5Panel();

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'studio-toast hidden';
    this.toastEl.setAttribute('role', 'status');

    this.workspace.append(
      this.inspectorPanel,
      this.bottomDock,
      this.shortcutsWindow,
      this.ue5ModalEl,
      this.toastEl
    );
    this.root.append(topBar.el, this.workspace);
    mountTarget.appendChild(this.root);

    if (typeof window !== 'undefined' && window.innerWidth <= 860) {
      this.setInspectorOpen(false);
    }
  }

  private buildTopBar(): { el: HTMLElement; presetSelect: HTMLSelectElement } {
    const bar = document.createElement('header');
    bar.className = 'studio-topbar';

    // Left: Brand + Preset + Seed
    const leftGroup = document.createElement('div');
    leftGroup.className = 'topbar-group';

    const brand = document.createElement('div');
    brand.className = 'brand-lockup';
    const brandName = document.createElement('span');
    brandName.className = 'brand-name';
    brandName.textContent = 'PVE Studio';
    const brandTag = document.createElement('span');
    brandTag.className = 'brand-sub';
    brandTag.textContent = 'UE5 Procedural Vegetation';
    brand.append(brandName, brandTag);

    const presetSelect = document.createElement('select');
    presetSelect.className = 'studio-select';
    presetSelect.setAttribute('aria-label', 'Megaplants species preset');
    for (const preset of PVE_PRESETS) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.name;
      presetSelect.appendChild(opt);
    }
    presetSelect.addEventListener('change', () => {
      this.callbacks.onSelectPreset(presetSelect.value);
    });

    const seedBtn = document.createElement('button');
    seedBtn.type = 'button';
    seedBtn.className = 'studio-btn';
    seedBtn.textContent = 'New Seed';
    seedBtn.addEventListener('click', () => this.callbacks.onRandomizeSeed());

    leftGroup.append(brand, presetSelect, seedBtn);

    // Center: View mode tabs
    const centerGroup = document.createElement('nav');
    centerGroup.className = 'topbar-tabs';
    centerGroup.setAttribute('aria-label', 'Workspace mode');

    const tabs: { id: StudioViewTab; label: string }[] = [
      { id: 'viewport', label: '3D Viewport' },
      { id: 'graph', label: 'PVE Node Graph' },
      { id: 'ue5', label: 'UE5 Plugin & .pve' },
    ];
    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab-btn ${tab.id === 'viewport' ? 'active' : ''}`;
      btn.textContent = tab.label;
      btn.dataset.viewTab = tab.id;
      btn.addEventListener('click', () => this.callbacks.onSwitchViewTab(tab.id));
      this.tabButtons.set(tab.id, btn);
      centerGroup.appendChild(btn);
    }

    // Right: Export / Import / UE5 / XR
    const rightGroup = document.createElement('div');
    rightGroup.className = 'topbar-group';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.pve,.json';
    fileInput.className = 'hidden';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) {
        this.callbacks.onImportPVEFile(file);
        fileInput.value = '';
      }
    });

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'studio-btn';
    importBtn.textContent = 'Import .pve';
    importBtn.addEventListener('click', () => fileInput.click());

    const exportPveBtn = document.createElement('button');
    exportPveBtn.type = 'button';
    exportPveBtn.className = 'studio-btn studio-btn-primary';
    exportPveBtn.textContent = 'Export .pve';
    exportPveBtn.addEventListener('click', () => this.callbacks.onExportPVE());

    const exportGlbBtn = document.createElement('button');
    exportGlbBtn.type = 'button';
    exportGlbBtn.className = 'studio-btn';
    exportGlbBtn.textContent = 'Export .glb';
    exportGlbBtn.addEventListener('click', () => this.callbacks.onExportGLB());

    const pluginBtn = document.createElement('button');
    pluginBtn.type = 'button';
    pluginBtn.className = 'studio-btn studio-btn-accent';
    pluginBtn.textContent = 'UE5 Plugin (.zip)';
    pluginBtn.addEventListener('click', () =>
      this.callbacks.onDownloadUE5Plugin()
    );

    this.enterXRBtn = document.createElement('button');
    this.enterXRBtn.type = 'button';
    this.enterXRBtn.className = 'studio-btn hidden';
    this.enterXRBtn.textContent = 'Enter XR';
    this.enterXRBtn.addEventListener('click', () => this.callbacks.onEnterXR());

    this.hotkeysBtn = document.createElement('button');
    this.hotkeysBtn.type = 'button';
    this.hotkeysBtn.className = 'studio-btn';
    this.hotkeysBtn.textContent = 'Hotkeys (H)';
    this.hotkeysBtn.title = 'Show UE5 Viewport & Graph Shortcuts (H or ?)';
    this.hotkeysBtn.addEventListener('click', () => this.toggleShortcutsWindow());

    const resetWinBtn = document.createElement('button');
    resetWinBtn.type = 'button';
    resetWinBtn.className = 'studio-btn';
    resetWinBtn.textContent = 'Reset UI';
    resetWinBtn.title = 'Reset moved or resized floating UI windows';
    resetWinBtn.addEventListener('click', () => {
      this.resetWindowLayouts();
      this.showToast('Reset floating window positions.');
    });

    this.inspectorToggleBtn = document.createElement('button');
    this.inspectorToggleBtn.type = 'button';
    this.inspectorToggleBtn.className = 'studio-btn';
    this.inspectorToggleBtn.textContent = 'Hide Inspector';
    this.inspectorToggleBtn.addEventListener('click', () =>
      this.setInspectorOpen(!this.inspectorOpen)
    );

    rightGroup.append(
      fileInput,
      importBtn,
      exportPveBtn,
      exportGlbBtn,
      pluginBtn,
      this.enterXRBtn,
      this.hotkeysBtn,
      resetWinBtn,
      this.inspectorToggleBtn
    );

    bar.append(leftGroup, centerGroup, rightGroup);
    return { el: bar, presetSelect };
  }

  private buildInspectorPanel(): HTMLElement {
    const panel = document.createElement('aside');
    panel.className = 'inspector-panel';
    panel.setAttribute('aria-label', 'PVE Node Parameter Inspector');

    const header = document.createElement('div');
    header.className = 'inspector-header window-drag-handle';
    header.title = 'Drag header to move Node Inspector';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'window-title-wrap';
    const gripDots = document.createElement('span');
    gripDots.className = 'window-grip-dots';
    gripDots.textContent = '⋮⋮';
    const title = document.createElement('h2');
    title.className = 'inspector-heading';
    title.textContent = 'Node Inspector';
    titleWrap.append(gripDots, title);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'studio-btn studio-btn-sm';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => this.setInspectorOpen(false));
    header.append(titleWrap, closeBtn);

    this.metricsGrid = document.createElement('div');
    this.metricsGrid.className = 'metrics-grid';

    this.nodeSelectorStrip = document.createElement('div');
    this.nodeSelectorStrip.className = 'node-selector-strip';

    this.inspectorBody = document.createElement('div');
    this.inspectorBody.className = 'inspector-body';

    const resizeGrip = document.createElement('div');
    resizeGrip.className = 'panel-resize-grip';
    resizeGrip.title = 'Drag corner to resize panel';

    panel.append(
      header,
      this.metricsGrid,
      this.nodeSelectorStrip,
      this.inspectorBody,
      resizeGrip
    );

    this.makeWindowDraggable(panel, header);
    this.makePanelResizable(panel, resizeGrip, 280, 560, 260);
    return panel;
  }

  private buildBottomDock(): HTMLElement {
    const dock = document.createElement('div');
    dock.className = 'bottom-dock';

    const headerRow = document.createElement('div');
    headerRow.className = 'dock-header-row window-drag-handle';
    headerRow.title = 'Drag header to move Viewport Controls';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'window-title-wrap';
    const gripDots = document.createElement('span');
    gripDots.className = 'window-grip-dots';
    gripDots.textContent = '⋮⋮';
    const label = document.createElement('span');
    label.className = 'dock-label';
    label.textContent = 'Viewport Controls';
    titleWrap.append(gripDots, label);

    this.dockCollapseBtn = document.createElement('button');
    this.dockCollapseBtn.type = 'button';
    this.dockCollapseBtn.className = 'studio-btn studio-btn-sm';
    this.dockCollapseBtn.textContent = 'Hide Controls';
    this.dockCollapseBtn.addEventListener('click', () => {
      this.dockCollapsed = !this.dockCollapsed;
      this.dockBody.classList.toggle('hidden', this.dockCollapsed);
      this.dockCollapseBtn.textContent = this.dockCollapsed
        ? 'Show Controls'
        : 'Hide Controls';
    });

    headerRow.append(titleWrap, this.dockCollapseBtn);

    this.dockBody = document.createElement('div');
    this.dockBody.className = 'dock-body';

    // Render mode group
    const modeGroup = document.createElement('div');
    modeGroup.className = 'dock-group';
    const modes: { id: ViewportRenderMode; label: string }[] = [
      { id: 'pbr', label: 'PBR' },
      { id: 'skeleton', label: 'Skeleton' },
      { id: 'windWeights', label: 'Wind Weights' },
      { id: 'foliageMask', label: 'Foliage Masks' },
    ];
    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `studio-btn studio-btn-sm ${m.id === 'pbr' ? 'active' : ''}`;
      btn.textContent = m.label;
      btn.dataset.renderMode = m.id;
      btn.addEventListener('click', () =>
        this.callbacks.onSelectRenderMode(m.id)
      );
      this.renderModeButtons.set(m.id, btn);
      modeGroup.appendChild(btn);
    }

    // Lighting group
    const lightGroup = document.createElement('div');
    lightGroup.className = 'dock-group';
    const moods: { id: StudioLightingMood; label: string }[] = [
      { id: 'studio', label: 'Studio' },
      { id: 'overcast', label: 'Overcast' },
      { id: 'golden', label: 'Golden' },
      { id: 'autumn', label: 'Autumn' },
    ];
    for (const mood of moods) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `studio-btn studio-btn-sm ${mood.id === 'studio' ? 'active' : ''}`;
      btn.textContent = mood.label;
      btn.addEventListener('click', () =>
        this.callbacks.onSelectLightingMood(mood.id)
      );
      this.moodButtons.set(mood.id, btn);
      lightGroup.appendChild(btn);
    }

    // Camera group
    const camGroup = document.createElement('div');
    camGroup.className = 'dock-group';
    const cams: { id: CameraPresetId; label: string }[] = [
      { id: 'hero', label: 'Hero' },
      { id: 'crown', label: 'Crown' },
      { id: 'trunk', label: 'Trunk' },
      { id: 'top', label: 'Top' },
    ];
    for (const c of cams) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-btn studio-btn-sm';
      btn.textContent = c.label;
      btn.addEventListener('click', () =>
        this.callbacks.onSelectCameraPreset(c.id)
      );
      camGroup.appendChild(btn);
    }

    // Toggles
    const toggleGroup = document.createElement('div');
    toggleGroup.className = 'dock-group';

    this.windToggleBtn = document.createElement('button');
    this.windToggleBtn.type = 'button';
    this.windToggleBtn.className = 'studio-btn studio-btn-sm active';
    this.windToggleBtn.textContent = 'Wind: On';
    this.windToggleBtn.addEventListener('click', () => {
      this.windEnabled = !this.windEnabled;
      this.windToggleBtn.classList.toggle('active', this.windEnabled);
      this.windToggleBtn.textContent = this.windEnabled ? 'Wind: On' : 'Wind: Off';
      this.callbacks.onToggleWind(this.windEnabled);
    });

    this.scaleToggleBtn = document.createElement('button');
    this.scaleToggleBtn.type = 'button';
    this.scaleToggleBtn.className = 'studio-btn studio-btn-sm';
    this.scaleToggleBtn.textContent = '1.75m Scale';
    this.scaleToggleBtn.addEventListener('click', () => {
      this.scaleRefVisible = !this.scaleRefVisible;
      this.scaleToggleBtn.classList.toggle('active', this.scaleRefVisible);
      this.callbacks.onToggleScaleRef(this.scaleRefVisible);
    });

    this.xrCardToggleBtn = document.createElement('button');
    this.xrCardToggleBtn.type = 'button';
    this.xrCardToggleBtn.className = 'studio-btn studio-btn-sm';
    this.xrCardToggleBtn.textContent = 'XR Card';
    this.xrCardToggleBtn.addEventListener('click', () => {
      this.spatialCardVisible = !this.spatialCardVisible;
      this.xrCardToggleBtn.classList.toggle('active', this.spatialCardVisible);
      this.callbacks.onToggleSpatialCard(this.spatialCardVisible);
    });

    this.gameViewToggleBtn = document.createElement('button');
    this.gameViewToggleBtn.type = 'button';
    this.gameViewToggleBtn.className = 'studio-btn studio-btn-sm';
    this.gameViewToggleBtn.textContent = 'Game View (G)';
    this.gameViewToggleBtn.title = 'Toggle UE5 Game View (G) to hide helpers & spatial overlays';
    this.gameViewToggleBtn.addEventListener('click', () => {
      this.setGameViewActive(!this.gameViewActive);
      this.callbacks.onToggleGameView?.(this.gameViewActive);
    });

    toggleGroup.append(
      this.windToggleBtn,
      this.scaleToggleBtn,
      this.xrCardToggleBtn,
      this.gameViewToggleBtn
    );

    this.dockBody.append(modeGroup, lightGroup, camGroup, toggleGroup);
    dock.append(headerRow, this.dockBody);
    this.makeWindowDraggable(dock, headerRow);
    return dock;
  }

  private buildShortcutsWindow(): HTMLElement {
    const win = document.createElement('section');
    win.className = 'shortcuts-window hidden';
    win.setAttribute('aria-label', 'UE5 Shortcuts & Controls Reference');

    const header = document.createElement('div');
    header.className = 'inspector-header window-drag-handle';
    header.title = 'Drag header to move Shortcuts window';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'window-title-wrap';
    const grip = document.createElement('span');
    grip.className = 'window-grip-dots';
    grip.textContent = '⋮⋮';
    const h2 = document.createElement('h2');
    h2.className = 'inspector-heading';
    h2.textContent = 'UE5 Shortcuts & Navigation';
    titleWrap.append(grip, h2);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'studio-btn studio-btn-sm';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => this.toggleShortcutsWindow(false));
    header.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'shortcuts-body';

    const sections: { title: string; rows: [string, string][] }[] = [
      {
        title: '3D Viewport (UE5 Navigation)',
        rows: [
          ['RMB + Drag', 'First-person fly look'],
          ['RMB + W / A / S / D', 'Fly forward / strafe'],
          ['RMB + E / Q', 'Fly up / down (Shift = 2.4x sprint)'],
          ['RMB + Mouse Wheel', 'Adjust fly speed (1 – 8)'],
          ['Alt + LMB (or LMB)', 'Orbit camera around target'],
          ['Alt + RMB / Wheel', 'Dolly zoom'],
          ['MMB / Alt + MMB', 'Pan camera plane'],
          ['F', 'Focus camera on tree'],
          ['G', 'Toggle Game View (hide helpers)'],
          ['Alt + 1..4', 'PBR / Skeleton / Wind / Masks'],
          ['1 / 2 / 3 / 4', 'Hero / Crown / Trunk / Top view'],
        ],
      },
      {
        title: 'PVE Node Graph Editor',
        rows: [
          ['RMB (Canvas)', 'Add Node context menu / Pan'],
          ['Drag Pin → Pin', 'Connect typed stream wire'],
          ['Alt + Click Pin / Wire', 'Break link / disconnect'],
          ['Ctrl + D', 'Duplicate selected node'],
          ['Del / Backspace', 'Delete selected node or wire'],
          ['B', 'Bypass / enable selected node'],
          ['F', 'Fit all nodes to graph view'],
        ],
      },
      {
        title: 'Studio & Files',
        rows: [
          ['Tab', 'Switch Viewport ↔ Node Graph'],
          ['Ctrl + S', 'Export .pve asset (UE5 Z-Up cm)'],
          ['Ctrl + E', 'Export .glb mesh'],
          ['H or ?', 'Toggle this shortcuts window'],
        ],
      },
    ];

    for (const sec of sections) {
      const card = document.createElement('div');
      card.className = 'shortcuts-section';
      const secTitle = document.createElement('h3');
      secTitle.className = 'shortcuts-sec-title';
      secTitle.textContent = sec.title;
      card.appendChild(secTitle);

      for (const [keys, desc] of sec.rows) {
        const row = document.createElement('div');
        row.className = 'shortcuts-row';
        const kbd = document.createElement('kbd');
        kbd.className = 'kbd-badge';
        kbd.textContent = keys;
        const lbl = document.createElement('span');
        lbl.textContent = desc;
        row.append(kbd, lbl);
        card.appendChild(row);
      }
      body.appendChild(card);
    }

    const resizeGrip = document.createElement('div');
    resizeGrip.className = 'panel-resize-grip';
    win.append(header, body, resizeGrip);
    this.makeWindowDraggable(win, header);
    this.makePanelResizable(win, resizeGrip, 300, 620, 260);
    return win;
  }

  private makeWindowDraggable(winEl: HTMLElement, handleEl: HTMLElement): void {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    handleEl.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest('button, select, input')) {
        return;
      }
      const rect = winEl.getBoundingClientRect();
      const wsRect = this.workspace.getBoundingClientRect();
      winEl.classList.add('panel-moved');
      winEl.style.left = `${Math.round(rect.left - wsRect.left)}px`;
      winEl.style.top = `${Math.round(rect.top - wsRect.top)}px`;
      winEl.style.right = 'auto';
      winEl.style.bottom = 'auto';
      if (winEl === this.inspectorPanel) {
        winEl.style.width = `${Math.round(rect.width)}px`;
        winEl.style.height = `${Math.round(rect.height)}px`;
      }
      dragging = true;
      offsetX = e.clientX - (rect.left - wsRect.left);
      offsetY = e.clientY - (rect.top - wsRect.top);
      e.preventDefault();
    });

    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (!dragging) return;
      const rect = winEl.getBoundingClientRect();
      const wsRect = this.workspace.getBoundingClientRect();
      const maxX = Math.max(12, wsRect.width - Math.min(rect.width, 180));
      const maxY = Math.max(12, wsRect.height - 48);
      const nextX = Math.min(maxX, Math.max(6, e.clientX - offsetX));
      const nextY = Math.min(maxY, Math.max(6, e.clientY - offsetY));
      winEl.style.left = `${Math.round(nextX)}px`;
      winEl.style.top = `${Math.round(nextY)}px`;
    });

    window.addEventListener('pointerup', () => {
      dragging = false;
    });
  }

  private makePanelResizable(
    winEl: HTMLElement,
    gripEl: HTMLElement,
    minW: number,
    maxW: number,
    minH: number
  ): void {
    let resizing = false;
    let startX = 0;
    let startY = 0;
    let startW = 0;
    let startH = 0;

    gripEl.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const rect = winEl.getBoundingClientRect();
      const wsRect = this.workspace.getBoundingClientRect();
      winEl.classList.add('panel-moved');
      winEl.style.left = `${Math.round(rect.left - wsRect.left)}px`;
      winEl.style.top = `${Math.round(rect.top - wsRect.top)}px`;
      winEl.style.right = 'auto';
      winEl.style.bottom = 'auto';
      winEl.style.width = `${Math.round(rect.width)}px`;
      winEl.style.height = `${Math.round(rect.height)}px`;
      resizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startW = rect.width;
      startH = rect.height;
    });

    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (!resizing) return;
      const rect = winEl.getBoundingClientRect();
      const wsRect = this.workspace.getBoundingClientRect();
      const relTop = rect.top - wsRect.top;
      const maxH = Math.max(minH, wsRect.height - relTop - 10);
      const nextW = Math.min(maxW, Math.max(minW, startW + (e.clientX - startX)));
      const nextH = Math.min(maxH, Math.max(minH, startH + (e.clientY - startY)));
      winEl.style.width = `${Math.round(nextW)}px`;
      winEl.style.height = `${Math.round(nextH)}px`;
    });

    window.addEventListener('pointerup', () => {
      resizing = false;
    });
  }

  resetWindowLayouts(): void {
    for (const el of [this.inspectorPanel, this.bottomDock, this.shortcutsWindow]) {
      el.classList.remove('panel-moved');
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
      el.style.width = '';
      el.style.height = '';
    }
  }

  toggleShortcutsWindow(force?: boolean): void {
    this.shortcutsOpen = force !== undefined ? force : !this.shortcutsOpen;
    this.shortcutsWindow.classList.toggle('hidden', !this.shortcutsOpen);
    this.hotkeysBtn.classList.toggle('active', this.shortcutsOpen);
  }

  setGameViewActive(active: boolean): void {
    this.gameViewActive = active;
    this.gameViewToggleBtn.classList.toggle('active', active);
  }

  private buildUE5Panel(): HTMLElement {
    const wrapper = document.createElement('section');
    wrapper.className = 'ue5-view hidden';
    wrapper.setAttribute('aria-label', 'UE5 C++ Importer Plugin and .pve Schema');

    const banner = document.createElement('div');
    banner.className = 'ue5-banner';

    const bannerText = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Unreal Engine 5.5 – 5.8 C++ PVE Studio Importer Plugin';
    const desc = document.createElement('p');
    desc.textContent =
      'Drop PVEStudioImporter into YourProject/Plugins/, rebuild, and drag any exported .pve file into the Content Browser to generate UPveStudioVegetationAsset, UE 5.8 Nanite StaticMesh (GetNaniteSettings), Skeleton hierarchy, PCG Foliage Scatter DataTable, and PVE Graph nodes.';
    bannerText.append(h2, desc);

    const bannerActions = document.createElement('div');
    bannerActions.className = 'ue5-banner-actions';

    const downloadZipBtn = document.createElement('button');
    downloadZipBtn.type = 'button';
    downloadZipBtn.className = 'studio-btn studio-btn-accent';
    downloadZipBtn.textContent = 'Download PVEStudioImporter.zip';
    downloadZipBtn.addEventListener('click', () =>
      this.callbacks.onDownloadUE5Plugin()
    );

    const downloadPveBtn = document.createElement('button');
    downloadPveBtn.type = 'button';
    downloadPveBtn.className = 'studio-btn studio-btn-primary';
    downloadPveBtn.textContent = 'Download .pve Asset';
    downloadPveBtn.addEventListener('click', () => this.callbacks.onExportPVE());

    bannerActions.append(downloadZipBtn, downloadPveBtn);
    banner.append(bannerText, bannerActions);

    const split = document.createElement('div');
    split.className = 'ue5-split';

    this.ue5FileListEl = document.createElement('div');
    this.ue5FileListEl.className = 'ue5-file-list';

    const codePane = document.createElement('div');
    codePane.className = 'ue5-code-pane';

    const codeHeader = document.createElement('div');
    codeHeader.className = 'ue5-code-header';

    this.ue5FilePathEl = document.createElement('span');
    this.ue5FilePathEl.className = 'ue5-file-path';

    this.ue5CopyBtn = document.createElement('button');
    this.ue5CopyBtn.type = 'button';
    this.ue5CopyBtn.className = 'studio-btn studio-btn-sm';
    this.ue5CopyBtn.textContent = 'Copy File';
    this.ue5CopyBtn.addEventListener('click', () => {
      const content = this.ue5CodeEl.textContent || '';
      void navigator.clipboard?.writeText(content);
      this.showToast('Copied file contents to clipboard.');
    });

    codeHeader.append(this.ue5FilePathEl, this.ue5CopyBtn);

    const pre = document.createElement('pre');
    pre.className = 'ue5-code-pre';
    this.ue5CodeEl = document.createElement('code');
    pre.appendChild(this.ue5CodeEl);

    codePane.append(codeHeader, pre);
    split.append(this.ue5FileListEl, codePane);
    wrapper.append(banner, split);

    this.renderUE5FileList();
    return wrapper;
  }

  private renderUE5FileList(): void {
    this.ue5FileListEl.innerHTML = '';

    const entries: { key: string; label: string; badge: string }[] = [
      ...this.ue5Files.map((f) => {
        const shortRel = f.path
          .replace('PVEStudioImporter/Source/PVEStudioImporter/', '')
          .replace('PVEStudioImporter/Content/', '')
          .replace('PVEStudioImporter/', '');
        return {
          key: f.path,
          label: shortRel,
          badge: f.language.toUpperCase(),
        };
      }),
      {
        key: '__LIVE_PVE_JSON__',
        label: 'Live Export Preview (.pve)',
        badge: 'PVE',
      },
    ];

    for (const item of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ue5-file-item ${
        item.key === this.activeUe5FileKey ? 'active' : ''
      }`;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'ue5-file-name';
      nameSpan.textContent = item.label;
      const badgeSpan = document.createElement('span');
      badgeSpan.className = 'ue5-file-badge';
      badgeSpan.textContent = item.badge;
      btn.append(nameSpan, badgeSpan);
      btn.addEventListener('click', () => {
        this.activeUe5FileKey = item.key;
        this.renderUE5FileList();
        this.renderActiveUE5FileContent();
      });
      this.ue5FileListEl.appendChild(btn);
    }

    this.renderActiveUE5FileContent();
  }

  private renderActiveUE5FileContent(): void {
    if (this.activeUe5FileKey === '__LIVE_PVE_JSON__') {
      this.ue5FilePathEl.textContent = `${
        this.latestTree?.presetMeta.presetId || 'tree'
      }.pve (UE5 Z-Up cm Preview — truncated arrays for readability)`;
      if (!this.latestTree) {
        this.ue5CodeEl.textContent = '// Generating asset...';
        return;
      }
      const jsonStr = serializePVEFile(this.latestTree);
      this.ue5CodeEl.textContent =
        jsonStr.length > 26000
          ? jsonStr.slice(0, 26000) +
            `\n\n... [Truncated in preview: full export is ${(
              jsonStr.length / 1024
            ).toFixed(1)} KB] ...`
          : jsonStr;
      return;
    }

    const found = this.ue5Files.find((f) => f.path === this.activeUe5FileKey);
    if (found) {
      this.ue5FilePathEl.textContent = found.path;
      this.ue5CodeEl.textContent = found.content;
    }
  }

  setXRSupported(supported: boolean): void {
    this.enterXRBtn.classList.toggle('hidden', !supported);
  }

  setViewTab(tab: StudioViewTab): void {
    this.currentTab = tab;
    for (const [id, btn] of this.tabButtons.entries()) {
      btn.classList.toggle('active', id === tab);
    }
    this.ue5ModalEl.classList.toggle('hidden', tab !== 'ue5');
    this.bottomDock.classList.toggle('hidden', tab !== 'viewport');
    this.inspectorPanel.classList.toggle(
      'hidden',
      tab === 'ue5' || !this.inspectorOpen
    );
    if (tab === 'ue5') {
      this.renderActiveUE5FileContent();
    }
  }

  setInspectorOpen(open: boolean): void {
    this.inspectorOpen = open;
    this.inspectorToggleBtn.textContent = open
      ? 'Hide Inspector'
      : 'Show Inspector';
    if (this.currentTab !== 'ue5') {
      this.inspectorPanel.classList.toggle('hidden', !open);
    }
  }

  setRenderModeActive(mode: ViewportRenderMode): void {
    for (const [id, btn] of this.renderModeButtons.entries()) {
      btn.classList.toggle('active', id === mode);
    }
  }

  setLightingMoodActive(mood: StudioLightingMood): void {
    for (const [id, btn] of this.moodButtons.entries()) {
      btn.classList.toggle('active', id === mood);
    }
  }

  setPresetSelected(presetId: string): void {
    this.presetSelect.value = presetId;
  }

  update(
    graph: PVEGraph,
    tree: PVEGeneratedTree,
    selectedNodeId: string
  ): void {
    this.latestTree = tree;
    this.selectedNodeId = selectedNodeId;
    this.presetSelect.value = tree.presetMeta.presetId;

    this.renderMetrics(tree);
    this.renderNodeSelectorStrip(graph, selectedNodeId);
    const node =
      graph.nodes.find((n) => n.id === selectedNodeId) ?? graph.nodes[0];
    if (node) {
      this.renderNodeInspector(node);
    }
    if (this.currentTab === 'ue5' && this.activeUe5FileKey === '__LIVE_PVE_JSON__') {
      this.renderActiveUE5FileContent();
    }
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
      this.toastTimer = null;
    }, 3200);
  }

  private renderMetrics(tree: PVEGeneratedTree): void {
    const s = tree.stats;
    const items = [
      { label: 'Bones / LOD', value: `${s.totalBones} / ${s.reducedBones}` },
      { label: 'Total Tris', value: s.totalTriangles.toLocaleString() },
      { label: 'Nanite Clusters', value: String(s.naniteClusterEstimate) },
      { label: 'Height', value: `${s.treeHeightMeters.toFixed(2)} m` },
      { label: 'Foliage Cards', value: String(s.foliageInstances) },
      { label: 'Eval Time', value: `${s.evaluationMs.toFixed(1)} ms` },
    ];
    this.metricsGrid.innerHTML = '';
    for (const item of items) {
      const cell = document.createElement('div');
      cell.className = 'metric-cell';
      const lbl = document.createElement('div');
      lbl.className = 'metric-label';
      lbl.textContent = item.label;
      const val = document.createElement('div');
      val.className = 'metric-value';
      val.textContent = item.value;
      cell.append(lbl, val);
      this.metricsGrid.appendChild(cell);
    }
  }

  private renderNodeSelectorStrip(graph: PVEGraph, selectedNodeId: string): void {
    this.nodeSelectorStrip.innerHTML = '';
    for (const node of graph.nodes) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `node-chip ${node.id === selectedNodeId ? 'active' : ''} ${
        !node.enabled ? 'bypassed' : ''
      }`;
      chip.textContent = node.title.replace(/^PVE /, '');
      chip.addEventListener('click', () => this.callbacks.onSelectNode(node.id));
      this.nodeSelectorStrip.appendChild(chip);
    }
  }

  private renderNodeInspector(node: PVENode): void {
    this.inspectorBody.innerHTML = '';

    const nodeCardHeader = document.createElement('div');
    nodeCardHeader.className = 'insp-node-banner';
    const titleWrap = document.createElement('div');
    const h3 = document.createElement('h3');
    h3.className = 'insp-node-title';
    h3.textContent = node.title;
    const sub = document.createElement('div');
    sub.className = 'insp-node-sub';
    sub.textContent = `${node.category} · ${node.subtitle}`;
    titleWrap.append(h3, sub);
    nodeCardHeader.appendChild(titleWrap);

    if (
      node.type === 'grafter' ||
      node.type === 'twist' ||
      node.type === 'scale' ||
      node.type === 'gravity' ||
      node.type === 'carve'
    ) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `studio-btn studio-btn-sm ${
        node.enabled ? 'active' : ''
      }`;
      toggleBtn.textContent = node.enabled ? 'Enabled' : 'Bypassed';
      toggleBtn.addEventListener('click', () =>
        this.callbacks.onToggleNodeEnabled(node.id, !node.enabled)
      );
      nodeCardHeader.appendChild(toggleBtn);
    }
    this.inspectorBody.appendChild(nodeCardHeader);

    const fields = document.createElement('div');
    fields.className = 'insp-fields';

    const mutate = (fn: () => void) => {
      this.callbacks.onUpdateNodeParams(node.id, () => fn());
    };

    switch (node.type) {
      case 'preset': {
        const p = node.params as PresetNodeParams;
        fields.append(
          this.makeSelectControl(
            'Bark Style',
            p.barkStyle,
            [
              { value: 'beech', label: 'European Beech (Smooth Lenticels)' },
              { value: 'maple', label: 'Norway Maple (Ridged)' },
              { value: 'alder', label: 'Black Alder (Fissured)' },
              { value: 'hazel', label: 'Common Hazel (Banded Lenticels)' },
              { value: 'aspen', label: 'European Aspen (Pale + Diamonds)' },
              { value: 'pine', label: 'Scots Pine (Plated Fissures)' },
            ],
            (v) => mutate(() => (p.barkStyle = v as BarkStyle))
          ),
          this.makeSliderControl('Master Seed', p.seed, 1, 99999, 1, 0, (v) =>
            mutate(() => (p.seed = Math.round(v)))
          )
        );
        break;
      }
      case 'grower': {
        const p = node.params as GrowerNodeParams;
        fields.append(
          this.makeSliderControl('Tree Height (m)', p.treeHeight, 1.5, 9.0, 0.1, 2, (v) =>
            mutate(() => (p.treeHeight = v))
          ),
          this.makeSliderControl('Trunk Radius (m)', p.trunkRadius, 0.05, 0.45, 0.01, 2, (v) =>
            mutate(() => (p.trunkRadius = v))
          ),
          this.makeSliderControl('Root Flare', p.rootFlare, 1.0, 2.5, 0.05, 2, (v) =>
            mutate(() => (p.rootFlare = v))
          ),
          this.makeSliderControl('Generations', p.generations, 2, 3, 1, 0, (v) =>
            mutate(() => (p.generations = Math.round(v)))
          ),
          this.makeSliderControl('Branch Segments', p.segmentsPerBranch, 3, 8, 1, 0, (v) =>
            mutate(() => (p.segmentsPerBranch = Math.round(v)))
          ),
          this.makeSelectControl(
            'Phyllotaxy',
            p.phyllotaxy,
            [
              { value: 'golden', label: 'Golden Angle (137.5°)' },
              { value: 'alternate', label: 'Alternate' },
              { value: 'opposite', label: 'Opposite Pairs' },
              { value: 'whorled', label: 'Whorled Tiers' },
            ],
            (v) => mutate(() => (p.phyllotaxy = v as PhyllotaxyMode))
          ),
          this.makeSliderControl('Apical Dominance', p.apicalDominance, 0, 1, 0.02, 2, (v) =>
            mutate(() => (p.apicalDominance = v))
          ),
          this.makeSliderControl('Phototropism', p.phototropism, 0, 1, 0.02, 2, (v) =>
            mutate(() => (p.phototropism = v))
          ),
          this.makeSliderControl('Gravitropism', p.gravitropism, -0.5, 0.5, 0.02, 2, (v) =>
            mutate(() => (p.gravitropism = v))
          ),
          this.makeSliderControl('Branch Angle (°)', p.branchAngle, 15, 78, 1, 0, (v) =>
            mutate(() => (p.branchAngle = v))
          ),
          this.makeSliderControl('Branch Density', p.branchDensity, 0.35, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.branchDensity = v))
          ),
          this.makeSliderControl('Length Decay', p.lengthDecay, 0.35, 0.85, 0.02, 2, (v) =>
            mutate(() => (p.lengthDecay = v))
          ),
          this.makeSliderControl('Radius Decay', p.radiusDecay, 0.35, 0.8, 0.02, 2, (v) =>
            mutate(() => (p.radiusDecay = v))
          ),
          this.makeSliderControl('Taper Exponent', p.taperExponent, 0.5, 2.2, 0.05, 2, (v) =>
            mutate(() => (p.taperExponent = v))
          )
        );
        break;
      }
      case 'grafter': {
        const p = node.params as GrafterNodeParams;
        fields.append(
          this.makeSliderControl('Graft Probability', p.graftProbability, 0, 1, 0.05, 2, (v) =>
            mutate(() => (p.graftProbability = v))
          ),
          this.makeSliderControl('Sub-Branches', p.graftSubBranches, 1, 4, 1, 0, (v) =>
            mutate(() => (p.graftSubBranches = Math.round(v)))
          ),
          this.makeSliderControl('Graft Scale', p.graftScale, 0.2, 1.0, 0.05, 2, (v) =>
            mutate(() => (p.graftScale = v))
          ),
          this.makeSliderControl('Graft Spread (°)', p.graftSpreadAngle, 12, 70, 1, 0, (v) =>
            mutate(() => (p.graftSpreadAngle = v))
          ),
          this.makeSliderControl('Basal Shoots', p.basalShoots, 0, 5, 1, 0, (v) =>
            mutate(() => (p.basalShoots = Math.round(v)))
          )
        );
        break;
      }
      case 'twist': {
        const p = node.params as TwistNodeParams;
        fields.append(
          this.makeSliderControl('Trunk Twist Turns', p.trunkTwistTurns, -1.5, 1.5, 0.05, 2, (v) =>
            mutate(() => (p.trunkTwistTurns = v))
          ),
          this.makeSliderControl('Branch Curl', p.branchCurlStrength, 0, 0.6, 0.02, 2, (v) =>
            mutate(() => (p.branchCurlStrength = v))
          ),
          this.makeSliderControl('Noise Frequency', p.noiseFrequency, 0.2, 3.0, 0.05, 2, (v) =>
            mutate(() => (p.noiseFrequency = v))
          ),
          this.makeSliderControl('Knot Strength', p.knotStrength, 0, 0.5, 0.02, 2, (v) =>
            mutate(() => (p.knotStrength = v))
          )
        );
        break;
      }
      case 'scale': {
        const p = node.params as ScaleNodeParams;
        fields.append(
          this.makeSliderControl('Global Scale', p.globalScale, 0.5, 1.8, 0.02, 2, (v) =>
            mutate(() => (p.globalScale = v))
          ),
          this.makeSliderControl('Height Scale', p.heightScale, 0.6, 1.6, 0.02, 2, (v) =>
            mutate(() => (p.heightScale = v))
          ),
          this.makeSliderControl('Radius Scale', p.radiusScale, 0.5, 1.8, 0.02, 2, (v) =>
            mutate(() => (p.radiusScale = v))
          ),
          this.makeSliderControl('Crown Spread', p.crownSpreadScale, 0.5, 1.8, 0.02, 2, (v) =>
            mutate(() => (p.crownSpreadScale = v))
          ),
          this.makeSliderControl('Twig Scale', p.twigScale, 0.5, 1.6, 0.02, 2, (v) =>
            mutate(() => (p.twigScale = v))
          )
        );
        break;
      }
      case 'gravity': {
        const p = node.params as GravityNodeParams;
        fields.append(
          this.makeSliderControl('Gravity Strength', p.gravityStrength, 0, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.gravityStrength = v))
          ),
          this.makeSliderControl('Branch Flexibility', p.branchFlexibility, 0, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.branchFlexibility = v))
          ),
          this.makeSliderControl('Tip Droop Bias', p.tipDroopBias, -0.5, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.tipDroopBias = v))
          ),
          this.makeSliderControl('Sun Upward Lift', p.sunUpwardLift, 0, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.sunUpwardLift = v))
          )
        );
        break;
      }
      case 'carve': {
        const p = node.params as CarveNodeParams;
        fields.append(
          this.makeSelectControl(
            'Carve Mode',
            p.mode,
            [
              { value: 'dome', label: 'Canopy Dome' },
              { value: 'clearance', label: 'Lower Clearance' },
              { value: 'windShear', label: 'Wind Shear' },
              { value: 'asymmetric', label: 'Asymmetric Prune' },
            ],
            (v) => mutate(() => (p.mode = v as CarveMode))
          ),
          this.makeSliderControl('Crown Radius (m)', p.crownRadius, 0.8, 4.5, 0.05, 2, (v) =>
            mutate(() => (p.crownRadius = v))
          ),
          this.makeSliderControl('Crown Height Offset', p.crownHeightOffset, 1.0, 6.0, 0.1, 1, (v) =>
            mutate(() => (p.crownHeightOffset = v))
          ),
          this.makeSliderControl('Clearance Height (m)', p.clearanceHeight, 0, 3.5, 0.05, 2, (v) =>
            mutate(() => (p.clearanceHeight = v))
          ),
          this.makeSliderControl('Wind Shear Dir (°)', p.windShearDirectionDeg, 0, 360, 5, 0, (v) =>
            mutate(() => (p.windShearDirectionDeg = v))
          ),
          this.makeSliderControl('Wind Shear Strength', p.windShearStrength, 0, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.windShearStrength = v))
          ),
          this.makeSliderControl('Carve Hardness', p.carveHardness, 0, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.carveHardness = v))
          ),
          this.makeToggleControl('Show Carve Volume Gizmo', p.showGizmo, (chk) =>
            mutate(() => (p.showGizmo = chk))
          )
        );
        break;
      }
      case 'meshBuilder': {
        const p = node.params as MeshBuilderNodeParams;
        fields.append(
          this.makeSliderControl('Trunk Radial Segs', p.radialSegmentsTrunk, 6, 18, 1, 0, (v) =>
            mutate(() => (p.radialSegmentsTrunk = Math.round(v)))
          ),
          this.makeSliderControl('Branch Radial Segs', p.radialSegmentsBranch, 4, 12, 1, 0, (v) =>
            mutate(() => (p.radialSegmentsBranch = Math.round(v)))
          ),
          this.makeSliderControl('Bark UV Tile U', p.barkUVTileU, 1, 6, 0.5, 1, (v) =>
            mutate(() => (p.barkUVTileU = v))
          ),
          this.makeSliderControl('Bark UV Tile V', p.barkUVTileV, 0.5, 6, 0.25, 2, (v) =>
            mutate(() => (p.barkUVTileV = v))
          ),
          this.makeColorControl('Bark Primary Color', p.barkColorHex, (hex) =>
            mutate(() => (p.barkColorHex = hex))
          ),
          this.makeColorControl('Bark Secondary Color', p.barkSecondaryHex, (hex) =>
            mutate(() => (p.barkSecondaryHex = hex))
          ),
          this.makeSliderControl('Bark Roughness', p.barkRoughness, 0.2, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.barkRoughness = v))
          ),
          this.makeSliderControl('LOD Bone Reduction', p.boneReductionRatio, 0.1, 0.9, 0.05, 2, (v) =>
            mutate(() => (p.boneReductionRatio = v))
          )
        );
        break;
      }
      case 'foliagePalette': {
        const p = node.params as FoliagePaletteNodeParams;
        fields.append(
          this.makeSliderControl('Seasonality (Lush → Autumn)', p.seasonality, 0, 1, 0.02, 2, (v) =>
            mutate(() => (p.seasonality = v))
          )
        );
        p.slots.forEach((slot, idx) => {
          const box = document.createElement('div');
          box.className = 'palette-slot-card';
          const hdr = document.createElement('div');
          hdr.className = 'palette-slot-header';
          hdr.textContent = `Slot ${idx + 1}: ${slot.name}`;
          box.append(
            hdr,
            this.makeSelectControl(
              'Leaf Shape',
              slot.leafShape,
              [
                { value: 'beech', label: 'Beech Ovates' },
                { value: 'maple', label: 'Maple Palmated' },
                { value: 'alder', label: 'Alder Serrated' },
                { value: 'hazel', label: 'Hazel Broad' },
                { value: 'aspen', label: 'Aspen Cordate' },
                { value: 'pine', label: 'Scots Pine Fascicle' },
              ],
              (v) => mutate(() => (slot.leafShape = v as LeafShape))
            ),
            this.makeSliderControl('Leaf Size (m)', slot.leafSize, 0.14, 0.65, 0.01, 2, (v) =>
              mutate(() => (slot.leafSize = v))
            ),
            this.makeColorControl('Base Color', slot.baseColorHex, (hex) =>
              mutate(() => (slot.baseColorHex = hex))
            ),
            this.makeColorControl('Autumn Color', slot.autumnColorHex, (hex) =>
              mutate(() => (slot.autumnColorHex = hex))
            )
          );
          fields.appendChild(box);
        });
        break;
      }
      case 'foliageDistributor': {
        const p = node.params as FoliageDistributorNodeParams;
        fields.append(
          this.makeSelectControl(
            'Distribution Method',
            p.distributionMethod,
            [
              { value: 'botanical', label: 'Botanical (Chain Masked)' },
              { value: 'parametric', label: 'Parametric (Tip Weighted)' },
            ],
            (v) =>
              mutate(
                () => (p.distributionMethod = v as FoliageDistributionMethod)
              )
          ),
          this.makeSliderControl('Density (/m)', p.densityPerMeter, 2, 16, 0.5, 1, (v) =>
            mutate(() => (p.densityPerMeter = v))
          ),
          this.makeSliderControl('Chain Mask Radius (m)', p.chainMaskRadius, 0.05, 0.45, 0.01, 2, (v) =>
            mutate(() => (p.chainMaskRadius = v))
          ),
          this.makeSliderControl('Sun Exposure Bias', p.sunExposureBias, 0, 1, 0.02, 2, (v) =>
            mutate(() => (p.sunExposureBias = v))
          ),
          this.makeSliderControl('Orientation Up Bias', p.orientationUpBias, 0, 1, 0.02, 2, (v) =>
            mutate(() => (p.orientationUpBias = v))
          ),
          this.makeSliderControl('Min Chain Pos', p.minNormalizedPos, 0, 0.9, 0.02, 2, (v) =>
            mutate(() => (p.minNormalizedPos = v))
          ),
          this.makeSliderControl('Scale Variance', p.scaleVariance, 0, 0.6, 0.02, 2, (v) =>
            mutate(() => (p.scaleVariance = v))
          )
        );
        break;
      }
      case 'output': {
        const p = node.params as OutputNodeParams;
        fields.append(
          this.makeToggleControl('Enable UE5 Nanite Foliage', p.enableNaniteFoliage, (chk) =>
            mutate(() => (p.enableNaniteFoliage = chk))
          ),
          this.makeToggleControl('Enable Voxel Fallback', p.enableVoxelFallback, (chk) =>
            mutate(() => (p.enableVoxelFallback = chk))
          ),
          this.makeSliderControl('Wind Speed', p.windSpeed, 0.2, 3.0, 0.05, 2, (v) =>
            mutate(() => (p.windSpeed = v))
          ),
          this.makeSliderControl('Wind Strength', p.windStrength, 0, 1.0, 0.02, 2, (v) =>
            mutate(() => (p.windStrength = v))
          ),
          this.makeSliderControl('Wind Direction (°)', p.windDirectionDeg, 0, 360, 5, 0, (v) =>
            mutate(() => (p.windDirectionDeg = v))
          ),
          this.makeSliderControl('LOD Count', p.lodCount, 1, 6, 1, 0, (v) =>
            mutate(() => (p.lodCount = Math.round(v)))
          )
        );
        break;
      }
    }

    this.inspectorBody.appendChild(fields);
  }

  private makeSliderControl(
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    decimals: number,
    onChange: (val: number) => void
  ): HTMLElement {
    const row = document.createElement('label');
    row.className = 'insp-control';

    const top = document.createElement('div');
    top.className = 'insp-control-top';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const valSpan = document.createElement('span');
    valSpan.className = 'insp-value';
    valSpan.textContent = value.toFixed(decimals);
    top.append(lbl, valSpan);

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'insp-range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('input', () => {
      const n = Number(input.value);
      valSpan.textContent = n.toFixed(decimals);
      onChange(n);
    });

    row.append(top, input);
    return row;
  }

  private makeSelectControl(
    label: string,
    value: string,
    options: { value: string; label: string }[],
    onChange: (val: string) => void
  ): HTMLElement {
    const row = document.createElement('label');
    row.className = 'insp-control';

    const top = document.createElement('div');
    top.className = 'insp-control-top';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    top.appendChild(lbl);

    const select = document.createElement('select');
    select.className = 'studio-select insp-select';
    for (const opt of options) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      if (opt.value === value) el.selected = true;
      select.appendChild(el);
    }
    select.addEventListener('change', () => onChange(select.value));

    row.append(top, select);
    return row;
  }

  private makeColorControl(
    label: string,
    value: string,
    onChange: (hex: string) => void
  ): HTMLElement {
    const row = document.createElement('label');
    row.className = 'insp-control insp-control-inline';

    const lbl = document.createElement('span');
    lbl.textContent = label;

    const input = document.createElement('input');
    input.type = 'color';
    input.className = 'insp-color';
    input.value = value;
    input.addEventListener('input', () => onChange(input.value));

    row.append(lbl, input);
    return row;
  }

  private makeToggleControl(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void
  ): HTMLElement {
    const row = document.createElement('label');
    row.className = 'insp-control insp-control-inline';

    const lbl = document.createElement('span');
    lbl.textContent = label;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'insp-checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));

    row.append(lbl, input);
    return row;
  }
}
