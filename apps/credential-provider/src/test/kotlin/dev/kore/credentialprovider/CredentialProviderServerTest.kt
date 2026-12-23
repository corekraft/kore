package dev.kore.credentialprovider

import io.grpc.ManagedChannel
import io.grpc.Status
import io.grpc.StatusRuntimeException
import io.grpc.netty.GrpcSslContexts
import io.grpc.netty.NettyChannelBuilder
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import substrate.credprovider.v1.CredentialProviderGrpc
import substrate.credprovider.v1.FetchSecretRequest
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.security.PrivateKey
import java.security.cert.X509Certificate

class CredentialProviderServerTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `refuses a client with a different SPIFFE identity`() {
        val pki = TestPki(dir)
        val wrong = pki.clientCredentials("spiffe://cluster.local/ns/other/sa/other")

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(freshSecret()), wrong) {
                it.fetchSecret(request("alpha"))
            }
        }

        assertEquals(Status.Code.PERMISSION_DENIED, error.status.code)
    }

    @Test
    fun `refuses a client with no certificate`() {
        val pki = TestPki(dir)

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(freshSecret()), null) {
                it.fetchSecret(request("alpha"))
            }
        }

        assertNotEquals(Status.Code.OK, error.status.code)
    }

    @Test
    fun `gives PERMISSION_DENIED to a refused fetch`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants(), storeHolding(freshSecret()), right) { it.fetchSecret(request("alpha")) }
        }

        assertEquals(Status.Code.PERMISSION_DENIED, error.status.code)
        assertFalse(error.status.description.orEmpty().contains("sandbox"))
    }

    @Test
    fun `gives UNAVAILABLE with no message to a provider fault`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val grants = FakeGrants().apply { failure = IllegalStateException("grants is down") }

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, grants, storeHolding(freshSecret()), right) { it.fetchSecret(request("alpha")) }
        }

        assertEquals(Status.Code.UNAVAILABLE, error.status.code)
        assertNull(error.status.description)
    }

    @Test
    fun `answers the value to a client with the right identity`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val secret = freshSecret()

        val response = withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(secret), right) {
            it.fetchSecret(request("alpha"))
        }

        assertEquals(secret, response.opaqueBytes.toStringUtf8())
    }

    @Test
    fun `starts no server while the setting is off`() {
        val pki = TestPki(dir)

        val running = startIfEnabled(ProviderSettings.from(serverEnv(pki, enabled = "false")), FakeGrants(), FakeStore()) {}

        assertNull(running)
    }

    private fun serverEnv(pki: TestPki, enabled: String = "true") = mapOf(
        "KORE_CREDENTIAL_PROVIDER_ENABLED" to enabled,
        "KORE_CREDENTIAL_PROVIDER_PORT" to "0",
        "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE" to pki.bundle.toString(),
        "KORE_CREDENTIAL_PROVIDER_CLIENT_CA" to pki.caFile.toString(),
        "KORE_CREDENTIAL_PROVIDER_ATESPACE" to ATESPACE,
        "KORE_CREDENTIAL_PROVIDER_GRANTS_URL" to "http://127.0.0.1:9",
        "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS" to "https://127.0.0.1:9",
        "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE" to Files.createTempFile("token", "").toString(),
    )

    private fun <T> withFetch(
        pki: TestPki,
        grants: WorkerGrants,
        store: SecretStore,
        client: Pair<PrivateKey, Array<X509Certificate>>?,
        block: (CredentialProviderGrpc.CredentialProviderBlockingStub) -> T,
    ): T {
        val running = startIfEnabled(ProviderSettings.from(serverEnv(pki)), grants, store) {}!!
        val channel = channel(running.port, pki, client)
        try {
            return block(CredentialProviderGrpc.newBlockingStub(channel))
        } finally {
            channel.shutdownNow()
            running.close()
        }
    }

    private fun channel(port: Int, pki: TestPki, client: Pair<PrivateKey, Array<X509Certificate>>?): ManagedChannel {
        val builder = GrpcSslContexts.forClient().trustManager(pki.caCert).protocols("TLSv1.3")
        if (client != null) builder.keyManager(client.first, *client.second)
        return NettyChannelBuilder.forAddress("localhost", port).sslContext(builder.build()).build()
    }

    private fun request(sandboxId: String): FetchSecretRequest = FetchSecretRequest.newBuilder()
        .setUri(URI)
        .setActorSpiffeId(actorOf(sandboxId))
        .build()

    private companion object {
        const val CLIENT_IDENTITY = "spiffe://cluster.local/ns/ate-system/sa/atenet-egress"
    }
}
