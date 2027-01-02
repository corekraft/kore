package dev.kore.lanes.work

import java.net.URI

internal object AgentRuntimeBaseUrl {
    private val LOOPBACK_HOSTS = setOf("localhost", "127.0.0.1", "::1")
    private val CLUSTER_INTERNAL_SUFFIXES = listOf(".svc", ".svc.cluster.local")

    fun refusalOf(baseUrl: String): WorkAnswer.Refused? {
        val uri = parse(baseUrl) ?: return invalid()
        val host = uri.host.removePrefix("[").removeSuffix("]").lowercase()
        return when (uri.scheme.lowercase()) {
            "https" -> null
            "http" -> if (isAllowedForHttp(host)) null else refusedHttp(host)
            else -> refusedScheme(uri.scheme)
        }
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
            message = "The setting lanes.agent-runtime.base-url is not a URL with a scheme and a host, so Lanes makes no call.",
            next = "Set lanes.agent-runtime.base-url to a full https URL, such as https://agent-runtime.kore.svc, then send the call again.",
        )

    private fun refusedHttp(host: String) =
        WorkAnswer.Refused(
            code = "work-base-url-not-https",
            message = "The setting lanes.agent-runtime.base-url uses http for host $host, which is not localhost, 127.0.0.1, ::1, or a name that ends in .svc or .svc.cluster.local. The bearer token goes along with each call, so Lanes makes no call.",
            next = "Set lanes.agent-runtime.base-url to an https URL. Use http only for localhost, 127.0.0.1, ::1, or a name that ends in .svc or .svc.cluster.local. Then send the call again.",
        )

    private fun refusedScheme(scheme: String) =
        WorkAnswer.Refused(
            code = "work-base-url-not-https",
            message = "The setting lanes.agent-runtime.base-url uses the scheme $scheme, and Lanes allows only https. The bearer token goes along with each call, so Lanes makes no call.",
            next = "Set lanes.agent-runtime.base-url to an https URL, then send the call again.",
        )
}
