/**
 * Building blocks for the partner and admin work screens (admin, vendor):
 * status badges, grouped rows, "needs action" rows, number tiles, filters.
 * Same brand tokens as the rest of the app; numbers use tabular figures so
 * columns of amounts line up.
 */
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius, space } from "@/theme";
import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const TONES: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: colors.muted, bg: colors.paper },
  info: { fg: colors.info, bg: colors.infoBg },
  success: { fg: colors.success, bg: colors.successBg },
  warning: { fg: colors.warning, bg: colors.warningBg },
  danger: { fg: colors.danger, bg: colors.dangerBg },
};

const STATUS_TONE: Record<string, Tone> = {
  pending: "warning", pending_verification: "warning", pending_payout: "warning", needs_changes: "warning",
  requested: "warning", new: "warning", open: "warning", onboarding_grace: "warning",
  processing: "info", in_progress: "info", responded: "info",
  succeeded: "success", approved: "success", active: "success", published: "success", paid: "success",
  confirmed: "success", resolved: "success", settled_at_gateway: "success",
  rejected: "danger", suspended: "danger", cancelled: "danger", declined: "danger", overdue: "danger",
  past_due: "danger", failed: "danger",
};

export const toneOf = (status: string): Tone => STATUS_TONE[status] ?? "neutral";

/** "pending_verification" → "Pending verification" */
export const label = (value: string | null | undefined) =>
  value ? value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\bcbe\b/gi, "CBE").replace(/\betb\b/gi, "ETB") : "—";

export const etb = (value: number | null | undefined) => (value == null ? "—" : `ETB ${Number(value).toLocaleString()}`);

/** Short form for big figures in tiles: ETB 3.35M. Exact amounts stay in lists and details. */
export const etbShort = (value: number) =>
  Math.abs(value) >= 1_000_000 ? `ETB ${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M` : etb(value);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Status in words with a matching colour, so colour is never the only signal. */
export function Badge({ text, tone = "neutral", icon }: { text: string; tone?: Tone; icon?: IconName }) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Icon name={icon} size={12} color={t.fg} /> : <View style={[styles.badgeDot, { backgroundColor: t.fg }]} />}
      <Text variant="caption" color={t.fg} bold numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

export function StatusBadge({ status, text }: { status: string; text?: string }) {
  return <Badge text={text ?? label(status)} tone={toneOf(status)} />;
}

/** Small uppercase heading above a group, with an optional action on the right. */
export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <Text variant="caption" bold style={styles.sectionText}>
        {children.toUpperCase()}
      </Text>
      {action}
    </View>
  );
}

/** White rounded box; children are separated by hairlines. */
export function RowGroup({ title, action, children, style }: { title?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.group, style]}>
      {title ? <SectionTitle action={action}>{title}</SectionTitle> : null}
      <View style={styles.groupBox}>
        {items.map((child, i) => (
          <Fragment key={child.key ?? i}>
            {i > 0 ? <View style={styles.divider} /> : null}
            {child}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

/** One item in a list: title, detail, status and an optional amount. */
export function ListRow({
  title, subtitle, meta, value, badge, icon, onPress,
}: {
  title: string; subtitle?: string | null; meta?: string | null; value?: string | null;
  badge?: ReactNode; icon?: IconName; onPress?: () => void;
}) {
  const body = (
    <>
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={18} color={colors.teal} />
        </View>
      ) : null}
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text variant="label" style={styles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          {value ? (
            <Text variant="label" style={styles.num}>
              {value}
            </Text>
          ) : null}
        </View>
        {subtitle ? (
          <Text variant="caption" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {badge || meta ? (
          <View style={styles.rowMeta}>
            {badge}
            {meta ? (
              <Text variant="caption" numberOfLines={1} style={styles.flexShrink}>
                {meta}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      {onPress ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(", ")}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

/** A task waiting for someone: the count is the first thing you read. */
export function ActionRow({
  count, title, detail, tone = "warning", onPress,
}: { count: number | string; title: string; detail?: string; tone?: Tone; onPress?: () => void }) {
  const t = TONES[tone];
  const content = (
    <>
      <View style={[styles.count, { backgroundColor: t.bg }]}>
        <Text variant="heading" color={t.fg} style={styles.num}>
          {count}
        </Text>
      </View>
      <View style={styles.rowBody}>
        <Text variant="label" style={styles.rowTitle}>
          {title}
        </Text>
        {detail ? <Text variant="caption">{detail}</Text> : null}
      </View>
      {onPress ? <Icon name="chevron-forward" size={18} color={colors.muted} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${count} ${title}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

/** Label on the left, value on the right; long values wrap underneath. */
export function KeyValue({ label: name, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <View style={styles.kv}>
      <Text variant="caption" style={styles.kvLabel}>
        {name}
      </Text>
      {typeof value === "string" || typeof value === "number" ? (
        <Text selectable style={[styles.kvValue, mono && styles.mono]}>
          {value === "" ? "—" : value}
        </Text>
      ) : (
        <View style={styles.kvValueBox}>{value}</View>
      )}
    </View>
  );
}

/** Full-length text inside a RowGroup (messages, notes, links). */
export function Paragraph({ children }: { children: string }) {
  return (
    <Text selectable style={styles.paragraph}>
      {children}
    </Text>
  );
}

export interface Stat {
  label: string;
  value: string | number;
  hint?: string;
  tone?: Tone;
}

/** Two-column grid of key numbers. */
export function StatGrid({ items }: { items: Stat[] }) {
  return (
    <View style={styles.grid}>
      {items.map((s) => (
        <View key={s.label} style={styles.tile}>
          <Text variant="caption">{s.label}</Text>
          <Text variant="heading" style={[styles.tileValue, styles.num]} color={s.tone ? TONES[s.tone].fg : colors.ink} numberOfLines={1} adjustsFontSizeToFit>
            {s.value}
          </Text>
          {s.hint ? (
            <Text variant="caption" numberOfLines={2}>
              {s.hint}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/**
 * Dark teal band at the top of a home screen. The two outlined arches echo the
 * app icon, so the work screens feel like the same product.
 */
export function Hero({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <View style={styles.hero}>
      <View style={[styles.arch, styles.archLarge]} />
      <View style={[styles.arch, styles.archSmall]} />
      {eyebrow ? (
        <Text variant="caption" color={colors.tealSoft} bold style={styles.sectionText}>
          {eyebrow.toUpperCase()}
        </Text>
      ) : null}
      <Text variant="title" color={colors.white}>
        {title}
      </Text>
      {subtitle ? <Text color={colors.tealSoft}>{subtitle}</Text> : null}
      {children ? <View style={styles.heroExtra}>{children}</View> : null}
    </View>
  );
}

export interface FilterOption<K extends string> {
  key: K;
  label: string;
  count?: number;
}

/** Horizontally scrolling filter pills, each with an optional count. */
export function FilterTabs<K extends string>({ options, value, onChange }: { options: FilterOption<K>[]; value: K; onChange: (key: K) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.filter, active && styles.filterActive]}
          >
            <Text variant="label" color={active ? colors.white : colors.ink}>
              {o.label}
            </Text>
            {o.count !== undefined ? (
              <View style={[styles.filterCount, active && styles.filterCountActive]}>
                <Text variant="caption" bold color={active ? colors.teal : colors.muted} style={styles.num}>
                  {o.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (text: string) => void; placeholder: string }) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={18} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.searchInput}
        autoCorrect={false}
        accessibilityLabel={placeholder}
        maxFontSizeMultiplier={1.4}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
          <Icon name="close-circle" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Big centred figure at the top of a detail screen. */
export function DetailHeader({ title, subtitle, badges }: { title: string; subtitle?: string | null; badges?: ReactNode }) {
  return (
    <View style={styles.detailHeader}>
      {badges ? <View style={styles.badgeRow}>{badges}</View> : null}
      <Text variant="title" center style={styles.num}>
        {title}
      </Text>
      {subtitle ? (
        <Text color={colors.muted} center>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

export const work = StyleSheet.create({
  content: { padding: space.lg, paddingBottom: 140, gap: space.xl },
  stack: { gap: space.md },
});

const styles = StyleSheet.create({
  num: { fontVariant: ["tabular-nums"] },
  mono: { fontVariant: ["tabular-nums"], letterSpacing: 0.3 },
  flexShrink: { flexShrink: 1 },
  pressed: { backgroundColor: colors.paper },

  badge: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.xs },

  sectionTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.xs, minHeight: 24 },
  sectionText: { letterSpacing: 0.6 },

  group: { gap: space.sm },
  groupBox: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: "hidden" },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: space.lg },

  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.md },
  rowIcon: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.tealSoft, alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "baseline", gap: space.sm },
  rowTitle: { flex: 1, fontSize: 15 },
  rowMeta: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: 2 },
  count: { minWidth: 44, height: 44, paddingHorizontal: space.sm, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },

  kv: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", columnGap: space.md, rowGap: 2, paddingHorizontal: space.lg, paddingVertical: space.md },
  kvLabel: { flexShrink: 0, minWidth: 110 },
  kvValue: { flexShrink: 1, textAlign: "right", fontSize: 15 },
  kvValueBox: { flexShrink: 1, alignItems: "flex-end" },

  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  tile: { flexGrow: 1, flexBasis: "46%", backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.md, gap: 2 },
  tileValue: { fontSize: 22, lineHeight: 28 },

  hero: { backgroundColor: colors.tealDark, borderRadius: radius.lg, padding: space.xl, gap: space.xs, overflow: "hidden" },
  heroExtra: { marginTop: space.md, gap: space.sm },
  arch: { position: "absolute", borderWidth: 18, borderBottomWidth: 0, borderColor: colors.white, opacity: 0.07 },
  archLarge: { width: 200, height: 230, right: -50, top: 24, borderTopLeftRadius: 100, borderTopRightRadius: 100 },
  archSmall: { width: 110, height: 140, right: 2, top: 92, borderTopLeftRadius: 55, borderTopRightRadius: 55 },

  filters: { gap: space.sm, paddingVertical: 2 },
  filter: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 38, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  filterActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  filterCount: { minWidth: 20, paddingHorizontal: 5, borderRadius: radius.pill, backgroundColor: colors.paper, alignItems: "center" },
  filterCountActive: { backgroundColor: colors.white },

  search: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 46, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: space.sm },

  paragraph: { paddingHorizontal: space.lg, paddingVertical: space.md, fontSize: 15 },
  detailHeader: { alignItems: "center", gap: space.xs, paddingVertical: space.md },
});
