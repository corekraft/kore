package dev.kore.grants

import dev.kore.grants.decisions.PolicyStore
import dev.kore.grants.persistence.JdbiGrantStore
import dev.kore.grants.persistence.JdbiPolicyStore
import dev.kore.grants.provider.IdentityProviderPort
import dev.kore.grants.provider.RecordingIdentityProvider
import dev.kore.grants.service.GrantService
import dev.kore.grants.service.GrantStore
import dev.kore.grants.service.NoticeSink
import dev.kore.grants.service.RecordingNoticeSink
import org.jdbi.v3.core.Jdbi
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock
import javax.sql.DataSource

@Configuration
@EnableScheduling
class GrantsConfig {
    @Bean
    @ConditionalOnProperty(name = ["grants.expiry.enabled"], havingValue = "true")
    fun expiryScheduler(grantService: GrantService): ExpiryScheduler = ExpiryScheduler(grantService)

    @Bean
    fun grantStore(urlCheck: DataSourceUrlCheck, dataSource: DataSource): JdbiGrantStore = JdbiGrantStore(Jdbi.create(dataSource))

    @Bean
    fun policyStore(urlCheck: DataSourceUrlCheck, dataSource: DataSource): PolicyStore = JdbiPolicyStore(Jdbi.create(dataSource))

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
