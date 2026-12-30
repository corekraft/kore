package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.claims.ClaimStore
import dev.kore.lanes.claims.ClaimStoreOpenClaimCounter
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.GitHubPort
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

fun weightStoreOf(jdbc: JdbcTemplate?): WeightStore = if (jdbc == null) InMemoryWeightStore() else PostgresWeightStore(jdbc)

@Configuration(proxyBeanMethods = false)
class WeightsConfiguration {
    @Bean
    fun weightStore(jdbc: ObjectProvider<JdbcTemplate>): WeightStore = weightStoreOf(jdbc.getIfAvailable())

    @Bean
    fun openClaimCounter(
        storeProvider: ObjectProvider<ClaimStore>,
        port: GitHubPort,
        flags: FlagSource,
    ): OpenClaimCounter = ClaimStoreOpenClaimCounter(storeProvider, port, flags)

    @Bean
    fun weightBoard(store: WeightStore, claims: OpenClaimCounter, audit: AuditLog): WeightBoard =
        WeightBoard(store, claims, audit)
}
