package dev.kore.agentruntime.config

import dev.kore.agentruntime.identity.GrantsSignIn
import dev.kore.agentruntime.identity.GrantsWorkerIdentityPort
import dev.kore.agentruntime.identity.HttpGrantsTransport
import dev.kore.agentruntime.identity.NO_GRANTS_SIGN_IN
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
        val signIn = signIns.getIfAvailable() ?: NO_GRANTS_SIGN_IN
        return GrantsWorkerIdentityPort(HttpGrantsTransport(baseUrl, grantsHttpClient(caFile)), signIn)
    }
}
