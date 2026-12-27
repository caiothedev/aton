import assert from "node:assert/strict"
import { test } from "node:test"
import { completeEnv } from "../../scripts/setup.mjs"

test("setup acrescenta o que falta sem mudar o que existe", () => {
    const current = "POSTGRES_ADMIN_PASSWORD=atual\nMQTT_PORT=2000\nOUTRA=1"
    const { added, content } = completeEnv(current)
    assert.ok(content.startsWith(`${current}\n`))
    assert.ok(added.includes("POSTGRES_API_PASSWORD"))
    assert.ok(!added.includes("MQTT_PORT"))
    assert.match(content, /^POSTGRES_API_PASSWORD=[0-9a-f]{48}$/m)
    assert.deepEqual(completeEnv(content).added, [])
})
