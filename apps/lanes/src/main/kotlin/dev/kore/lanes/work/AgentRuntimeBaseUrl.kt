package dev.kore.lanes.work

import java.net.URI

internal object AgentRuntimeBaseUrl {
    const val PROPERTY = "lanes.agent-runtime.base-url"
    private val LOOPBACK_HOSTS = setOf("localhost", "127.0.0.1", "::1")
    private val CLUSTER_INTERNAL_SUFFIXES = listOf(".svc", ".svc.cluster.local")

    fun refusalOf(baseUrl: String): WorkAnswer.Refused? {
        val uri = parse(baseUrl) ?: return invalid()
        refusedPartOf(uri)?.let { return it }
        val host = uri.host.removePrefix("[").removeSuffix("]").lowercase()
        return when (uri.scheme.lowercase()) {
            "https" -> null
            "http" -> if (isAllowedForHttp(host)) null else refusedHttp(host)
            else -> refusedScheme(uri.scheme)
        }
    }

    private fun refusedPartOf(uri: URI): WorkAnswer.Refused? =
        when {
            uri.rawUserInfo != null -> refusedPart("user part")
            uri.rawQuery != null -> refusedPart("query")
            uri.rawFragment != null -> refusedPart("fragment")
            else -> null
        }

    private fun parse(baseUrl: String): URI? {
        val uri =
            try {
                URI.create(baseUrl)
            } catch (failure: IllegalArgumentException) {
                return null
            }
        return uri.takeIf { !it.scheme.isNullOrBlank() && !it.host.isNullOrBlank() }
    }

    private fun isAllowedForHttp(host: String): Boolean =
        host in LOOPBACK_HOSTS || CLUSTER_INTERNAL_SUFFIXES.any { host.endsWith(it) }

    private fun invalid() =
        WorkAnswer.Refused(
            code = "work-base-url-invalid",
            message = "The base URL of agent-runtime is not a URL with a scheme and a host, so Lanes makes no call.",
            next = "Set $PROPERTY to a full https URL, such as https://agent-runtime.kore.svc, then restart the service and send the call again.",
        )

    private fun refusedPart(part: String) =
        WorkAnswer.Refused(
            code = "work-base-url-invalid",
            message = "The base URL of agent-runtime has a $part, which Lanes refuses because the bearer token goes along with each call. The value of the $part is not shown here, so Lanes makes no call.",
            next = "Set $PROPERTY to a URL with only a scheme, a host and an optional port, such as https://agent-runtime.kore.svc, then restart the service and send the call again.",
        )

    private fun refusedHttp(host: String) =
        WorkAnswer.Refused(
            code = "work-base-url-not-https",
            message = "The base URL of agent-runtime uses http for host $host, which is not localhost, 127.0.0.1, ::1, or a name that ends in .svc or .svc.cluster.local. The bearer token goes along with each call, so Lanes makes no call.",
            next = "Set $PROPERTY to an https URL. Use http only for localhost, 127.0.0.1, ::1, or a name that ends in .svc or .svc.cluster.local. Then restart the service and send the call again.",
        )

    private fun refusedScheme(scheme: String) =
        WorkAnswer.Refused(
            code = "work-base-url-not-https",
            message = "The base URL of agent-runtime uses the scheme $scheme, and Lanes allows only https. The bearer token goes along with each call, so Lanes makes no call.",
            next = "Set $PROPERTY to an https URL, then restart the service and send the call again.",
        )
}
