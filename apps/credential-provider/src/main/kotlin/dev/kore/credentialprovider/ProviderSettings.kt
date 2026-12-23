package dev.kore.credentialprovider

import java.net.URI
import java.nio.file.Path
import java.time.Duration

data class ProviderSettings(
    val enabled: Boolean,
    val port: Int,
    val bundlePath: Path?,
    val clientCaPath: Path?,
    val clientSpiffeId: String,
    val atespace: String,
    val grantsUrl: URI?,
    val grantsTokenFile: Path?,
    val openBao: OpenBaoSettings?,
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
        const val OPENBAO_ADDRESS = "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS"
        const val OPENBAO_CA_FILE = "KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE"
        const val OPENBAO_AUTH_MOUNT = "KORE_CREDENTIAL_PROVIDER_OPENBAO_AUTH_MOUNT"
        const val OPENBAO_ROLE = "KORE_CREDENTIAL_PROVIDER_OPENBAO_ROLE"
        const val OPENBAO_TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE"
        const val OPENBAO_KV_MOUNT = "KORE_CREDENTIAL_PROVIDER_OPENBAO_KV_MOUNT"
        const val OPENBAO_PATH_PREFIX = "KORE_CREDENTIAL_PROVIDER_OPENBAO_PATH_PREFIX"
        const val OPENBAO_TIMEOUT_SECONDS = "KORE_CREDENTIAL_PROVIDER_OPENBAO_TIMEOUT_SECONDS"

        private const val DEFAULT_PORT = 8443
        private const val DEFAULT_CLIENT_SPIFFE_ID = "spiffe://cluster.local/ns/ate-system/sa/atenet-egress"
        private const val DEFAULT_SERVICE_ACCOUNT_TOKEN = "/var/run/secrets/kubernetes.io/serviceaccount/token"

        fun from(env: Map<String, String>): ProviderSettings {
            val enabled = when (val value = env[ENABLED] ?: "false") {
                "true" -> true
                "false" -> false
                else -> throw IllegalArgumentException("$ENABLED is \"$value\". Set it to true or false.")
            }
            if (enabled) requireSet(env)
            return ProviderSettings(
                enabled = enabled,
                port = env[PORT]?.let { it.toIntOrNull() ?: throw IllegalArgumentException("$PORT is \"$it\". Set it to a port number.") }
                    ?: DEFAULT_PORT,
                bundlePath = env[TLS_BUNDLE]?.let { Path.of(it) },
                clientCaPath = env[CLIENT_CA]?.let { Path.of(it) },
                clientSpiffeId = env[CLIENT_SPIFFE_ID] ?: DEFAULT_CLIENT_SPIFFE_ID,
                atespace = env[ATESPACE].orEmpty(),
                grantsUrl = env[GRANTS_URL]?.let { URI.create(it) },
                grantsTokenFile = env[GRANTS_TOKEN_FILE]?.let { Path.of(it) },
                openBao = if (enabled) openBaoOf(env) else null,
            )
        }

        private fun requireSet(env: Map<String, String>) {
            for (name in listOf(TLS_BUNDLE, CLIENT_CA, ATESPACE, GRANTS_URL, OPENBAO_ADDRESS, OPENBAO_TOKEN_FILE)) {
                require(!env[name].isNullOrBlank()) {
                    "$name is not set, and the credential provider is on. Set $name to its value."
                }
            }
        }

        private fun openBaoOf(env: Map<String, String>): OpenBaoSettings {
            val tokenFile = Path.of(env.getValue(OPENBAO_TOKEN_FILE))
            require(tokenFile.toString() != DEFAULT_SERVICE_ACCOUNT_TOKEN) {
                "$OPENBAO_TOKEN_FILE is the default ServiceAccount token, which also works against the Kubernetes API. " +
                    "Mount a projected token with the audience openbao, and set $OPENBAO_TOKEN_FILE to its path."
            }
            return OpenBaoSettings(
                address = URI.create(env.getValue(OPENBAO_ADDRESS)),
                caFile = env[OPENBAO_CA_FILE]?.let { Path.of(it) },
                authMount = env[OPENBAO_AUTH_MOUNT] ?: "kubernetes",
                role = env[OPENBAO_ROLE] ?: "kore-credential-provider",
                tokenFile = tokenFile,
                kvMount = env[OPENBAO_KV_MOUNT] ?: "secret",
                pathPrefix = env[OPENBAO_PATH_PREFIX] ?: "kore-workers",
                timeout = Duration.ofSeconds(
                    env[OPENBAO_TIMEOUT_SECONDS]?.let { it.toLongOrNull() ?: throw IllegalArgumentException("$OPENBAO_TIMEOUT_SECONDS is \"$it\". Set it to a number of seconds.") }
                        ?: 3L,
                ),
            )
        }
    }
}
