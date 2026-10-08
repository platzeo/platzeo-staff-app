import { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { ArrowLeft, Camera } from 'lucide-react-native';
import { Button } from './ui/button';
import { IconButton } from './ui/icon-button';
import { borderRadius, cameraColors, fonts, fontSize, spacing, type Palette } from '../lib/theme';
import { useStyles, useTheme } from '../lib/theme-context';

const SCAN_RADIUS = 28;

/** Side length of the scan window: fits a phone in landscape too. */
function useScanSize() {
  const { width, height } = useWindowDimensions();
  return Math.max(160, Math.min(260, Math.min(width, height) - 200));
}

/**
 * What both camera screens draw over the live picture: the darkened mask
 * with a clear window, a title, a back button and a slot at the bottom.
 * In landscape the texts sit next to the window instead of above and below.
 */
export function ScanOverlay({
  title,
  subtitle,
  onBack,
  children,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const size = useScanSize();
  const landscape = width > height;

  // The window sits in the middle in portrait and left of the middle in
  // landscape, where the right half is used for text.
  const cx = landscape ? width * 0.3 : width / 2;
  const cy = height / 2;
  const x = cx - size / 2;
  const y = cy - size / 2;
  const r = SCAN_RADIUS;
  const outer = `M0 0 H${width} V${height} H0 Z`;
  const inner =
    `M${x + r} ${y}` +
    ` H${x + size - r}` +
    ` A${r} ${r} 0 0 1 ${x + size} ${y + r}` +
    ` V${y + size - r}` +
    ` A${r} ${r} 0 0 1 ${x + size - r} ${y + size}` +
    ` H${x + r}` +
    ` A${r} ${r} 0 0 1 ${x} ${y + size - r}` +
    ` V${y + r}` +
    ` A${r} ${r} 0 0 1 ${x + r} ${y} Z`;

  const corner = { position: 'absolute' as const, width: 30, height: 30, borderColor: cameraColors.frame };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
        <Path d={`${outer} ${inner}`} fill={cameraColors.mask} fillRule="evenodd" />
      </Svg>

      <View style={{ position: 'absolute', left: x, top: y, width: size, height: size }} pointerEvents="none">
        <View style={[corner, { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 24 }]} />
        <View style={[corner, { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 24 }]} />
        <View style={[corner, { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 24 }]} />
        <View style={[corner, { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 24 }]} />
      </View>

      {landscape ? (
        <View
          pointerEvents="box-none"
          style={[
            overlayStyles.side,
            { left: x + size + spacing.xl, right: insets.right + spacing.lg, top: insets.top, bottom: insets.bottom },
          ]}
        >
          <Text style={overlayStyles.title}>{title}</Text>
          <Text style={[overlayStyles.subtitle, { textAlign: 'left' }]}>{subtitle}</Text>
          <View style={{ marginTop: spacing.md, alignSelf: 'stretch' }}>{children}</View>
        </View>
      ) : (
        <>
          <View
            pointerEvents="none"
            style={[overlayStyles.block, { top: insets.top + 56, height: Math.max(0, y - insets.top - 56) }]}
          >
            <Text style={overlayStyles.title}>{title}</Text>
            <Text style={overlayStyles.subtitle}>{subtitle}</Text>
          </View>
          <View
            pointerEvents="box-none"
            style={[overlayStyles.block, { top: y + size, bottom: insets.bottom + spacing.md }]}
          >
            {children}
          </View>
        </>
      )}

      <View style={{ position: 'absolute', top: insets.top + spacing.sm, left: insets.left + spacing.md }}>
        <IconButton icon={ArrowLeft} label="Zurück" testID="back" onPress={onBack} />
      </View>
    </View>
  );
}

/** Line of text under the scan window. */
export function ScanHint({ children }: { children: string }) {
  return <Text style={overlayStyles.hint}>{children}</Text>;
}

/** Shown instead of the camera while the permission is missing. */
export function CameraPermission({
  text,
  onAllow,
  onBack,
  extra,
}: {
  text: string;
  onAllow: () => void;
  onBack: () => void;
  extra?: ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.permissionRoot}>
      <View style={styles.permissionCard}>
        <Camera size={28} color={colors.accent} />
        <Text style={styles.permissionTitle}>Kamera-Zugriff</Text>
        <Text style={styles.permissionText}>{text}</Text>
        <Button onPress={onAllow} fullWidth testID="camera-allow">
          Kamera erlauben
        </Button>
        {extra}
        <Button onPress={onBack} variant="ghost" fullWidth testID="camera-back">
          Zurück
        </Button>
      </View>
    </View>
  );
}

const overlayStyles = StyleSheet.create({
  block: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  side: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  title: {
    color: cameraColors.text,
    fontFamily: fonts.displayBold,
    fontSize: fontSize.xxl,
    marginBottom: spacing.xs,
  },
  subtitle: {
    color: cameraColors.textMuted,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    textAlign: 'center',
  },
  hint: {
    color: cameraColors.textMuted,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    textAlign: 'center',
  },
});

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    permissionRoot: {
      flex: 1,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    permissionCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.md,
      maxWidth: 380,
      width: '100%',
    },
    permissionTitle: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.xl,
      color: colors.onSurface,
    },
    permissionText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      lineHeight: 22,
    },
  });
