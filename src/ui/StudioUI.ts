import type {
  FoliagePaletteNodeParams,
  FoliagePaletteSlot,
  LeafShape,
  PVEGeneratedTree,
  PVEGraph,
  PVENode,
  PVENodeInspectionData,
  StudioLightingMood,
  Vec3,
  ViewportRenderMode,
} from '../types/pve';
import {
  getPresetById,
  PVE_EXAMPLE_GRAPHS,
  PVE_PRESETS,
} from '../pve/presets';
import {
  getNodeDefinition,
  getNodeParameterSchemas,
  PVE_59_AUDIT_FACTS,
  PVE_NODE_REGISTRY,
  type PVEParamSchema,
} from '../pve/nodeRegistry';
import type { CameraPresetId } from '../xr/TreeStudioScene';
import {
  generateUE5PluginFiles,
  type UE5PluginFile,
} from '../ue5/pluginGenerator';
import {
  generatePreImportMappingReport,
  serializePVEFile,
} from '../export/pveExporter';

export type StudioViewTab = 'viewport' | 'graph' | 'ue5';
type UE5SubTab = 'files' | 'mapping' | 'catalog';

const LEAF_SHAPE_OPTIONS: { value: LeafShape; label: string }[] = [
  { value: 'beech', label: 'Beech Ovates' },
  { value: 'maple', label: 'Maple Palmated' },
  { value: 'alder', label: 'Alder Serrated' },
  { value: 'hazel', label: 'Hazel Broad' },
  { value: 'aspen', label: 'Aspen Cordate' },
  { value: 'pine', label: 'Scots / Baltic Pine Needle' },
  { value: 'spruce', label: 'Spruce Needle Spray' },
  { value: 'cedar', label: 'Cedar Scale Fan' },
  { value: 'oak', label: 'Oak Lobed Leaf' },
  { value: 'birch', label: 'Birch Deltoid' },
  { value: 'willow', label: 'Willow Lanceolate' },
  { value: 'cherry', label: 'Cherry / Blossom' },
  { value: 'ginkgo', label: 'Ginkgo Bilobed Fan' },
  { value: 'fern', label: 'Bracken / Fern Frond' },
  { value: 'reed', label: 'Reed / Bulrush Blade' },
  { value: 'bamboo', label: 'Bamboo Lanceolate' },
  { value: 'palm', label: 'Palm Frond' },
  { value: 'flower', label: 'Flowering Head' },
  { value: 'heather', label: 'Heather / Shrub Micro' },
  { value: 'deadwood', label: 'Deadwood / Lichen Twig' },
];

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
  onMigrateLegacy57?: () => void;
}

export class StudioUI {
  readonly root: HTMLElement;
  readonly workspace: HTMLElement;
  private presetSelect: HTMLSelectElement;
  private speciesSearchEl!: HTMLInputElement;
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
  private ue5SubTabButtons = new Map<UE5SubTab, HTMLButtonElement>();
  private ue5FilesPaneEl!: HTMLElement;
  private ue5MappingPaneEl!: HTMLElement;
  private ue5CatalogPaneEl!: HTMLElement;
  private ue5FileListEl!: HTMLElement;
  private ue5CodeEl!: HTMLElement;
  private ue5FilePathEl!: HTMLElement;
  private ue5CopyBtn!: HTMLButtonElement;
  private ue5CatalogSearchEl!: HTMLInputElement;
  private ue5CatalogBodyEl!: HTMLElement;

  private toastEl!: HTMLElement;
  private toastTimer: number | null = null;

  private inspectorOpen = true;
  private dockCollapsed = false;
  private shortcutsOpen = false;
  private currentTab: StudioViewTab = 'viewport';
  private activeUe5SubTab: UE5SubTab = 'files';
  private ue5Files: UE5PluginFile[] = generateUE5PluginFiles();
  private activeUe5FileKey = this.ue5Files[0].path;
  private latestGraph?: PVEGraph;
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

    // Left: Brand + Species Search + Preset + Seed
    const leftGroup = document.createElement('div');
    leftGroup.className = 'topbar-group';

    const brand = document.createElement('div');
    brand.className = 'brand-lockup';
    const brandName = document.createElement('span');
    brandName.className = 'brand-name';
    brandName.textContent = 'PVE Studio';
    const brandTag = document.createElement('span');
    brandTag.className = 'brand-sub';
    brandTag.textContent = 'UE 5.9.0 Procedural Vegetation';
    brand.append(brandName, brandTag);

    this.speciesSearchEl = document.createElement('input');
    this.speciesSearchEl.type = 'search';
    this.speciesSearchEl.className = 'studio-search-input';
    this.speciesSearchEl.placeholder = `Filter ${PVE_PRESETS.length + PVE_EXAMPLE_GRAPHS.length} presets…`;
    this.speciesSearchEl.setAttribute('aria-label', 'Filter species and example graphs');

    const presetSelect = document.createElement('select');
    presetSelect.className = 'studio-select studio-preset-select';
    presetSelect.setAttribute('aria-label', 'Megaplants species preset');
    this.populatePresetOptions(presetSelect, '');

    this.speciesSearchEl.addEventListener('input', () => {
      const currentVal = presetSelect.value;
      this.populatePresetOptions(presetSelect, this.speciesSearchEl.value, currentVal);
    });

    presetSelect.addEventListener('change', () => {
      this.callbacks.onSelectPreset(presetSelect.value);
    });

    const seedBtn = document.createElement('button');
    seedBtn.type = 'button';
    seedBtn.className = 'studio-btn';
    seedBtn.textContent = 'New Seed';
    seedBtn.addEventListener('click', () => this.callbacks.onRandomizeSeed());

    leftGroup.append(brand, this.speciesSearchEl, presetSelect, seedBtn);

    // Center: View mode tabs
    const centerGroup = document.createElement('nav');
    centerGroup.className = 'topbar-tabs';
    centerGroup.setAttribute('aria-label', 'Workspace mode');

    const tabs: { id: StudioViewTab; label: string }[] = [
      { id: 'viewport', label: '3D Viewport' },
      { id: 'graph', label: 'PVE Node Graph' },
      { id: 'ue5', label: 'UE 5.9 Plugin & .pve' },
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
    pluginBtn.textContent = 'UE 5.9 Plugin (.zip)';
    pluginBtn.title = 'Download Ready-to-Use UE 5.9.0 Plugin (Zero Visual Studio / No C++ Build)';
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

  private populatePresetOptions(
    select: HTMLSelectElement,
    filterText: string,
    preserveId?: string
  ): void {
    const q = filterText.trim().toLowerCase();
    const matches = (p: (typeof PVE_PRESETS)[number]) =>
      !q ||
      p.id === preserveId ||
      p.name.toLowerCase().includes(q) ||
      p.scientificName.toLowerCase().includes(q) ||
      (p.category ?? '').toLowerCase().includes(q);

    select.innerHTML = '';

    const official = PVE_PRESETS.filter((p) => p.isMegaplantsOfficial && matches(p));
    const flora = PVE_PRESETS.filter((p) => !p.isMegaplantsOfficial && matches(p));
    const examples = PVE_EXAMPLE_GRAPHS.filter((p) => matches(p));

    const appendGroup = (label: string, items: typeof PVE_PRESETS) => {
      if (items.length === 0) return;
      const grp = document.createElement('optgroup');
      grp.label = label;
      for (const preset of items) {
        const opt = document.createElement('option');
        opt.value = preset.id;
        const heightTag =
          preset.targetHeightMeters !== undefined
            ? ` · ${preset.targetHeightMeters}m`
            : '';
        opt.textContent = `${preset.name}${heightTag}`;
        grp.appendChild(opt);
      }
      select.appendChild(grp);
    };

    appendGroup(`Official Quixel Megaplants (${official.length})`, official);
    appendGroup(`UE 5.9 Example & Migration Graphs (${examples.length})`, examples);
    appendGroup(`Global Botanical Flora (${flora.length})`, flora);

    if (preserveId) {
      select.value = preserveId;
    }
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
    this.makePanelResizable(panel, resizeGrip, 300, 620, 260);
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
    win.setAttribute('aria-label', 'UE 5.9 Shortcuts & Controls Reference');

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
    h2.textContent = 'UE 5.9 Shortcuts & Navigation';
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
          ['RMB (Canvas)', 'Searchable UE 5.9 Node Picker'],
          ['Drag Pin → Empty Canvas', 'Pin-filtered Node Picker + Auto-Wire'],
          ['Drag Pin → Pin', 'Connect compatible stream wire'],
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
          ['Ctrl + S', 'Export .pve asset (UE 5.9 Z-Up cm)'],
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
    wrapper.setAttribute('aria-label', 'UE 5.9.0 Zero-Compile Plugin, Mapping Report & Node Catalog');

    const banner = document.createElement('div');
    banner.className = 'ue5-banner';

    const bannerText = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent =
      'Unreal Engine 5.9.0 PVE Studio Importer (Ready-to-Use, No Visual Studio Required)';
    const desc = document.createElement('p');
    desc.textContent =
      'Zero-compile Unreal Engine 5.9.0 plugin powered by PythonScriptPlugin & UProceduralVegetationEditorSubsystem. Extract into <YourUE59Project>/Plugins/PVEStudioImporter and open UE 5.9.0 directly — no Visual Studio, Windows SDK, or C++ compilation needed. Auto-registers Tools -> PVE Studio menus for native UProceduralVegetation graphs, UPVWindSettings Dynamic Wind, and Unreal -> .pve export.';
    bannerText.append(h2, desc);

    const bannerActions = document.createElement('div');
    bannerActions.className = 'ue5-banner-actions';

    const downloadZipBtn = document.createElement('button');
    downloadZipBtn.type = 'button';
    downloadZipBtn.className = 'studio-btn studio-btn-accent';
    downloadZipBtn.textContent = 'Download Ready UE 5.9 Plugin (.zip)';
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

    // Sub-tabs bar
    const subTabs = document.createElement('div');
    subTabs.className = 'ue5-subtabs';
    const subTabDefs: { id: UE5SubTab; label: string }[] = [
      { id: 'files', label: `Plugin Files (${this.ue5Files.length})` },
      { id: 'mapping', label: 'Pre-Import Mapping Report' },
      { id: 'catalog', label: `UE 5.9.0 Node Catalog (${PVE_59_AUDIT_FACTS.concretePVEClassesMatched})` },
    ];
    for (const st of subTabDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab-btn ${st.id === 'files' ? 'active' : ''}`;
      btn.textContent = st.label;
      btn.addEventListener('click', () => this.switchUE5SubTab(st.id));
      this.ue5SubTabButtons.set(st.id, btn);
      subTabs.appendChild(btn);
    }

    // Sub-pane 1: Source Files + Live .pve JSON
    this.ue5FilesPaneEl = document.createElement('div');
    this.ue5FilesPaneEl.className = 'ue5-split';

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
    this.ue5FilesPaneEl.append(this.ue5FileListEl, codePane);

    // Sub-pane 2: Live Pre-Import Mapping Report
    this.ue5MappingPaneEl = document.createElement('div');
    this.ue5MappingPaneEl.className = 'ue5-scroll-pane hidden';

    // Sub-pane 3: UE 5.9 Node Catalog & Version Changelog
    this.ue5CatalogPaneEl = document.createElement('div');
    this.ue5CatalogPaneEl.className = 'ue5-scroll-pane hidden';
    this.buildUE5CatalogPane(this.ue5CatalogPaneEl);

    wrapper.append(
      banner,
      subTabs,
      this.ue5FilesPaneEl,
      this.ue5MappingPaneEl,
      this.ue5CatalogPaneEl
    );

    this.renderUE5FileList();
    return wrapper;
  }

  private switchUE5SubTab(tab: UE5SubTab): void {
    this.activeUe5SubTab = tab;
    for (const [id, btn] of this.ue5SubTabButtons.entries()) {
      btn.classList.toggle('active', id === tab);
    }
    this.ue5FilesPaneEl.classList.toggle('hidden', tab !== 'files');
    this.ue5MappingPaneEl.classList.toggle('hidden', tab !== 'mapping');
    this.ue5CatalogPaneEl.classList.toggle('hidden', tab !== 'catalog');

    if (tab === 'mapping') {
      this.renderMappingReportPane();
    } else if (tab === 'files') {
      this.renderActiveUE5FileContent();
    }
  }

  private renderMappingReportPane(): void {
    this.ue5MappingPaneEl.innerHTML = '';
    if (!this.latestGraph) {
      this.ue5MappingPaneEl.textContent = 'No active graph loaded.';
      return;
    }

    const report = generatePreImportMappingReport(this.latestGraph);
    const summaryGrid = document.createElement('div');
    summaryGrid.className = 'mapping-summary-grid';

    const cards: { label: string; value: string; cls: string }[] = [
      { label: 'Target Unreal', value: `UE ${report.targetUnrealVersion}`, cls: '' },
      {
        label: 'Native Import Status',
        value: report.canImportNativeGraph ? 'Ready' : 'Blocked',
        cls: report.canImportNativeGraph ? 'ok' : 'err',
      },
      { label: 'Exact UE 5.9 Nodes', value: String(report.exactCount), cls: 'ok' },
      { label: 'Approximated', value: String(report.approximatedCount), cls: 'warn' },
      {
        label: 'Unsupported / Dep',
        value: String(report.unsupportedCount),
        cls: report.unsupportedCount > 0 ? 'err' : '',
      },
    ];
    for (const c of cards) {
      const card = document.createElement('div');
      card.className = `mapping-card ${c.cls}`;
      const lbl = document.createElement('div');
      lbl.className = 'metric-label';
      lbl.textContent = c.label;
      const val = document.createElement('div');
      val.className = 'mapping-card-val';
      val.textContent = c.value;
      card.append(lbl, val);
      summaryGrid.appendChild(card);
    }
    this.ue5MappingPaneEl.appendChild(summaryGrid);

    const depsLine = document.createElement('div');
    depsLine.className = 'mapping-deps-line';
    depsLine.textContent = `Required UE 5.9 Plugins: ${report.missingDependencies.join(' · ')}`;
    this.ue5MappingPaneEl.appendChild(depsLine);

    if (report.blockers.length > 0) {
      const blockerBox = document.createElement('div');
      blockerBox.className = 'mapping-blockers-box';
      const title = document.createElement('strong');
      title.textContent = 'Import Blockers (Fix before Native UE 5.9 Graph Import):';
      blockerBox.appendChild(title);
      const ul = document.createElement('ul');
      for (const b of report.blockers) {
        const li = document.createElement('li');
        li.textContent = b;
        ul.appendChild(li);
      }
      blockerBox.appendChild(ul);
      if (this.callbacks.onMigrateLegacy57) {
        const hasDep = report.items.some((i) => i.status === 'deprecated');
        if (hasDep) {
          const migBtn = document.createElement('button');
          migBtn.type = 'button';
          migBtn.className = 'studio-btn studio-btn-sm studio-btn-accent';
          migBtn.textContent = 'Migrate Legacy 5.7 → 5.9';
          migBtn.addEventListener('click', () => {
            this.callbacks.onMigrateLegacy57?.();
            this.renderMappingReportPane();
          });
          blockerBox.appendChild(migBtn);
        }
      }
      this.ue5MappingPaneEl.appendChild(blockerBox);
    }

    const table = document.createElement('table');
    table.className = 'node-catalog-table';
    table.innerHTML =
      '<thead><tr><th>Node ID</th><th>Studio Type</th><th>Unreal 5.9 Class</th><th>Status</th><th>Detail</th></tr></thead>';
    const tbody = document.createElement('tbody');
    for (const item of report.items) {
      const tr = document.createElement('tr');
      const cells = [
        item.nodeId,
        item.studioType,
        item.unrealClass,
        item.status.toUpperCase(),
        item.detail,
      ];
      cells.forEach((txt, i) => {
        const td = document.createElement('td');
        td.textContent = txt;
        if (i === 3) td.className = `map-status-${item.status}`;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    this.ue5MappingPaneEl.appendChild(table);
  }

  private buildUE5CatalogPane(container: HTMLElement): void {
    const auditCard = document.createElement('div');
    auditCard.className = 'audit-facts-card';

    const hdr = document.createElement('h3');
    hdr.className = 'shortcuts-sec-title';
    hdr.textContent = `UE ${PVE_59_AUDIT_FACTS.targetUnrealVersion} Reflection Audit (${PVE_59_AUDIT_FACTS.concretePVEClassesMatched} Concrete PVE Classes · ${PVE_59_AUDIT_FACTS.reflectedDeclarationsMatched} Declarations)`;
    auditCard.appendChild(hdr);

    const cols = document.createElement('div');
    cols.className = 'audit-facts-cols';

    const mkList = (title: string, items: readonly string[]) => {
      const box = document.createElement('div');
      const h4 = document.createElement('div');
      h4.className = 'audit-sub-hdr';
      h4.textContent = title;
      const ul = document.createElement('ul');
      ul.className = 'audit-list';
      for (const item of items) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      }
      box.append(h4, ul);
      return box;
    };

    cols.append(
      mkList('UE 5.7 → 5.8 Historical Transition', PVE_59_AUDIT_FACTS.historical57To58Changes),
      mkList('UE 5.8.4 → 5.9.0 Verified Changes', PVE_59_AUDIT_FACTS.ue584To590Changes),
      mkList('Evidence Boundaries', PVE_59_AUDIT_FACTS.evidenceBoundaries)
    );
    auditCard.appendChild(cols);

    const searchRow = document.createElement('div');
    searchRow.className = 'catalog-search-row';
    this.ue5CatalogSearchEl = document.createElement('input');
    this.ue5CatalogSearchEl.type = 'search';
    this.ue5CatalogSearchEl.className = 'studio-search-input catalog-search-input';
    this.ue5CatalogSearchEl.placeholder =
      'Search UE 5.9 classes (UPVGrower*, UPVExport*, PCG, Debug, Deprecated)…';
    this.ue5CatalogSearchEl.addEventListener('input', () =>
      this.renderCatalogRows()
    );
    searchRow.appendChild(this.ue5CatalogSearchEl);

    const table = document.createElement('table');
    table.className = 'node-catalog-table';
    table.innerHTML =
      '<thead><tr><th>Display Name</th><th>Unreal Class / Header</th><th>Category</th><th>Visibility</th><th>Execution Support</th></tr></thead>';
    this.ue5CatalogBodyEl = document.createElement('tbody');
    table.appendChild(this.ue5CatalogBodyEl);

    container.append(auditCard, searchRow, table);
    this.renderCatalogRows();
  }

  private renderCatalogRows(): void {
    const q = (this.ue5CatalogSearchEl?.value ?? '').trim().toLowerCase();
    this.ue5CatalogBodyEl.innerHTML = '';

    for (const def of PVE_NODE_REGISTRY) {
      if (
        q &&
        !def.displayName.toLowerCase().includes(q) &&
        !def.unrealClass.toLowerCase().includes(q) &&
        !def.category.toLowerCase().includes(q) &&
        !def.visibility.toLowerCase().includes(q)
      ) {
        continue;
      }
      const tr = document.createElement('tr');
      const c1 = document.createElement('td');
      c1.textContent = `${def.displayName} (${def.studioType})`;
      const c2 = document.createElement('td');
      c2.textContent = `${def.unrealClass} · ${def.unrealHeader}`;
      const c3 = document.createElement('td');
      c3.textContent = def.category;
      const c4 = document.createElement('td');
      c4.textContent = def.inheritedFromPCG ? `${def.visibility} (PCG)` : def.visibility;
      const c5 = document.createElement('td');
      c5.textContent = def.executionSupport.note;
      tr.append(c1, c2, c3, c4, c5);
      this.ue5CatalogBodyEl.appendChild(tr);
    }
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
      }.pve (UE 5.9.0 Z-Up cm Preview — truncated arrays for readability)`;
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
      if (this.activeUe5SubTab === 'mapping') {
        this.renderMappingReportPane();
      } else {
        this.renderActiveUE5FileContent();
      }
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
    this.latestGraph = graph;
    this.latestTree = tree;
    this.selectedNodeId = selectedNodeId;
    if (this.speciesSearchEl.value) {
      this.populatePresetOptions(this.presetSelect, this.speciesSearchEl.value, tree.presetMeta.presetId);
    }
    this.presetSelect.value = tree.presetMeta.presetId;

    this.renderMetrics(tree);
    this.renderNodeSelectorStrip(graph, selectedNodeId);
    const node =
      graph.nodes.find((n) => n.id === selectedNodeId) ?? graph.nodes[0];
    if (node) {
      this.renderNodeInspector(node);
    }
    if (this.currentTab === 'ue5') {
      if (this.activeUe5SubTab === 'mapping') {
        this.renderMappingReportPane();
      } else if (this.activeUe5FileKey === '__LIVE_PVE_JSON__') {
        this.renderActiveUE5FileContent();
      }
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
    const def = getNodeDefinition(node.type);
    const schemas = getNodeParameterSchemas(node.type);
    const paramsObj = node.params as Record<string, unknown>;

    // Header banner
    const nodeCardHeader = document.createElement('div');
    nodeCardHeader.className = 'insp-node-banner';
    const titleWrap = document.createElement('div');
    const h3 = document.createElement('h3');
    h3.className = 'insp-node-title';
    h3.textContent = node.title;
    const sub = document.createElement('div');
    sub.className = 'insp-node-sub';
    sub.textContent = `${node.category} · ${def.unrealClass}`;
    titleWrap.append(h3, sub);
    nodeCardHeader.appendChild(titleWrap);

    const isSink = node.type === 'export' || node.type === 'output';
    if (!isSink && node.type !== 'preset') {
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

    // Active species / Fab metadata ribbon if relevant
    const activePreset = getPresetById(
      this.latestTree?.presetMeta.presetId ?? PVE_PRESETS[0].id
    );
    if (activePreset?.isMegaplantsOfficial && activePreset.fabUrl) {
      const fabBox = document.createElement('div');
      fabBox.className = 'insp-species-fab';
      const txt = document.createElement('span');
      txt.textContent = `Quixel Megaplants · ${activePreset.scientificName}`;
      const link = document.createElement('a');
      link.href = activePreset.fabUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Fab Listing ↗';
      fabBox.append(txt, link);
      this.inspectorBody.appendChild(fabBox);
    }

    // Execution support / deprecation callout
    if (
      def.executionSupport.referenceOnly ||
      def.visibility === 'Deprecated' ||
      def.visibility === 'DebugOnly' ||
      def.visibility === 'StudioCompatibility'
    ) {
      const callout = document.createElement('div');
      callout.className = `insp-callout ${
        def.visibility === 'Deprecated'
          ? 'warn'
          : def.executionSupport.referenceOnly
            ? 'ref'
            : 'info'
      }`;
      callout.textContent = def.executionSupport.note;
      if (
        (node.type === 'presetLoader' ||
          node.type === 'importer' ||
          node.type === 'output') &&
        this.callbacks.onMigrateLegacy57
      ) {
        const migBtn = document.createElement('button');
        migBtn.type = 'button';
        migBtn.className = 'studio-btn studio-btn-sm studio-btn-accent';
        migBtn.textContent = 'Migrate Legacy 5.7 → 5.9';
        migBtn.addEventListener('click', () => this.callbacks.onMigrateLegacy57?.());
        callout.appendChild(migBtn);
      }
      this.inspectorBody.appendChild(callout);
    }

    // Parameter controls from nodeRegistry schemas
    const fields = document.createElement('div');
    fields.className = 'insp-fields';

    const mutate = (fn: () => void) => {
      this.callbacks.onUpdateNodeParams(node.id, () => fn());
    };

    if (schemas.length === 0) {
      const emptyNote = document.createElement('div');
      emptyNote.className = 'insp-empty-note';
      emptyNote.textContent =
        'No editable scalar properties on this node. Wire inputs/outputs in PVE Node Graph.';
      fields.appendChild(emptyNote);
    } else {
      for (const schema of schemas) {
        if (schema.editCondition && !schema.editCondition(paramsObj)) {
          continue;
        }
        const ctrl = this.renderSchemaControl(node, schema, paramsObj, mutate);
        if (ctrl) fields.appendChild(ctrl);
      }
    }

    this.inspectorBody.appendChild(fields);

    // Node Output Inspection section
    const inspection: PVENodeInspectionData | undefined =
      this.latestTree?.nodeInspections?.[node.id];
    if (inspection) {
      this.inspectorBody.appendChild(this.renderInspectionCard(inspection));
    }
  }

  private renderSchemaControl(
    node: PVENode,
    schema: PVEParamSchema,
    paramsObj: Record<string, unknown>,
    mutate: (fn: () => void) => void
  ): HTMLElement | null {
    const rawVal = paramsObj[schema.key] ?? schema.defaultValue;

    if (schema.readOnly) {
      const row = document.createElement('div');
      row.className = 'insp-control insp-control-inline';
      const lbl = document.createElement('span');
      lbl.textContent = schema.label;
      const val = document.createElement('span');
      val.className = 'insp-value';
      val.textContent = String(rawVal ?? '');
      row.append(lbl, val);
      return row;
    }

    switch (schema.type) {
      case 'number':
      case 'integer': {
        const numericVal =
          typeof rawVal === 'number' && Number.isFinite(rawVal)
            ? rawVal
            : Number(schema.defaultValue ?? 0);
        return this.makeEditableNumericControl(schema, numericVal, (next) => {
          mutate(() => {
            paramsObj[schema.key] =
              schema.type === 'integer' ? Math.round(next) : next;
          });
        });
      }
      case 'enum': {
        const strVal = String(rawVal ?? schema.defaultValue ?? '');
        const wasNumber = typeof rawVal === 'number';
        return this.makeSelectControl(
          schema.label,
          strVal,
          schema.enumOptions ?? [],
          (next) => {
            mutate(() => {
              paramsObj[schema.key] = wasNumber ? Number(next) : next;
            });
            this.renderNodeInspector(node);
          }
        );
      }
      case 'boolean': {
        return this.makeToggleControl(schema.label, Boolean(rawVal), (chk) => {
          mutate(() => {
            paramsObj[schema.key] = chk;
          });
          this.renderNodeInspector(node);
        });
      }
      case 'color': {
        return this.makeColorControl(
          schema.label,
          String(rawVal ?? '#ffffff'),
          (hex) => {
            mutate(() => {
              paramsObj[schema.key] = hex;
            });
          }
        );
      }
      case 'string': {
        return this.makeTextControl(
          schema.label,
          String(rawVal ?? ''),
          schema.unrealPropertyPath,
          (txt) => {
            mutate(() => {
              paramsObj[schema.key] = txt;
            });
          }
        );
      }
      case 'vec3': {
        const vec = (rawVal as Vec3 | undefined) ?? { x: 0, y: 0, z: 0 };
        return this.makeVec3Control(schema.label, vec, (nextVec) => {
          mutate(() => {
            paramsObj[schema.key] = nextVec;
          });
        });
      }
      case 'slots': {
        return this.renderFoliageSlotsControl(
          node,
          node.params as FoliagePaletteNodeParams,
          mutate
        );
      }
      default:
        return null;
    }
  }

  private renderFoliageSlotsControl(
    node: PVENode,
    paletteParams: FoliagePaletteNodeParams,
    mutate: (fn: () => void) => void
  ): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'palette-slots-wrap';

    paletteParams.slots.forEach((slot, idx) => {
      const box = document.createElement('div');
      box.className = 'palette-slot-card';

      const hdr = document.createElement('div');
      hdr.className = 'palette-slot-header';
      const title = document.createElement('span');
      title.textContent = `Slot ${idx + 1}: ${slot.name}`;
      hdr.appendChild(title);

      if (paletteParams.slots.length > 1) {
        const remBtn = document.createElement('button');
        remBtn.type = 'button';
        remBtn.className = 'studio-btn studio-btn-sm';
        remBtn.textContent = 'Remove';
        remBtn.addEventListener('click', () => {
          mutate(() => {
            paletteParams.slots.splice(idx, 1);
          });
          this.renderNodeInspector(node);
        });
        hdr.appendChild(remBtn);
      }

      const leafSizeSchema: PVEParamSchema = {
        key: `slot_${idx}_leafSize`,
        unrealPropertyPath: `FoliageInfos[${idx}].Scale`,
        label: 'Leaf Size',
        type: 'number',
        units: 'm',
        defaultValue: 0.34,
        sliderMin: 0.03,
        sliderMax: 1.5,
        clampMin: 0.01,
        step: 0.01,
        decimals: 2,
        description: 'Foliage card physical span.',
        sourceRef: 'FoliagePalette',
      };

      const cardsSchema: PVEParamSchema = {
        key: `slot_${idx}_cards`,
        unrealPropertyPath: `FoliageInfos[${idx}].CardsPerCluster`,
        label: 'Cards / Cluster',
        type: 'integer',
        defaultValue: 3,
        sliderMin: 1,
        sliderMax: 8,
        clampMin: 1,
        step: 1,
        decimals: 0,
        description: 'Crossed foliage cards per scatter instance.',
        sourceRef: 'FoliagePalette',
      };

      box.append(
        hdr,
        this.makeSelectControl(
          'Leaf Shape',
          slot.leafShape,
          LEAF_SHAPE_OPTIONS,
          (v) => mutate(() => (slot.leafShape = v as LeafShape))
        ),
        this.makeEditableNumericControl(leafSizeSchema, slot.leafSize, (v) =>
          mutate(() => (slot.leafSize = v))
        ),
        this.makeEditableNumericControl(
          cardsSchema,
          slot.cardsPerCluster,
          (v) => mutate(() => (slot.cardsPerCluster = Math.round(v)))
        ),
        this.makeColorControl('Base Color', slot.baseColorHex, (hex) =>
          mutate(() => (slot.baseColorHex = hex))
        ),
        this.makeColorControl('Tip Color', slot.tipColorHex, (hex) =>
          mutate(() => (slot.tipColorHex = hex))
        ),
        this.makeColorControl('Autumn Color', slot.autumnColorHex, (hex) =>
          mutate(() => (slot.autumnColorHex = hex))
        ),
        this.makeToggleControl('Use As Mask (bUseAsMask)', Boolean(slot.useAsMask), (chk) =>
          mutate(() => (slot.useAsMask = chk))
        )
      );
      wrap.appendChild(box);
    });

    const addSlotBtn = document.createElement('button');
    addSlotBtn.type = 'button';
    addSlotBtn.className = 'studio-btn studio-btn-sm studio-btn-accent';
    addSlotBtn.textContent = '+ Add Foliage Slot';
    addSlotBtn.addEventListener('click', () => {
      const nextIdx = paletteParams.slots.length + 1;
      const newSlot: FoliagePaletteSlot = {
        id: `slot_${Date.now().toString(36)}`,
        name: `Variant ${nextIdx}`,
        leafShape: paletteParams.slots[0]?.leafShape ?? 'beech',
        baseColorHex: '#4a8c3a',
        tipColorHex: '#7cc452',
        autumnColorHex: '#c87228',
        leafSize: 0.3,
        cardsPerCluster: 3,
        roughness: 0.45,
        subsurfaceStrength: 0.65,
        useAsMask: false,
      };
      mutate(() => {
        paletteParams.slots.push(newSlot);
      });
      this.renderNodeInspector(node);
    });
    wrap.appendChild(addSlotBtn);
    return wrap;
  }

  private renderInspectionCard(data: PVENodeInspectionData): HTMLElement {
    const card = document.createElement('section');
    card.className = 'node-inspection-card';
    card.setAttribute('aria-label', 'Node Output Inspection');

    const hdr = document.createElement('div');
    hdr.className = 'node-inspection-header';
    const title = document.createElement('span');
    title.className = 'node-inspection-title';
    title.textContent = 'Node Output Inspection';
    const status = document.createElement('span');
    status.className = `insp-status-pill ${data.status}`;
    status.textContent = data.status.toUpperCase();
    hdr.append(title, status);

    const summary = document.createElement('div');
    summary.className = 'node-inspection-summary';
    summary.textContent = data.summary;

    card.append(hdr, summary);

    const countsGrid = document.createElement('div');
    countsGrid.className = 'node-inspection-counts';
    const entries: [string, number | undefined][] = [
      ['PCG Points', data.counts.pcgPoints],
      ['Bones', data.counts.bones],
      ['Active', data.counts.activeBones],
      ['Repaired', data.counts.branchesRemovedByRepair],
      ['Vertices', data.counts.vertices],
      ['Triangles', data.counts.triangles],
      ['Foliage', data.counts.foliageInstances],
      ['Slots', data.counts.slots],
    ];
    for (const [lbl, val] of entries) {
      if (val === undefined) continue;
      const chip = document.createElement('span');
      chip.className = 'insp-count-chip';
      chip.textContent = `${lbl}: ${val.toLocaleString()}`;
      countsGrid.appendChild(chip);
    }
    if (countsGrid.childElementCount > 0) {
      card.appendChild(countsGrid);
    }

    if (data.sampleItems.length > 0) {
      const samples = document.createElement('ul');
      samples.className = 'node-inspection-samples';
      for (const s of data.sampleItems.slice(0, 4)) {
        const li = document.createElement('li');
        li.textContent = s;
        samples.appendChild(li);
      }
      card.appendChild(samples);
    }

    if (data.warnings.length > 0) {
      const warns = document.createElement('div');
      warns.className = 'node-inspection-warnings';
      warns.textContent = data.warnings.join(' · ');
      card.appendChild(warns);
    }

    return card;
  }

  private makeEditableNumericControl(
    schema: PVEParamSchema,
    value: number,
    onChange: (val: number) => void
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'insp-control';

    const top = document.createElement('div');
    top.className = 'insp-control-top';

    const lbl = document.createElement('label');
    lbl.className = 'insp-label-text';
    lbl.textContent = schema.units ? `${schema.label} (${schema.units})` : schema.label;
    lbl.title = `${schema.unrealPropertyPath}: ${schema.description}`;

    const numInput = document.createElement('input');
    numInput.type = 'number';
    numInput.className = 'insp-num-input';
    numInput.setAttribute('aria-label', schema.label);
    const decimals = schema.decimals ?? (schema.type === 'integer' ? 0 : 2);
    numInput.step = String(schema.step ?? (schema.type === 'integer' ? 1 : 'any'));
    if (schema.clampMin !== undefined) numInput.min = String(schema.clampMin);
    if (schema.clampMax !== undefined) numInput.max = String(schema.clampMax);
    numInput.value = Number.isFinite(value)
      ? Number(value.toFixed(decimals)).toString()
      : '0';

    top.append(lbl, numInput);
    row.appendChild(top);

    const sMin = schema.sliderMin ?? 0;
    const sMax = schema.sliderMax ?? Math.max(1, value * 2);

    const rangeInput = document.createElement('input');
    rangeInput.type = 'range';
    rangeInput.className = 'insp-range';
    rangeInput.min = String(sMin);
    rangeInput.max = String(sMax);
    rangeInput.step = String(schema.step ?? (schema.type === 'integer' ? 1 : 0.01));
    rangeInput.value = String(Math.min(sMax, Math.max(sMin, value)));

    rangeInput.addEventListener('input', () => {
      const n = Number(rangeInput.value);
      numInput.value = Number(n.toFixed(decimals)).toString();
      onChange(n);
    });

    numInput.addEventListener('input', () => {
      if (numInput.value.trim() === '' || numInput.value === '-') return;
      let n = Number(numInput.value);
      if (!Number.isFinite(n)) return;
      if (schema.clampMin !== undefined && n < schema.clampMin) n = schema.clampMin;
      if (schema.clampMax !== undefined && n > schema.clampMax) n = schema.clampMax;
      if (schema.type === 'integer') n = Math.round(n);
      rangeInput.value = String(Math.min(sMax, Math.max(sMin, n)));
      onChange(n);
    });

    numInput.addEventListener('blur', () => {
      let n = Number(numInput.value);
      if (!Number.isFinite(n)) n = Number(schema.defaultValue ?? 0);
      if (schema.clampMin !== undefined && n < schema.clampMin) n = schema.clampMin;
      if (schema.clampMax !== undefined && n > schema.clampMax) n = schema.clampMax;
      if (schema.type === 'integer') n = Math.round(n);
      numInput.value = Number(n.toFixed(decimals)).toString();
      rangeInput.value = String(Math.min(sMax, Math.max(sMin, n)));
      onChange(n);
    });

    const meta = document.createElement('div');
    meta.className = 'insp-param-meta';
    const clampTxt =
      schema.clampMin !== undefined || schema.clampMax !== undefined
        ? `UE clamp [${schema.clampMin ?? '-∞'}..${schema.clampMax ?? '+∞'}]`
        : 'Uncapped numeric entry';
    meta.textContent = `${schema.unrealPropertyPath} · ${clampTxt}`;

    row.append(rangeInput, meta);
    return row;
  }

  private makeTextControl(
    label: string,
    value: string,
    hint: string,
    onChange: (val: string) => void
  ): HTMLElement {
    const row = document.createElement('label');
    row.className = 'insp-control';
    const top = document.createElement('div');
    top.className = 'insp-control-top';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    lbl.title = hint;
    top.appendChild(lbl);

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'insp-text-input';
    input.value = value;
    input.addEventListener('input', () => onChange(input.value));
    row.append(top, input);
    return row;
  }

  private makeVec3Control(
    label: string,
    vec: Vec3,
    onChange: (next: Vec3) => void
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'insp-control';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const grid = document.createElement('div');
    grid.className = 'insp-vec3-grid';

    const current: Vec3 = { x: vec.x ?? 0, y: vec.y ?? 0, z: vec.z ?? 0 };
    (['x', 'y', 'z'] as const).forEach((axis) => {
      const box = document.createElement('label');
      box.className = 'insp-vec3-cell';
      const ax = document.createElement('span');
      ax.textContent = axis.toUpperCase();
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.step = 'any';
      inp.className = 'insp-num-input';
      inp.value = String(current[axis]);
      inp.addEventListener('input', () => {
        const n = Number(inp.value);
        if (!Number.isFinite(n)) return;
        current[axis] = n;
        onChange({ ...current });
      });
      box.append(ax, inp);
      grid.appendChild(box);
    });

    row.append(lbl, grid);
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
