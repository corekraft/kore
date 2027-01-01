package dev.kore.bff.cockpit

import java.math.BigDecimal
import java.time.YearMonth
import tools.jackson.databind.JsonNode

object LaneRecordCheck {
    fun check(
        json: JsonNode,
        placesOnly: Boolean = false,
        laneLimits: Boolean = false,
    ): List<String> {
        val maxBytes = if (laneLimits) LANE_RECORD_MAX_BYTES else MAX_BYTES
        if (json.toString().toByteArray(Charsets.UTF_8).size > maxBytes) {
            return listOf("")
        }
        return Walk(placesOnly).apply { record(json, "", laneFields()) }.pointers.toList()
    }
}

internal val ALLOWED_LANE_NAMES =
    setOf("undercurrent", "agent-runtime", "lanes", "identity", "secrets")
internal const val LANE_RECORD_MAX_BYTES = 6144
internal const val MAX_BYTES = 16384

internal val laneNamesFix: String =
    "Send one of these lane names: ${ALLOWED_LANE_NAMES.joinToString(", ")}."

internal val laneRecordSizeFix: String =
    "Make the record smaller: it may hold at most $LANE_RECORD_MAX_BYTES bytes as JSON in UTF-8."

internal const val TEXT_MAX = 80
private const val LIST_SMALL = 5
private const val LIST_PULLS = 10
private const val LIST_BENCH = 20
private const val HOUR_MAX = 23
private const val END_OF_DAY_HOUR = 24
private const val MINUTE_MAX = 59
private const val SECOND_MAX = 59
private const val SHORT_YEAR_LIMIT = 100
private const val SHORT_YEAR_BASE = 1900

internal val slugShape = Regex("[a-z0-9-]{1,40}")
private val pullUrlShape = Regex("""https://github\.com/corekraft/kore/pull/[0-9]+""")
private val dateTimeShape =
    Regex(
        """(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})T(?<hour>\d{2}):(?<minute>\d{2}):""" +
            """(?<second>\d{2})(?:\.(?<fraction>\d+))?Z"""
    )

private val checksWords = setOf("passing", "failing", "running", "none")
private val runtimeWords = setOf("host", "sandbox")
private val stateWords = setOf("working", "done", "failed", "stopped")
private val outcomeWords = setOf("none", "merged", "sent-back", "failed")

internal typealias Rule = (JsonNode, String) -> Unit

internal class Walk(
    private val placesOnly: Boolean,
    private val hidesName: (String) -> Boolean = ::containsRedaction,
) {
    val pointers = linkedSetOf<String>()

    fun record(
        node: JsonNode,
        pointer: String,
        rules: Map<String, Rule>,
        optional: Set<String> = emptySet(),
    ) {
        if (!node.isObject) {
            pointers += pointer
            return
        }
        rules.keys
            .filterNot { it in optional || node.has(it) }
            .forEach { pointers += child(pointer, it) }
        node.properties().forEach { (name, value) ->
            val rule = rules[name]
            if (rule == null) {
                pointers +=
                    when {
                        placesOnly -> "$pointer/<unknown-field>"
                        hidesName(name) -> pointer
                        else -> child(pointer, name)
                    }
            } else {
                rule(value, child(pointer, name))
            }
        }
    }

    fun list(
        max: Int,
        item: Rule,
    ): Rule = { node, pointer ->
        if (!node.isArray) {
            pointers += pointer
        } else {
            if (node.size() > max) pointers += pointer
            node.forEachIndexed { index, element -> item(element, "$pointer/$index") }
        }
    }

    fun version(
        node: JsonNode,
        pointer: String,
    ) {
        if (!isInteger(node) || node.decimalValue().compareTo(BigDecimal.ONE) != 0) {
            pointers += pointer
        }
    }

    fun count(
        node: JsonNode,
        pointer: String,
    ) {
        if (!isInteger(node) || node.decimalValue().signum() < 0) pointers += pointer
    }

    fun nullable(rule: Rule): Rule = { node, pointer -> if (!node.isNull) rule(node, pointer) }

    fun word(allowed: Set<String>): Rule = shaped(TEXT_MAX) { it in allowed }

    fun shaped(
        maxLength: Int,
        minLength: Int = 0,
        valid: (String) -> Boolean = { true },
    ): Rule = { node, pointer ->
        if (!node.isString) {
            pointers += pointer
        } else {
            val value = node.stringValue()
            val length = value.codePointCount(0, value.length)
            findSecrets(node).forEach { pointers += pointer + it }
            if (length < minLength || length > maxLength || !valid(value)) pointers += pointer
        }
    }

    private fun child(
        pointer: String,
        name: String,
    ): String = pointer + "/" + escapePointerToken(name)
}

private fun Walk.text(): Rule = shaped(TEXT_MAX, minLength = 1)

internal fun Walk.slug(): Rule = shaped(TEXT_MAX) { slugShape.matches(it) }

private fun Walk.laneFields(): Map<String, Rule> =
    mapOf(
        "schemaVersion" to ::version,
        "observedAt" to utcDateTime(),
        "name" to slug(),
        "goal" to text(),
        "now" to text(),
        "lastActivityAt" to utcDateTime(),
        "blockers" to list(LIST_SMALL) { node, pointer -> record(node, pointer, blockerFields()) },
        "asks" to list(LIST_SMALL) { node, pointer -> record(node, pointer, askFields()) },
        "pulls" to list(LIST_PULLS) { node, pointer -> record(node, pointer, pullFields()) },
        "writers" to list(LIST_PULLS) { node, pointer -> record(node, pointer, writerFields()) },
        "bench" to list(LIST_BENCH) { node, pointer -> record(node, pointer, benchFields()) },
    )

internal fun Walk.utcDateTime(): Rule = shaped(TEXT_MAX) { UtcDateTime.isValid(it) }

private fun Walk.blockerFields(): Map<String, Rule> =
    mapOf("text" to text(), "sinceHours" to nullable(::count))

private fun Walk.askFields(): Map<String, Rule> = mapOf("text" to text(), "to" to slug())

private fun Walk.pullFields(): Map<String, Rule> =
    mapOf(
        "title" to text(),
        "url" to shaped(TEXT_MAX) { pullUrlShape.matches(it) },
        "checks" to word(checksWords),
        "waitingOn" to nullable(slug()),
    )

private fun Walk.writerFields(): Map<String, Rule> =
    mapOf(
        "name" to slug(),
        "runtime" to word(runtimeWords),
        "state" to word(stateWords),
        "startedAt" to utcDateTime(),
        "startMs" to nullable(::count),
        "memoryMb" to nullable(::count),
        "outcome" to word(outcomeWords),
    )

private fun Walk.benchFields(): Map<String, Rule> =
    mapOf(
        "row" to text(),
        "writers" to ::count,
        "startMs" to nullable(::count),
        "memoryMb" to nullable(::count),
        "outcome" to text(),
    )

internal fun isInteger(node: JsonNode): Boolean =
    node.isNumber &&
        (node.isIntegralNumber || node.decimalValue().stripTrailingZeros().scale() <= 0)

internal object UtcDateTime {
    private val partNames = listOf("year", "month", "day", "hour", "minute", "second")

    fun isValid(value: String): Boolean {
        val match = dateTimeShape.matchEntire(value) ?: return false
        val parts = partNames.associateWith { match.groups[it]?.value?.toIntOrNull() ?: -1 }
        val hour = parts.getValue("hour")
        val minute = parts.getValue("minute")
        val second = parts.getValue("second")
        val fraction = match.groups["fraction"]?.value.orEmpty()
        val endOfDay =
            hour == END_OF_DAY_HOUR && minute == 0 && second == 0 && fraction.all { it == '0' }
        return isCalendarDate(
            parts.getValue("year"),
            parts.getValue("month"),
            parts.getValue("day"),
        ) && (hour <= HOUR_MAX || endOfDay) && minute <= MINUTE_MAX && second <= SECOND_MAX
    }

    private fun isCalendarDate(
        year: Int,
        month: Int,
        day: Int,
    ): Boolean {
        val calendarYear = if (year < SHORT_YEAR_LIMIT) year + SHORT_YEAR_BASE else year
        val yearMonth =
            runCatching { YearMonth.of(calendarYear, month) }.getOrNull() ?: return false
        return day in 1..yearMonth.lengthOfMonth()
    }
}
