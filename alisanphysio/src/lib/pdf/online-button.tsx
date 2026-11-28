import { Link, StyleSheet, Text, View } from "@react-pdf/renderer";
import { t, type Lang } from "@/lib/i18n";

/** The tappable area: at least 44 pt tall, like a button on a phone. */
export const ONLINE_BUTTON_MIN_HEIGHT = 44;

const s = StyleSheet.create({
  link: { textDecoration: "none", alignSelf: "stretch" },
  button: {
    minHeight: ONLINE_BUTTON_MIN_HEIGHT,
    borderWidth: 1.5,
    borderStyle: "solid",
    borderColor: "#5C5A3B",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { fontFamily: "Inter", fontSize: 14, fontWeight: 700, color: "#5C5A3B", textAlign: "center" },
});

/**
 * "Open the online version →" on a PDF cover (A4 and phone), full text width,
 * linking to the private programme link. Only rendered while the link is
 * switched on. The link itself (with its token) is never printed: it lives in
 * the button's link annotation only.
 */
export function OnlineButton({ url, lang, marginTop = 0 }: { url: string; lang: Lang; marginTop?: number }) {
  return (
    <Link src={url} style={marginTop ? [s.link, { marginTop }] : s.link}>
      <View style={s.button}>
        <Text style={s.text}>{t(lang, "pdf.openOnline")}</Text>
      </View>
    </Link>
  );
}
