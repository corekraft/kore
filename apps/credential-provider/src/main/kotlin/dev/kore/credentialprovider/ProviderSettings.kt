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
    val grants: GrantsSettings?,
    val openBao: OpenBaoSettings?,
) {
    companion object {
        const val ENABLED = "KORE_CREDENTIAL_PROVIDER_ENABLED"
        const val PORT = "KORE_CREDENTIAL_PROVIDER_PORT"
        const val TLS_BUNDLE = "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE"
        const val CLIENT_CA = "KORE_CREDENTIAL_PROVIDER_CLIENT_CA"
        const val CLIENT_SPIFFE_ID = "KORE_CREDENTIAL_PROVIDER_CLIENT_SPIFFE_ID"
        const val ATESPACE = "KORE_CREDENTIAL_PROVIDER_ATESPACE"
        const val OPENBAO_ADDRESS = "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS"
        const val OPENBAO_ALLOW_HTTP = "KORE_CREDENTIAL_PROVIDER_OPENBAO_ALLOW_HTTP"
        const val OPENBAO_CA_FILE = "KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE"
        const val OPENBAO_AUTH_MOUNT = "KORE_CREDENTIAL_PROVIDER_OPENBAO_AUTH_MOUNT"
        const val OPENBAO_ROLE = "KORE_CREDENTIAL_PROVIDER_OPENBAO_ROLE"
        const val OPENBAO_TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE"
        const val OPENBAO_KV_MOUNT = "KORE_CREDENTIAL_PROVIDER_OPENBAO_KV_MOUNT"
        const val OPENBAO_PATH_PREFIX = "KORE_CREDENTIAL_PROVIDER_OPENBAO_PATH_PREFIX"
        const val OPENBAO_TIMEOUT_SECONDS = "KORE_CREDENTIAL_PROVIDER_OPENBAO_TIMEOUT_SECONDS"

        private const val OPENBAO_EXAMPLE = "https://openbao.kore-credential-provider.svc:8200"
        private const val MAX_OPENBAO_TIMEOUT_SECONDS = 3L
        private const val DEFAULT_PORT = 8443
        private const val DEFAULT_CLIENT_SPIFFE_ID = "spiffe://cluster.local/ns/ate-system/sa/atenet-egress"

        fun from(
            env: Map<String, String>,
            serviceAccountDirs: List<Path> = OpenBaoSecretStore.SERVICE_ACCOUNT_DIRS,
        ): ProviderSettings {
            val enabled = when (val value = env[ENABLED] ?: "false") {
                "true" -> true
                "false" -> false
                else -> throw IllegalArgumentException("$ENABLED is \"$value\". Set it to true or false.")
            }
            if (enabled) requireSet(env)
            return ProviderSettings(
                enabled = enabled,
                port = env[PORT]?.let(::portOf) ?: DEFAULT_PORT,
                bundlePath = env[TLS_BUNDLE]?.let { Path.of(it) },
                clientCaPath = env[CLIENT_CA]?.let { Path.of(it) },
                clientSpiffeId = env[CLIENT_SPIFFE_ID] ?: DEFAULT_CLIENT_SPIFFE_ID,
                atespace = env[ATESPACE].orEmpty(),
                grants = if (enabled) GrantsSettings.from(env, serviceAccountDirs) else null,
                openBao = if (enabled) openBaoOf(env, serviceAccountDirs) else null,
            )
        }

        private val REQUIRED_WHEN_ON = mapOf(
            TLS_BUNDLE to "a PEM file that holds the server certificate and its key, such as /run/servicedns/credential-bundle.pem",
            CLIENT_CA to "a PEM file of the CA that signs client certificates, such as /run/podidentity/trust-bundle.pem",
            ATESPACE to "the name of this Agent Substrate install, such as ate-demo-sandbox",
            OPENBAO_ADDRESS to "the address of OpenBao, such as $OPENBAO_EXAMPLE",
            OPENBAO_TOKEN_FILE to "a file that holds a projected token with the audience openbao, such as /var/run/secrets/openbao/token",
        )

        private fun requireSet(env: Map<String, String>) {
            for ((name, whatItHolds) in REQUIRED_WHEN_ON) {
                require(!env[name].isNullOrBlank()) {
                    "$name is not set, and the credential provider is on. Set $name to $whatItHolds."
                }
            }
        }

        private fun portOf(text: String): Int {
            val port = text.toIntOrNull()
            require(port != null && port in 1..65535) {
                "$PORT is \"$text\". Set it to a port number from 1 to 65535."
            }
            return port
        }

        private fun timeoutSecondsOf(text: String): Long {
            val seconds = text.toLongOrNull()
            require(seconds != null && seconds in 1L..MAX_OPENBAO_TIMEOUT_SECONDS) {
                "$OPENBAO_TIMEOUT_SECONDS is \"$text\". Set it to a whole number of seconds from 1 to $MAX_OPENBAO_TIMEOUT_SECONDS, " +
                    "which is below the 3.5-second limit of one fetch."
            }
            return seconds
        }

        private fun openBaoAddressOf(text: String, allowHttp: Boolean): URI {
            val address = try {
                URI.create(text)
            } catch (malformed: IllegalArgumentException) {
                throw IllegalArgumentException("$OPENBAO_ADDRESS is not an address that parses. Set it to the address of OpenBao, such as $OPENBAO_EXAMPLE.")
            }
            require(address.scheme in setOf("http", "https") && address.host != null) {
                "$OPENBAO_ADDRESS has no http or https scheme and host. Set it to the address of OpenBao, such as $OPENBAO_EXAMPLE."
            }
            require(address.rawUserInfo == null) {
                "$OPENBAO_ADDRESS holds user information before the host. Set it to the address of OpenBao with no user part, such as $OPENBAO_EXAMPLE."
            }
            require(address.scheme == "https" || allowHttp) {
                "$OPENBAO_ADDRESS is plain http, so the token would cross the network unencrypted. " +
                    "Set it to an https address, or set $OPENBAO_ALLOW_HTTP to true to choose plain http on purpose."
            }
            return address
        }

        private fun openBaoOf(env: Map<String, String>, serviceAccountDirs: List<Path>): OpenBaoSettings {
            val tokenFile = Path.of(env.getValue(OPENBAO_TOKEN_FILE))
            requireNotServiceAccountToken(
                OPENBAO_TOKEN_FILE,
                tokenFile,
                "Mount a projected token with the audience openbao, and set $OPENBAO_TOKEN_FILE to its path.",
                serviceAccountDirs,
            )
            return OpenBaoSettings(
                address = openBaoAddressOf(env.getValue(OPENBAO_ADDRESS), allowHttp = env[OPENBAO_ALLOW_HTTP] == "true"),
                caFile = env[OPENBAO_CA_FILE]?.let { Path.of(it) },
                authMount = env[OPENBAO_AUTH_MOUNT] ?: "kubernetes",
                role = env[OPENBAO_ROLE] ?: "kore-credential-provider",
                tokenFile = tokenFile,
                kvMount = env[OPENBAO_KV_MOUNT] ?: "secret",
                pathPrefix = env[OPENBAO_PATH_PREFIX] ?: "kore-workers",
                timeout = Duration.ofSeconds(env[OPENBAO_TIMEOUT_SECONDS]?.let(::timeoutSecondsOf) ?: 3L),
            )
        }
    }
}
