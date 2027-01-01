package dev.kore.lanes.view

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.line.FakeRequestSource
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.weights.ProductWeight
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import java.time.Instant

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

    @Bean
    @Primary
    fun fakeRequestSource(): FakeRequestSource = FakeRequestSource(Instant::now)

    @Bean
    @Primary
    fun fakeProductWeights(): FakeProductWeights = FakeProductWeights()
}

class FakeProductWeights : ProductWeights {
    private var held: WeightsRead = WeightsRead.Done(emptyList())

    fun hold(vararg weights: ProductWeight) {
        held = WeightsRead.Done(weights.toList())
    }

    override fun read(): WeightsRead = held
}

class CountingRequestSource : RequestSource {
    var reads: Int = 0

    override fun read(): RequestRead {
        reads++
        return RequestRead.Done(emptyList(), Instant.now())
    }
}

class CountingProductWeights : ProductWeights {
    var reads: Int = 0

    override fun read(): WeightsRead {
        reads++
        return WeightsRead.Done(emptyList())
    }
}

@TestConfiguration(proxyBeanMethods = false)
class CountingSourceSeam {
    @Bean
    @Primary
    fun countingRequestSource(): CountingRequestSource = CountingRequestSource()

    @Bean
    @Primary
    fun countingProductWeights(): CountingProductWeights = CountingProductWeights()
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
