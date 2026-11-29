import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Keyboard, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { ArabicText } from '@/components/ui/arabic-text';
import { ErrorState } from '@/components/ui/error-state';
import { PageHeader } from '@/components/ui/page-header';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Screen } from '@/components/ui/screen';
import { SkeletonList } from '@/components/ui/skeleton';
import { registerStrings, useLang } from '@/i18n';
import { getHadithByNumber } from '@/lib/api';
import { canonicalBookKey, fetchFawazBook, fetchHadithPage, fawazBookKey, getHadithCatalog } from '@/lib/hadith';
import { HadithGrade, HadithItem } from '@/lib/types';
import { font, radius, spacing, useTheme, ThemeColors } from '@/theme';

registerStrings('hadithBook', {
  loadingSubtitle: 'Memuat data kitab...',
  availableSubtitle: '{count} hadits tersedia',
  searchRange: 'Cari nomor 1-{max}',
  searchPlaceholder: 'Cari nomor hadits',
  searchBtn: 'Cari',
  backToList: 'Kembali ke daftar hadits',
  copied: 'Tersalin',
  copy: 'Salin',
  share: 'Bagikan',
  shareTitle: 'Bagikan Hadits',
  prev: 'Sebelumnya',
  next: 'Berikutnya',
  emptyRange: 'Tidak ada hadits pada rentang ini.',
  notFound: 'Hadits tidak ditemukan.',
  loadMore: 'Muat 50 berikutnya',
  allLoaded: 'Semua hadits telah dimuat',
  gradesTitle: 'Penilaian derajat',
  gradesNone: 'Tidak ada catatan derajat untuk hadits ini.',
}, {
  loadingSubtitle: 'Loading book data...',
  availableSubtitle: '{count} hadiths available',
  searchRange: 'Go to number 1-{max}',
  searchPlaceholder: 'Go to hadith number',
  searchBtn: 'Go',
  backToList: 'Back to hadith list',
  copied: 'Copied',
  copy: 'Copy',
  share: 'Share',
  shareTitle: 'Share Hadith',
  prev: 'Previous',
  next: 'Next',
  emptyRange: 'No hadiths in this range.',
  notFound: 'Hadith not found.',
  loadMore: 'Load next 50',
  allLoaded: 'All hadiths have been loaded',
  gradesTitle: 'Grading',
  gradesNone: 'No grading notes for this hadith.',
});

const PAGE_SIZE = 50;

interface HadithCardProps {
  hadith: HadithItem;
  expanded: boolean;
  onToggle: () => void;
  sourceLabel: string;
  delay?: number;
}

function GradeChip({ grade }: { grade: HadithGrade }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.gradeChip}>
      <Text style={styles.gradeChipText} numberOfLines={1}>
        {grade.grade}
      </Text>
    </View>
  );
}

function GradeList({ grades }: { grades: HadithGrade[] }) {
  const { t } = useLang();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.gradesWrap}>
      <Text style={styles.gradesTitle}>{t('hadithBook.gradesTitle')}</Text>
      {grades.length === 0 ? (
        <Text style={styles.gradesNone}>{t('hadithBook.gradesNone')}</Text>
      ) : (
        grades.map((grade, index) => (
          <View key={`${grade.name}-${index}`} style={styles.gradeRow}>
            <Text style={styles.gradeValue} numberOfLines={1}>
              {grade.grade}
            </Text>
            <Text style={styles.gradeName} numberOfLines={1}>
              {grade.name}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

function HadithCard({ hadith, expanded, onToggle, sourceLabel, delay = 0 }: HadithCardProps) {
  const { t } = useLang();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [copied, setCopied] = useState(false);

  const shareText = `${hadith.arab}\n\n${hadith.id}\n\n(${sourceLabel} No. ${hadith.number})`;

  const handleCopy = async () => {
    await Clipboard.setStringAsync(shareText).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    let shared = false;
    try {
      if (await Sharing.isAvailableAsync()) {
        const fileUri = `${FileSystem.cacheDirectory ?? ''}hadith-${Date.now()}.txt`;
        await FileSystem.writeAsStringAsync(fileUri, shareText, { encoding: FileSystem.EncodingType.UTF8 });
        await Sharing.shareAsync(fileUri, { mimeType: 'text/plain', dialogTitle: t('hadithBook.shareTitle') });
        shared = true;
      }
    } catch {
      shared = false;
    }
    if (!shared) {
      Share.share({ message: shareText }).catch(() => undefined);
    }
  };

  const topGrade = hadith.grades.length > 0 ? hadith.grades[0] : null;

  return (
    <Animated.View entering={FadeInDown.springify().delay(delay)} style={styles.card}>
      <PressableScale onPress={onToggle} style={styles.cardHeader} haptic={false} scaleTo={0.99}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>No. {hadith.number}</Text>
        </View>
        <Text style={styles.preview} numberOfLines={1}>
          {hadith.id}
        </Text>
        {topGrade && !expanded ? <GradeChip grade={topGrade} /> : null}
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </PressableScale>
      {expanded ? (
        <Animated.View entering={FadeIn.duration(250)} style={styles.cardBody}>
          <ArabicText size={24}>{hadith.arab}</ArabicText>
          <View style={styles.divider} />
          <Text style={styles.translation}>{hadith.id}</Text>
          <GradeList grades={hadith.grades} />
          <View style={styles.actions}>
            <PressableScale onPress={handleCopy} style={styles.actionBtn}>
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={copied ? colors.primary : colors.textMuted} />
              <Text style={[styles.actionText, copied && styles.actionTextActive]}>{copied ? t('hadithBook.copied') : t('hadithBook.copy')}</Text>
            </PressableScale>
            <PressableScale onPress={handleShare} style={styles.actionBtn}>
              <Ionicons name="share-social-outline" size={16} color={colors.textMuted} />
              <Text style={styles.actionText}>{t('hadithBook.share')}</Text>
            </PressableScale>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export default function HadithKitabScreen() {
  const { t, lang } = useLang();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const params = useLocalSearchParams<{ kitab?: string; name?: string }>();
  const kitab = params.kitab ?? 'bukhari';
  const name = params.name ?? kitab;
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [nomorInput, setNomorInput] = useState('');
  const [nomor, setNomor] = useState<number | null>(null);

  const fawazKey = fawazBookKey(kitab);

  const catalogQuery = useQuery({
    queryKey: ['hadith-catalog'],
    queryFn: getHadithCatalog,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  const catalogEntry = useMemo(() => {
    const entries = catalogQuery.data ?? [];
    return (
      entries.find((book) => book.id === kitab) ??
      entries.find((book) => canonicalBookKey(book.id) === canonicalBookKey(kitab)) ??
      null
    );
  }, [catalogQuery.data, kitab]);

  const fawazQuery = useQuery({
    queryKey: ['hadith-fawaz', kitab],
    queryFn: () => fetchFawazBook(fawazKey as string),
    enabled: fawazKey !== null,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  const fawazBook = fawazKey !== null ? fawazQuery.data : undefined;
  const useFawaz = fawazBook !== undefined;

  const start = page * PAGE_SIZE + 1;
  const rawEnd = (page + 1) * PAGE_SIZE;

  const available = fawazBook?.available ?? catalogEntry?.available ?? 0;
  const end = available > 0 ? Math.min(rawEnd, available) : rawEnd;
  const range = `${start}-${end}`;

  const rangeQuery = useQuery({
    queryKey: ['hadith-range', kitab, range],
    queryFn: () => fetchHadithPage(kitab, range, false),
    enabled: !useFawaz && (fawazKey === null || fawazQuery.isError),
    staleTime: 1000 * 60 * 30,
  });

  const singleQuery = useQuery({
    queryKey: ['hadith-single', kitab, nomor],
    queryFn: () => getHadithByNumber(kitab, nomor ?? 0),
    enabled: nomor !== null && fawazBook === undefined,
    staleTime: 1000 * 60 * 30,
  });

  const pageHadiths: HadithItem[] = useMemo(
    () => (fawazBook ? fawazBook.hadiths.slice(start - 1, end) : rangeQuery.data?.hadiths ?? []),
    [fawazBook, rangeQuery.data, start, end],
  );

  const listName = fawazBook?.name ?? rangeQuery.data?.name ?? catalogEntry?.name ?? name;

  const hasNext = useFawaz ? rawEnd < available : available === 0 || rawEnd < available;

  const singleItem = useMemo<HadithItem | null>(() => {
    if (nomor === null) return null;
    if (fawazBook) return fawazBook.hadiths.find((item) => item.number === nomor) ?? null;
    if (singleQuery.data) {
      return { ...singleQuery.data.contents, grades: [] };
    }
    return null;
  }, [fawazBook, nomor, singleQuery.data]);

  const singlePending =
    nomor !== null &&
    singleItem === null &&
    ((fawazKey !== null && fawazQuery.isPending) || singleQuery.isPending);
  const singleError =
    nomor !== null && singleItem === null
      ? (singleQuery.error ?? (fawazKey !== null && fawazQuery.isError ? fawazQuery.error : null))
      : null;

  const listPending = useFawaz
    ? false
    : fawazKey !== null
      ? fawazQuery.isPending
      : rangeQuery.data === undefined && rangeQuery.fetchStatus !== 'idle';
  const listError =
    rangeQuery.data === undefined && rangeQuery.isError
      ? rangeQuery.error
      : fawazKey !== null && fawazQuery.isError && rangeQuery.data === undefined && !rangeQuery.isError
        ? fawazQuery.error
        : null;

  const retryList = () => {
    if (fawazKey !== null) {
      fawazQuery.refetch();
    }
    rangeQuery.refetch();
  };

  const handleSearch = () => {
    const parsed = Number.parseInt(nomorInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    Keyboard.dismiss();
    const target = available > 0 ? Math.min(parsed, available) : parsed;
    setNomor(target);
    setExpanded(target);
  };

  const clearSearch = () => {
    setNomor(null);
    setNomorInput('');
    setExpanded(null);
  };

  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const subtitle = available > 0
    ? t('hadithBook.availableSubtitle', { count: available.toLocaleString(locale) })
    : t('hadithBook.loadingSubtitle');

  const listNode = listPending ? (
    <SkeletonList count={4} height={92} />
  ) : listError ? (
    <ErrorState message={listError.message} onRetry={retryList} />
  ) : pageHadiths.length > 0 ? (
    <View style={styles.list}>
      {pageHadiths.map((hadith, index) => (
        <HadithCard
          key={`${kitab}-${hadith.number}`}
          hadith={hadith}
          expanded={expanded === hadith.number}
          onToggle={() => setExpanded(expanded === hadith.number ? null : hadith.number)}
          sourceLabel={listName}
          delay={Math.min(index, 8) * 50}
        />
      ))}
    </View>
  ) : (
    <Text style={styles.emptyText}>{t('hadithBook.emptyRange')}</Text>
  );

  const loadMoreNode = available > 0 ? (
    hasNext ? (
      <PressableScale
        onPress={() => setPage((current) => current + 1)}
        style={styles.loadMore}
        disabled={listPending}
      >
        <Ionicons name="arrow-down" size={16} color={colors.primary} />
        <Text style={styles.loadMoreText}>{t('hadithBook.loadMore')}</Text>
      </PressableScale>
    ) : (
      <Text style={styles.endText}>{t('hadithBook.allLoaded')}</Text>
    )
  ) : null;

  return (
    <Screen scroll>
      <PageHeader title={name} subtitle={subtitle} />

      <Animated.View entering={FadeInDown.duration(400).delay(60)} style={styles.searchRow}>
        <Ionicons name="search" size={17} color={colors.textFaint} />
        <TextInput
          style={styles.input}
          value={nomorInput}
          onChangeText={(text) => setNomorInput(text.replace(/[^0-9]/g, ''))}
          placeholder={available > 0 ? t('hadithBook.searchRange', { max: available.toLocaleString(locale) }) : t('hadithBook.searchPlaceholder')}
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          returnKeyType="search"
          maxLength={7}
          onSubmitEditing={handleSearch}
        />
        <PressableScale onPress={handleSearch} style={styles.searchBtn} disabled={nomorInput.length === 0}>
          <Text style={styles.searchBtnText}>{t('hadithBook.searchBtn')}</Text>
        </PressableScale>
      </Animated.View>

      {nomor !== null ? (
        <View style={styles.section}>
          <PressableScale onPress={clearSearch} style={styles.backToList}>
            <Ionicons name="arrow-back" size={15} color={colors.primary} />
            <Text style={styles.backToListText}>{t('hadithBook.backToList')}</Text>
          </PressableScale>
          {singlePending ? (
            <SkeletonList count={1} height={280} />
          ) : singleError ? (
            <ErrorState message={singleError.message} onRetry={() => (singleQuery.error ? singleQuery.refetch() : fawazQuery.refetch())} />
          ) : singleItem ? (
            <HadithCard
              hadith={singleItem}
              expanded={expanded === singleItem.number}
              onToggle={() => setExpanded(expanded === singleItem.number ? null : singleItem.number)}
              sourceLabel={fawazBook?.name ?? singleQuery.data?.name ?? name}
            />
          ) : (
            <Text style={styles.emptyText}>{t('hadithBook.notFound')}</Text>
          )}
        </View>
      ) : (
        <View style={styles.section}>
          <View style={styles.pager}>
            <PressableScale
              onPress={() => setPage((current) => Math.max(0, current - 1))}
              disabled={page === 0}
              style={[styles.pagerBtn, page === 0 && styles.pagerBtnDisabled]}
            >
              <Ionicons name="chevron-back" size={16} color={page === 0 ? colors.textFaint : colors.text} />
              <Text style={[styles.pagerBtnText, page === 0 && styles.pagerBtnTextDisabled]}>{t('hadithBook.prev')}</Text>
            </PressableScale>
            <Text style={styles.pagerLabel} numberOfLines={1}>
              {start}-{end}
            </Text>
            <PressableScale
              onPress={() => setPage((current) => current + 1)}
              disabled={!hasNext}
              style={[styles.pagerBtn, !hasNext && styles.pagerBtnDisabled]}
            >
              <Text style={[styles.pagerBtnText, !hasNext && styles.pagerBtnTextDisabled]}>{t('hadithBook.next')}</Text>
              <Ionicons name="chevron-forward" size={16} color={!hasNext ? colors.textFaint : colors.text} />
            </PressableScale>
          </View>

          {listNode}
          {!listPending && !listError ? loadMoreNode : null}
        </View>
      )}
    </Screen>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.full,
      paddingHorizontal: spacing.base,
      height: 48,
      marginBottom: spacing.lg,
    },
    input: {
      flex: 1,
      fontFamily: font.regular,
      fontSize: 14,
      color: c.text,
      paddingVertical: 0,
    },
    searchBtn: {
      backgroundColor: c.primarySoft,
      borderWidth: 1,
      borderColor: c.primary,
      borderRadius: radius.full,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    searchBtnText: {
      fontFamily: font.bold,
      fontSize: 13,
      color: c.primary,
    },
    section: {
      gap: spacing.md,
    },
    backToList: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      alignSelf: 'flex-start',
      backgroundColor: c.primarySoft,
      borderRadius: radius.full,
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.sm,
    },
    backToListText: {
      fontFamily: font.semibold,
      fontSize: 12,
      color: c.primary,
    },
    pager: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    pagerBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      paddingVertical: spacing.sm + 2,
    },
    pagerBtnDisabled: {
      opacity: 0.45,
    },
    pagerBtnText: {
      fontFamily: font.semibold,
      fontSize: 13,
      color: c.text,
    },
    pagerBtnTextDisabled: {
      color: c.textFaint,
    },
    pagerLabel: {
      fontFamily: font.bold,
      fontSize: 13,
      color: c.gold,
    },
    list: {
      gap: spacing.md,
    },
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.base,
    },
    badge: {
      backgroundColor: c.primarySoft,
      borderWidth: 1,
      borderColor: c.primary,
      borderRadius: radius.full,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs + 1,
    },
    badgeText: {
      fontFamily: font.bold,
      fontSize: 12,
      color: c.primary,
    },
    gradeChip: {
      backgroundColor: c.goldSoft,
      borderWidth: 1,
      borderColor: c.gold,
      borderRadius: radius.full,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs + 1,
      maxWidth: 110,
    },
    gradeChipText: {
      fontFamily: font.bold,
      fontSize: 11,
      color: c.gold,
    },
    preview: {
      flex: 1,
      fontFamily: font.regular,
      fontSize: 13,
      color: c.textMuted,
    },
    cardBody: {
      paddingHorizontal: spacing.base,
      paddingBottom: spacing.base,
      gap: spacing.md,
    },
    divider: {
      height: 1,
      backgroundColor: c.border,
    },
    translation: {
      fontFamily: font.regular,
      fontSize: 14,
      lineHeight: 22,
      color: c.textMuted,
    },
    gradesWrap: {
      gap: spacing.sm,
      backgroundColor: c.surfaceAlt,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    gradesTitle: {
      fontFamily: font.bold,
      fontSize: 12,
      color: c.text,
    },
    gradesNone: {
      fontFamily: font.regular,
      fontSize: 12,
      color: c.textMuted,
    },
    gradeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    gradeValue: {
      fontFamily: font.semibold,
      fontSize: 12,
      color: c.gold,
      flexShrink: 0,
    },
    gradeName: {
      fontFamily: font.regular,
      fontSize: 12,
      color: c.textMuted,
      flex: 1,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    actionBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: c.surfaceAlt,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      paddingVertical: spacing.sm + 2,
    },
    actionText: {
      fontFamily: font.semibold,
      fontSize: 13,
      color: c.textMuted,
    },
    actionTextActive: {
      color: c.primary,
    },
    loadMore: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: c.primarySoft,
      borderWidth: 1,
      borderColor: c.primary,
      borderRadius: radius.full,
      paddingVertical: spacing.md,
      marginTop: spacing.xs,
    },
    loadMoreText: {
      fontFamily: font.bold,
      fontSize: 14,
      color: c.primary,
    },
    endText: {
      fontFamily: font.regular,
      fontSize: 12,
      color: c.textFaint,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    emptyText: {
      fontFamily: font.regular,
      fontSize: 13,
      color: c.textMuted,
      textAlign: 'center',
      paddingVertical: spacing.xl,
    },
  });
