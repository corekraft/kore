package dev.kore.credentialprovider

import java.net.URI
import java.nio.file.Path

data class ProviderSettings(
    val enabled: Boolean,
    val port: Int,
    val bundlePath: Path?,
    val clientCaPath: Path?,
    val clientSpiffeId: String,
    val atespace: String,
    val grantsUrl: URI?,
    val grantsTokenFile: Path?,
) {
    companion object {
        const val ENABLED = "KORE_CREDENTIAL_PROVIDER_ENABLED"
        const val PORT = "KORE_CREDENTIAL_PROVIDER_PORT"
        const val TLS_BUNDLE = "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE"
        const val CLIENT_CA = "KORE_CREDENTIAL_PROVIDER_CLIENT_CA"
        const val CLIENT_SPIFFE_ID = "KORE_CREDENTIAL_PROVIDER_CLIENT_SPIFFE_ID"
        const val ATESPACE = "KORE_CREDENTIAL_PROVIDER_ATESPACE"
        const val GRANTS_URL = "KORE_CREDENTIAL_PROVIDER_GRANTS_URL"
        const val GRANTS_TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE"

        private const val DEFAULT_PORT = 8443
        private const val DEFAULT_CLIENT_SPIFFE_ID = "spiffe://cluster.local/ns/ate-system/sa/atenet-egress"

        fun from(env: Map<String, String>): ProviderSettings {
            val enabled = when (val value = env[ENABLED] ?: "false") {
                "true" -> true
                "false" -> false
                else -> throw IllegalArgumentException("$ENABLED is \"$value\". Set it to true or false.")
            }
            val settings = ProviderSettings(
                enabled = enabled,
                port = env[PORT]?.let { it.toIntOrNull() ?: throw IllegalArgumentException("$PORT is \"$it\". Set it to a port number.") }
                    ?: DEFAULT_PORT,
                bundlePath = env[TLS_BUNDLE]?.let { Path.of(it) },
                clientCaPath = env[CLIENT_CA]?.let { Path.of(it) },
                clientSpiffeId = env[CLIENT_SPIFFE_ID] ?: DEFAULT_CLIENT_SPIFFE_ID,
                atespace = env[ATESPACE].orEmpty(),
                grantsUrl = env[GRANTS_URL]?.let { URI.create(it) },
                grantsTokenFile = env[GRANTS_TOKEN_FILE]?.let { Path.of(it) },
            )
            if (enabled) settings.requireSet(env)
            return settings
        }

        private fun ProviderSettings.requireSet(env: Map<String, String>) {
            for (name in listOf(TLS_BUNDLE, CLIENT_CA, ATESPACE, GRANTS_URL)) {
                require(!env[name].isNullOrBlank()) {
                    "$name is not set, and the credential provider is on. Set $name to its value."
                }
            }
        }
    }
}
