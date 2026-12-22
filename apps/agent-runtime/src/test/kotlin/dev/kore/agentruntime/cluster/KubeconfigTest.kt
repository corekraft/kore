package dev.kore.agentruntime.cluster

import java.nio.file.Files
import java.nio.file.Path
import java.util.Base64
import java.util.UUID
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.http.MediaType
import org.springframework.test.web.client.MockRestServiceServer
import org.springframework.test.web.client.match.MockRestRequestMatchers.header
import org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo
import org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess
import org.springframework.web.client.RestClient

class KubeconfigTest {
    @TempDir
    lateinit var folder: Path

    private val token = listOf("fake", UUID.randomUUID().toString()).joinToString("-")
    private val authority = "not a real certificate"

    private fun encoded(text: String) = Base64.getEncoder().encodeToString(text.toByteArray())

    private fun file(text: String): String = Files.writeString(folder.resolve("kubeconfig"), text).toString()

    private fun kubeconfig(server: String = "https://127.0.0.1:6443", user: String = "spike") = file(
        """
        apiVersion: v1
        kind: Config
        clusters:
          - name: spike
            cluster:
              server: $server
              certificate-authority-data: ${encoded(authority)}
        users:
          - name: spike
            user:
              token: "$token"
        contexts:
          - name: spike
            context:
              cluster: spike
              user: $user
        current-context: spike
        """.trimIndent(),
    )

    private fun refusal(path: String): String {
        val refused = assertThrows(KubeconfigUnusable::class.java) { Kubeconfig.read(path) }
        assertFalse(token in refused.stackTraceToString(), "The refusal holds the token.")
        return refused.message.orEmpty()
    }

    @Test
    fun `gives the server, the certificate authority and the token of the current context`() {
        val read = Kubeconfig.read(kubeconfig())

        assertEquals("https://127.0.0.1:6443", read.server)
        assertEquals(authority, String(read.certificateAuthority))
        assertEquals(token, read.token)
    }

    @Test
    fun `never shows the token as text`() {
        assertFalse(token in Kubeconfig.read(kubeconfig()).toString())
    }

    @Test
    fun `refuses a file that is missing, broken or incomplete, and says which`() {
        val missing = folder.resolve("none").toString()

        assertTrue(refusal(missing).startsWith("The kubeconfig file $missing cannot be used: the file does not exist."))
        assertTrue("it is not YAML" in refusal(file("token: \"$token\"\n  broken: [")))
        assertTrue("no user named other" in refusal(kubeconfig(user = "other")))
        assertTrue("the server does not start with https://" in refusal(kubeconfig(server = "http://127.0.0.1:1")))
    }

    @Test
    fun `refuses a certificate authority that is not a certificate`() {
        val refused = assertThrows(KubeconfigUnusable::class.java) { Kubeconfig.read(kubeconfig()).sslContext() }

        assertTrue("certificate-authority-data holds no certificate" in refused.message.orEmpty())
    }

    @Test
    fun `sends the token of the kubeconfig to its server`() {
        val read = Kubeconfig.read(kubeconfig())
        val builder = RestClient.builder()
        val server = MockRestServiceServer.bindTo(builder).build()
        server.expect(requestTo("https://127.0.0.1:6443/api/v1/pods"))
            .andExpect(header("Authorization", "Bearer $token"))
            .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON))

        RestKubernetesApi(read.server, builder) { read.token }.get("/api/v1/pods")

        server.verify()
    }
}
