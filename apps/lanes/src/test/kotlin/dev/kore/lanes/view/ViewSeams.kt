package dev.kore.lanes.view

import dev.kore.lanes.flags.FlagSource
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.context.HttpSessionSecurityContextRepository

class FakeProductCatalog : ProductCatalog {
    private var held: List<String> = listOf("alpha")

    fun hold(vararg products: String) {
        held = products.toList()
    }

    override fun products(): List<String> = held
}

@TestConfiguration(proxyBeanMethods = false)
class ViewFlagOnSeam {
    @Bean
    @Primary
    fun fakeProductCatalog(): FakeProductCatalog = FakeProductCatalog()

    @Bean
    @Primary
    fun viewFlagOn(): FlagSource = { flagName -> flagName == "lanes-view" }
}

fun signedInSession(): MockHttpSession =
    MockHttpSession().apply {
        setAttribute(
            HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
            SecurityContextImpl(
                UsernamePasswordAuthenticationToken(
                    "fake-user",
                    null,
                    listOf(SimpleGrantedAuthority("ROLE_USER")),
                ),
            ),
        )
    }
