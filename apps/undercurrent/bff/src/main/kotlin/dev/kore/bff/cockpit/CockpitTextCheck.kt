package dev.kore.bff.cockpit

import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode

internal const val TEXT_CHECK_FLAG = "undercurrent.cockpit-text-check"

private const val STRICTER_CHECK_FIX =
    "Reword a word that starts with / or a web address outside https://github.com/corekraft/, " +
        "then send the record again."

private val organisationAddress = Regex("""https://github\.com/corekraft/[\w./-]*""")
private val pathStart = Regex("""(?<![\p{L}\p{Nd}])/[\w.-]""")
private val LOGGER = LoggerFactory.getLogger(CockpitTextCheck::class.java)

internal fun failsStricterCheck(text: String): Boolean =
    pathStart.containsMatchIn(organisationAddress.replace(text, " "))

class CockpitTextCheck(
    private val onNames: () -> Set<String>,
    private val report: (String) -> Unit = { LOGGER.warn(it) },
) {
    fun redactionOf(
        record: String,
        json: JsonNode,
    ): IngestResult.Redacted? {
        val secrets = findSecrets(json)
        if (secrets.isNotEmpty()) return IngestResult.Redacted(secrets)
        val found = refusals(record, json)
        return if (found.isEmpty()) null else IngestResult.Redacted(found, STRICTER_CHECK_FIX)
    }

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

    private fun fieldOf(pointer: String): String = pointer.substringAfter('/').substringBefore('/')
}
