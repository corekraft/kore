package dev.kore.lanes.probe

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.security.FakeAuthorizer
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class FakeAuthorizerSeam {
    @Bean
    @Primary
    fun fakeAuthorizer(): FakeAuthorizer = FakeAuthorizer()
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsFlagOnSeam {
    @Bean
    @Primary
    fun claimsFlagOn(): FlagSource = { flagName -> flagName == "lanes-claims" }
}
