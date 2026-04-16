import { useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Armchair } from 'lucide-react-native';
import type {
  FloorPlanElement,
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

function getTableDims(table: Table): { w: number; h: number } {
  if (table.floorWidth != null && table.floorHeight != null) {
    return { w: table.floorWidth, h: table.floorHeight };
  }
  return TABLE_DIMS[table.shape ?? 'rect'][table.size ?? 'md'];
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
  selectedTableId: string | null;
  onSelectTable: (table: Table) => void;
  showSeats?: boolean;
}

export function FloorPlanView({
  tables,
  elements,
  selectedTableId,
  onSelectTable,
  showSeats = true,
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

  const comboLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    if (!canvas.w || !canvas.h) return lines;
    const drawn = new Set<string>();
    for (const t of placed) {
      const dims = getTableDims(t);
      const cx1 = ((t.posX! + dims.w / 2) / 100) * canvas.w;
      const cy1 = ((t.posY! + dims.h / 2) / 100) * canvas.h;
      for (const otherId of t.combinableWith ?? []) {
        const pairKey = [t.id, otherId].sort().join(':');
        if (drawn.has(pairKey)) continue;
        const other = placed.find((o) => o.id === otherId);
        if (!other) continue;
        const od = getTableDims(other);
        const cx2 = ((other.posX! + od.w / 2) / 100) * canvas.w;
        const cy2 = ((other.posY! + od.h / 2) / 100) * canvas.h;
        lines.push({ x1: cx1, y1: cy1, x2: cx2, y2: cy2 });
        drawn.add(pairKey);
      }
    }
    return lines;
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
            {elements.map((el) => {
              const x1 = (el.x1 / 100) * canvas.w;
              const y1 = (el.y1 / 100) * canvas.h;
              const x2 = (el.x2 / 100) * canvas.w;
              const y2 = (el.y2 / 100) * canvas.h;
              const isWall = el.type === 'wall';
              const isDivider = el.type === 'divider';
              return (
                <Line
                  key={el.id}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isWall ? colors.onSurface : isDivider ? colors.outlineVariant : 'transparent'}
                  strokeWidth={isWall ? 4 : 2}
                  strokeDasharray={isDivider ? '6,4' : undefined}
                  strokeOpacity={isWall ? 0.7 : 0.5}
                  strokeLinecap="round"
                />
              );
            })}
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
            const leftPx = (t.posX! / 100) * canvas.w;
            const topPx = (t.posY! / 100) * canvas.h;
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

          {placed.length === 0 && (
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

export { STATUS_COLOR, STATUS_TINT };
