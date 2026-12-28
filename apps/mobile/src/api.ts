import { Platform } from "react-native"

/**
 * No emulador Android, 127.0.0.1 é o próprio emulador; 10.0.2.2 é o computador. Em um
 * aparelho por USB, use `adb reverse tcp:8000 tcp:8000` e EXPO_PUBLIC_API_URL.
 */
const LOCAL = Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1"

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${LOCAL}:8000`

/** Diz se este aparelho alcança a API. */
export async function apiReachable(): Promise<boolean> {
    try {
        const response = await fetch(`${API_URL}/api/v1/openapi.json`, {
            signal: AbortSignal.timeout(5_000),
        })
        return response.ok
    } catch {
        return false
    }
}
