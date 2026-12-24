package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

object FactoryRecordCheck {
    fun check(
        json: JsonNode,
        placesOnly: Boolean = false,
    ): List<String> {
        if (json.toString().toByteArray(Charsets.UTF_8).size > MAX_BYTES) return listOf("")
        return Walk(placesOnly, ::hidesFactoryName)
            .apply { record(json, "", factoryFields()) }
            .pointers
            .toList()
    }
}

private const val LIST_OWNER = 10
private const val LIST_TIERS = 20
private const val LIST_TERMINALS = 4
private const val RUN_ID_MAX = 20
internal const val AT_SIGN = '@'

private val runIdShape = Regex("[0-9]+")
private val headShape = Regex("[0-9a-f]{8}")
private val ownerUrlShape = Regex("""https://github\.com/corekraft/kore/(issues|pull)/[0-9]+""")

private val runUrlShape = Regex("""https://github\.com/corekraft/kore/actions/runs/[0-9]+""")

private val mainOptionalFields = setOf("fullRunCompletedAt", "pushRunCompletedAt")

private val mainStateWords = setOf("green", "red", "unknown")
private val envStateWords = setOf("up", "down", "unknown")

private fun hidesFactoryName(name: String): Boolean = containsRedaction(name) || AT_SIGN in name

private fun Walk.text(): Rule = shaped(TEXT_MAX, minLength = 1) { AT_SIGN !in it }

private fun Walk.factoryFields(): Map<String, Rule> =
    mapOf(
        "schemaVersion" to ::version,
        "observedAt" to utcDateTime(),
        "main" to { node, pointer -> record(node, pointer, mainFields(), mainOptionalFields) },
        "envs" to { node, pointer -> record(node, pointer, envFields()) },
        "release" to nullable(text()),
        "owner" to list(LIST_OWNER) { node, pointer -> record(node, pointer, ownerFields()) },
        "totals" to { node, pointer -> record(node, pointer, totalsFields()) },
    )

private fun Walk.mainFields(): Map<String, Rule> =
    mapOf(
        "state" to word(mainStateWords),
        "fullRun" to nullable(runId()),
        "pushRun" to nullable(runId()),
        "fullRunUrl" to nullable(runUrl()),
        "pushRunUrl" to nullable(runUrl()),
        "headSha" to nullable(shaped(TEXT_MAX) { headShape.matches(it) }),
        "checkedAt" to utcDateTime(),
        "fullRunCompletedAt" to nullable(utcDateTime()),
        "pushRunCompletedAt" to nullable(utcDateTime()),
    )

private fun Walk.runId(): Rule = shaped(RUN_ID_MAX) { runIdShape.matches(it) }

private fun Walk.runUrl(): Rule = shaped(TEXT_MAX) { runUrlShape.matches(it) }

private fun Walk.envFields(): Map<String, Rule> =
    mapOf("nonprod" to word(envStateWords), "prod" to word(envStateWords))

private fun Walk.ownerFields(): Map<String, Rule> =
    mapOf("text" to ownerText(), "url" to nullable(shaped(TEXT_MAX) { ownerUrlShape.matches(it) }))

private fun Walk.totalsFields(): Map<String, Rule> =
    mapOf(
        "openPulls" to ::count,
        "openPullsOver2h" to ::count,
        "merged24h" to ::count,
        "ticketsByTier" to
            list(LIST_TIERS) { node, pointer -> record(node, pointer, tierFields()) },
        "terminals" to
            list(LIST_TERMINALS) { node, pointer -> record(node, pointer, terminalFields()) },
    )

private fun Walk.tierFields(): Map<String, Rule> = mapOf("tier" to slug(), "open" to ::count)

private fun Walk.terminalFields(): Map<String, Rule> =
    mapOf("host" to host(), "live" to ::count, "working" to ::count)
