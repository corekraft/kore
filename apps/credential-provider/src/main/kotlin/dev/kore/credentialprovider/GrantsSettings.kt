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
) {
    fun workerGrants(clock: Clock = Clock.systemUTC()): WorkerGrants {
        val endpoint = tokenEndpoint
        val client = clientId
        val assertionFile = serviceAccountTokenFile
        val exchangeOn = endpoint != null && client != null && assertionFile != null
        val bearer: (Deadline) -> String? = if (exchangeOn) {
            val exchange = GrantsTokenExchange(
                tokenEndpoint = endpoint,
                clientId = client,
                serviceAccountTokenFile = assertionFile,
                caFile = caFile,
                http = tokenEndpointHttpClient(caFile, endpoint.host),
                clock = clock,
            )
            val source: (Deadline) -> String? = { deadline -> exchange.accessToken(deadline) }
            source
        } else {
            { _ -> tokenFile?.let(::readToken) }
        }
        return GrantsWorkerGrants(
            baseUrl = url,
            bearerToken = bearer,
            http = grantsHttpClient(caFile),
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
        const val TOKEN_ENDPOINT = "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"
        const val CLIENT_ID = "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID"
        const val SERVICE_ACCOUNT_TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE"

        private const val EXAMPLE = "https://credential-grants.kore-credential-provider.svc:8080"
        private const val TOKEN_EXAMPLE =
            "https://keycloak.kore-identity.svc:8443/realms/platform/protocol/openid-connect/token"

        fun from(env: Map<String, String>): GrantsSettings {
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
            val endpointText = env[TOKEN_ENDPOINT]?.takeIf { it.isNotBlank() }
            val client = env[CLIENT_ID]?.takeIf { it.isNotBlank() }
            val assertionFile = env[SERVICE_ACCOUNT_TOKEN_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) }
            val exchangeOn = endpointText != null || client != null || assertionFile != null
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
                env[TOKEN_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) },
                env[CA_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) },
                endpoint,
                client,
                assertionFile,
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
