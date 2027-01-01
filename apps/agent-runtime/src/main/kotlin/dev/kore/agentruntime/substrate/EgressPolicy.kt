package dev.kore.agentruntime.substrate

import org.yaml.snakeyaml.Yaml
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val LIST = "sandbox-egress-hosts.txt"
private const val GRANTS = "sandbox-grants.yaml"
private const val HTTPS = 443
private const val HTTP_PREFIX = "Bearer "
private val HOST = Regex("([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}")
private const val LABEL = "[a-z0-9]([a-z0-9-]*[a-z0-9])?"
private val GRANT_HOST = Regex("$LABEL\\.$LABEL\\.svc")
private val GRANT_NAME = Regex(LABEL)

data class Grant(val name: String, val host: String, val port: Int, val header: String)

class EgressPolicy(
    private val hosts: List<String>,
    private val grants: Map<String, Grant> = emptyMap(),
    private val grantsFromFile: (() -> Map<String, Grant>)? = null,
) {
    private val json = JsonMapper.builder().build()

    private val activeGrants: Map<String, Grant> by lazy {
        val loaded = grantsFromFile?.invoke() ?: grants
        requireGrants(loaded)
        loaded
    }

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
        requireGrants(grants)
    }

    private fun requireGrants(grants: Map<String, Grant>) {
        grants.values.forEach { grant ->
            require(GRANT_HOST.matches(grant.host)) {
                "$GRANTS holds \"${grant.host}\" in grant ${grant.name}. Write the full Service name of the receiver " +
                    "on the host line, such as recording-api.kore-credential-provider.svc: no cluster.local, " +
                    "no dot at the end and no port."
            }
            require(grant.port in 1..65535) {
                "$GRANTS holds the port ${grant.port} in grant ${grant.name}. Write a TCP port from 1 to 65535."
            }
            require(grant.header.isNotBlank()) {
                "$GRANTS holds no header in grant ${grant.name}. Write the header line, such as Authorization."
            }
        }
    }

    fun manifest(atespace: String, grantName: String? = null, credentialUri: String? = null): String {
        val rules = mutableListOf<Any>(
            mapOf("tlsPassthrough" to mapOf("hostnames" to hosts, "ports" to mapOf("numbers" to listOf(HTTPS)))),
        )
        if (grantName != null) {
            val grant = activeGrants[grantName] ?: throw IllegalArgumentException(
                "No grant named \"$grantName\" in $GRANTS, so no agent sandbox starts. " +
                    "Add the grant to $GRANTS or start the agent sandbox without it.",
            )
            val uri = requireNotNull(credentialUri) {
                "A grant needs its credential URI, so no agent sandbox starts without it. " +
                    "Pass ate-secret://kore/<suborg>/<grant> with the grant."
            }
            rules += mapOf(
                "http" to mapOf(
                    "hostnames" to listOf(grant.host),
                    "ports" to mapOf("numbers" to listOf(grant.port)),
                    "effects" to mapOf(
                        "replaceHeaders" to listOf(
                            mapOf("header" to grant.header, "prefix" to HTTP_PREFIX, "credentialUri" to uri),
                        ),
                    ),
                ),
            )
        }
        return json.writeValueAsString(
            mapOf(
                "metadata" to mapOf("atespace" to atespace, "name" to "default"),
                "rules" to rules,
            ),
        )
    }

    fun isHeldBy(live: JsonNode, grantName: String? = null, credentialUri: String? = null): Boolean {
        val rules = live.path("rules").values().toList()
        if (rules.size != if (grantName == null) 1 else 2) return false
        val tls = rules.firstOrNull { it.has("tlsPassthrough") } ?: return false
        if (!tlsRuleHeld(tls)) return false
        if (grantName == null) return true
        val grant = activeGrants[grantName] ?: return false
        val http = rules.singleOrNull { it.has("http") } ?: return false
        return httpRuleHeld(http.path("http"), grant, credentialUri)
    }

    private fun tlsRuleHeld(rule: JsonNode): Boolean {
        val passed = rule.path("tlsPassthrough")
        val named = passed.path("hostnames").values().map { it.asString("") }
        val ports = passed.path("ports")
        return rule.size() == 1 && passed.size() == 2 && ports.size() == 1 &&
            ports.path("numbers").values().map { it.asInt(0) } == listOf(HTTPS) &&
            named.sorted() == hosts.sorted()
    }

    private fun httpRuleHeld(http: JsonNode, grant: Grant, credentialUri: String?): Boolean {
        val effects = http.path("effects")
        val replaced = effects.path("replaceHeaders").values().toList()
        val ports = http.path("ports")
        return http.size() == 3 &&
            http.path("hostnames").values().map { it.asString("") } == listOf(grant.host) &&
            ports.size() == 1 && ports.path("numbers").values().map { it.asInt(0) } == listOf(grant.port) &&
            effects.size() == 1 && replaced.size == 1 &&
            replaced.single().let { header ->
                header.size() == 3 &&
                    header.path("header").asString("") == grant.header &&
                    header.path("prefix").asString("") == HTTP_PREFIX &&
                    header.path("credentialUri").asString("") == credentialUri
            }
    }

    companion object {
        fun listed(): EgressPolicy = EgressPolicy(readHosts(), grantsFromFile = { readGrants() })

        fun grantNames(): Set<String> = readGrants().keys

        fun credentialUri(suborg: String, grant: String): String = "ate-secret://kore/$suborg/$grant"

        private fun readHosts(): List<String> {
            val list = checkNotNull(EgressPolicy::class.java.getResource("/$LIST")) {
                "The service holds no $LIST, so no agent sandbox starts. Build the service from the repository again."
            }
            return list.readText().lines().map { it.trim() }.filter { it.isNotEmpty() }
        }

        private fun readGrants(): Map<String, Grant> {
            val file = checkNotNull(EgressPolicy::class.java.getResource("/$GRANTS")) {
                "The service holds no $GRANTS, so no agent sandbox starts. Build the service from the repository again."
            }
            return readGrants(file.readText())
        }

        internal fun readGrants(text: String): Map<String, Grant> {
            val document = try {
                Yaml().load<Any?>(text)
            } catch (failed: RuntimeException) {
                throw IllegalArgumentException(
                    "$GRANTS is no YAML, so no agent sandbox starts. " +
                        "Write grants as a map of grant name to host, port and header.",
                    failed,
                )
            }
            val raw = (document as? Map<*, *>)?.get("grants") as? Map<*, *>
                ?: throw IllegalArgumentException(
                    "$GRANTS has no grants map, so no agent sandbox starts. " +
                        "Write grants as a map of grant name to host, port and header.",
                )
            require(raw.isNotEmpty()) {
                "$GRANTS names no grant, so no agent sandbox starts. Write the grant of each host, with its port and header."
            }
            return raw.entries.associate { (rawName, rawEntry) ->
                val name = rawName as? String ?: throw IllegalArgumentException(
                    "$GRANTS holds a grant name that is no string. Write each grant name as a lower-case label.",
                )
                require(GRANT_NAME.matches(name)) {
                    "$GRANTS holds \"$name\". Write each grant name as a lower-case label: letters, digits and hyphens."
                }
                val entry = rawEntry as? Map<*, *> ?: throw IllegalArgumentException(
                    "$GRANTS gives grant $name no entry. Write host, port and header under grant $name.",
                )
                val host = entry["host"] as? String ?: throw IllegalArgumentException(
                    "$GRANTS gives grant $name no host. Write the full Service name of the receiver on the host line.",
                )
                val port = when (val rawPort = entry["port"]) {
                    is Int -> rawPort
                    else -> null
                } ?: throw IllegalArgumentException(
                    "$GRANTS gives grant $name no port. Write a TCP port from 1 to 65535 on the port line.",
                )
                val header = entry["header"] as? String ?: throw IllegalArgumentException(
                    "$GRANTS gives grant $name no header. Write the header line, such as Authorization.",
                )
                name to Grant(name, host, port, header)
            }
        }
    }
}
