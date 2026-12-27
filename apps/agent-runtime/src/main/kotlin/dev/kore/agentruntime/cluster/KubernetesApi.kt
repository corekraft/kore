package dev.kore.agentruntime.cluster

interface KubernetesApi {
    fun post(path: String, body: Map<String, Any?>): Map<String, Any?>

    fun get(path: String): Map<String, Any?>

    fun patch(path: String, body: Map<String, Any?>): Map<String, Any?>

    fun delete(path: String): Map<String, Any?>
}

class KubernetesApiError(val status: Int, val path: String, detail: String) :
    RuntimeException(
        "The Kubernetes API answered $status for $path: $detail. " +
            "Check the path, and check that the service account may use this verb on pods in the namespace.",
    )
