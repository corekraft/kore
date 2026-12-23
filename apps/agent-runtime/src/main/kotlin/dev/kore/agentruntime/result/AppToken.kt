package dev.kore.agentruntime.result

import tools.jackson.databind.json.JsonMapper
import java.nio.file.Path
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import kotlin.io.path.exists
import kotlin.io.path.readText

data class GitHubApp(
    val appId: String,
    val installationId: String,
    val holdingRepository: String,
)

class AppKeyMissing(message: String) : RuntimeException(message)

class AppToken(
    private val keyFile: Path,
    private val app: GitHubApp,
    private val connect: (bearer: String) -> GitHubTransport,
    private val clock: Clock,
    private val namespaceFile: Path,
) {
    private var kept: Pair<String, Instant>? = null

    fun requireKey() {
        key()
    }

    @Synchronized
    fun current(): String {
        val now = clock.instant()
        kept?.let { (token, until) -> if (now < until) return token }
        return mint().also { kept = it to now.plus(KEPT) }
    }

    fun mint(): String {
        val request =
            mapOf(
                "repositories" to listOf(app.holdingRepository),
                "permissions" to mapOf("contents" to "write"),
            )
        val response =
            connect(signedRequest(key()))
                .send("POST", "/app/installations/${app.installationId}/access_tokens", mapper.writeValueAsBytes(request))
        if (response.status != CREATED) {
            throw HoldingWriteFailed(
                "GitHub answered ${response.status} to the request for an installation token, so no result goes " +
                    "to the holding repository. Check the App id, the installation id and the key, " +
                    "then send the call again.",
            )
        }
        return mapper.readTree(response.body).path("token").asString()
    }

    private fun key(): PrivateKey {
        if (!keyFile.exists()) throw missing("is not mounted")
        return try {
            KeyFactory.getInstance("RSA").generatePrivate(PKCS8EncodedKeySpec(pkcs8(keyFile.readText())))
        } catch (_: GeneralSecurityException) {
            throw missing("holds no private key")
        } catch (_: IllegalArgumentException) {
            throw missing("holds no private key")
        }
    }

    private fun missing(state: String) =
        AppKeyMissing(
            "blocked: the key of the GitHub App is missing: $SECRET in ${namespace()}, data key private-key.pem, " +
                "$state, so no result goes to the holding repository; ask the owner to enter the key, " +
                "then send the call again",
        )

    private fun namespace(): String =
        if (namespaceFile.exists()) "namespace ${namespaceFile.readText().trim()}" else "the namespace of the service"

    private fun pkcs8(pem: String): ByteArray {
        val der = Base64.getMimeDecoder().decode(pem.lines().filterNot { it.startsWith("-----") }.joinToString("\n"))
        if (!pem.contains("BEGIN RSA ")) return der
        return tagged(SEQUENCE, RSA_VERSION_AND_ALGORITHM + tagged(OCTET_STRING, der))
    }

    private fun tagged(
        tag: Int,
        content: ByteArray,
    ): ByteArray {
        val size = content.size
        val length =
            if (size < LONG_FORM) {
                byteArrayOf(size.toByte())
            } else {
                val bytes = generateSequence(size) { it shr Byte.SIZE_BITS }.takeWhile { it > 0 }.toList().reversed()
                byteArrayOf((LONG_FORM + bytes.size).toByte()) + bytes.map { it.toByte() }.toByteArray()
            }
        return byteArrayOf(tag.toByte()) + length + content
    }

    private fun signedRequest(key: PrivateKey): String {
        val now = clock.instant()
        val header = encoded(mapOf("alg" to "RS256", "typ" to "JWT"))
        val claims =
            encoded(
                mapOf(
                    "iat" to now.minus(CLOCK_DRIFT).epochSecond,
                    "exp" to now.plus(LIFETIME).epochSecond,
                    "iss" to app.appId,
                ),
            )
        val signature = Signature.getInstance("SHA256withRSA")
        signature.initSign(key)
        signature.update("$header.$claims".toByteArray())
        return "$header.$claims.${base64Url.encodeToString(signature.sign())}"
    }

    private fun encoded(part: Map<String, Any>): String = base64Url.encodeToString(mapper.writeValueAsBytes(part))

    private companion object {
        const val SECRET = "the Secret agent-runtime-github-app"
        const val CREATED = 201
        const val SEQUENCE = 0x30
        const val OCTET_STRING = 0x04
        const val LONG_FORM = 0x80
        val CLOCK_DRIFT: Duration = Duration.ofSeconds(60)
        val LIFETIME: Duration = Duration.ofMinutes(9)
        val KEPT: Duration = Duration.ofMinutes(45)
        val RSA_VERSION_AND_ALGORITHM =
            "020100300d06092a864886f70d0101010500".chunked(2).map { it.toInt(16).toByte() }.toByteArray()
        val base64Url: Base64.Encoder = Base64.getUrlEncoder().withoutPadding()
        val mapper: JsonMapper = JsonMapper.builder().build()
    }
}
