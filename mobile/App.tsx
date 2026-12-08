import {
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

const colors = {
  background: "#09090b",
  surface: "#111114",
  border: "#27272a",
  text: "#f4f4f5",
  muted: "#a1a1aa",
  accent: "#34d399",
  warning: "#f3d9a1",
  warningBackground: "#2b2416",
};

export default function App() {
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brandRow}>
          <Image
            accessibilityLabel="Vaultora logo"
            source={require("./assets/vaultora-logo.jpg")}
            style={styles.mark}
          />
          <Text style={styles.brand}>Vaultora</Text>
        </View>

        <View style={styles.heading}>
          <Text style={styles.eyebrow}>VAULTORA ANDROID</Text>
          <Text style={styles.title}>Everyday life,{"\n"}organised.</Text>
          <Text style={styles.subtitle}>
            An early app shell. The organizer and vault features are not enabled
            on Android yet.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.statusRow}>
            <View style={styles.statusDot} />
            <Text style={styles.status}>LOCAL-ONLY STARTER</Text>
          </View>
          <Text style={styles.cardTitle}>Your vault is not set up yet</Text>
          <Text style={styles.body}>
            This starter does not create accounts, sync data, or save passwords.
            Vault creation and encrypted item storage are not enabled yet.
          </Text>
        </View>

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Development build</Text>
          <Text style={styles.noticeText}>
            Do not use this starter to store real credentials. The app shell
            includes a secure-storage adapter for future encryption key
            material, but the vault encryption, unlock flow, and recovery
            process still need to be implemented and reviewed.
          </Text>
        </View>

        <Text style={styles.footer}>Everything. Organised. Secured.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 56,
    paddingBottom: 32,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 56,
  },
  mark: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderColor: colors.accent,
    borderWidth: 1,
  },
  brand: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  heading: {
    marginBottom: 32,
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.8,
    marginBottom: 14,
  },
  title: {
    color: colors.text,
    fontSize: 38,
    fontWeight: "700",
    letterSpacing: -1,
    lineHeight: 44,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 14,
    maxWidth: 340,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    marginBottom: 14,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 17,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  status: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.3,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 9,
  },
  body: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  notice: {
    backgroundColor: colors.warningBackground,
    borderRadius: 16,
    padding: 17,
  },
  noticeTitle: {
    color: colors.warning,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 7,
  },
  noticeText: {
    color: "#d0c4aa",
    fontSize: 13,
    lineHeight: 19,
  },
  footer: {
    color: "#718078",
    fontSize: 12,
    letterSpacing: 0.2,
    textAlign: "center",
    marginTop: 32,
  },
});
