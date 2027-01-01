package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.claims.ClaimStore
import dev.kore.lanes.claims.ClaimStoreOpenClaimCounter
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.GitHubPort
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class WeightsConfiguration {
    @Bean
    fun weightStore(): WeightStore = InMemoryWeightStore()

    @Bean
    fun openClaimCounter(
        storeProvider: ObjectProvider<ClaimStore>,
        port: GitHubPort,
        flags: FlagSource,
    ): OpenClaimCounter = ClaimStoreOpenClaimCounter(storeProvider, port, flags)

    @Bean
    fun weightBoard(store: WeightStore, claims: OpenClaimCounter, audit: AuditLog, port: GitHubPort): WeightBoard =
        WeightBoard(store, claims, audit, port)

    @Bean
    fun slotStore(): SlotStore = InMemorySlotStore()

    @Bean
    fun slotBoard(store: SlotStore, claims: OpenClaimCounter, audit: AuditLog): SlotBoard =
        SlotBoard(store, claims, audit)
}
