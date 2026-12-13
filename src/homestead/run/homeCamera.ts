/* =====================================================================
   homestead/run/homeCamera.ts — THE HOMESTEAD'S CAMERA, first or third person, in metres (TOTL Homestead, 2026-12-13).

   GDM's home camera (Game/src/camera/cameraRig.ts), the parts the Homestead uses:
     FIRST PERSON  at the played one's eyes (TOTL's own first person: humanCharacter.ts `eyeWorld`, her head hidden from
                   her own camera), looking where the player drags; near plane 1 cm (GDM FIRST_NEAR), so turning her head
                   never cuts into her clothes.
     THIRD PERSON  following them from behind and above, dragged round, pinched in and out (GDM's Follow style, its zoom
                   0.8 m .. 6 m). On the Homestead it goes where it would on open ground: the walls and furniture between
                   it and them are drawn see-through and the roof fades (world/homestead/seeThrough.ts, v0.2.207), so it
                   is never pushed into a ceiling. Only the orange trees' crowns keep it out (farmScene.ts `keepClear`).
   The strategy view (camera/strategyCamera.ts) places it itself while it is open.
   ===================================================================== */
import * as THREE from 'three';

/** GAME TUNING (GDM cameraRig.ts: FIRST_NEAR, THIRD_NEAR, the Follow style's zoom). */
export const HOME_CAMERA = {
  /** near planes, metres */
  firstNear: 0.01, thirdNear: 0.06, far: 6000,
  /** third person: nearest and farthest from them, and where it starts, metres */
  zoomLeast: 0.8, zoomMost: 6, zoomStart: 2.8,
  /** third person: how far up it looks at them from (their chest), metres over their feet */
  pivotUp: 1.35,
  /** how far a drag of one pixel turns the view, radians (GDM's 100 % camera sensitivity was 0.006; TOTL starts at 60 %) */
  dragTurn: 0.0042,
  /** how far down (positive) or up the view can look, radians */
  pitchDown: 1.3, pitchUp: 1.0,
  /** third person: the camera follows their body with this much ease (a share of the way a second, 1 - e^-k dt) */
  follow: 14,
  /** a pinch's or wheel's step: the zoom times e^(this x the pinch) */
  zoomStep: 1.1,
} as const;

export class HomeCamera {
  readonly camera: THREE.PerspectiveCamera;
  mode: 'first' | 'third' = 'first';
  /** the way the view looks, GDM compass yaw (0 toward +z) */
  yaw = 0;
  /** how far it looks down, radians (negative: up) */
  pitch = 0.12;
  /** third person: how far from them, metres */
  zoom: number = HOME_CAMERA.zoomStart;
  /** the trees' crowns keep the third-person camera out (farmScene.ts `keepClear`): from the pivot to the camera */
  keepClear: ((from: THREE.Vector3, to: THREE.Vector3) => void) | null = null;
  /** the ground's height (the farm's hills): the camera never goes under it */
  groundAt: (x: number, z: number) => number = () => 0;
  private readonly pivot = new THREE.Vector3();
  private pivotSet = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, HOME_CAMERA.firstNear, HOME_CAMERA.far);
    this.camera.rotation.order = 'YXZ';
  }

  /** A drag of the view (pixels): turned and tipped. */
  drag(dx: number, dy: number): void {
    this.yaw -= dx * HOME_CAMERA.dragTurn;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * HOME_CAMERA.dragTurn, -HOME_CAMERA.pitchUp, HOME_CAMERA.pitchDown);
  }
  /** A pinch (as GDM Controls.takeZoom: apart is less than 0): third person nearer or further. */
  pinch(amount: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(amount * HOME_CAMERA.zoomStep), HOME_CAMERA.zoomLeast, HOME_CAMERA.zoomMost);
  }

  /** The view's look along the ground (unit, metres): stick forward walks this way. */
  forward(out: THREE.Vector3): THREE.Vector3 { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  /**
   * Places the camera: first person at `eye` (their eyes, world metres); third person behind `feet` (where they stand)
   * at the view's yaw and pitch, eased.
   */
  place(dt: number, eye: THREE.Vector3 | null, feet: THREE.Vector3): void {
    const cam = this.camera;
    const cy = Math.cos(this.pitch);
    // (the way it looks: yaw round, pitch down)
    const look = new THREE.Vector3(Math.sin(this.yaw) * cy, -Math.sin(this.pitch), Math.cos(this.yaw) * cy);
    if (this.mode === 'first' && eye) {
      cam.near = HOME_CAMERA.firstNear;
      cam.position.copy(eye);
      this.pivotSet = false;
    } else {
      cam.near = HOME_CAMERA.thirdNear;
      const want = new THREE.Vector3(feet.x, feet.y + HOME_CAMERA.pivotUp, feet.z);
      if (!this.pivotSet) { this.pivot.copy(want); this.pivotSet = true; }
      // (a big jump -- a teleport, a swap: straight there)
      if (this.pivot.distanceTo(want) > 3) this.pivot.copy(want);
      else this.pivot.lerp(want, 1 - Math.exp(-HOME_CAMERA.follow * dt));
      const at = this.pivot.clone().addScaledVector(look, -this.zoom);
      this.keepClear?.(this.pivot, at);
      at.y = Math.max(at.y, this.groundAt(at.x, at.z) + 0.25);
      cam.position.copy(at);
    }
    cam.lookAt(cam.position.clone().add(look));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
