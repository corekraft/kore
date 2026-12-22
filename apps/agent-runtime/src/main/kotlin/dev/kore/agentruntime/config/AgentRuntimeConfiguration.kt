package dev.kore.agentruntime.config

import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.api.CallerUnknown
import dev.kore.agentruntime.cluster.Kubeconfig
import dev.kore.agentruntime.cluster.KubernetesApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.RestKubernetesApi
import dev.kore.agentruntime.credentials.OutboundCredentials
import dev.kore.agentruntime.credentials.SecretsPort
import dev.kore.agentruntime.grants.InterimGrants
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.WarmPool
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.AteProcess
import dev.kore.agentruntime.substrate.RouterChannel
import dev.kore.agentruntime.substrate.RouterTls
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.time.Clock
import java.util.UUID
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["agent-runtime.api.enabled"], havingValue = "true")
class AgentRuntimeConfiguration {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun sandboxIds(): SandboxIds = object : SandboxIds {
        override fun next(): String = UUID.randomUUID().toString()
    }

    @Bean
    fun kubernetesApi(settings: AgentRuntimeSettings): KubernetesApi {
        val kubeconfig = settings.kubernetes.kubeconfig
        if (kubeconfig.isNotBlank()) return Kubeconfig.read(kubeconfig).api()
        return RestKubernetesApi(settings.kubernetes.baseUrl, settings.kubernetes.tokenFile)
    }

    @Bean
    fun sandboxCluster(api: KubernetesApi, settings: AgentRuntimeSettings): SandboxCluster {
        val substrate = settings.substrate
        if (!substrate.enabled) return KubernetesSandboxCluster(api, settings)
        check(substrate.kubeconfig.isNotBlank()) {
            "agent-runtime.substrate.enabled is on and agent-runtime.substrate.kubeconfig is not set. " +
                "Set it to the kubeconfig of the trial cluster; the default kubeconfig is never used."
        }
        check(substrate.router.isNotBlank()) {
            "agent-runtime.substrate.enabled is on and agent-runtime.substrate.router is not set. " +
                "Set it to the host:port of atenet-router; commands and terminals go only through it."
        }
        val tls = RouterTls(substrate.router, substrate.routerCredentials, substrate.routerCa)
        val channel = RouterChannel(tls::open, substrate.router.substringBeforeLast(':'), substrate)
        return SubstrateSandboxCluster(AteProcess(substrate), substrate, channel)
    }

    @Bean
    fun admissionPort(): AdmissionPort = LocalAdmission()

    @Bean
    fun warmPool(
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        clock: Clock,
        ids: SandboxIds,
        admission: AdmissionPort,
    ): WarmPool = WarmPool(cluster, settings, clock, ids, admission)

    @Bean
    fun sandboxService(
        cluster: SandboxCluster,
        settings: AgentRuntimeSettings,
        clock: Clock,
        ids: SandboxIds,
        archive: ObjectProvider<ArchivePort>,
        pool: WarmPool,
        admission: AdmissionPort,
        identity: ObjectProvider<WorkerIdentityPort>,
    ): SandboxService = SandboxService(
        cluster,
        settings,
        clock,
        ids,
        archive.getIfAvailable { ArchivePort { ArchiveResult.Failed("no archive adapter is set") } },
        pool,
        admission,
        identity.getIfAvailable(),
    )

    @Bean
    fun expirySweeper(service: SandboxService, settings: AgentRuntimeSettings, clock: Clock): ExpirySweeper =
        ExpirySweeper(service, settings, clock)

    @Bean
    fun outboundCredentials(secrets: ObjectProvider<SecretsPort>): OutboundCredentials =
        OutboundCredentials(InterimGrants(), secrets.getIfAvailable { NoSecrets })

    @Bean
    fun callerResolver(): CallerResolver = CallerResolver { throw CallerUnknown() }

    private object NoSecrets : SecretsPort {
        override fun read(suborg: String, name: String): String? = null
    }
}
