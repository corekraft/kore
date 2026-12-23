package dev.kore.agentruntime.grants

import org.springframework.core.io.ClassPathResource
import org.yaml.snakeyaml.Yaml

data class Grant(val kind: String, val target: String)

class InterimGrants(private val resource: String = "interim-grants.yaml") {
    private val bySuborg: Map<String, List<Grant>> = load()

    fun grantsOf(suborg: String): List<Grant> = bySuborg[suborg] ?: emptyList()

    fun allows(suborg: String, kind: String, target: String): Boolean =
        grantsOf(suborg).contains(Grant(kind, target))

    private fun load(): Map<String, List<Grant>> {
        val file = ClassPathResource(resource)
        check(file.exists()) { "No grants file named $resource on the classpath. Add it under src/main/resources." }
        val document = file.inputStream.use { Yaml().load<Map<String, Map<String, List<Map<String, String>>>>>(it) }
        val grants = requireNotNull(document["grants"]) { "The file $resource has no grants field. Add a grants field." }
        return grants.mapValues { (suborg, entries) ->
            entries.map { entry ->
                Grant(
                    kind = requireNotNull(entry["kind"]) { "A grant of suborg $suborg has no kind. Add a kind line." },
                    target = requireNotNull(entry["target"]) { "A grant of suborg $suborg has no target. Add a target line." },
                )
            }
        }
    }
}
