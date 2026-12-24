package dev.kore.agentruntime.substrate

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val LIST = "sandbox-egress-hosts.txt"
private const val HTTPS = 443
private val HOST = Regex("([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}")

class EgressPolicy(private val hosts: List<String>) {
    private val json = JsonMapper.builder().build()

    init {
        require(hosts.isNotEmpty()) {
            "$LIST names no host, so no agent sandbox starts. Write each host that a sandbox needs, one on each line."
        }
        hosts.forEach { host ->
            require(HOST.matches(host)) {
                "$LIST holds \"$host\". Write one full host name on each line: no wildcard, no port and no address. " +
                    "An agent sandbox reaches each host on port $HTTPS only."
            }
        }
    }

    fun manifest(atespace: String): String =
        json.writeValueAsString(
            mapOf(
                "metadata" to mapOf("atespace" to atespace, "name" to "default"),
                "rules" to listOf(
                    mapOf("tlsPassthrough" to mapOf("hostnames" to hosts, "ports" to mapOf("numbers" to listOf(HTTPS)))),
                ),
            ),
        )

    fun isHeldBy(live: JsonNode): Boolean {
        val rule = live.path("rules").values().singleOrNull() ?: return false
        val passed = rule.path("tlsPassthrough")
        val named = passed.path("hostnames").values().map { it.asString("") }
        val ports = passed.path("ports")
        return rule.size() == 1 && passed.size() == 2 && ports.size() == 1 &&
            ports.path("numbers").values().map { it.asInt(0) } == listOf(HTTPS) &&
            named.sorted() == hosts.sorted()
    }

    companion object {
        fun listed(): EgressPolicy {
            val list = checkNotNull(EgressPolicy::class.java.getResource("/$LIST")) {
                "The service holds no $LIST, so no agent sandbox starts. Build the service from the repository again."
            }
            return EgressPolicy(list.readText().lines().map { it.trim() }.filter { it.isNotEmpty() })
        }
    }
}
