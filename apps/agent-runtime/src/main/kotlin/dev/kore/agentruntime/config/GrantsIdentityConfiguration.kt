package dev.kore.agentruntime.config

import dev.kore.agentruntime.identity.GrantsSignIn
import dev.kore.agentruntime.identity.GrantsWorkerIdentityPort
import dev.kore.agentruntime.identity.HttpGrantsTransport
import dev.kore.agentruntime.identity.NO_GRANTS_SIGN_IN
import dev.kore.agentruntime.identity.ServiceAccountGrantsSignIn
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.identity.grantsHttpClient
import java.time.Clock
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

    @Bean
    @ConditionalOnExpression("'\${agent-runtime.grants.client-id:}' != ''")
    fun grantsSignIn(
        @Value("\${agent-runtime.grants.client-id}") clientId: String,
        @Value("\${agent-runtime.grants.realm-token-url:}") realmTokenUrl: String,
        @Value("\${agent-runtime.grants.token-file:/var/run/secrets/grants/token}") tokenFile: String,
        @Value("\${agent-runtime.grants.scope:}") scope: String,
        @Value("\${agent-runtime.grants.ca-file:}") caFile: String,
    ): GrantsSignIn {
        check(realmTokenUrl.isNotBlank()) {
            "agent-runtime.grants.client-id has a value, so agent-runtime.grants.realm-token-url must be set. " +
                "Set it to the token endpoint of the realm, such as https://<host>/realms/platform/protocol/openid-connect/token."
        }
        check(realmTokenUrl.startsWith("https://")) {
            "agent-runtime.grants.realm-token-url is $realmTokenUrl. Set it to an https address of the realm, " +
                "because each call carries a client assertion."
        }
        return ServiceAccountGrantsSignIn(
            realmTokenUrl = realmTokenUrl,
            clientId = clientId,
            tokenFile = tokenFile,
            scope = scope.ifBlank { null },
            client = grantsHttpClient(caFile),
            clock = Clock.systemUTC(),
        )
    }
}
