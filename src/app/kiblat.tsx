import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { PageHeader } from '@/components/ui/page-header';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Screen } from '@/components/ui/screen';
import { registerStrings, useLang } from '@/i18n';
import { angularDelta, distanceToKaabaKm, formatBearing, normalizeAngle, qiblaBearingFrom } from '@/lib/qibla';
import { font, radius, shadow, spacing, ThemeColors, useTheme } from '@/theme';

registerStrings('kiblat', {
  title: 'Arah Kiblat',
  subtitle: 'Kompas penunjuk arah kiblat',
  fromNorth: 'Arah dari Utara',
  distance: 'Jarak ke Kabah',
  bearingSuffix: 'dari utara',
  alignHint: 'Putar ponsel hingga ikon Kabah menyentuh penunjuk di atas',
  aligned: 'Anda menghadap kiblat',
  locating: 'Mencari lokasi Anda...',
  permTitle: 'Izin lokasi diperlukan',
  permMessage: 'Arah kiblat dihitung dari lokasi Anda saat ini. Izinkan akses lokasi untuk melanjutkan.',
  retry: 'Coba Lagi',
  openSettings: 'Buka Pengaturan',
  gpsError: 'Gagal mengambil lokasi. Pastikan GPS aktif lalu coba lagi.',
  sensorNote: 'Kompas magnetis dapat meleset di dekat logam atau elektronik.',
  staticHint: 'Kompas tidak tersedia di perangkat ini. Arah kiblat ditampilkan dari utara.',
}, {
  title: 'Qibla Direction',
  subtitle: 'Compass pointing to the Qibla',
  fromNorth: 'Bearing from north',
  distance: 'Distance to the Kaaba',
  bearingSuffix: 'from north',
  alignHint: 'Rotate your phone until the Kaaba icon touches the top pointer',
  aligned: 'You are facing the Qibla',
  locating: 'Getting your location...',
  permTitle: 'Location permission required',
  permMessage: 'The Qibla direction is calculated from your current location. Allow location access to continue.',
  retry: 'Try Again',
  openSettings: 'Open Settings',
  gpsError: 'Failed to get your location. Make sure GPS is enabled and try again.',
  sensorNote: 'The magnetic compass can drift near metal or electronics.',
  staticHint: 'Compass is not available on this device. The Qibla bearing is shown from north.',
});

const DIAL_SIZE = 268;
const CENTER_SIZE = 108;
const POINTER_SIZE = 14;
const ALIGNED_THRESHOLD = 4;
const RESET_THRESHOLD = 10;
const TICK_STEP = 30;
const LABEL_STEP = 45;

const CARDINAL_LABELS_ID = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
const CARDINAL_LABELS_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const TICKS = Array.from({ length: 12 }, (_, i) => i * TICK_STEP);

interface QiblaInfo {
  bearing: number;
  distanceKm: number;
}

type Phase =
  | { kind: 'locating' }
  | { kind: 'ready'; info: QiblaInfo }
  | { kind: 'permission' }
  | { kind: 'error'; message: string };

function CompassDial({
  bearing,
  headingSV,
  labels,
  bearingSuffix,
  styles,
}: {
  bearing: number;
  headingSV: SharedValue<number>;
  labels: string[];
  bearingSuffix: string;
  styles: Styles;
}) {
  const dialStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-headingSV.value}deg` }],
  }));

  return (
    <View>
      <Animated.View style={[styles.dial, dialStyle]}>
        {TICKS.map((angle) => (
          <View
            key={`tick-${angle}`}
            style={[styles.ringLayer, { transform: [{ rotate: `${angle}deg` }] }]}
            pointerEvents="none"
          >
            <View style={styles.tick} />
          </View>
        ))}
        {labels.map((label, index) => (
          <View
            key={label}
            style={[styles.ringLayer, { transform: [{ rotate: `${index * LABEL_STEP}deg` }] }]}
            pointerEvents="none"
          >
            <Text style={[styles.cardinal, index === 0 && styles.cardinalPrimary]}>{label}</Text>
          </View>
        ))}
        <View style={[styles.ringLayer, { transform: [{ rotate: `${bearing}deg` }] }]} pointerEvents="none">
          <View style={styles.marker}>
            <View style={styles.markerStem} />
            <View style={styles.kaaba}>
              <View style={styles.kaabaBand} />
            </View>
          </View>
        </View>
      </Animated.View>
      <View style={styles.centerBadge} pointerEvents="none">
        <Text style={styles.centerBearing} allowFontScaling={false}>
          {formatBearing(bearing)}
        </Text>
        <Text style={styles.centerCaption}>{bearingSuffix}</Text>
      </View>
    </View>
  );
}

export default function KiblatScreen() {
  const { colors, scheme } = useTheme();
  const { t, lang } = useLang();
  const styles = useMemo(() => makeStyles(colors, scheme), [colors, scheme]);
  const [phase, setPhase] = useState<Phase>({ kind: 'locating' });
  const [heading, setHeading] = useState<number | null>(null);
  const [headingSupported, setHeadingSupported] = useState(true);
  const headingSV = useSharedValue(0);
  const cumulativeRef = useRef(0);
  const lastHeadingRef = useRef<number | null>(null);
  const lastTextAtRef = useRef(0);
  const wasAlignedRef = useRef(false);
  const mountedRef = useRef(true);

  const start = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setPhase({ kind: 'permission' });
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setPhase({
        kind: 'ready',
        info: {
          bearing: qiblaBearingFrom(position.coords.latitude, position.coords.longitude),
          distanceKm: distanceToKaabaKm(position.coords.latitude, position.coords.longitude),
        },
      });
    } catch {
      setPhase({ kind: 'error', message: t('kiblat.gpsError') });
    }
  }, [t]);

  useEffect(() => {
    mountedRef.current = true;
    let subscription: Location.LocationSubscription | null = null;
    Location.watchHeadingAsync((obj) => {
      if (!mountedRef.current) return;
      const raw = obj.trueHeading >= 0 ? obj.trueHeading : obj.magHeading;
      if (!Number.isFinite(raw) || raw < 0) return;
      const last = lastHeadingRef.current;
      cumulativeRef.current =
        last === null ? raw : cumulativeRef.current + angularDelta(last, raw);
      lastHeadingRef.current = raw;
      headingSV.value = withTiming(cumulativeRef.current, { duration: 110 });
      const now = Date.now();
      if (now - lastTextAtRef.current > 150) {
        lastTextAtRef.current = now;
        setHeading(normalizeAngle(raw));
      }
    })
      .then((sub) => {
        subscription = sub;
      })
      .catch(() => {
        if (mountedRef.current) setHeadingSupported(false);
      });
    return () => {
      mountedRef.current = false;
      subscription?.remove();
    };
  }, [headingSV]);

  useEffect(() => {
    const id = setTimeout(() => {
      void start();
    }, 0);
    return () => clearTimeout(id);
  }, [start]);

  const info = phase.kind === 'ready' ? phase.info : null;
  const deviation = info && heading !== null ? angularDelta(heading, info.bearing) : null;
  const aligned = deviation !== null && Math.abs(deviation) <= ALIGNED_THRESHOLD;

  useEffect(() => {
    if (!info) return;
    if (aligned && !wasAlignedRef.current) {
      wasAlignedRef.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } else if (!aligned && deviation !== null && Math.abs(deviation) > RESET_THRESHOLD) {
      wasAlignedRef.current = false;
    }
  }, [aligned, deviation, info]);

  const labels = lang === 'en' ? CARDINAL_LABELS_EN : CARDINAL_LABELS_ID;
  const onPrimary = scheme === 'dark' ? '#061009' : '#FFFFFF';

  const distanceText = useMemo(() => {
    if (!info) return '';
    const formatter = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'id-ID', {
      maximumFractionDigits: 0,
    });
    return `${formatter.format(info.distanceKm)} km`;
  }, [info, lang]);

  return (
    <Screen>
      <PageHeader title={t('kiblat.title')} subtitle={t('kiblat.subtitle')} />
      <View style={styles.body}>
        {phase.kind === 'locating' ? (
          <View style={styles.stateWrap}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateMessage}>{t('kiblat.locating')}</Text>
          </View>
        ) : null}
        {phase.kind === 'permission' ? (
          <View style={styles.stateWrap}>
            <View style={styles.stateIcon}>
              <Ionicons name="location-outline" size={30} color={colors.gold} />
            </View>
            <Text style={styles.stateTitle}>{t('kiblat.permTitle')}</Text>
            <Text style={styles.stateMessage}>{t('kiblat.permMessage')}</Text>
            <PressableScale onPress={() => void start()} style={styles.primaryBtn}>
              <Ionicons name="refresh" size={16} color={onPrimary} />
              <Text style={[styles.primaryBtnText, { color: onPrimary }]}>{t('kiblat.retry')}</Text>
            </PressableScale>
            <PressableScale
              onPress={() => {
                Linking.openSettings().catch(() => undefined);
              }}
              style={styles.secondaryBtn}
            >
              <Ionicons name="settings-outline" size={16} color={colors.primary} />
              <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                {t('kiblat.openSettings')}
              </Text>
            </PressableScale>
          </View>
        ) : null}
        {phase.kind === 'error' ? (
          <View style={styles.stateWrap}>
            <View style={styles.stateIcon}>
              <Ionicons name="warning-outline" size={30} color={colors.danger} />
            </View>
            <Text style={styles.stateTitle}>{t('kiblat.title')}</Text>
            <Text style={styles.stateMessage}>{phase.message}</Text>
            <PressableScale onPress={() => void start()} style={styles.primaryBtn}>
              <Ionicons name="refresh" size={16} color={onPrimary} />
              <Text style={[styles.primaryBtnText, { color: onPrimary }]}>{t('kiblat.retry')}</Text>
            </PressableScale>
          </View>
        ) : null}
        {info ? (
          <View style={styles.compassSection}>
            <View style={styles.compassArea}>
              <View style={styles.pointer} />
              <CompassDial
                bearing={info.bearing}
                headingSV={headingSV}
                labels={labels}
                bearingSuffix={t('kiblat.bearingSuffix')}
                styles={styles}
              />
            </View>
            <View style={styles.statusWrap}>
              {aligned ? (
                <View style={styles.alignedPill}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                  <Text style={styles.alignedText}>{t('kiblat.aligned')}</Text>
                </View>
              ) : heading !== null ? (
                <Text style={styles.alignHint}>{t('kiblat.alignHint')}</Text>
              ) : (
                <Text style={styles.alignHint}>{t('kiblat.staticHint')}</Text>
              )}
            </View>
            <View style={styles.infoCard}>
              <View style={styles.infoCol}>
                <View style={styles.infoLabelRow}>
                  <Ionicons name="compass-outline" size={12} color={colors.textMuted} />
                  <Text style={styles.infoLabel}>{t('kiblat.fromNorth')}</Text>
                </View>
                <Text style={styles.infoValue} allowFontScaling={false}>
                  {formatBearing(info.bearing)}
                </Text>
              </View>
              <View style={styles.infoDivider} />
              <View style={[styles.infoCol, styles.infoColRight]}>
                <View style={styles.infoLabelRow}>
                  <Ionicons name="navigate-outline" size={12} color={colors.gold} />
                  <Text style={styles.infoLabelGold}>{t('kiblat.distance')}</Text>
                </View>
                <Text style={styles.infoValueGold} allowFontScaling={false}>
                  {distanceText}
                </Text>
              </View>
            </View>
            <Text style={styles.note}>
              {headingSupported ? t('kiblat.sensorNote') : t('kiblat.staticHint')}
            </Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: ThemeColors, scheme: 'light' | 'dark') =>
  StyleSheet.create({
    body: {
      flex: 1,
    },
    stateWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingBottom: spacing.xxxl,
    },
    stateIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    stateTitle: {
      fontFamily: font.bold,
      fontSize: 18,
      lineHeight: 24,
      color: c.text,
      marginTop: spacing.sm,
    },
    stateMessage: {
      fontFamily: font.regular,
      fontSize: 12,
      lineHeight: 17,
      color: c.textMuted,
      textAlign: 'center',
      maxWidth: 260,
    },
    primaryBtn: {
      marginTop: spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: c.primary,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderRadius: radius.full,
    },
    primaryBtnText: {
      fontFamily: font.bold,
      fontSize: 14,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: c.borderStrong,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderRadius: radius.full,
      backgroundColor: c.surface,
    },
    secondaryBtnText: {
      fontFamily: font.bold,
      fontSize: 14,
    },
    compassSection: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.base,
    },
    compassArea: {
      alignItems: 'center',
    },
    pointer: {
      width: 0,
      height: 0,
      borderLeftWidth: 10,
      borderRightWidth: 10,
      borderTopWidth: POINTER_SIZE,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
      borderTopColor: c.gold,
      marginBottom: -4,
      zIndex: 2,
    },
    dial: {
      width: DIAL_SIZE,
      height: DIAL_SIZE,
      borderRadius: DIAL_SIZE / 2,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.borderStrong,
      ...shadow.card,
    },
    ringLayer: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
    tick: {
      position: 'absolute',
      top: 0,
      left: '50%',
      marginLeft: -1,
      width: 2,
      height: 8,
      borderRadius: 1,
      backgroundColor: c.borderStrong,
    },
    cardinal: {
      position: 'absolute',
      top: 16,
      left: '50%',
      width: 28,
      marginLeft: -14,
      textAlign: 'center',
      fontFamily: font.bold,
      fontSize: 12,
      color: c.textMuted,
    },
    cardinalPrimary: {
      color: c.primary,
      fontFamily: font.extrabold,
      fontSize: 13,
    },
    marker: {
      position: 'absolute',
      top: 6,
      left: '50%',
      marginLeft: -11,
      width: 22,
      alignItems: 'center',
    },
    markerStem: {
      width: 2,
      height: 14,
      borderRadius: 1,
      backgroundColor: c.gold,
      marginBottom: 4,
    },
    kaaba: {
      width: 22,
      height: 22,
      borderRadius: 4,
      backgroundColor: '#141414',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.25)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    kaabaBand: {
      width: 22,
      height: 4,
      backgroundColor: c.gold,
    },
    centerBadge: {
      position: 'absolute',
      top: (DIAL_SIZE - CENTER_SIZE) / 2,
      left: (DIAL_SIZE - CENTER_SIZE) / 2,
      width: CENTER_SIZE,
      height: CENTER_SIZE,
      borderRadius: CENTER_SIZE / 2,
      backgroundColor: scheme === 'dark' ? c.surfaceAlt : c.surface,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    centerBearing: {
      fontFamily: font.extrabold,
      fontSize: 30,
      lineHeight: 36,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    centerCaption: {
      fontFamily: font.regular,
      fontSize: 10,
      color: c.textMuted,
    },
    statusWrap: {
      minHeight: 30,
      alignItems: 'center',
      justifyContent: 'center',
    },
    alignHint: {
      fontFamily: font.regular,
      fontSize: 12,
      lineHeight: 17,
      color: c.textMuted,
      textAlign: 'center',
      maxWidth: 280,
    },
    alignedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: c.primarySoft,
      borderWidth: 1,
      borderColor: c.primary,
      borderRadius: radius.full,
      paddingHorizontal: spacing.base,
      paddingVertical: 6,
    },
    alignedText: {
      fontFamily: font.semibold,
      fontSize: 13,
      color: c.primary,
    },
    infoCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      alignSelf: 'stretch',
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.lg,
      padding: spacing.md,
    },
    infoCol: {
      flex: 1,
      gap: 3,
    },
    infoColRight: {
      alignItems: 'flex-end',
    },
    infoLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    infoLabel: {
      fontFamily: font.regular,
      fontSize: 11,
      color: c.textMuted,
    },
    infoLabelGold: {
      fontFamily: font.regular,
      fontSize: 11,
      color: c.gold,
    },
    infoValue: {
      fontFamily: font.semibold,
      fontSize: 14,
      color: c.text,
    },
    infoValueGold: {
      fontFamily: font.semibold,
      fontSize: 14,
      color: c.gold,
    },
    infoDivider: {
      width: 1,
      alignSelf: 'stretch',
      backgroundColor: c.border,
    },
    note: {
      fontFamily: font.regular,
      fontSize: 11,
      lineHeight: 16,
      color: c.textFaint,
      textAlign: 'center',
      maxWidth: 300,
    },
  });
