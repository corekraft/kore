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

fun weightStoreOf(jdbc: JdbcTemplate?): WeightStore = if (jdbc == null || jdbc.dataSource == null) InMemoryWeightStore() else PostgresWeightStore(jdbc)

fun slotStoreOf(jdbc: JdbcTemplate?): SlotStore = if (jdbc == null || jdbc.dataSource == null) InMemorySlotStore() else PostgresSlotStore(jdbc)

fun writeTransactionOf(jdbc: JdbcTemplate?): WriteTransaction = if (jdbc == null || jdbc.dataSource == null) WithoutTransaction else DatabaseTransaction(jdbc)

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
    fun weightBoard(
        store: WeightStore,
        claims: OpenClaimCounter,
        audit: AuditLog,
        port: GitHubPort,
        jdbc: ObjectProvider<JdbcTemplate>,
    ): WeightBoard = WeightBoard(store, claims, audit, port, writeTransactionOf(jdbc.getIfAvailable()))

    @Bean
    fun slotStore(jdbc: ObjectProvider<JdbcTemplate>): SlotStore = slotStoreOf(jdbc.getIfAvailable())

    @Bean
    fun slotBoard(
        store: SlotStore,
        claims: OpenClaimCounter,
        audit: AuditLog,
        jdbc: ObjectProvider<JdbcTemplate>,
    ): SlotBoard = SlotBoard(store, claims, audit, writeTransactionOf(jdbc.getIfAvailable()))
}
