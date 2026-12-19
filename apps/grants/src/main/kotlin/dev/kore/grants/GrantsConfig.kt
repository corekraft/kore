package dev.kore.grants

import dev.kore.grants.decisions.InMemoryPolicyStore
import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.provider.IdentityProviderPort
import dev.kore.grants.provider.RecordingIdentityProvider
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.GrantStore
import dev.kore.grants.service.InMemoryGrantStore
import dev.kore.grants.service.NoticeSink
import dev.kore.grants.service.RecordingNoticeSink
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import java.time.Clock

private const val EXPIRY_INTERVAL_MILLIS = 5L * 60 * 1000

@Configuration
@EnableScheduling
class GrantsConfig {
    @Autowired
    private lateinit var grantService: GrantService

    @Scheduled(fixedRate = EXPIRY_INTERVAL_MILLIS)
    fun expireDueRequests() {
        grantService.expireDue()
    }

    @Bean
    fun grantStore(): GrantStore = InMemoryGrantStore()

    @Bean
    fun policyStore(): PolicyStore = InMemoryPolicyStore()

    @Bean
    fun identityProvider(): IdentityProviderPort = RecordingIdentityProvider()

    @Bean
    fun noticeSink(): NoticeSink = RecordingNoticeSink()

    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun grantService(
        store: GrantStore,
        policies: PolicyStore,
        provider: IdentityProviderPort,
        notices: NoticeSink,
        clock: Clock,
    ): GrantService = GrantService(store, policies, provider, notices, clock)
}
