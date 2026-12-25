import { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Armchair, Gamepad2, Maximize, Minus, Plus, Users } from 'lucide-react-native';
import type {
  Area,
  FloorPlanElement,
  FloorPoint,
  Reservation,
  Resource,
  Table,
  TableShape,
  TableSize,
} from '../../lib/api';
import { guestName, tableLabel, tableStatusLabel } from '../../lib/api';
import { haptics } from '../../lib/haptics';
import { IconButton } from '../ui/icon-button';
import {
  borderRadius,
  fonts,
  fontSize,
  spacing,
  tableStatusColor,
  withAlpha,
  type Palette,
} from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

// The plan is drawn in the web editor's world units: one unit is the same
// length in x and y, and a default table is 10 x 7 units.

const TABLE_DIMS: Record<TableShape, Record<TableSize, { w: number; h: number }>> = {
  rect: {
    sm: { w: 7, h: 5 },
    md: { w: 10, h: 7 },
    lg: { w: 14, h: 9 },
  },
  round: {
    sm: { w: 5, h: 5 },
    md: { w: 7, h: 7 },
    lg: { w: 10, h: 10 },
  },
};

// Same auto-color palette the web editor uses, so mobile renders the same
// fallback colour when an area has no explicit `color` set yet. These are
// data colours chosen in the editor, not theme colours.
const AREA_COLOR_PALETTE = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
];

export function pickAreaColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AREA_COLOR_PALETTE[Math.abs(h) % AREA_COLOR_PALETTE.length];
}

function polygonCentroid(points: FloorPoint[]): FloorPoint {
  if (points.length === 0) return { x: 0, y: 0 };
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const cross = p1.x * p2.y - p2.x * p1.y;
    area += cross;
    cx += (p1.x + p2.x) * cross;
    cy += (p1.y + p2.y) * cross;
  }
  area /= 2;
  if (Math.abs(area) < 1e-6) {
    // Degenerate polygon — fall back to bounding-box centre.
    let sx = 0;
    let sy = 0;
    for (const p of points) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / points.length, y: sy / points.length };
  }
  return { x: cx / (6 * area), y: cy / (6 * area) };
}

function getTableDims(table: Table): { w: number; h: number } {
  if (table.floorWidth != null && table.floorHeight != null) {
    return { w: table.floorWidth, h: table.floorHeight };
  }
  return TABLE_DIMS[table.shape ?? 'rect'][table.size ?? 'md'];
}

// Default activity footprint (world units) when no custom size is set.
// Slightly larger than a dining table so a billiard/dart station reads clearly.
const ACTIVITY_DIMS: Record<TableShape, { w: number; h: number }> = {
  rect: { w: 12, h: 8 },
  round: { w: 8, h: 8 },
};

function getActivityDims(r: Resource): { w: number; h: number } {
  if (r.floorWidth != null && r.floorHeight != null) {
    return { w: r.floorWidth, h: r.floorHeight };
  }
  return ACTIVITY_DIMS[r.floorShape ?? 'rect'];
}

function getSeatPositions(
  table: Table,
  wPx: number,
  hPx: number,
  pad: number,
): { x: number; y: number }[] {
  const isRound = (table.shape ?? 'rect') === 'round';

  if (isRound) {
    const seats = table.seatLayout
      ? table.seatLayout.top +
        table.seatLayout.bottom +
        table.seatLayout.left +
        table.seatLayout.right
      : table.maxCapacity;
    if (seats <= 0) return [];
    const out: { x: number; y: number }[] = [];
    const radius = wPx / 2 + pad;
    for (let i = 0; i < seats; i++) {
      const angle = (2 * Math.PI * i) / seats - Math.PI / 2;
      out.push({
        x: wPx / 2 + Math.cos(angle) * radius,
        y: hPx / 2 + Math.sin(angle) * radius,
      });
    }
    return out;
  }

  let topC: number;
  let bottomC: number;
  let leftC: number;
  let rightC: number;

  if (table.seatLayout) {
    topC = table.seatLayout.top;
    bottomC = table.seatLayout.bottom;
    leftC = table.seatLayout.left;
    rightC = table.seatLayout.right;
  } else {
    const seats = table.maxCapacity;
    if (seats <= 0) return [];
    const perimeter = 2 * (wPx + hPx);
    const tb = Math.max(1, Math.round((seats * wPx) / perimeter));
    const lr = Math.max(0, Math.ceil((seats - tb * 2) / 2));
    let placed = 0;
    topC = Math.min(tb, seats - placed);
    placed += topC;
    bottomC = Math.min(tb, seats - placed);
    placed += bottomC;
    leftC = Math.min(lr, seats - placed);
    placed += leftC;
    rightC = seats - placed;
  }

  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < topC; i++) {
    out.push({ x: (wPx / (topC + 1)) * (i + 1), y: -pad });
  }
  for (let i = 0; i < bottomC; i++) {
    out.push({ x: (wPx / (bottomC + 1)) * (i + 1), y: hPx + pad });
  }
  for (let i = 0; i < leftC; i++) {
    out.push({ x: -pad, y: (hPx / (leftC + 1)) * (i + 1) });
  }
  for (let i = 0; i < rightC; i++) {
    out.push({ x: wPx + pad, y: (hPx / (rightC + 1)) * (i + 1) });
  }
  return out;
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function grow(b: Bounds | null, minX: number, minY: number, maxX: number, maxY: number): Bounds {
  if (!b) return { minX, minY, maxX, maxY };
  return {
    minX: Math.min(b.minX, minX),
    minY: Math.min(b.minY, minY),
    maxX: Math.max(b.maxX, maxX),
    maxY: Math.max(b.maxY, maxY),
  };
}

// A label is as large as the editor made it, within these limits. The
// editor's default is 2.6 units; a label many times that size hides the
// tables around it.
const LABEL_MIN_UNITS = 1.6;
const LABEL_MAX_UNITS = 4.5;

const MAX_ZOOM = 5;
// World units of air around the content when it is fitted to the screen.
const FIT_PADDING = 3;

/**
 * Moving a party by dragging it (SB-03): a long press on a table lifts the
 * party that belongs to it, and letting go over another table asks to move
 * it there. A short touch still selects the table, and a swipe that starts
 * at once still moves the plan.
 */
export interface PartyDrag {
  /** The party a drag from this table moves, or null: the table cannot be dragged. */
  partyFor: (table: Table) => Reservation | null;
  /** The party was let go over another table. */
  onDrop: (party: Reservation, from: Table, to: Table) => void;
}

/** How long a finger rests on a table before its party lifts. */
const LIFT_MS = 400;

interface FloorPlanViewProps {
  tables: Table[];
  elements: FloorPlanElement[];
  areas?: Area[];
  activities?: Resource[];
  selectedTableId: string | null;
  selectedActivityId?: string | null;
  onSelectTable: (table: Table) => void;
  onSelectActivity?: (resource: Resource) => void;
  showSeats?: boolean;
  activeAreaId?: string;
  /** Lets a party be dragged to another table. */
  partyDrag?: PartyDrag;
}

/**
 * The floor plan, read-only. It is fitted to its content (whatever
 * coordinates the editor used) and can be moved with one finger, zoomed with
 * two fingers, a double tap or the buttons. Choosing an area fits the view
 * to that area.
 */
export function FloorPlanView({
  tables,
  elements,
  areas = [],
  activities = [],
  selectedTableId,
  selectedActivityId = null,
  onSelectTable,
  onSelectActivity,
  showSeats = true,
  activeAreaId = 'all',
  partyDrag,
}: FloorPlanViewProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - viewport.w) > 0.5 || Math.abs(height - viewport.h) > 0.5) {
      setViewport({ w: width, h: height });
    }
  };

  const placed = useMemo(
    () => tables.filter((t) => t.posX != null && t.posY != null),
    [tables],
  );

  const placedActivities = useMemo(
    () => activities.filter((r) => r.posX != null && r.posY != null),
    [activities],
  );

  const areaById = useMemo(() => {
    const m = new Map<string, Area>();
    for (const a of areas) m.set(a.id, a);
    return m;
  }, [areas]);

  // Bucket elements by type so we can layer them in the right z-order:
  // areaShape (under) → walls/dividers → doors → labels.
  const { areaShapes, walls, dividers, doors, labels } = useMemo(() => {
    const areaShapes: Extract<FloorPlanElement, { type: 'areaShape' }>[] = [];
    const walls: Extract<FloorPlanElement, { type: 'wall' }>[] = [];
    const dividers: Extract<FloorPlanElement, { type: 'divider' }>[] = [];
    const doors: Extract<FloorPlanElement, { type: 'door' }>[] = [];
    const labels: Extract<FloorPlanElement, { type: 'label' }>[] = [];
    for (const el of elements) {
      if (el.type === 'areaShape') areaShapes.push(el);
      else if (el.type === 'wall') walls.push(el);
      else if (el.type === 'divider') dividers.push(el);
      else if (el.type === 'door') doors.push(el);
      else if (el.type === 'label') labels.push(el);
    }
    return { areaShapes, walls, dividers, doors, labels };
  }, [elements]);

  // Everything that is drawn, in world units. The plan is fitted to this box
  // and not to a fixed 0..100 square, so plans drawn elsewhere in the
  // editor's endless canvas are shown whole.
  const worldBounds = useMemo<Bounds>(() => {
    let b: Bounds | null = null;
    for (const t of placed) {
      const d = getTableDims(t);
      b = grow(b, t.posX!, t.posY!, t.posX! + d.w, t.posY! + d.h);
    }
    for (const r of placedActivities) {
      const d = getActivityDims(r);
      b = grow(b, r.posX!, r.posY!, r.posX! + d.w, r.posY! + d.h);
    }
    for (const el of elements) {
      if (el.type === 'wall' || el.type === 'divider' || el.type === 'areaShape') {
        for (const p of el.points) b = grow(b, p.x, p.y, p.x, p.y);
      } else if (el.type === 'door') {
        const r = el.width;
        b = grow(b, el.x - r, el.y - r, el.x + r, el.y + r);
      } else if (el.type === 'label') {
        b = grow(b, el.x - 4, el.y - 3, el.x + 4, el.y + 3);
      }
    }
    b = b ?? { minX: 0, minY: 0, maxX: 100, maxY: 60 };
    return {
      minX: b.minX - FIT_PADDING,
      minY: b.minY - FIT_PADDING,
      maxX: b.maxX + FIT_PADDING,
      maxY: b.maxY + FIT_PADDING,
    };
  }, [placed, placedActivities, elements]);

  // The box of the chosen area, used as the starting view for that area.
  const focusBounds = useMemo<Bounds>(() => {
    if (activeAreaId === 'all') return worldBounds;
    let b: Bounds | null = null;
    for (const t of placed) {
      if ((t.areaId ?? null) !== activeAreaId) continue;
      const d = getTableDims(t);
      b = grow(b, t.posX!, t.posY!, t.posX! + d.w, t.posY! + d.h);
    }
    for (const s of areaShapes) {
      if (s.areaId !== activeAreaId) continue;
      for (const p of s.points) b = grow(b, p.x, p.y, p.x, p.y);
    }
    if (!b) return worldBounds;
    return {
      minX: b.minX - FIT_PADDING,
      minY: b.minY - FIT_PADDING,
      maxX: b.maxX + FIT_PADDING,
      maxY: b.maxY + FIT_PADDING,
    };
  }, [activeAreaId, placed, areaShapes, worldBounds]);

  const worldW = worldBounds.maxX - worldBounds.minX;
  const worldH = worldBounds.maxY - worldBounds.minY;
  // Pixels per world unit when the whole plan is fitted to the viewport.
  const unit = viewport.w && viewport.h ? Math.min(viewport.w / worldW, viewport.h / worldH) : 0;
  const contentW = worldW * unit;
  const contentH = worldH * unit;

  const px = (x: number) => (x - worldBounds.minX) * unit;
  const py = (y: number) => (y - worldBounds.minY) * unit;

  // ── Pan and zoom ─────────────────────────────────────────────────
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedScale = useSharedValue(1);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  // The view that shows `focusBounds` whole: a zoom factor and an offset of
  // the content's centre.
  const home = useMemo(() => {
    if (!unit) return { scale: 1, tx: 0, ty: 0 };
    const fw = (focusBounds.maxX - focusBounds.minX) * unit;
    const fh = (focusBounds.maxY - focusBounds.minY) * unit;
    const s = Math.max(1, Math.min(MAX_ZOOM, Math.min(viewport.w / fw, viewport.h / fh)));
    const fcx = ((focusBounds.minX + focusBounds.maxX) / 2 - worldBounds.minX) * unit;
    const fcy = ((focusBounds.minY + focusBounds.maxY) / 2 - worldBounds.minY) * unit;
    return { scale: s, tx: (contentW / 2 - fcx) * s, ty: (contentH / 2 - fcy) * s };
  }, [unit, focusBounds, worldBounds, viewport.w, viewport.h, contentW, contentH]);

  // Plain numbers as dependencies: the plan is reloaded every few seconds,
  // and a new but equal `home` object must not undo the user's zoom.
  const homeScale = home.scale;
  const homeTx = Math.round(home.tx);
  const homeTy = Math.round(home.ty);

  const goHome = useCallback(
    (animated: boolean) => {
      const set = (v: typeof scale, to: number) => {
        v.value = animated ? withTiming(to, { duration: 200 }) : to;
      };
      set(scale, homeScale);
      set(tx, homeTx);
      set(ty, homeTy);
      savedScale.value = homeScale;
      savedTx.value = homeTx;
      savedTy.value = homeTy;
    },
    [homeScale, homeTx, homeTy, scale, tx, ty, savedScale, savedTx, savedTy],
  );

  // Fit again when the screen turns, the plan changes size or another area
  // is chosen.
  useEffect(() => {
    goHome(false);
  }, [goHome]);

  const zoomBy = useCallback(
    (factor: number) => {
      const next = Math.max(1, Math.min(MAX_ZOOM, savedScale.value * factor));
      const ratio = next / savedScale.value;
      const limitX = Math.max(0, (contentW * next - viewport.w) / 2);
      const limitY = Math.max(0, (contentH * next - viewport.h) / 2);
      const nx = Math.max(-limitX, Math.min(limitX, savedTx.value * ratio));
      const ny = Math.max(-limitY, Math.min(limitY, savedTy.value * ratio));
      scale.value = withTiming(next, { duration: 180 });
      tx.value = withTiming(nx, { duration: 180 });
      ty.value = withTiming(ny, { duration: 180 });
      savedScale.value = next;
      savedTx.value = nx;
      savedTy.value = ny;
    },
    [contentW, contentH, viewport.w, viewport.h, scale, tx, ty, savedScale, savedTx, savedTy],
  );

  const vw = viewport.w;
  const vh = viewport.h;

  const pan = Gesture.Pan()
    .minDistance(8)
    .onUpdate((e) => {
      'worklet';
      const limitX = Math.max(0, (contentW * scale.value - vw) / 2);
      const limitY = Math.max(0, (contentH * scale.value - vh) / 2);
      tx.value = Math.max(-limitX, Math.min(limitX, savedTx.value + e.translationX));
      ty.value = Math.max(-limitY, Math.min(limitY, savedTy.value + e.translationY));
    })
    .onEnd(() => {
      'worklet';
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    });

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      'worklet';
      const next = Math.max(1, Math.min(MAX_ZOOM, savedScale.value * e.scale));
      const ratio = next / savedScale.value;
      const limitX = Math.max(0, (contentW * next - vw) / 2);
      const limitY = Math.max(0, (contentH * next - vh) / 2);
      scale.value = next;
      tx.value = Math.max(-limitX, Math.min(limitX, savedTx.value * ratio));
      ty.value = Math.max(-limitY, Math.min(limitY, savedTy.value * ratio));
    })
    .onEnd(() => {
      'worklet';
      savedScale.value = scale.value;
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(250)
    .onEnd(() => {
      'worklet';
      const next = savedScale.value > 1.05 ? 1 : 2;
      scale.value = withTiming(next, { duration: 200 });
      tx.value = withTiming(0, { duration: 200 });
      ty.value = withTiming(0, { duration: 200 });
      savedScale.value = next;
      savedTx.value = 0;
      savedTy.value = 0;
    });

  const gesture = Gesture.Simultaneous(pan, pinch, doubleTap);

  const worldStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  // ── Dragging a party to another table ────────────────────────────
  // The way of the lifted party since the lift and the point it started
  // from, in the plan's pixels.
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragFromX = useSharedValue(0);
  const dragFromY = useSharedValue(0);
  const [lifted, setLifted] = useState<{ tableId: string; party: Reservation } | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  /** The placed table under a point of the plan (pixels), with a little slack. */
  const tableAt = (x: number, y: number): Table | null => {
    const slack = 4;
    for (const t of placed) {
      const d = getTableDims(t);
      const left = px(t.posX!);
      const top = py(t.posY!);
      const isRound = (t.shape ?? 'rect') === 'round';
      const w = isRound ? Math.min(d.w, d.h) * unit : d.w * unit;
      const h = isRound ? w : d.h * unit;
      if (x >= left - slack && x <= left + w + slack && y >= top - slack && y <= top + h + slack) return t;
    }
    return null;
  };

  // Where the finger came down, on the screen. The way from there is read
  // from the finger's place on the screen, divided by the zoom: the
  // translation a gesture inside the zoomed plan reports is not reliable.
  const downX = useSharedValue(0);
  const downY = useSharedValue(0);
  const dropPoint = (absoluteX: number, absoluteY: number) => ({
    x: dragFromX.value + (absoluteX - downX.value) / scale.value,
    y: dragFromY.value + (absoluteY - downY.value) / scale.value,
  });

  const liftGesture = (t: Table, party: Reservation, cx: number, cy: number) =>
    Gesture.Pan()
      .activateAfterLongPress(LIFT_MS)
      .runOnJS(true)
      .onStart((e) => {
        dragFromX.value = cx;
        dragFromY.value = cy;
        downX.value = e.absoluteX;
        downY.value = e.absoluteY;
        dragX.value = 0;
        dragY.value = 0;
        setLifted({ tableId: t.id, party });
        setOverId(null);
        haptics.nudge();
      })
      .onUpdate((e) => {
        const p = dropPoint(e.absoluteX, e.absoluteY);
        dragX.value = p.x - cx;
        dragY.value = p.y - cy;
        const over = tableAt(p.x, p.y);
        const id = over && over.id !== t.id ? over.id : null;
        setOverId((prev) => {
          if (prev !== id && id) haptics.selection();
          return id;
        });
      })
      .onEnd((e) => {
        const p = dropPoint(e.absoluteX, e.absoluteY);
        const over = tableAt(p.x, p.y);
        if (over && over.id !== t.id) partyDrag?.onDrop(party, t, over);
      })
      .onFinalize(() => {
        setLifted(null);
        setOverId(null);
      });

  // The lifted party follows the finger at the same size whatever the zoom,
  // a little above it, so the finger does not hide the name and the table
  // under it stays visible.
  const ghostStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragFromX.value + dragX.value },
      { translateY: dragFromY.value + dragY.value },
      { scale: 1 / scale.value },
    ],
  }));

  const comboLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    if (!unit) return lines;
    const drawn = new Set<string>();
    for (const t of placed) {
      const dims = getTableDims(t);
      for (const otherId of t.combinableWith ?? []) {
        const pairKey = [t.id, otherId].sort().join(':');
        if (drawn.has(pairKey)) continue;
        const other = placed.find((o) => o.id === otherId);
        if (!other) continue;
        const od = getTableDims(other);
        lines.push({
          x1: px(t.posX! + dims.w / 2),
          y1: py(t.posY! + dims.h / 2),
          x2: px(other.posX! + od.w / 2),
          y2: py(other.posY! + od.h / 2),
        });
        drawn.add(pairKey);
      }
    }
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, unit, worldBounds]);

  const isEmpty = placed.length === 0 && placedActivities.length === 0;
  const wallWidth = Math.max(2, unit * 0.6);
  const seatSize = Math.max(4, Math.min(9, unit * 0.9));

  return (
    <View style={styles.viewport} onLayout={onLayout} testID="floor-plan">
      {unit > 0 && !isEmpty ? (
        <GestureDetector gesture={gesture}>
          <View style={StyleSheet.absoluteFill} collapsable={false}>
            <Animated.View
              style={[
                {
                  position: 'absolute',
                  left: (viewport.w - contentW) / 2,
                  top: (viewport.h - contentH) / 2,
                  width: contentW,
                  height: contentH,
                },
                worldStyle,
              ]}
            >
              <Svg width={contentW} height={contentH} style={StyleSheet.absoluteFill} pointerEvents="none">
                {/* Layer 1 — area shape fills (below everything) */}
                {areaShapes.map((s) => {
                  const area = areaById.get(s.areaId);
                  const color = s.fillColor ?? area?.color ?? pickAreaColor(s.areaId);
                  const dim = activeAreaId !== 'all' && s.areaId !== activeAreaId;
                  const ptStr = s.points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ');
                  const centroid = polygonCentroid(s.points);
                  return (
                    <G key={s.id} opacity={dim ? 0.35 : 1}>
                      <Polygon
                        points={ptStr}
                        fill={color}
                        fillOpacity={0.12}
                        stroke={color}
                        strokeOpacity={0.6}
                        strokeWidth={1.5}
                        strokeDasharray="6,4"
                      />
                      {area ? (
                        <SvgText
                          x={px(centroid.x)}
                          y={py(centroid.y)}
                          textAnchor="middle"
                          alignmentBaseline="middle"
                          fontSize={Math.max(11, unit * 2.2)}
                          fontWeight="600"
                          fill={colors.onSurfaceVariant}
                          opacity={0.55}
                        >
                          {area.name}
                        </SvgText>
                      ) : null}
                    </G>
                  );
                })}

                {/* Layer 2 — walls (solid) and dividers (dashed) as polylines */}
                {dividers.map((el) => {
                  if (el.points.length < 2) return null;
                  const ptStr = el.points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ');
                  return (
                    <Polyline
                      key={el.id}
                      points={ptStr}
                      fill="none"
                      stroke={colors.planWall}
                      strokeWidth={Math.max(1, wallWidth / 2)}
                      strokeDasharray="6,4"
                      strokeOpacity={0.45}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  );
                })}
                {walls.map((el) => {
                  if (el.points.length < 2) return null;
                  const ptStr = el.points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ');
                  return (
                    <Polyline
                      key={el.id}
                      points={ptStr}
                      fill="none"
                      stroke={colors.planWall}
                      strokeWidth={wallWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  );
                })}

                {/* Layer 3 — doors (gap in the wall, swing arc, door leaf) */}
                {doors.map((d) => {
                  const w = d.width * unit;
                  const half = w / 2;
                  return (
                    <G
                      key={d.id}
                      transform={`translate(${px(d.x)} ${py(d.y)}) rotate(${d.angle})${d.flipped ? ' scale(-1, 1)' : ''}`}
                    >
                      <Rect
                        x={-half}
                        y={-wallWidth / 2 - 0.5}
                        width={w}
                        height={wallWidth + 1}
                        fill={colors.planCanvas}
                      />
                      <Path
                        d={`M ${half} 0 A ${w} ${w} 0 0 1 ${-half} ${w}`}
                        fill="none"
                        stroke={colors.planWall}
                        strokeWidth={1}
                        strokeOpacity={0.6}
                      />
                      <Line
                        x1={-half}
                        y1={0}
                        x2={-half}
                        y2={w}
                        stroke={colors.planWall}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    </G>
                  );
                })}

                {/* Layer 4 — text labels, under the tables */}
                {labels.map((l) => {
                  const units = Math.max(LABEL_MIN_UNITS, Math.min(LABEL_MAX_UNITS, l.fontSize ?? 2.6));
                  return (
                    <G
                      key={l.id}
                      transform={`translate(${px(l.x)} ${py(l.y)}) rotate(${l.rotation ?? 0})`}
                    >
                      <SvgText
                        textAnchor="middle"
                        alignmentBaseline="middle"
                        fontSize={Math.max(11, units * unit)}
                        fontWeight="600"
                        fill={colors.onSurfaceVariant}
                        opacity={0.8}
                      >
                        {l.text}
                      </SvgText>
                    </G>
                  );
                })}

                {/* Layer 5 — combination dotted lines between paired tables */}
                {comboLines.map((l, i) => (
                  <Line
                    key={`combo-${i}`}
                    x1={l.x1}
                    y1={l.y1}
                    x2={l.x2}
                    y2={l.y2}
                    stroke={colors.accent}
                    strokeWidth={1.5}
                    strokeDasharray="5,4"
                    strokeOpacity={0.5}
                  />
                ))}
                {comboLines.map((l, i) => (
                  <Circle
                    key={`combo-dot-${i}`}
                    cx={(l.x1 + l.x2) / 2}
                    cy={(l.y1 + l.y2) / 2}
                    r={3}
                    fill={colors.accent}
                    fillOpacity={0.35}
                  />
                ))}
              </Svg>

              {placed.map((t) => {
                const dims = getTableDims(t);
                const rectW = dims.w * unit;
                const rectH = dims.h * unit;
                const isRound = (t.shape ?? 'rect') === 'round';
                const widthPx = isRound ? Math.min(rectW, rectH) : rectW;
                const heightPx = isRound ? widthPx : rectH;
                const isSelected = selectedTableId === t.id;
                const accent = tableStatusColor(colors, t.status);
                const short = Math.min(widthPx, heightPx);
                const nameSize = Math.max(8, Math.min(18, short * 0.3));
                const showCapacity = heightPx >= nameSize * 2.6;
                const seats = showSeats ? getSeatPositions(t, widthPx, heightPx, seatSize * 0.9) : [];
                const dim = activeAreaId !== 'all' && (t.areaId ?? null) !== activeAreaId;
                const party = partyDrag ? partyDrag.partyFor(t) : null;
                const isLifted = lifted?.tableId === t.id;
                const isTarget = overId === t.id;
                const token = (
                    <Pressable
                      onPress={() => onSelectTable(t)}
                      accessibilityRole="button"
                      accessibilityLabel={`${tableLabel(t.name)}, ${t.minCapacity} bis ${t.maxCapacity} Personen, ${tableStatusLabel(t.status)}${
                        party ? `, ${guestName(party.guest)}` : ''
                      }`}
                      accessibilityHint={party ? 'Gedrückt halten und auf einen anderen Tisch ziehen, um umzusetzen' : undefined}
                      accessibilityState={{ selected: isSelected }}
                      testID={`plan-table-${t.name}`}
                      style={({ pressed }) => [
                        styles.token,
                        {
                          backgroundColor: colors.planTable,
                          borderColor: isTarget ? colors.primary : accent,
                          borderWidth: isSelected || isTarget ? 3 : 2,
                          borderRadius: isRound ? 9999 : borderRadius.sm,
                          opacity: isLifted ? 0.5 : pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          StyleSheet.absoluteFill,
                          {
                            backgroundColor: isTarget
                              ? withAlpha(colors.primary, 0.3)
                              : withAlpha(accent, isSelected ? 0.3 : 0.16),
                          },
                        ]}
                      />
                      <Text
                        style={{
                          fontFamily: fonts.displaySemibold,
                          fontSize: nameSize,
                          color: colors.onSurface,
                          textAlign: 'center',
                        }}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                        allowFontScaling={false}
                      >
                        {t.name}
                      </Text>
                      {showCapacity ? (
                        <Text
                          style={{
                            fontFamily: fonts.sans,
                            fontSize: Math.max(7, nameSize * 0.7),
                            color: colors.onSurfaceVariant,
                          }}
                          numberOfLines={1}
                          allowFontScaling={false}
                        >
                          {t.minCapacity}–{t.maxCapacity}
                        </Text>
                      ) : null}
                    </Pressable>
                );

                return (
                  <View
                    key={t.id}
                    pointerEvents="box-none"
                    style={{
                      position: 'absolute',
                      left: px(t.posX!),
                      top: py(t.posY!),
                      width: widthPx,
                      height: heightPx,
                      transform: [{ rotate: `${t.rotation ?? 0}deg` }],
                      zIndex: isSelected || isTarget ? 10 : 2,
                      opacity: dim ? 0.35 : 1,
                    }}
                  >
                    {seats.map((s, i) => (
                      <View
                        key={`seat-${i}`}
                        style={{
                          position: 'absolute',
                          width: seatSize,
                          height: seatSize,
                          borderRadius: seatSize / 2,
                          backgroundColor: colors.planSeat,
                          left: s.x - seatSize / 2,
                          top: s.y - seatSize / 2,
                        }}
                      />
                    ))}
                    {party ? (
                      <GestureDetector
                        gesture={liftGesture(t, party, px(t.posX!) + widthPx / 2, py(t.posY!) + heightPx / 2)}
                      >
                        {token}
                      </GestureDetector>
                    ) : (
                      token
                    )}
                  </View>
                );
              })}

              {placedActivities.map((r) => {
                const dims = getActivityDims(r);
                const rectW = dims.w * unit;
                const rectH = dims.h * unit;
                const isRound = (r.floorShape ?? 'rect') === 'round';
                const widthPx = isRound ? Math.min(rectW, rectH) : rectW;
                const heightPx = isRound ? widthPx : rectH;
                const isSelected = selectedActivityId === r.id;
                const status = r.floorStatus ?? 'free';
                const accent = tableStatusColor(colors, status);
                const short = Math.min(widthPx, heightPx);
                const nameSize = Math.max(8, Math.min(15, short * 0.2));
                const iconPx = Math.max(10, Math.min(22, short * 0.28));

                return (
                  <View
                    key={`activity-${r.id}`}
                    pointerEvents="box-none"
                    style={{
                      position: 'absolute',
                      left: px(r.posX!),
                      top: py(r.posY!),
                      width: widthPx,
                      height: heightPx,
                      transform: [{ rotate: `${r.rotation ?? 0}deg` }],
                      zIndex: isSelected ? 11 : 3,
                    }}
                  >
                    <Pressable
                      onPress={() => onSelectActivity?.(r)}
                      accessibilityRole="button"
                      accessibilityLabel={`Aktivität ${r.name}, ${tableStatusLabel(status)}`}
                      accessibilityState={{ selected: isSelected }}
                      testID={`plan-activity-${r.name}`}
                      style={({ pressed }) => [
                        styles.token,
                        {
                          backgroundColor: colors.planTable,
                          borderColor: accent,
                          borderStyle: 'dashed',
                          borderWidth: isSelected ? 3 : 2,
                          borderRadius: isRound ? 9999 : borderRadius.md,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          StyleSheet.absoluteFill,
                          { backgroundColor: withAlpha(accent, isSelected ? 0.3 : 0.16) },
                        ]}
                      />
                      <Gamepad2 size={iconPx} color={accent} />
                      <Text
                        style={{
                          fontFamily: fonts.displaySemibold,
                          fontSize: nameSize,
                          color: colors.onSurface,
                          textAlign: 'center',
                        }}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                        allowFontScaling={false}
                      >
                        {r.name}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}

              {lifted ? (
                <Animated.View pointerEvents="none" style={[styles.ghost, ghostStyle]} testID="plan-drag-ghost">
                  <Users size={14} color={colors.onPrimary} />
                  <Text style={styles.ghostText} numberOfLines={1}>
                    {`${guestName(lifted.party.guest)}, ${lifted.party.partySize}`}
                  </Text>
                </Animated.View>
              ) : null}
            </Animated.View>
          </View>
        </GestureDetector>
      ) : null}

      {viewport.w > 0 && isEmpty ? (
        <View style={styles.empty} pointerEvents="none" testID="empty-state">
          <Armchair size={36} color={colors.outline} />
          <Text style={styles.emptyTitle}>Noch keine Tische platziert</Text>
          <Text style={styles.emptyText}>
            Den Raumplan zeichnen Sie in Platzeo im Browser.
          </Text>
        </View>
      ) : null}

      {unit > 0 && !isEmpty ? (
        <View style={styles.controls}>
          <IconButton icon={Plus} label="Vergrößern" testID="plan-zoom-in" tone="floating" onPress={() => zoomBy(1.5)} />
          <IconButton icon={Minus} label="Verkleinern" testID="plan-zoom-out" tone="floating" onPress={() => zoomBy(1 / 1.5)} />
          <IconButton icon={Maximize} label="Ganzen Plan zeigen" testID="plan-fit" tone="floating" onPress={() => goHome(true)} />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    viewport: {
      flex: 1,
      backgroundColor: colors.planCanvas,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    token: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 2,
      overflow: 'hidden',
    },
    ghost: {
      position: 'absolute',
      left: -80,
      top: -84,
      width: 160,
      height: 40,
      zIndex: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: spacing.sm,
      borderRadius: borderRadius.md,
      backgroundColor: colors.primary,
      opacity: 0.92,
    },
    ghostText: {
      flexShrink: 1,
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onPrimary,
    },
    controls: {
      position: 'absolute',
      right: spacing.sm,
      bottom: spacing.sm,
      gap: spacing.sm,
    },
    empty: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      padding: spacing.lg,
    },
    emptyTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    emptyText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
  });
