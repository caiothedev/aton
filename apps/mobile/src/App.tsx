import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular"
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold"
import { useFonts } from "expo-font"
import { StatusBar } from "expo-status-bar"
import { useEffect, useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { API_URL, apiReachable } from "@/api.ts"
import { color, font, space } from "@/theme.ts"

/** Provisória: confirma que a fonte, os tokens e a API chegam ao aparelho. */
export function App() {
    const [ready] = useFonts({ Inter_400Regular, Inter_600SemiBold })
    const [reachable, setReachable] = useState<boolean>()

    useEffect(() => {
        void apiReachable().then(setReachable)
    }, [])

    if (!ready) return null

    return (
        <View style={styles.screen}>
            <StatusBar style="dark" />
            <Text style={styles.title} accessibilityRole="header">
                Aton
            </Text>
            <Text style={styles.text}>
                {reachable === undefined
                    ? "Procurando a API…"
                    : reachable
                      ? "API conectada"
                      : `Sem resposta da API em ${API_URL}`}
            </Text>
        </View>
    )
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        justifyContent: "center",
        gap: space[2],
        padding: space[4],
        backgroundColor: color.bg,
    },
    title: {
        color: color.ink,
        fontFamily: font.semibold,
        fontSize: 24,
        lineHeight: 32,
    },
    text: {
        color: color.textSecondary,
        fontFamily: font.regular,
        fontSize: 14,
        lineHeight: 20,
    },
})
