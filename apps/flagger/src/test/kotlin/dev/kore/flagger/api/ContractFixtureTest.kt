package dev.kore.flagger.api

import org.junit.jupiter.api.Assertions.assertAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode
import java.time.Instant

class ContractFixtureTest : ApiTest() {
    private val contractApp = "undercurrent"
    private val contractFlag = "cockpit-look-first-title"

    @Test
    fun `the read, history and list answers of a staged flag with four changes match the contract files`() {
        app = contractApp
        declareFlag(contractFlag, app = app)
        passTheStageMinimum()
        check(nameUser(contractFlag, "user-a", 1, app = app).status() == 200)
        check(advance(contractFlag, 2, app = app).status() == 200)

        val read = withFixedTimes(read(contractFlag, app = app).json())
        val history = withFixedTimes(request("GET", "/api/v1/apps/$app/flags/$contractFlag/history", OPERATOR).json())
        val list = withFixedTimes(request("GET", "/api/v1/apps/$app/flags", OPERATOR).json())

        assertAll(
            { assertEquals(fixture("read-staged-flag.json"), read, "read-staged-flag.json") },
            { assertEquals(fixture("history-staged-flag.json"), history, "history-staged-flag.json") },
            { assertEquals(fixture("list-flags.json"), list, "list-flags.json") },
        )
    }

    private fun fixture(name: String): JsonNode {
        val stream = javaClass.getResourceAsStream("/contract/$name")
            ?: error("No fixture $name. Add it under apps/flagger/src/test/resources/contract.")
        return stream.use { mapper.readTree(it) }
    }

    private fun withFixedTimes(node: JsonNode): JsonNode {
        val copy: JsonNode = node.deepCopy()
        replaceWallClockValues(copy)
        return copy
    }

    private fun replaceWallClockValues(node: JsonNode) {
        if (node.isArray) node.forEach { replaceWallClockValues(it) }
        if (!node.isObject) return
        val fields = (node as ObjectNode).properties().map { it.key to it.value }
        fields.forEach { (name, value) ->
            if ((name == "at" || name == "clock_starts_at") && value.isString) {
                requireInstant(name, value.stringValue())
                node.put(name, FIXED_TIME)
            } else if (name == "record_id" && value.isNumber) {
                node.put(name, FIXED_RECORD_ID)
            } else if (name == "change_id" && value.isNumber) {
                node.put(name, FIXED_CHANGE_ID)
            } else {
                replaceWallClockValues(value)
            }
        }
    }

    private fun requireInstant(field: String, value: String) {
        try {
            Instant.parse(value)
        } catch (error: java.time.format.DateTimeParseException) {
            throw AssertionError("The field \"$field\" must be an ISO instant like 2027-01-31T10:00:00Z, not \"$value\".", error)
        }
    }

    companion object {
        const val FIXED_TIME = "2027-01-01T00:00:00Z"
        const val FIXED_RECORD_ID = 1
        const val FIXED_CHANGE_ID = 1
    }
}
