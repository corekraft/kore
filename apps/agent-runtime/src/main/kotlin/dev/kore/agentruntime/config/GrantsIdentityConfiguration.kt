package dev.kore.agentruntime.config

import dev.kore.agentruntime.identity.GrantsSignIn
import dev.kore.agentruntime.identity.GrantsWorkerIdentityPort
import dev.kore.agentruntime.identity.HttpGrantsTransport
import dev.kore.agentruntime.identity.NO_GRANTS_SIGN_IN
import dev.kore.agentruntime.identity.ServiceAccountGrantsSignIn
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.identity.grantsHttpClient
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class GrantsIdentityConfiguration {
    @Bean
    @ConditionalOnExpression("'\${agent-runtime.grants.base-url:}' != ''")
    fun grantsWorkerIdentity(
        @Value("\${agent-runtime.grants.base-url}") baseUrl: String,
        @Value("\${agent-runtime.grants.ca-file:}") caFile: String,
        @Value("\${agent-runtime.grants.client-id:}") clientId: String,
        @Value("\${agent-runtime.grants.suborg:}") fixedSuborg: String,
        signIns: ObjectProvider<GrantsSignIn>,
    ): WorkerIdentityPort {
        val signIn = signIns.getIfAvailable() ?: NO_GRANTS_SIGN_IN
        val client = grantsHttpClient(caFile, "agent-runtime.grants.ca-file")
        check(clientId.isNotBlank()) {
            "agent-runtime.grants.base-url has a value, so agent-runtime.grants.client-id must be set. " +
                "Set it to the client id of the service in the realm of Grants, or unset agent-runtime.grants.base-url."
        }
        check(fixedSuborg.isNotBlank()) {
            "agent-runtime.grants.base-url has a value, so agent-runtime.grants.suborg must be set. " +
                "Set it to the suborg in which this service starts agent sandboxes, for example acme. " +
                "A blank suborg would let the service start sandboxes in any suborg, so the value has no default."
        }
        return GrantsWorkerIdentityPort(HttpGrantsTransport(baseUrl, client), signIn, clientId, fixedSuborg)
    }

    @Bean
    @Conditional(GrantsSignInCondition::class)
    fun grantsSignIn(settings: AgentRuntimeSettings): GrantsSignIn {
        val grants = settings.grants
        check(grants.realmTokenUrl.isNotBlank()) {
            "agent-runtime.grants.client-id has a value, so agent-runtime.grants.realm-token-url must be set. " +
                "Set it to the token endpoint of the realm, such as https://<host>/realms/platform/protocol/openid-connect/token."
        }
        check(grants.realmTokenUrl.startsWith("https://")) {
            "agent-runtime.grants.realm-token-url is ${grants.realmTokenUrl}. Set it to an https address of the realm, " +
                "because each call carries a client assertion."
        }
        check(grants.realmCaFile.isNotBlank()) {
            "agent-runtime.grants.client-id has a value, so agent-runtime.grants.realm-ca-file must be set. " +
                "Set it to the PEM file of the certificate authority of the realm, mounted in the pod."
        }
        return ServiceAccountGrantsSignIn(
            realmTokenUrl = grants.realmTokenUrl,
            clientId = grants.clientId,
            tokenFile = grants.tokenFile,
            scope = grants.scope.ifBlank { null },
            client = grantsHttpClient(grants.realmCaFile, "agent-runtime.grants.realm-ca-file"),
            clock = Clock.systemUTC(),
        )
    }
}
