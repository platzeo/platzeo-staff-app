import { useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle,
  G,
  Line,
  Path,
  Polygon,
  Polyline,
  Rect,
  Text as SvgText,
} from 'react-native-svg';
import { Armchair, Gamepad2 } from 'lucide-react-native';
import type {
  Area,
  FloorPlanElement,
  FloorPoint,
  Resource,
  Table,
  TableShape,
  TableSize,
  TableStatus,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

const STATUS_COLOR: Record<TableStatus, string> = {
  free: colors.statusConfirmed,
  reserved: colors.statusPending,
  occupied: colors.statusSeated,
  maintenance: colors.error,
};

// ~18% alpha to mirror the web color-mix tint.
const STATUS_TINT: Record<TableStatus, string> = {
  free: colors.statusConfirmed + '2E',
  reserved: colors.statusPending + '2E',
  occupied: colors.statusSeated + '2E',
  maintenance: colors.error + '2E',
};

const SIZE_LABELS: Record<TableSize, string> = { sm: 'S', md: 'M', lg: 'L' };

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
// fallback colour when an area has no explicit `color` set yet.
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

function pickAreaColor(seed: string): string {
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
): { x: number; y: number }[] {
  const isRound = (table.shape ?? 'rect') === 'round';
  const pad = 6;

  if (isRound) {
    const seats = table.seatLayout
      ? table.seatLayout.top +
        table.seatLayout.bottom +
        table.seatLayout.left +
        table.seatLayout.right
      : table.maxCapacity;
    if (seats <= 0) return [];
    const out: { x: number; y: number }[] = [];
    const radius = wPx / 2 + pad + 4;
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
}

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
}: FloorPlanViewProps) {
  const [canvas, setCanvas] = useState({ w: 0, h: 0 });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== canvas.w || height !== canvas.h) {
      setCanvas({ w: width, h: height });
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

  // Convert world-unit coords (0-100ish, matching legacy data) to canvas pixels.
  const wx = (x: number) => (x / 100) * canvas.w;
  const wy = (y: number) => (y / 100) * canvas.h;

  // Bucket elements by type so we can layer them in the right z-order:
  // areaShape (under) → walls/dividers → doors → labels.
  const { areaShapes, walls, dividers, doors, labels } = useMemo(() => {
    const areaShapes: Array<Extract<FloorPlanElement, { type: 'areaShape' }>> = [];
    const walls: Array<Extract<FloorPlanElement, { type: 'wall' }>> = [];
    const dividers: Array<Extract<FloorPlanElement, { type: 'divider' }>> = [];
    const doors: Array<Extract<FloorPlanElement, { type: 'door' }>> = [];
    const labels: Array<Extract<FloorPlanElement, { type: 'label' }>> = [];
    for (const el of elements) {
      if (el.type === 'areaShape') areaShapes.push(el);
      else if (el.type === 'wall') walls.push(el);
      else if (el.type === 'divider') dividers.push(el);
      else if (el.type === 'door') doors.push(el);
      else if (el.type === 'label') labels.push(el);
    }
    return { areaShapes, walls, dividers, doors, labels };
  }, [elements]);

  const comboLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    if (!canvas.w || !canvas.h) return lines;
    const drawn = new Set<string>();
    for (const t of placed) {
      const dims = getTableDims(t);
      const cx1 = wx(t.posX! + dims.w / 2);
      const cy1 = wy(t.posY! + dims.h / 2);
      for (const otherId of t.combinableWith ?? []) {
        const pairKey = [t.id, otherId].sort().join(':');
        if (drawn.has(pairKey)) continue;
        const other = placed.find((o) => o.id === otherId);
        if (!other) continue;
        const od = getTableDims(other);
        const cx2 = wx(other.posX! + od.w / 2);
        const cy2 = wy(other.posY! + od.h / 2);
        lines.push({ x1: cx1, y1: cy1, x2: cx2, y2: cy2 });
        drawn.add(pairKey);
      }
    }
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, canvas.w, canvas.h]);

  return (
    <View style={styles.viewport} onLayout={onLayout}>
      {canvas.w > 0 && (
        <>
          <Svg
            width={canvas.w}
            height={canvas.h}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            {/* Layer 1 — area shape fills (below everything) */}
            {areaShapes.map((s) => {
              const area = areaById.get(s.areaId);
              const color = s.fillColor ?? area?.color ?? pickAreaColor(s.areaId);
              const dim = activeAreaId !== 'all' && s.areaId !== activeAreaId;
              const ptStr = s.points.map((p) => `${wx(p.x)},${wy(p.y)}`).join(' ');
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
                  {area && (
                    <SvgText
                      x={wx(centroid.x)}
                      y={wy(centroid.y)}
                      textAnchor="middle"
                      fontSize={Math.max(10, canvas.w * 0.025)}
                      fontWeight="700"
                      fill={color}
                      opacity={0.7}
                    >
                      {area.name.toUpperCase()}
                    </SvgText>
                  )}
                </G>
              );
            })}

            {/* Layer 2 — walls (solid) and dividers (dashed) as polylines */}
            {dividers.map((el) => {
              if (el.points.length < 2) return null;
              const ptStr = el.points.map((p) => `${wx(p.x)},${wy(p.y)}`).join(' ');
              return (
                <Polyline
                  key={el.id}
                  points={ptStr}
                  fill="none"
                  stroke={colors.outlineVariant}
                  strokeWidth={2}
                  strokeDasharray="6,4"
                  strokeOpacity={0.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
            {walls.map((el) => {
              if (el.points.length < 2) return null;
              const ptStr = el.points.map((p) => `${wx(p.x)},${wy(p.y)}`).join(' ');
              return (
                <Polyline
                  key={el.id}
                  points={ptStr}
                  fill="none"
                  stroke={colors.onSurface}
                  strokeWidth={4}
                  strokeOpacity={0.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}

            {/* Layer 3 — doors (rect break + swing arc + panel) */}
            {doors.map((d) => {
              const cx = wx(d.x);
              const cy = wy(d.y);
              const w = (d.width / 100) * canvas.w; // door width in px
              const half = w / 2;
              return (
                <G
                  key={d.id}
                  transform={`translate(${cx} ${cy}) rotate(${d.angle})${d.flipped ? ' scale(-1, 1)' : ''}`}
                >
                  <Rect
                    x={-half}
                    y={-1.5}
                    width={w}
                    height={3}
                    fill={colors.surfaceDim}
                  />
                  <Path
                    d={`M ${half} 0 A ${w} ${w} 0 0 1 ${-half} ${w}`}
                    fill="none"
                    stroke={colors.onSurfaceVariant}
                    strokeWidth={1}
                    strokeOpacity={0.8}
                  />
                  <Line
                    x1={-half}
                    y1={0}
                    x2={-half}
                    y2={w}
                    stroke={colors.onSurface}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                </G>
              );
            })}

            {/* Layer 4 — text labels */}
            {labels.map((l) => {
              const fs = Math.max(10, ((l.fontSize ?? 2.6) / 100) * canvas.w);
              return (
                <G
                  key={l.id}
                  transform={`translate(${wx(l.x)} ${wy(l.y)}) rotate(${l.rotation ?? 0})`}
                >
                  <SvgText
                    textAnchor="middle"
                    fontSize={fs}
                    fontWeight="700"
                    fill={colors.onSurfaceVariant}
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
                stroke={colors.primary}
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
                r={4}
                fill={colors.primary}
                fillOpacity={0.25}
                stroke={colors.primary}
                strokeWidth={1}
              />
            ))}
          </Svg>

          {placed.map((t) => {
            const dims = getTableDims(t);
            const leftPx = wx(t.posX!);
            const topPx = wy(t.posY!);
            const rectW = (dims.w / 100) * canvas.w;
            const rectH = (dims.h / 100) * canvas.h;
            const isRound = (t.shape ?? 'rect') === 'round';
            const widthPx = isRound ? Math.min(rectW, rectH) : rectW;
            const heightPx = isRound ? widthPx : rectH;
            const isSelected = selectedTableId === t.id;
            const accent = STATUS_COLOR[t.status];
            const rotation = t.rotation ?? 0;
            const fontPx = Math.max(9, rectW * 0.11);
            const subPx = Math.max(8, rectW * 0.09);
            const dotPx = Math.max(4, rectW * 0.07);
            const seats = showSeats ? getSeatPositions(t, widthPx, heightPx) : [];
            const dim =
              activeAreaId !== 'all' && (t.areaId ?? null) !== activeAreaId;

            return (
              <View
                key={t.id}
                pointerEvents="box-none"
                style={{
                  position: 'absolute',
                  left: leftPx,
                  top: topPx,
                  width: widthPx,
                  height: heightPx,
                  transform: [{ rotate: `${rotation}deg` }],
                  zIndex: isSelected ? 10 : 2,
                  opacity: dim ? 0.4 : 1,
                }}
              >
                {seats.map((s, i) => (
                  <View
                    key={`seat-${i}`}
                    style={{
                      position: 'absolute',
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: colors.outlineVariant,
                      opacity: 0.5,
                      left: s.x - 4,
                      top: s.y - 4,
                    }}
                  />
                ))}
                <Pressable
                  onPress={() => onSelectTable(t)}
                  style={({ pressed }) => [
                    styles.token,
                    {
                      backgroundColor: STATUS_TINT[t.status],
                      borderColor: isSelected ? colors.primary : accent,
                      borderRadius: isRound ? 9999 : borderRadius.sm,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: fonts.displaySemibold,
                      fontSize: fontPx,
                      color: colors.onSurface,
                      textAlign: 'center',
                    }}
                    numberOfLines={1}
                  >
                    {t.name}
                  </Text>
                  <Text
                    style={{
                      fontFamily: fonts.sans,
                      fontSize: subPx,
                      color: colors.onSurfaceVariant,
                      marginTop: 1,
                    }}
                  >
                    {t.minCapacity}–{t.maxCapacity}P
                  </Text>
                  <View
                    style={{
                      position: 'absolute',
                      top: 3,
                      right: 3,
                      width: dotPx,
                      height: dotPx,
                      borderRadius: dotPx / 2,
                      backgroundColor: accent,
                    }}
                  />
                  <Text
                    style={{
                      position: 'absolute',
                      bottom: 1,
                      right: 3,
                      fontSize: Math.max(7, rectW * 0.07),
                      fontFamily: fonts.sansBold,
                      color: colors.onSurfaceVariant,
                      opacity: 0.5,
                    }}
                  >
                    {SIZE_LABELS[t.size ?? 'md']}
                  </Text>
                </Pressable>
              </View>
            );
          })}

          {placedActivities.map((r) => {
            const dims = getActivityDims(r);
            const leftPx = wx(r.posX!);
            const topPx = wy(r.posY!);
            const rectW = (dims.w / 100) * canvas.w;
            const rectH = (dims.h / 100) * canvas.h;
            const isRound = (r.floorShape ?? 'rect') === 'round';
            const widthPx = isRound ? Math.min(rectW, rectH) : rectW;
            const heightPx = isRound ? widthPx : rectH;
            const isSelected = selectedActivityId === r.id;
            const status = r.floorStatus ?? 'free';
            const accent = STATUS_COLOR[status];
            const rotation = r.rotation ?? 0;
            const fontPx = Math.max(9, rectW * 0.1);
            const dotPx = Math.max(4, rectW * 0.06);
            const iconPx = Math.max(12, rectW * 0.16);

            return (
              <View
                key={`activity-${r.id}`}
                pointerEvents="box-none"
                style={{
                  position: 'absolute',
                  left: leftPx,
                  top: topPx,
                  width: widthPx,
                  height: heightPx,
                  transform: [{ rotate: `${rotation}deg` }],
                  zIndex: isSelected ? 11 : 3,
                }}
              >
                <Pressable
                  onPress={() => onSelectActivity?.(r)}
                  style={({ pressed }) => [
                    styles.activityToken,
                    {
                      backgroundColor: STATUS_TINT[status],
                      borderColor: isSelected ? colors.primary : accent,
                      borderRadius: isRound ? 9999 : borderRadius.md,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Gamepad2 size={iconPx} color={accent} />
                  <Text
                    style={{
                      fontFamily: fonts.displaySemibold,
                      fontSize: fontPx,
                      color: colors.onSurface,
                      textAlign: 'center',
                      marginTop: 2,
                    }}
                    numberOfLines={1}
                  >
                    {r.name}
                  </Text>
                  <View
                    style={{
                      position: 'absolute',
                      top: 3,
                      right: 3,
                      width: dotPx,
                      height: dotPx,
                      borderRadius: dotPx / 2,
                      backgroundColor: accent,
                    }}
                  />
                </Pressable>
              </View>
            );
          })}

          {placed.length === 0 && placedActivities.length === 0 && (
            <View style={styles.empty} pointerEvents="none">
              <Armchair size={40} color={colors.outlineVariant} />
              <Text style={styles.emptyText}>Noch keine Tische platziert</Text>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    aspectRatio: 5 / 3,
    width: '100%',
    backgroundColor: colors.surfaceDim,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    position: 'relative',
  },
  token: {
    flex: 1,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  activityToken: {
    flex: 1,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  empty: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  emptyText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
});

export { STATUS_COLOR, STATUS_TINT, pickAreaColor };
