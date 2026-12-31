package dev.kore.credentialprovider

import java.io.IOException
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path

data class GrantsSettings(val url: URI, val tokenFile: Path?, val caFile: Path? = null) {
    fun workerGrants(): WorkerGrants = GrantsWorkerGrants(
        baseUrl = url,
        bearerToken = { tokenFile?.let(::readToken) },
        http = grantsHttpClient(caFile, url.host),
        caFile = caFile,
    )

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

        private const val EXAMPLE = "https://credential-grants.kore-credential-provider.svc:8080"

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
            return GrantsSettings(
                url,
                env[TOKEN_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) },
                env[CA_FILE]?.takeIf { it.isNotBlank() }?.let { Path.of(it) },
            )
        }
    }
}
