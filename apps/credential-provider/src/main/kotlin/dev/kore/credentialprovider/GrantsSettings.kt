package dev.kore.credentialprovider

import java.io.IOException
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock

data class GrantsSettings(
    val url: URI,
    val tokenFile: Path?,
    val caFile: Path? = null,
    val tokenEndpoint: URI? = null,
    val clientId: String? = null,
    val serviceAccountTokenFile: Path? = null,
    val tokenCaFile: Path? = null,
) {
    fun workerGrants(
        clock: Clock = Clock.systemUTC(),
        writeLine: (String) -> Unit = { line -> println(line) },
    ): WorkerGrants {
        val endpoint = tokenEndpoint
        val client = clientId
        val assertionFile = serviceAccountTokenFile
        val exchangeOn = endpoint != null && client != null && assertionFile != null
        val http = grantsHttpClient(caFile, GrantsCa.GRANTS, writeLine)
        val exchange: GrantsTokenExchange? = if (exchangeOn) {
            GrantsTokenExchange(
                tokenEndpoint = endpoint,
                clientId = client,
                serviceAccountTokenFile = assertionFile,
                tokenCaFile = tokenCaFile,
                http = grantsHttpClient(tokenCaFile, GrantsCa.REALM, writeLine),
                clock = clock,
            )
        } else {
            null
        }
        val bearer: (Deadline) -> String? = if (exchange != null) {
            val source: (Deadline) -> String? = { deadline -> exchange.accessToken(deadline) }
            source
        } else {
            { _ -> tokenFile?.let(::readToken) }
        }
        return GrantsWorkerGrants(
            baseUrl = url,
            bearerToken = bearer,
            http = http,
            caFile = caFile,
            tokenRejectedFix = if (exchangeOn) {
                "Check that ${CLIENT_ID} has the audience grants and that Grants accepts its access token at ${URL}, then retry the fetch."
            } else {
                null
            },
            invalidTokenFix = if (exchangeOn) {
                "Check that $TOKEN_ENDPOINT answers an access token that fits a bearer header, then retry the fetch."
            } else {
                null
            },
            invalidateToken = { if (exchange != null) exchange.invalidate() },
        )
    }

    private fun readToken(path: Path): String =
        try {
            Files.readString(path).trim()
        } catch (unreadable: IOException) {
            throw GrantsFailure(
                "the token file of Grants could not be read",
                "Set $TOKEN_FILE to a readable file that holds the token, then retry the fetch.",
            )
        }

    companion object {
        const val URL = "KORE_CREDENTIAL_PROVIDER_GRANTS_URL"
        const val TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE"
        const val CA_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE"
        const val TOKEN_CA_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_CA_FILE"
        const val TOKEN_ENDPOINT = "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"
        const val CLIENT_ID = "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID"
        const val SERVICE_ACCOUNT_TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE"

        private const val EXAMPLE = "https://credential-grants.kore-credential-provider.svc:8080"
        private const val TOKEN_EXAMPLE =
            "https://keycloak.platform.kore.internal/realms/platform/protocol/openid-connect/token"

        fun from(
            env: Map<String, String>,
            serviceAccountDirs: List<Path> = OpenBaoSecretStore.SERVICE_ACCOUNT_DIRS,
        ): GrantsSettings {
            val text = env[URL]
            require(!text.isNullOrBlank()) {
                "$URL is not set. Set it to the address of Grants, such as $EXAMPLE."
            }
            val url = try {
                URI.create(text)
            } catch (malformed: IllegalArgumentException) {
                throw IllegalArgumentException("$URL is not an address that parses. Set it to the address of Grants, such as $EXAMPLE.")
            }
            require(url.scheme in setOf("http", "https") && url.host != null) {
                "$URL has no http or https scheme and host. Set it to the address of Grants, such as $EXAMPLE."
            }
            require(url.rawUserInfo == null) {
                "$URL holds user information before the host. Set it to the address of Grants with no user part, such as $EXAMPLE."
            }
            require(url.scheme == "https") {
                "$URL is plain http, so the token would cross the network unencrypted. Set it to an https address, such as $EXAMPLE."
            }
            val tokenFile = env[TOKEN_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) }
            val endpointText = env[TOKEN_ENDPOINT]?.takeIf { it.isNotBlank() }
            val client = env[CLIENT_ID]?.takeIf { it.isNotBlank() }
            val assertionFile = env[SERVICE_ACCOUNT_TOKEN_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) }
            assertionFile?.let {
                requireNotServiceAccountToken(
                    SERVICE_ACCOUNT_TOKEN_FILE,
                    it,
                    "Mount a projected token with the audience of the realm token endpoint, and set $SERVICE_ACCOUNT_TOKEN_FILE to its path.",
                    serviceAccountDirs,
                )
            }
            val exchangeOn = endpointText != null || client != null || assertionFile != null
            require(!(tokenFile != null && exchangeOn)) {
                "$TOKEN_FILE and the token exchange settings ($TOKEN_ENDPOINT, $CLIENT_ID, $SERVICE_ACCOUNT_TOKEN_FILE) are both set, so Grants has two sources of a token. " +
                    "Set only $TOKEN_FILE or only the token exchange settings of Grants, then retry the start."
            }
            val endpoint = if (exchangeOn) {
                requireNotNull(endpointText) {
                    "$TOKEN_ENDPOINT is not set, and the token exchange of Grants is on. Set it to the https token endpoint of the realm, such as $TOKEN_EXAMPLE."
                }
                requireNotNull(client) {
                    "$CLIENT_ID is not set, and the token exchange of Grants is on. Set it to the client id of the credential provider in the realm, such as spiffe://cluster.local/ns/kore-credential-provider/sa/credential-provider."
                }
                requireNotNull(assertionFile) {
                    "$SERVICE_ACCOUNT_TOKEN_FILE is not set, and the token exchange of Grants is on. Set it to a readable file that holds the projected ServiceAccount token, such as /run/keycloak.token/token."
                }
                tokenEndpointOf(endpointText)
            } else {
                null
            }
            return GrantsSettings(
                url,
                tokenFile,
                env[CA_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) },
                endpoint,
                client,
                assertionFile,
                env[TOKEN_CA_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) },
            )
        }

        private fun tokenEndpointOf(text: String): URI {
            val address = try {
                URI.create(text)
            } catch (malformed: IllegalArgumentException) {
                throw IllegalArgumentException(
                    "$TOKEN_ENDPOINT is not an address that parses. Set it to the https token endpoint of the realm, such as $TOKEN_EXAMPLE.",
                )
            }
            require(address.scheme in setOf("http", "https") && address.host != null) {
                "$TOKEN_ENDPOINT has no https scheme and host. Set it to the https token endpoint of the realm, such as $TOKEN_EXAMPLE."
            }
            require(address.rawUserInfo == null) {
                "$TOKEN_ENDPOINT holds user information before the host. Set it to the token endpoint of the realm with no user part, such as $TOKEN_EXAMPLE."
            }
            require(address.scheme == "https") {
                "$TOKEN_ENDPOINT is plain http, so the client assertion would cross the network unencrypted. Set it to an https address, such as $TOKEN_EXAMPLE."
            }
            return address
        }
    }
}

internal enum class GrantsCa(
    val setting: String,
    val purpose: String,
    val holds: String,
    private val signs: String,
    private val host: String,
) {
    GRANTS(
        setting = GrantsSettings.CA_FILE,
        purpose = "Grants CA",
        holds = "a PEM file of the CA that signs the certificates of Grants",
        signs = "the certificates of Grants",
        host = GrantsSettings.URL,
    ),
    REALM(
        setting = GrantsSettings.TOKEN_CA_FILE,
        purpose = "realm token CA",
        holds = "a PEM file of the CA that signs the certificate of the realm token endpoint",
        signs = "the certificate of the realm token endpoint",
        host = GrantsSettings.TOKEN_ENDPOINT,
    );

    fun tlsFix(caFile: Path?): String =
        if (caFile == null) {
            "Check that the certificate names the host of $host and has not expired. " +
                "For a private CA, set $setting to $holds, start the provider again, then retry the fetch."
        } else {
            "Check that the file in $setting holds the CA that signs $signs, " +
                "that the certificate names the host of $host, and that it has not expired."
        }
}
