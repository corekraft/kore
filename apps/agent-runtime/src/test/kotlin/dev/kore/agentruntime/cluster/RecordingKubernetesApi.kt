package dev.kore.agentruntime.cluster

data class ApiCall(val verb: String, val path: String, val body: Map<String, Any?>?)

class RecordingKubernetesApi : KubernetesApi {
    val calls = mutableListOf<ApiCall>()
    val answers = mutableMapOf<String, Map<String, Any?>>()
    val failures = mutableMapOf<String, KubernetesApiError>()

    override fun post(path: String, body: Map<String, Any?>): Map<String, Any?> = record("POST", path, body) ?: body

    override fun get(path: String): Map<String, Any?> = record("GET", path, null) ?: notFound(path)

    override fun patch(path: String, body: Map<String, Any?>): Map<String, Any?> =
        record("PATCH", path, body) ?: notFound(path)

    override fun delete(path: String): Map<String, Any?> = record("DELETE", path, null) ?: notFound(path)

    private fun record(verb: String, path: String, body: Map<String, Any?>?): Map<String, Any?>? {
        calls += ApiCall(verb, path, body)
        failures["$verb $path"]?.let { throw it }
        return answers["$verb $path"]
    }

    private fun notFound(path: String): Nothing = throw KubernetesApiError(404, path, "pods not found")
}
