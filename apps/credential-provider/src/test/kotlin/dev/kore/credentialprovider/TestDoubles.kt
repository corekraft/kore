package dev.kore.credentialprovider

import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.KeyStore
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

internal const val ATESPACE = "atespace-one"
internal const val URI = "ate-secret://kore/acme/payments"
internal val NOW: Instant = Instant.parse("2026-12-22T10:00:00Z")

internal fun actorOf(sandboxId: String) = "spiffe://substrate-actor.local/actor/$ATESPACE/sandbox-$sandboxId"

internal fun identity(
    sandboxId: String,
    suborg: String = "acme",
    secretNames: Set<String> = setOf("payments"),
    endsAt: Instant = NOW.plusSeconds(3600),
    state: IdentityState = IdentityState.ACTIVE,
) = WorkerIdentity(
    workerIdentityId = "worker-$sandboxId",
    suborg = suborg,
    secretNames = secretNames,
    endsAt = endsAt,
    state = state,
)

internal fun freshSecret(): String = "made-up-${UUID.randomUUID()}"

internal class FakeGrants(vararg identities: Pair<String, WorkerIdentity>) : WorkerGrants {
    val identities = mutableMapOf(*identities)
    var failure: RuntimeException? = null

    val asked = mutableListOf<String>()

    override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity? {
        asked += sandboxId
        failure?.let { throw it }
        return identities[sandboxId]
    }

    fun revoke(sandboxId: String) {
        identities[sandboxId] = identities.getValue(sandboxId).copy(state = IdentityState.REVOKED)
    }
}

internal class FakeStore(private val values: Map<Pair<String, String>, ByteArray> = emptyMap()) : SecretStore {
    val reads = mutableListOf<Pair<String, String>>()
    var failure: RuntimeException? = null

    override fun read(suborg: String, grantName: String, deadline: Deadline): ByteArray? {
        reads += suborg to grantName
        failure?.let { throw it }
        return values[suborg to grantName]
    }
}

internal fun storeHolding(secret: String) = FakeStore(mapOf(("acme" to "payments") to secret.toByteArray()))

internal fun providerOver(
    grants: WorkerGrants,
    store: SecretStore,
    lines: MutableList<String>,
    now: Instant = NOW,
) = CredentialProvider(grants, store, ATESPACE, Clock.fixed(now, ZoneOffset.UTC)) { lines.add(it) }

internal class HttpsStandIn(
    bundle: Path,
    bind: InetSocketAddress = InetSocketAddress("127.0.0.1", 0),
    body: String = "",
) : AutoCloseable {
    private val server = HttpsServer.create(bind, 0)
    val port: Int
        get() = server.address.port

    init {
        val blocks = pemBlocks(Files.readString(bundle))
        val certificate = certificateOf(blocks.single { it.first == "CERTIFICATE" }.second)
        val key = KeyFactory.getInstance("EC")
            .generatePrivate(PKCS8EncodedKeySpec(blocks.single { it.first == "PRIVATE KEY" }.second))
        val keys = KeyStore.getInstance("PKCS12").apply {
            load(null, null)
            setKeyEntry("server", key, CharArray(0), arrayOf(certificate))
        }
        val factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
            .apply { init(keys, CharArray(0)) }
        val context = SSLContext.getInstance("TLS").apply { init(factory.keyManagers, null, null) }
        server.httpsConfigurator = HttpsConfigurator(context)
        val bytes = body.toByteArray(StandardCharsets.UTF_8)
        server.createContext("/") { exchange ->
            exchange.sendResponseHeaders(200, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
            exchange.close()
        }
        server.start()
    }

    override fun close() {
        server.stop(0)
    }
}
