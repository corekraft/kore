package dev.kore.bff.signin

import com.sun.net.httpserver.HttpServer
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import java.net.InetAddress
import java.net.InetSocketAddress
import org.springframework.security.oauth2.client.registration.ClientRegistration
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.core.AuthorizationGrantType

private class Provider(var status: Int) {
    var received: Pair<String, String>? = null

    private val server: HttpServer =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/logout") {
                received = it.requestMethod to it.requestBody.readBytes().decodeToString()
                it.sendResponseHeaders(status, -1)
                it.close()
            }
            start()
        }

    val address: String = "http://127.0.0.1:${server.address.port}/logout"

    fun stop() = server.stop(0)
}

private fun signOutAt(endSessionEndpoint: String?): IdentityProviderSignOut {
    val metadata =
        endSessionEndpoint?.let { mapOf<String, Any>("end_session_endpoint" to it) } ?: emptyMap()
    val registration =
        ClientRegistration.withRegistrationId("golden-path")
            .clientId("golden-path-undercurrent")
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .redirectUri("{baseUrl}/login/oauth2/code/golden-path")
            .authorizationUri("http://127.0.0.1/authorize")
            .tokenUri("http://127.0.0.1/token")
            .providerConfigurationMetadata(metadata)
            .build()
    val registrations = mockk<ClientRegistrationRepository>()
    every { registrations.findByRegistrationId("golden-path") } returns registration
    return IdentityProviderSignOut(registrations)
}

class IdentityProviderSignOutTest :
    DescribeSpec({
        lateinit var provider: Provider

        beforeEach { provider = Provider(status = 200) }
        afterEach { provider.stop() }

        describe("the end of a sign-in at the identity provider") {
            it("posts the ID token to the end session endpoint and confirms on 200") {
                signOutAt(provider.address).end("a.b+c") shouldBe true

                provider.received shouldBe ("POST" to "id_token_hint=a.b%2Bc")
            }

            it("does not confirm when the provider refuses") {
                provider.status = 400

                signOutAt(provider.address).end("probe") shouldBe false
            }

            it("does not confirm when the provider cannot be reached") {
                val address = provider.address
                provider.stop()

                signOutAt(address).end("probe") shouldBe false
            }

            it("does not confirm when the provider names no end session endpoint") {
                signOutAt(null).end("probe") shouldBe false
            }
        }
    })
