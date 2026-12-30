package dev.kore.agentruntime.config

import dev.kore.agentruntime.identity.GrantsSignIn
import dev.kore.agentruntime.identity.GrantsWorkerIdentityPort
import dev.kore.agentruntime.identity.HttpGrantsTransport
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.identity.grantsHttpClient
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class GrantsIdentityConfiguration {
    @Bean
    @ConditionalOnExpression("'\${agent-runtime.grants.base-url:}' != ''")
    fun grantsWorkerIdentity(
        @Value("\${agent-runtime.grants.base-url}") baseUrl: String,
        @Value("\${agent-runtime.grants.ca-file:}") caFile: String,
        signIns: ObjectProvider<GrantsSignIn>,
    ): WorkerIdentityPort {
        val signIn = signIns.getIfAvailable()
            ?: error(
                "agent-runtime.grants.base-url is set, and no sign-in for Grants is wired. The Grants sign-in for the " +
                    "Lanes service is not built yet. It reads its client from agent-runtime.grants.client-id. " +
                    "Unset agent-runtime.grants.base-url until that sign-in is built.",
            )
        return GrantsWorkerIdentityPort(HttpGrantsTransport(baseUrl, grantsHttpClient(caFile)), signIn)
    }
}
