import * as THREE from 'three';
import * as xb from 'xrblocks';
import type {
  PVEGeneratedTree,
  StudioLightingMood,
  ViewportRenderMode,
} from '../types/pve';
import {
  createStudioEnvironment,
  type StudioEnvironmentRig,
} from '../three/studioEnvironment';
import {
  buildThreeTree,
  createScaleReferenceGroup,
  type BuiltTreeSceneObjects,
  type WindUniforms,
} from '../three/treeMeshBuilder';

export type CameraPresetId = 'hero' | 'crown' | 'trunk' | 'top';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface TreeStudioSceneCallbacks {
  onCyclePreset: () => void;
  onRandomizeSeed: () => void;
  onSelectRenderMode: (mode: ViewportRenderMode) => void;
  onCameraSpeedChange?: (speedLevel: number) => void;
}

/**
 * Main XR Blocks Script managing the 3D Procedural Vegetation scene, PBR studio,
 * wind shaders, Unreal Engine 5 desktop viewport controls (RMB+WASD/QE, Alt+LMB/MMB/RMB,
 * F focus, G game view), WebXR spatial UICard, and software-WebGL pacing.
 */
export class TreeStudioScene extends xb.Script {
  readonly isSoftwareGl = detectSoftwareWebGL();
  private envRig?: StudioEnvironmentRig;
  private treeAnchor = new THREE.Group();
  private builtTree?: BuiltTreeSceneObjects;
  private scaleRef?: { group: THREE.Group; dispose: () => void };
  private spatialCard?: xb.UICard;
  private spatialSpeciesText?: xb.UIText;
  private spatialStatsText?: xb.UIText;
  private spatialModeButton?: xb.UIButton;
  private spatialWindButton?: xb.UIButton;

  private windUniforms: WindUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: 0.42 },
    uWindDir: { value: new THREE.Vector2(0.8, 0.55) },
  };
  private windEnabled = true;
  private windSpeed = 1.15;
  private renderMode: ViewportRenderMode = 'pbr';
  private showScaleRef = false;
  private showSpatialCard = false;
  private gameView = false;
  private latestTree?: PVEGeneratedTree;

  // UE5-style Camera State (Spherical Orbit + RMB First-Person Fly)
  private camPos = new THREE.Vector3(3.4, 2.35, 4.4);
  private camTarget = new THREE.Vector3(0, 1.85, 0);
  private camGoalPos = new THREE.Vector3(3.4, 2.35, 4.4);
  private camGoalTarget = new THREE.Vector3(0, 1.85, 0);
  private yaw = 0.65;
  private pitch = -0.15;
  private orbitDist = 5.5;
  private camTransitionActive = false;

  private flySpeedLevel = 4; // 1..8 (UE5 Camera Speed)
  private activePointerBtn: number | null = null;
  private activeAltKey = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pressedKeys = new Set<string>();
  private cleanupInputListeners?: () => void;

  private softwareLoopTimer: number | null = null;
  private disposed = false;
  private hasFramedInitialTree = false;
  private lastFramedHeight = 0;

  constructor(private callbacks: TreeStudioSceneCallbacks) {
    super();
    this.treeAnchor.name = 'PVETreeAnchor';
    this.treeAnchor.position.set(0, 0, 0);
    this.treeAnchor.xb = {
      manipulation: {
        actions: {
          rotate: { axis: 'y', space: 'world' },
          scale: { minScale: 0.35, maxScale: 2.5 },
        },
      },
    };
  }

  init() {
    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    const scene = xb.core.scene;
    const camera = xb.core.camera;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.envRig = createStudioEnvironment(renderer, scene, this.isSoftwareGl);
    this.add(this.envRig.group);
    this.add(this.treeAnchor);

    this.scaleRef = createScaleReferenceGroup();
    this.scaleRef.group.visible = this.showScaleRef && !this.gameView;
    this.add(this.scaleRef.group);

    camera.fov = 45;
    camera.near = 0.05;
    camera.far = 3500;
    camera.updateProjectionMatrix();
    this.syncYawPitchFromPositions();
    this.applyCameraTransform(camera);

    this.bindUEViewportInput(renderer.domElement);
    this.createSpatialCard();

    if (this.latestTree) {
      this.applyTree(this.latestTree);
    }

    // Software-WebGL pacing so headless Chromium never starves on continuous rAF
    if (this.isSoftwareGl) {
      xb.core.stepFrame(16.67);
      xb.core.pause();
      this.scheduleSoftwareFrame();
    }
  }

  private getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    const cosPitch = Math.cos(this.pitch);
    return out
      .set(
        -Math.sin(this.yaw) * cosPitch,
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * cosPitch
      )
      .normalize();
  }

  private syncYawPitchFromPositions(): void {
    const dir = new THREE.Vector3().subVectors(this.camTarget, this.camPos);
    const len = dir.length();
    this.orbitDist = THREE.MathUtils.clamp(len || 4.5, 0.25, 4000);
    if (len > 1e-5) {
      dir.divideScalar(len);
      this.pitch = THREE.MathUtils.clamp(
        Math.asin(THREE.MathUtils.clamp(dir.y, -0.99, 0.99)),
        -1.48,
        1.48
      );
      this.yaw = Math.atan2(-dir.x, -dir.z);
    }
  }

  private applyCameraTransform(camera: THREE.PerspectiveCamera): void {
    camera.position.copy(this.camPos);
    camera.lookAt(this.camTarget);
  }

  private bindUEViewportInput(dom: HTMLCanvasElement): void {
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (xb.core.renderer?.xr.isPresenting) return;
      this.activePointerBtn = e.button;
      this.activeAltKey = e.altKey;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camTransitionActive = false;
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.activePointerBtn === null || xb.core.renderer?.xr.isPresenting) {
        return;
      }
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const alt = e.altKey || this.activeAltKey;

      if (this.activePointerBtn === 2 && !alt) {
        // UE5 RMB Fly-Look (rotate in place around camera eye)
        this.yaw -= dx * 0.0042;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - dy * 0.0042,
          -1.46,
          1.46
        );
        const fwd = this.getForwardVector();
        this.camTarget.copy(this.camPos).addScaledVector(fwd, this.orbitDist);
      } else if (
        this.activePointerBtn === 0 ||
        (alt && this.activePointerBtn === 0)
      ) {
        // UE5 Alt+LMB Orbit (and friendly plain LMB Orbit)
        this.yaw -= dx * 0.0052;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - dy * 0.0052,
          -1.44,
          1.44
        );
        const fwd = this.getForwardVector();
        this.camPos.copy(this.camTarget).addScaledVector(fwd, -this.orbitDist);
      } else if (alt && this.activePointerBtn === 2) {
        // UE5 Alt+RMB Dolly Zoom
        const dollyScale = 1 + (dx - dy) * 0.004;
        this.orbitDist = THREE.MathUtils.clamp(
          this.orbitDist * dollyScale,
          0.25,
          4000
        );
        const fwd = this.getForwardVector();
        this.camPos.copy(this.camTarget).addScaledVector(fwd, -this.orbitDist);
      } else if (this.activePointerBtn === 1) {
        // UE5 MMB / Alt+MMB Pan
        const fwd = this.getForwardVector();
        const right = new THREE.Vector3()
          .crossVectors(fwd, new THREE.Vector3(0, 1, 0))
          .normalize();
        const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
        const panSpeed = this.orbitDist * 0.0018;
        const move = new THREE.Vector3()
          .addScaledVector(right, -dx * panSpeed)
          .addScaledVector(up, dy * panSpeed);
        this.camPos.add(move);
        this.camTarget.add(move);
      }

      this.camGoalPos.copy(this.camPos);
      this.camGoalTarget.copy(this.camTarget);
      this.applyCameraTransform(xb.core.camera);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.activePointerBtn === e.button) {
        this.activePointerBtn = null;
      }
      try {
        if (dom.hasPointerCapture(e.pointerId)) {
          dom.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (xb.core.renderer?.xr.isPresenting) return;
      e.preventDefault();
      if (this.activePointerBtn === 2 && !e.altKey) {
        // UE5 RMB + Mouse Wheel adjusts fly camera speed (1..8)
        const dir = e.deltaY < 0 ? 1 : -1;
        this.flySpeedLevel = THREE.MathUtils.clamp(
          this.flySpeedLevel + dir,
          1,
          8
        );
        this.callbacks.onCameraSpeedChange?.(this.flySpeedLevel);
        return;
      }
      const zoomFactor = 1 + Math.sign(e.deltaY) * 0.11;
      this.orbitDist = THREE.MathUtils.clamp(
        this.orbitDist * zoomFactor,
        0.25,
        4000
      );
      const fwd = this.getForwardVector();
      this.camPos.copy(this.camTarget).addScaledVector(fwd, -this.orbitDist);
      this.camGoalPos.copy(this.camPos);
      this.camTransitionActive = false;
      this.applyCameraTransform(xb.core.camera);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      this.pressedKeys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.pressedKeys.delete(e.code);
    };

    const onWindowBlur = () => {
      this.activePointerBtn = null;
      this.pressedKeys.clear();
    };

    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    this.cleanupInputListeners = () => {
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }

  private scheduleSoftwareFrame() {
    if (this.disposed) return;
    const renderer = xb.core.renderer as THREE.WebGLRenderer | undefined;
    if (!renderer) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync
          ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
          : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.softwareLoopTimer = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          this.softwareLoopTimer = window.setTimeout(() => {
            if (this.disposed) return;
            xb.core.stepFrame(33);
            this.scheduleSoftwareFrame();
          }, 90);
        }
      };
      this.softwareLoopTimer = window.setTimeout(poll, 8);
    }
  }

  private createSpatialCard() {
    this.spatialSpeciesText = new xb.UIText({
      text: 'European Beech',
      style: { fontSize: 24, fontWeight: 'bold', color: '#f1f5f9' },
    });
    this.spatialStatsText = new xb.UIText({
      text: 'Loading PVE graph…',
      style: {
        fontSize: 16,
        lineHeight: 1.35,
        color: '#94a3b8',
        whiteSpace: 'pre-line',
      },
    });
    this.spatialModeButton = new xb.UIButton({
      label: 'View: PBR',
      icon: 'visibility',
      style: { flexGrow: 1 },
      onClick: () => {
        const order: ViewportRenderMode[] = [
          'pbr',
          'skeleton',
          'windWeights',
          'foliageMask',
        ];
        const next = order[(order.indexOf(this.renderMode) + 1) % order.length];
        this.callbacks.onSelectRenderMode(next);
      },
    });
    this.spatialWindButton = new xb.UIButton({
      label: 'Wind: On',
      icon: 'air',
      style: { flexGrow: 1 },
      onClick: () => {
        this.setWindEnabled(!this.windEnabled);
      },
    });

    this.spatialCard = new xb.UICard({
      size: { width: 0.62, height: 'auto' },
      manipulation: true,
      edge: true,
      style: { flexDirection: 'column', gap: 12, padding: 18 },
      children: [
        new xb.UIText({
          text: 'PVE SPATIAL INSPECTOR',
          style: { fontSize: 14, color: '#6ee7b7' },
        }),
        this.spatialSpeciesText,
        this.spatialStatsText,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Next Species',
              icon: 'park',
              style: { flexGrow: 1 },
              onClick: () => this.callbacks.onCyclePreset(),
            }),
            new xb.UIButton({
              label: 'New Seed',
              icon: 'shuffle',
              style: { flexGrow: 1 },
              onClick: () => this.callbacks.onRandomizeSeed(),
            }),
          ],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [this.spatialModeButton, this.spatialWindButton],
        }),
        new xb.UIExitButton(),
      ],
    });
    this.spatialCard.position.set(1.55, 1.45, -1.65);
    this.spatialCard.rotation.y = -0.35;
    this.spatialCard.visible = this.showSpatialCard;
    this.add(this.spatialCard);
  }

  onXRSessionStarted() {
    this.treeAnchor.position.set(0, 0, -2.8);
    this.treeAnchor.scale.setScalar(0.68);
    if (this.spatialCard) {
      this.spatialCard.visible = true;
      this.spatialCard.position.set(1.15, 1.38, -1.75);
    }
  }

  onXRSessionEnded() {
    this.treeAnchor.position.set(0, 0, 0);
    this.treeAnchor.scale.setScalar(1);
    if (this.spatialCard) {
      this.spatialCard.visible = this.showSpatialCard && !this.gameView;
    }
  }

  update() {
    const dt = Math.min(0.05, xb.getDeltaTime() || 0.016);
    if (this.windEnabled) {
      this.windUniforms.uWindTime.value += dt * this.windSpeed;
    }

    if (xb.core.renderer?.xr.isPresenting) return;

    // UE5 RMB + WASD/QE First-Person Fly Movement
    if (this.activePointerBtn === 2 && !this.activeAltKey) {
      const fwd = this.getForwardVector();
      const right = new THREE.Vector3()
        .crossVectors(fwd, new THREE.Vector3(0, 1, 0))
        .normalize();
      const moveVec = new THREE.Vector3();

      if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) {
        moveVec.add(fwd);
      }
      if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) {
        moveVec.sub(fwd);
      }
      if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) {
        moveVec.add(right);
      }
      if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) {
        moveVec.sub(right);
      }
      if (this.pressedKeys.has('KeyE')) {
        moveVec.y += 1;
      }
      if (this.pressedKeys.has('KeyQ')) {
        moveVec.y -= 1;
      }

      if (moveVec.lengthSq() > 0) {
        moveVec.normalize();
        const boost =
          this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight')
            ? 2.4
            : 1.0;
        const speedMetersPerSec =
          1.2 * Math.pow(1.42, this.flySpeedLevel - 1) * boost;
        const delta = moveVec.multiplyScalar(speedMetersPerSec * dt);
        this.camPos.add(delta);
        this.camTarget.add(delta);
        this.camGoalPos.copy(this.camPos);
        this.camGoalTarget.copy(this.camTarget);
        this.applyCameraTransform(xb.core.camera);
      }
    }

    if (this.camTransitionActive) {
      const lambda = 7.5;
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, this.camGoalPos.x, lambda, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, this.camGoalPos.y, lambda, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, this.camGoalPos.z, lambda, dt);
      this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, this.camGoalTarget.x, lambda, dt);
      this.camTarget.y = THREE.MathUtils.damp(this.camTarget.y, this.camGoalTarget.y, lambda, dt);
      this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, this.camGoalTarget.z, lambda, dt);
      this.syncYawPitchFromPositions();
      this.applyCameraTransform(xb.core.camera);

      if (
        this.camPos.distanceTo(this.camGoalPos) < 0.02 &&
        this.camTarget.distanceTo(this.camGoalTarget) < 0.02
      ) {
        this.camTransitionActive = false;
      }
    }
  }

  applyTree(tree: PVEGeneratedTree) {
    this.latestTree = tree;
    this.windSpeed = tree.outputParams.windSpeed;
    this.windUniforms.uWindStrength.value = this.windEnabled
      ? tree.outputParams.windStrength
      : 0;
    const rad = (tree.outputParams.windDirectionDeg * Math.PI) / 180;
    this.windUniforms.uWindDir.value.set(Math.cos(rad), Math.sin(rad));

    if (!xb.core.renderer) return;

    if (this.builtTree) {
      this.treeAnchor.remove(this.builtTree.rootGroup);
      this.builtTree.dispose();
      this.builtTree = undefined;
    }

    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    this.builtTree = buildThreeTree(tree, {
      renderMode: this.renderMode,
      maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
      castShadows: !this.isSoftwareGl,
      windUniforms: this.windUniforms,
    });
    this.treeAnchor.add(this.builtTree.rootGroup);
    const treeH = Math.max(0.2, tree.stats.treeHeightMeters || 4.0);
    this.envRig?.updateShadowBounds(treeH);

    const camera = xb.core.camera as THREE.PerspectiveCamera | undefined;
    if (camera) {
      const targetFar = Math.max(3500, treeH * 45);
      const targetNear = treeH > 20 ? 0.15 : 0.03;
      if (camera.far !== targetFar || camera.near !== targetNear) {
        camera.near = targetNear;
        camera.far = targetFar;
        camera.updateProjectionMatrix();
      }
    }

    const heightRatio =
      this.lastFramedHeight > 0 ? treeH / this.lastFramedHeight : 1;
    if (!this.hasFramedInitialTree || heightRatio > 1.35 || heightRatio < 0.7) {
      const immediate = !this.hasFramedInitialTree;
      this.hasFramedInitialTree = true;
      this.lastFramedHeight = treeH;
      this.setCameraPreset('hero', immediate);
    }

    if (this.spatialSpeciesText && this.spatialStatsText) {
      this.spatialSpeciesText.text = `${tree.presetMeta.speciesName}`;
      this.spatialStatsText.text =
        `${tree.presetMeta.scientificName}\n` +
        `Bones: ${tree.stats.totalBones} (${tree.stats.reducedBones} LOD)\n` +
        `Tris: ${tree.stats.totalTriangles.toLocaleString()} · Foliage: ${tree.stats.foliageInstances}`;
    }
  }

  setRenderMode(mode: ViewportRenderMode) {
    this.renderMode = mode;
    if (this.spatialModeButton) {
      const labelMap: Record<ViewportRenderMode, string> = {
        pbr: 'View: PBR',
        skeleton: 'View: Skeleton',
        windWeights: 'View: Wind',
        foliageMask: 'View: Masks',
      };
      this.spatialModeButton.label = labelMap[mode];
    }
    if (this.latestTree) this.applyTree(this.latestTree);
  }

  setLightingMood(mood: StudioLightingMood) {
    if (this.envRig && xb.core.scene) {
      this.envRig.applyMood(mood, xb.core.scene);
    }
  }

  setWindEnabled(enabled: boolean) {
    this.windEnabled = enabled;
    if (this.latestTree) {
      this.windUniforms.uWindStrength.value = enabled
        ? this.latestTree.outputParams.windStrength
        : 0;
    }
    if (this.spatialWindButton) {
      this.spatialWindButton.label = enabled ? 'Wind: On' : 'Wind: Off';
    }
  }

  setScaleReferenceVisible(visible: boolean) {
    this.showScaleRef = visible;
    if (this.scaleRef) {
      this.scaleRef.group.visible = visible && !this.gameView;
    }
  }

  setSpatialCardVisible(visible: boolean) {
    this.showSpatialCard = visible;
    if (this.spatialCard && !xb.core.renderer?.xr.isPresenting) {
      this.spatialCard.visible = visible && !this.gameView;
    }
  }

  setGameView(enabled: boolean) {
    this.gameView = enabled;
    if (this.scaleRef) {
      this.scaleRef.group.visible = this.showScaleRef && !enabled;
    }
    if (this.spatialCard && !xb.core.renderer?.xr.isPresenting) {
      this.spatialCard.visible = this.showSpatialCard && !enabled;
    }
  }

  isGameView(): boolean {
    return this.gameView;
  }

  isRightMouseFlyActive(): boolean {
    return this.activePointerBtn === 2 && !this.activeAltKey;
  }

  getFlySpeedLevel(): number {
    return this.flySpeedLevel;
  }

  setCameraPreset(preset: CameraPresetId, immediate = false) {
    const h = Math.max(0.2, this.latestTree?.stats.treeHeightMeters || 4.0);
    this.lastFramedHeight = h;
    const spread = Math.max(
      0.4,
      this.latestTree?.stats.canopyDiameterMeters || h * 0.8
    );
    const dist = Math.max(0.75, h * 1.38, spread * 1.48);

    const camera = xb.core.camera as THREE.PerspectiveCamera | undefined;
    if (camera) {
      const targetFar = Math.max(3500, dist * 40);
      const targetNear = h > 20 ? 0.15 : 0.03;
      if (camera.far !== targetFar || camera.near !== targetNear) {
        camera.near = targetNear;
        camera.far = targetFar;
        camera.updateProjectionMatrix();
      }
    }

    if (preset === 'hero') {
      this.camGoalPos.set(dist * 0.72, h * 0.54, dist * 0.94);
      this.camGoalTarget.set(0, h * 0.47, 0);
    } else if (preset === 'crown') {
      this.camGoalPos.set(dist * 0.58, h * 0.82, dist * 0.68);
      this.camGoalTarget.set(0, h * 0.68, 0);
    } else if (preset === 'trunk') {
      const trunkDist = Math.max(0.45, Math.min(4.5, h * 0.35));
      this.camGoalPos.set(trunkDist * 0.8, Math.max(0.15, h * 0.22), trunkDist);
      this.camGoalTarget.set(0, Math.max(0.12, h * 0.18), 0);
    } else if (preset === 'top') {
      this.camGoalPos.set(0.01, h * 1.65 + Math.max(0.4, h * 0.35), 0.01);
      this.camGoalTarget.set(0, h * 0.45, 0);
    }

    if (immediate || this.isSoftwareGl) {
      this.camPos.copy(this.camGoalPos);
      this.camTarget.copy(this.camGoalTarget);
      this.syncYawPitchFromPositions();
      this.applyCameraTransform(xb.core.camera);
      this.camTransitionActive = false;
    } else {
      this.camTransitionActive = true;
    }
  }

  getTreeGroup(): THREE.Group | undefined {
    return this.builtTree?.rootGroup;
  }

  dispose() {
    this.disposed = true;
    if (this.softwareLoopTimer !== null) {
      clearTimeout(this.softwareLoopTimer);
      this.softwareLoopTimer = null;
    }
    this.cleanupInputListeners?.();
    this.builtTree?.dispose();
    this.envRig?.dispose();
    this.scaleRef?.dispose();
  }
}
