package dev.kore.bff.cockpit

import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode

internal const val TEXT_CHECK_FLAG = "undercurrent.cockpit-text-check"

private val organisationAddress = Regex("""https://github\.com/corekraft/[\w./-]*""")
private val pathStart = Regex("""(?<![\p{L}\p{Nd}])/[\w.-]""")
private val LOGGER = LoggerFactory.getLogger(CockpitTextCheck::class.java)

internal fun failsStricterCheck(text: String): Boolean =
    pathStart.containsMatchIn(organisationAddress.replace(text, " "))

class CockpitTextCheck(
    private val onNames: () -> Set<String>,
    private val report: (String) -> Unit = { LOGGER.warn(it) },
) {
    fun refusals(
        record: String,
        json: JsonNode,
    ): List<String> {
        val found = findSecrets(json, ::failsStricterCheck)
        if (found.isEmpty() || TEXT_CHECK_FLAG in onNames()) return found
        found.groupingBy(::fieldOf).eachCount().forEach { (field, count) ->
            report("Stricter text check, report only: $record, field $field, count $count.")
        }
        return emptyList()
    }

    private fun fieldOf(pointer: String): String {
        val names = pointer.split('/').filter { it.isNotEmpty() && it.toIntOrNull() == null }
        return listOf(names.first(), names.last()).distinct().joinToString(".")
    }
}
