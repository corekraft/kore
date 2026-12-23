package dev.kore.agentruntime.config

import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.api.CallerResolver
import dev.kore.agentruntime.api.CallerUnknown
import dev.kore.agentruntime.cluster.KubernetesApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.RestKubernetesApi
import dev.kore.agentruntime.flags.CLUSTER_SUBJECT
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.FlaggerSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.flags.WARM_POOL_SUBJECT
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
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.io.File
import java.nio.file.Path
import java.time.Clock
import java.util.UUID
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AgentRuntimeConfiguration {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun flagSource(settings: AgentRuntimeSettings): FlagSource =
        if (settings.flagger.baseUrl.isBlank()) {
            FlagManifest.bundled()
        } else {
            FlaggerSource(settings.flagger.baseUrl, settings.flagger.keyFile)
        }

    @Bean
    fun sandboxIds(): SandboxIds = object : SandboxIds {
        override fun next(): String = UUID.randomUUID().toString()
    }

    @Bean
    fun kubernetesApi(settings: AgentRuntimeSettings): KubernetesApi =
        RestKubernetesApi(settings.kubernetes.baseUrl, settings.kubernetes.tokenFile)

    @Bean
    fun sandboxCluster(api: KubernetesApi, settings: AgentRuntimeSettings, flags: FlagSource): SandboxCluster {
        if (!flags.isOn(SUBSTRATE, CLUSTER_SUBJECT)) {
            check(!flags.isOn(SANDBOX_API, CLUSTER_SUBJECT)) {
                "The flag $SANDBOX_API is on and the flag $SUBSTRATE is off, and the service starts agent sandboxes " +
                    "only on Substrate. Turn $SUBSTRATE on, or turn $SANDBOX_API off."
            }
            return KubernetesSandboxCluster(api, settings)
        }
        val substrate = settings.substrate
        check(substrate.kubeconfig.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.kubeconfig is not set. " +
                "Set it to a kubeconfig of the cluster that runs Substrate; the default kubeconfig is never used."
        }
        check(Regex("[^:/]+:[0-9]{1,5}").matches(substrate.router)) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.router is not set to host:port. " +
                "Set it to the host:port of atenet-router; commands go only through it."
        }
        check(Regex("[^:/]+:[0-9]{1,5}").matches(substrate.endpoint)) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.endpoint is not set to host:port. " +
                "Set it to the host:port of the Substrate API; without it kubectl-ate opens a port forward."
        }
        check(File(substrate.tokenFile).let { substrate.tokenFile.isNotBlank() && it.isFile && it.canRead() }) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.token-file names no readable file. " +
                "Set it to the mounted token of the service; without it kubectl-ate takes the token of another account."
        }
        check(substrate.atespace.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.atespace is not set. " +
                "The setup of agent substrate writes it in the ConfigMap substrate-setup of the namespace " +
                "agent-runtime-substrate-setup, key atespace; run kore platform up after that setup."
        }
        check(substrate.template.isNotBlank()) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.template is not set. " +
                "Name the sandbox image of agent substrate, so that its ConfigMap substrate-setup holds the key " +
                "actor-template-name; then run kore platform up."
        }
        val files = listOf("router-credentials" to substrate.routerCredentials, "router-ca" to substrate.routerCa)
        files.forEach { (setting, path) ->
            check(File(path).let { path.isNotBlank() && it.isFile && it.canRead() }) {
                "The flag $SUBSTRATE is on and agent-runtime.substrate.$setting names no readable file. " +
                    "Set it to the PEM file of the mounted volume."
            }
        }
        check(substrate.records.isNotBlank() && File(substrate.records).let { it.isDirectory && it.canWrite() }) {
            "The flag $SUBSTRATE is on and agent-runtime.substrate.records names no writable directory. " +
                "Set it to a directory on a volume that stays when the service stops."
        }
        val tls = RouterTls(substrate.router, substrate.routerCredentials, substrate.routerCa)
        val channel = RouterChannel(tls::open, substrate.router.substringBeforeLast(':'), substrate)
        val records = SandboxRecordFiles(Path.of(substrate.records))
        return SubstrateSandboxCluster(AteProcess(substrate), substrate, records, channel)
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
        flags: FlagSource,
    ): WarmPool = WarmPool(cluster, settings, clock, ids, admission) {
        cluster.servesStarts && flags.isOn(SANDBOX_API, WARM_POOL_SUBJECT)
    }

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
        identity = identity.getIfAvailable(),
    )

    @Bean
    fun expirySweeper(service: SandboxService, settings: AgentRuntimeSettings, clock: Clock): ExpirySweeper =
        ExpirySweeper(service, settings, clock)

    @Bean
    fun callerResolver(): CallerResolver = CallerResolver { throw CallerUnknown() }
}
